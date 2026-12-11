const express = require("express");

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MAX_PAGE = 1000000;
const MAX_SEARCH_LENGTH = 200;
const ALLOWED_QUERY_PARAMETERS = new Set(["q", "country", "genre", "sort", "page", "limit"]);

const SORT_EXPRESSIONS = Object.freeze({
  title: "d.original_title COLLATE NOCASE ASC, d.id ASC",
  newest: "CASE WHEN d.release_start IS NULL THEN 1 ELSE 0 END ASC, d.release_start DESC, d.id ASC",
  oldest: "CASE WHEN d.release_start IS NULL THEN 1 ELSE 0 END ASC, d.release_start ASC, d.id ASC",
  country: `(SELECT c.name
    FROM drama_countries dc
    JOIN countries c ON c.code = dc.country_code
    WHERE dc.drama_id = d.id
    ORDER BY c.name COLLATE NOCASE ASC
    LIMIT 1) COLLATE NOCASE ASC, d.original_title COLLATE NOCASE ASC, d.id ASC`
});

function readQueryString(query, name) {
  const value = query[name];
  if (value === undefined) {
    return { value: null };
  }
  if (typeof value !== "string") {
    return { error: `Query parameter "${name}" must be supplied once as text.` };
  }
  return { value };
}

function parsePositiveInteger(value, name, defaultValue, maximum) {
  if (value === null) {
    return { value: defaultValue };
  }
  if (!/^[1-9]\d*$/.test(value)) {
    return { error: `Query parameter "${name}" must be a positive whole number.` };
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed > maximum) {
    return { error: `Query parameter "${name}" must not exceed ${maximum}.` };
  }
  return { value: parsed };
}

function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function parseFilters(query, referenceExists) {
  const unknownParameter = Object.keys(query)
    .find((name) => !ALLOWED_QUERY_PARAMETERS.has(name));
  if (unknownParameter) {
    return { error: `Unknown query parameter "${unknownParameter}".` };
  }

  const qResult = readQueryString(query, "q");
  const countryResult = readQueryString(query, "country");
  const genreResult = readQueryString(query, "genre");
  const sortResult = readQueryString(query, "sort");
  const pageResult = readQueryString(query, "page");
  const limitResult = readQueryString(query, "limit");
  const invalidValue = [qResult, countryResult, genreResult, sortResult, pageResult, limitResult]
    .find((result) => result.error);
  if (invalidValue) {
    return { error: invalidValue.error };
  }

  const q = qResult.value === null ? "" : qResult.value.trim();
  if (q.length > MAX_SEARCH_LENGTH) {
    return { error: `Query parameter "q" must be at most ${MAX_SEARCH_LENGTH} characters.` };
  }

  let country = null;
  if (countryResult.value !== null) {
    country = countryResult.value.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) {
      return { error: 'Query parameter "country" must be a two-letter country code.' };
    }
    if (!referenceExists.country.get(country)) {
      return { error: `Unknown country code "${country}".` };
    }
  }

  let genre = null;
  if (genreResult.value !== null) {
    genre = genreResult.value.trim();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(genre)) {
      return { error: 'Query parameter "genre" must be a valid genre ID.' };
    }
    if (!referenceExists.genre.get(genre)) {
      return { error: `Unknown genre ID "${genre}".` };
    }
  }

  const sort = sortResult.value === null ? "title" : sortResult.value;
  if (!Object.hasOwn(SORT_EXPRESSIONS, sort)) {
    return { error: 'Query parameter "sort" must be one of: title, newest, oldest, country.' };
  }

  const page = parsePositiveInteger(pageResult.value, "page", DEFAULT_PAGE, MAX_PAGE);
  if (page.error) {
    return page;
  }
  const limit = parsePositiveInteger(limitResult.value, "limit", DEFAULT_LIMIT, MAX_LIMIT);
  if (limit.error) {
    return limit;
  }

  return {
    value: {
      q: q || null,
      country,
      genre,
      sort,
      page: page.value,
      limit: limit.value
    }
  };
}

