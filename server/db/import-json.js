const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const projectRoot = path.resolve(__dirname, "../..");

function readJsonFile(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    throw new Error(`Could not read valid JSON from ${path.relative(projectRoot, filePath)}: ${error.message}`);
  }
}

function readSourceData(root = projectRoot) {
  const dataDirectory = path.join(root, "data");
  return {
    dataset: readJsonFile(path.join(dataDirectory, "dramas.json")),
    countryData: readJsonFile(path.join(dataDirectory, "countries.json")),
    genreData: readJsonFile(path.join(dataDirectory, "genres.json"))
  };
}

function createCounts() {
  return {
    catalogueMetadata: { inserted: 0, unchanged: 0 },
    countries: { inserted: 0, unchanged: 0 },
    genres: { inserted: 0, unchanged: 0 },
    dramas: { inserted: 0, unchanged: 0 },
    alternateTitles: { inserted: 0, unchanged: 0 },
    dramaCast: { inserted: 0, unchanged: 0 },
    dramaCountries: { inserted: 0, unchanged: 0 },
    dramaGenres: { inserted: 0, unchanged: 0 },
    dramaSources: { inserted: 0, unchanged: 0 },
    productionCompanies: { inserted: 0, unchanged: 0 },
    dramaCompanies: { inserted: 0, unchanged: 0 },
    viewingLinks: { inserted: 0, unchanged: 0 },
    viewingLinkCountries: { inserted: 0, unchanged: 0 },
    viewingLinkLanguages: { inserted: 0, unchanged: 0 },
    externalIds: { inserted: 0, unchanged: 0 }
  };
}

function recordResult(counts, category, inserted) {
  counts[category][inserted ? "inserted" : "unchanged"] += 1;
}

function ensureRow(database, counts, category, statements, lookupValues, insertValues, expected, label) {
  const existing = statements.find.get(...lookupValues);
  if (existing) {
    const differences = Object.entries(expected)
      .filter(([column, value]) => existing[column] !== value)
      .map(([column]) => column);
    if (differences.length > 0) {
      throw new Error(
        `Conflicting ${label}; existing ${differences.join(", ")} differ from the JSON source. Refusing to overwrite.`
      );
    }
    recordResult(counts, category, false);
    return { id: existing.id, inserted: false };
  }

  const result = statements.insert.run(...insertValues);
  recordResult(counts, category, true);
  return { id: Number(result.lastInsertRowid), inserted: true };
}