function buildFilterSql(filters) {
  const conditions = [];
  const parameters = [];

  if (filters.q) {
    const pattern = `%${escapeLikePattern(filters.q)}%`;
    conditions.push(`(
      lower(d.original_title) LIKE lower(?) ESCAPE '\\'
      OR lower(d.synopsis) LIKE lower(?) ESCAPE '\\'
      OR EXISTS (
        SELECT 1
        FROM alternate_titles at
        WHERE at.drama_id = d.id AND lower(at.title) LIKE lower(?) ESCAPE '\\'
      )
    )`);
    parameters.push(pattern, pattern, pattern);
  }

  if (filters.country) {
    conditions.push(`EXISTS (
      SELECT 1 FROM drama_countries dc
      WHERE dc.drama_id = d.id AND dc.country_code = ?
    )`);
    parameters.push(filters.country);
  }

  if (filters.genre) {
    conditions.push(`EXISTS (
      SELECT 1 FROM drama_genres dg
      WHERE dg.drama_id = d.id AND dg.genre_id = ?
    )`);
    parameters.push(filters.genre);
  }

  return {
    sql: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
    parameters
  };
}

function createDramaHydrator(database) {
  const alternateTitles = database.prepare(`
    SELECT title, language
    FROM alternate_titles
    WHERE drama_id = ?
    ORDER BY position ASC
  `);
  const castMembers = database.prepare(`
    SELECT name, role, role_present, character, character_present
    FROM drama_cast
    WHERE drama_id = ?
    ORDER BY position ASC
  `);
  const countryCodes = database.prepare(`
    SELECT country_code
    FROM drama_countries
    WHERE drama_id = ?
    ORDER BY rowid ASC
  `);
  const genreIds = database.prepare(`
    SELECT genre_id
    FROM drama_genres
    WHERE drama_id = ?
    ORDER BY rowid ASC
  `);
  const sources = database.prepare(`
    SELECT label, url
    FROM drama_sources
    WHERE drama_id = ?
    ORDER BY rowid ASC
  `);
  const companies = database.prepare(`
    SELECT pc.name, pc.country_code
    FROM drama_companies dc
    JOIN production_companies pc ON pc.id = dc.company_id
    WHERE dc.drama_id = ?
    ORDER BY dc.rowid ASC
  `);
  const viewingLinks = database.prepare(`
    SELECT id, platform, url, is_official
    FROM official_viewing_links
    WHERE drama_id = ?
    ORDER BY rowid ASC
  `);
  const viewingCountries = database.prepare(`
    SELECT country_code
    FROM viewing_link_countries
    WHERE viewing_link_id = ?
    ORDER BY rowid ASC
  `);
  const viewingLanguages = database.prepare(`
    SELECT language_code
    FROM viewing_link_languages
    WHERE viewing_link_id = ?
    ORDER BY rowid ASC
  `);
  const externalIds = database.prepare(`
    SELECT provider, external_id, url
    FROM external_ids
    WHERE drama_id = ?
    ORDER BY rowid ASC
  `);

  return (row) => {
    const poster = {
      url: row.poster_url,
      imageCredit: row.poster_url === null
        ? null
        : {
          attribution: row.image_attribution,
          sourceUrl: row.image_source_url,
          license: row.image_license
        }
    };

    const drama = {
      id: row.id,
      recordType: row.record_type,
      blClassification: row.bl_classification,
      titles: {
        original: {
          text: row.original_title,
          language: row.original_language
        },
        alternate: alternateTitles.all(row.id).map((title) => ({
          text: title.title,
          language: title.language
        }))
      },
      synopsis: row.synopsis,
      countryCodes: countryCodes.all(row.id).map((country) => country.country_code),
      genres: genreIds.all(row.id).map((genre) => genre.genre_id),
      cast: castMembers.all(row.id).map((member) => {
        const result = { name: member.name };
        if (member.role_present === 1) {
          result.role = member.role;
        }
        if (member.character_present === 1) {
          result.character = member.character;
        }
        return result;
      }),
      productionCompanies: companies.all(row.id).map((company) => {
        const result = { name: company.name };
        if (company.country_code !== null) {
          result.countryCode = company.country_code;
        }
        return result;
      }),
      releaseDates: {
        start: row.release_start,
        end: row.release_end
      },
      episodeCount: row.episode_count,
      airingStatus: row.airing_status,
      officialViewingLinks: viewingLinks.all(row.id).map((link) => ({
        platform: link.platform,
        url: link.url,
        isOfficial: link.is_official === 1,
        availableInCountries: viewingCountries.all(link.id)
          .map((country) => country.country_code),
        languageCodes: viewingLanguages.all(link.id)
          .map((language) => language.language_code)
      })),
      poster,
      externalIds: externalIds.all(row.id).map((externalId) => ({
        provider: externalId.provider,
        id: externalId.external_id,
        url: externalId.url
      })),
      verification: {
        status: row.verification_status,
        sources: sources.all(row.id).map((source) => ({
          label: source.label,
          url: source.url
        })),
        verifiedAt: row.verified_at
      },
      lastUpdated: row.last_updated,
      dataProvider: row.data_provider,
      artworkTheme: row.artwork_theme
    };

    if (row.fictional_disclosure !== null) {
      drama.fictionalDisclosure = row.fictional_disclosure;
    }
    return drama;
  };
}

function createDramaRouter(database) {
  const router = express.Router();
  const metadataQuery = database.prepare(`
    SELECT schema_version, status, notice
    FROM catalogue_metadata
    WHERE id = 1
  `);
  const findCountry = database.prepare("SELECT 1 FROM countries WHERE code = ?");
  const findGenre = database.prepare("SELECT 1 FROM genres WHERE id = ?");
  const findDrama = database.prepare("SELECT * FROM dramas WHERE id = ?");
  const hydrateDrama = createDramaHydrator(database);

  router.get("/", (request, response) => {
    const parsed = parseFilters(request.query, {
      country: findCountry,
      genre: findGenre
    });
    if (parsed.error) {
      return response.status(400).json({ error: parsed.error });
    }

    const metadata = metadataQuery.get();
    if (!metadata) {
      return response.status(503).json({
        error: "Catalogue data is not available. Run the JSON data importer first."
      });
    }

    const filters = parsed.value;
    const where = buildFilterSql(filters);
    const countQuery = database.prepare(`SELECT COUNT(*) AS total FROM dramas d ${where.sql}`);
    const totalRecords = countQuery.get(...where.parameters).total;
    const offset = (filters.page - 1) * filters.limit;
    const listQuery = database.prepare(`
      SELECT d.*
      FROM dramas d
      ${where.sql}
      ORDER BY ${SORT_EXPRESSIONS[filters.sort]}
      LIMIT ? OFFSET ?
    `);
    const dramas = listQuery.all(...where.parameters, filters.limit, offset)
      .map(hydrateDrama);
    const totalPages = Math.ceil(totalRecords / filters.limit);

    response.json({
      schemaVersion: metadata.schema_version,
      status: metadata.status,
      notice: metadata.notice,
      dramas,
      pagination: {
        page: filters.page,
        limit: filters.limit,
        totalRecords,
        totalPages,
        hasPrevious: filters.page > 1,
        hasNext: filters.page < totalPages
      }
    });
  });

  router.get("/:id", (request, response) => {
    const drama = findDrama.get(request.params.id);
    if (!drama) {
      return response.status(404).json({ error: "Drama not found." });
    }
    response.json(hydrateDrama(drama));
  });

  return router;
}

module.exports = { createDramaRouter };