function createStatements(database) {
  return {
    catalogueMetadata: {
      find: database.prepare("SELECT schema_version, status, notice FROM catalogue_metadata WHERE id = 1"),
      insert: database.prepare(
        "INSERT INTO catalogue_metadata (id, schema_version, status, notice) VALUES (1, ?, ?, ?)"
      )
    },
    country: {
      find: database.prepare("SELECT code, name FROM countries WHERE code = ?"),
      insert: database.prepare("INSERT INTO countries (code, name) VALUES (?, ?)")
    },
    genre: {
      find: database.prepare("SELECT id, name, genre_group FROM genres WHERE id = ?"),
      insert: database.prepare("INSERT INTO genres (id, name, genre_group) VALUES (?, ?, ?)")
    },
    drama: {
      find: database.prepare(`
        SELECT id, record_type, bl_classification, original_title, original_language, synopsis,
          release_start, release_end, episode_count, airing_status, poster_url, image_attribution,
          image_source_url, image_license, verification_status, verified_at, last_updated,
          data_provider, fictional_disclosure, artwork_theme
        FROM dramas
        WHERE id = ?
      `),
      insert: database.prepare(`
        INSERT INTO dramas (
          id, record_type, bl_classification, original_title, original_language, synopsis,
          release_start, release_end, episode_count, airing_status, poster_url, image_attribution,
          image_source_url, image_license, verification_status, verified_at, last_updated,
          data_provider, fictional_disclosure, artwork_theme
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
    },
    alternateTitle: {
      find: database.prepare(
        "SELECT id, title, language FROM alternate_titles WHERE drama_id = ? AND position = ?"
      ),
      insert: database.prepare(
        "INSERT INTO alternate_titles (drama_id, title, language, position) VALUES (?, ?, ?, ?)"
      )
    },
    dramaCast: {
      find: database.prepare(`
        SELECT name, role, role_present, character, character_present
        FROM drama_cast
        WHERE drama_id = ? AND position = ?
      `),
      all: database.prepare(`
        SELECT position
        FROM drama_cast
        WHERE drama_id = ?
        ORDER BY position ASC
      `),
      insert: database.prepare(`
        INSERT INTO drama_cast (
          drama_id, position, name, role, role_present, character, character_present
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
    },
    dramaCountry: {
      find: database.prepare(
        "SELECT drama_id, country_code FROM drama_countries WHERE drama_id = ? AND country_code = ?"
      ),
      insert: database.prepare(
        "INSERT INTO drama_countries (drama_id, country_code) VALUES (?, ?)"
      )
    },
    dramaGenre: {
      find: database.prepare(
        "SELECT drama_id, genre_id FROM drama_genres WHERE drama_id = ? AND genre_id = ?"
      ),
      insert: database.prepare(
        "INSERT INTO drama_genres (drama_id, genre_id) VALUES (?, ?)"
      )
    },
    source: {
      find: database.prepare(
        "SELECT id, label, url FROM drama_sources WHERE drama_id = ? AND label = ? AND url = ?"
      ),
      insert: database.prepare(
        "INSERT INTO drama_sources (drama_id, label, url) VALUES (?, ?, ?)"
      )
    },
    company: {
      find: database.prepare(
        "SELECT id, name, country_code FROM production_companies WHERE name = ? AND country_code IS ?"
      ),
      insert: database.prepare(
        "INSERT INTO production_companies (name, country_code) VALUES (?, ?)"
      )
    },
    dramaCompany: {
      find: database.prepare(
        "SELECT drama_id, company_id FROM drama_companies WHERE drama_id = ? AND company_id = ?"
      ),
      insert: database.prepare(
        "INSERT INTO drama_companies (drama_id, company_id) VALUES (?, ?)"
      )
    },
    viewingLink: {
      find: database.prepare(`
        SELECT id, is_official FROM official_viewing_links
        WHERE drama_id = ? AND platform = ? AND url = ?
      `),
      insert: database.prepare(`
        INSERT INTO official_viewing_links (drama_id, platform, url, is_official)
        VALUES (?, ?, ?, ?)
      `)
    },
    viewingLinkCountry: {
      find: database.prepare(`
        SELECT viewing_link_id, country_code FROM viewing_link_countries
        WHERE viewing_link_id = ? AND country_code = ?
      `),
      insert: database.prepare(
        "INSERT INTO viewing_link_countries (viewing_link_id, country_code) VALUES (?, ?)"
      )
    },
    viewingLinkLanguage: {
      find: database.prepare(`
        SELECT viewing_link_id, language_code FROM viewing_link_languages
        WHERE viewing_link_id = ? AND language_code = ?
      `),
      insert: database.prepare(
        "INSERT INTO viewing_link_languages (viewing_link_id, language_code) VALUES (?, ?)"
      )
    },
    externalId: {
      find: database.prepare(`
        SELECT id, url FROM external_ids
        WHERE drama_id = ? AND provider = ? AND external_id = ?
      `),
      insert: database.prepare(`
        INSERT INTO external_ids (drama_id, provider, external_id, url)
        VALUES (?, ?, ?, ?)
      `)
    }
  };
}

function importCatalogue(database, { dataset, countryData, genreData }) {
  if (!dataset || dataset.schemaVersion !== 3 || !Array.isArray(dataset.dramas)
    || !countryData || !Array.isArray(countryData.countries)
    || !genreData || !Array.isArray(genreData.genres)) {
    throw new Error("The importer requires schema-v3 dramas and valid country and genre arrays.");
  }

  const foreignKeysEnabled = database.prepare("PRAGMA foreign_keys").get().foreign_keys;
  if (foreignKeysEnabled !== 1) {
    throw new Error("SQLite foreign-key checks must be enabled before importing.");
  }

  const counts = createCounts();
  const statements = createStatements(database);
  let transactionStarted = false;

  try {
    database.exec("BEGIN IMMEDIATE;");
    transactionStarted = true;

    ensureRow(
      database,
      counts,
      "catalogueMetadata",
      statements.catalogueMetadata,
      [],
      [dataset.schemaVersion, dataset.status, dataset.notice],
      { schema_version: dataset.schemaVersion, status: dataset.status, notice: dataset.notice },
      "catalogue metadata"
    );

    countryData.countries.forEach((country) => {
      ensureRow(
        database, counts, "countries", statements.country,
        [country.code], [country.code, country.name],
        { code: country.code, name: country.name }, `country ${country.code}`
      );
    });

    genreData.genres.forEach((genre) => {
      ensureRow(
        database, counts, "genres", statements.genre,
        [genre.id], [genre.id, genre.name, genre.group],
        { id: genre.id, name: genre.name, genre_group: genre.group }, `genre ${genre.id}`
      );
    });

    dataset.dramas.forEach((drama) => {
      const imageCredit = drama.poster.imageCredit;
      const dramaValues = [
        drama.id,
        drama.recordType,
        drama.blClassification,
        drama.titles.original.text,
        drama.titles.original.language ?? null,
        drama.synopsis,
        drama.releaseDates.start,
        drama.releaseDates.end,
        drama.episodeCount,
        drama.airingStatus,
        drama.poster.url,
        imageCredit ? imageCredit.attribution : null,
        imageCredit ? imageCredit.sourceUrl : null,
        imageCredit ? imageCredit.license : null,
        drama.verification.status,
        drama.verification.verifiedAt,
        drama.lastUpdated,
        drama.dataProvider,
        drama.fictionalDisclosure ?? null,
        drama.artworkTheme
      ];
      const dramaColumns = [
        "id", "record_type", "bl_classification", "original_title", "original_language", "synopsis",
        "release_start", "release_end", "episode_count", "airing_status", "poster_url",
        "image_attribution", "image_source_url", "image_license", "verification_status",
        "verified_at", "last_updated", "data_provider", "fictional_disclosure", "artwork_theme"
      ];
      const expectedDrama = Object.fromEntries(dramaColumns.map((column, index) => [column, dramaValues[index]]));

      ensureRow(
        database, counts, "dramas", statements.drama,
        [drama.id], dramaValues, expectedDrama, `drama ${drama.id}`
      );

      drama.titles.alternate.forEach((title, position) => {
        ensureRow(
          database, counts, "alternateTitles", statements.alternateTitle,
          [drama.id, position],
          [drama.id, title.text, title.language ?? null, position],
          { title: title.text, language: title.language ?? null },
          `alternate title ${position + 1} for ${drama.id}`
        );
      });

      const existingCast = statements.dramaCast.all.all(drama.id);
      if (existingCast.some((member) => member.position >= drama.cast.length)) {
        throw new Error(
          `Unexpected stale cast rows for drama "${drama.id}". Refusing to retain stale data.`
        );
      }

      drama.cast.forEach((member, position) => {
        const rolePresent = Object.prototype.hasOwnProperty.call(member, "role");
        const characterPresent = Object.prototype.hasOwnProperty.call(member, "character");
        const role = rolePresent ? member.role : null;
        const character = characterPresent ? member.character : null;
        const rolePresentValue = rolePresent ? 1 : 0;
        const characterPresentValue = characterPresent ? 1 : 0;
        ensureRow(
          database, counts, "dramaCast", statements.dramaCast,
          [drama.id, position],
          [
            drama.id, position, member.name, role, rolePresentValue,
            character, characterPresentValue
          ],
          {
            name: member.name,
            role,
            role_present: rolePresentValue,
            character,
            character_present: characterPresentValue
          },
          `cast member ${position} for ${drama.id}`
        );
      });

      drama.countryCodes.forEach((countryCode) => {
        ensureRow(
          database, counts, "dramaCountries", statements.dramaCountry,
          [drama.id, countryCode], [drama.id, countryCode],
          { drama_id: drama.id, country_code: countryCode },
          `country relationship ${drama.id}/${countryCode}`
        );
      });

      drama.genres.forEach((genreId) => {
        ensureRow(
          database, counts, "dramaGenres", statements.dramaGenre,
          [drama.id, genreId], [drama.id, genreId],
          { drama_id: drama.id, genre_id: genreId },
          `genre relationship ${drama.id}/${genreId}`
        );
      });

      drama.verification.sources.forEach((source) => {
        ensureRow(
          database, counts, "dramaSources", statements.source,
          [drama.id, source.label, source.url], [drama.id, source.label, source.url],
          { label: source.label, url: source.url }, `source for ${drama.id}`
        );
      });

      drama.productionCompanies.forEach((company) => {
        const countryCode = company.countryCode ?? null;
        const companyRow = ensureRow(
          database, counts, "productionCompanies", statements.company,
          [company.name, countryCode], [company.name, countryCode],
          { name: company.name, country_code: countryCode }, `production company ${company.name}`
        );

        ensureRow(
          database, counts, "dramaCompanies", statements.dramaCompany,
          [drama.id, companyRow.id], [drama.id, companyRow.id],
          { drama_id: drama.id, company_id: companyRow.id },
          `company relationship ${drama.id}/${company.name}`
        );
      });

      drama.officialViewingLinks.forEach((link) => {
        const viewingLink = ensureRow(
          database, counts, "viewingLinks", statements.viewingLink,
          [drama.id, link.platform, link.url],
          [drama.id, link.platform, link.url, link.isOfficial ? 1 : 0],
          { is_official: link.isOfficial ? 1 : 0 },
          `official viewing link for ${drama.id}`
        );

        (link.availableInCountries || []).forEach((countryCode) => {
          ensureRow(
            database, counts, "viewingLinkCountries", statements.viewingLinkCountry,
            [viewingLink.id, countryCode], [viewingLink.id, countryCode],
            { viewing_link_id: viewingLink.id, country_code: countryCode },
            `viewing-link country ${link.platform}/${countryCode}`
          );
        });

        (link.languageCodes || []).forEach((languageCode) => {
          ensureRow(
            database, counts, "viewingLinkLanguages", statements.viewingLinkLanguage,
            [viewingLink.id, languageCode], [viewingLink.id, languageCode],
            { viewing_link_id: viewingLink.id, language_code: languageCode },
            `viewing-link language ${link.platform}/${languageCode}`
          );
        });
      });

      drama.externalIds.forEach((externalId) => {
        ensureRow(
          database, counts, "externalIds", statements.externalId,
          [drama.id, externalId.provider, externalId.id],
          [drama.id, externalId.provider, externalId.id, externalId.url ?? null],
          { url: externalId.url ?? null },
          `external ID ${drama.id}/${externalId.provider}/${externalId.id}`
        );
      });
    });

    database.exec("COMMIT;");
    transactionStarted = false;
    return counts;
  } catch (error) {
    if (transactionStarted) {
      try {
        database.exec("ROLLBACK;");
      } catch (rollbackError) {
        throw new Error(
          `Import failed: ${error.message}. Rollback also failed: ${rollbackError.message}`
        );
      }
    }
    throw error;
  }
}

function printSummary(counts) {
  console.log("JSON import completed transactionally.");
  const labels = [
    ["catalogueMetadata", "Catalogue metadata"],
    ["dramas", "Dramas"],
    ["countries", "Countries"],
    ["genres", "Genres"],
    ["dramaCountries", "Drama-country relationships"],
    ["dramaGenres", "Drama-genre relationships"],
    ["alternateTitles", "Alternate titles"],
    ["dramaCast", "Cast members"],
    ["dramaSources", "Drama sources"],
    ["productionCompanies", "Production companies"],
    ["dramaCompanies", "Drama-company relationships"],
    ["viewingLinks", "Official viewing links"],
    ["viewingLinkCountries", "Viewing-link country relationships"],
    ["viewingLinkLanguages", "Viewing-link language relationships"],
    ["externalIds", "External IDs"]
  ];
  labels.forEach(([key, label]) => {
    const result = counts[key];
    console.log(`  ${label}: ${result.inserted} inserted, ${result.unchanged} unchanged`);
  });
}

function runImport() {
  execFileSync(
    process.execPath,
    [path.join(projectRoot, "scripts", "validate-data.js")],
    { cwd: projectRoot, stdio: "inherit" }
  );
  const sourceData = readSourceData();
  const { applyMigrations } = require("./migrate");
  const { database, closeDatabase } = require("./connection");

  try {
    applyMigrations(database);
    printSummary(importCatalogue(database, sourceData));
  } finally {
    closeDatabase();
  }
}

if (require.main === module) {
  try {
    runImport();
  } catch (error) {
    console.error(`JSON import failed: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { importCatalogue, printSummary, readSourceData };
