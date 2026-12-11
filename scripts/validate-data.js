const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const dataDirectory = path.join(projectRoot, "data");
const expectedDemoIds = [
  "demo-moonlit-delivery",
  "demo-space-between-us",
  "demo-accidentally-yours",
  "demo-little-more-summer"
];
const allowedBlClassifications = new Set(["bl", "bromance", "bl-adjacent", "not-bl", "unknown"]);
const allowedAiringStatuses = new Set(["airing", "upcoming", "completed", "unknown"]);
const allowedArtworkThemes = new Set(["rose", "lavender", "peach", "sky"]);
const allowedGenreGroups = new Set(["genre", "trope", "setting", "tone"]);

function fail(message) {
  throw new Error(message);
}

function ensure(condition, message) {
  if (!condition) fail(message);
}

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    fail(`Could not read valid JSON from ${path.relative(projectRoot, filePath)}: ${error.message}`);
  }
}

function isNonEmptyText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsedDate = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value;
}

function isOptionalIsoDate(value) {
  return value === null || isIsoDate(value);
}

function isHttpsUrl(value) {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).protocol === "https:";
  } catch (error) {
    return false;
  }
}

function validateCountries(payload) {
  ensure(payload && payload.schemaVersion === 1, "data/countries.json must use schemaVersion 1.");
  ensure(payload.codeSystem === "ISO 3166-1 alpha-2", "data/countries.json must declare ISO 3166-1 alpha-2 codes.");
  ensure(Array.isArray(payload.countries), "data/countries.json must contain a countries array.");

  const countries = new Map();
  payload.countries.forEach((country, index) => {
    ensure(country && /^[A-Z]{2}$/.test(country.code) && isNonEmptyText(country.name),
      `Country entry ${index + 1} needs a two-letter code and a display name.`);
    ensure(!countries.has(country.code), `Country code ${country.code} is duplicated.`);
    countries.set(country.code, country.name);
  });
  ensure(countries.size >= 249, `Country reference is incomplete: expected at least 249 entries, found ${countries.size}.`);
  return countries;
}

function validateGenres(payload) {
  ensure(payload && payload.schemaVersion === 1, "data/genres.json must use schemaVersion 1.");
  ensure(Array.isArray(payload.genres), "data/genres.json must contain a genres array.");

  const genres = new Map();
  payload.genres.forEach((genre, index) => {
    ensure(genre && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(genre.id)
      && isNonEmptyText(genre.name) && allowedGenreGroups.has(genre.group),
    `Genre entry ${index + 1} has an invalid ID, name, or group.`);
    ensure(!genres.has(genre.id), `Genre ID ${genre.id} is duplicated.`);
    genres.set(genre.id, genre.name);
  });
  return genres;
}

function validateSources(sources, label) {
  ensure(Array.isArray(sources), `${label} must be an array.`);
  sources.forEach((source, index) => {
    ensure(source && isNonEmptyText(source.label) && isHttpsUrl(source.url),
      `${label}[${index}] needs a label and an HTTPS URL.`);
  });
}

function validateTitles(titles, label) {
  ensure(titles && titles.original && isNonEmptyText(titles.original.text),
    `${label}.titles.original.text is required.`);
  const titlesToCheck = [titles.original].concat(titles.alternate || []);
  ensure(Array.isArray(titles.alternate), `${label}.titles.alternate must be an array.`);
  titlesToCheck.forEach((title, index) => {
    ensure(title && isNonEmptyText(title.text)
      && (title.language === undefined || title.language === null || isNonEmptyText(title.language)),
    `${label} title ${index + 1} is invalid.`);
  });
}

function validateDrama(drama, index, countries, genres) {
  const label = `Drama record ${index + 1}`;
  ensure(drama && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(drama.id), `${label} needs a valid ID.`);
  ensure(["fictional-demo", "real"].includes(drama.recordType), `${label} has an invalid recordType.`);
  ensure(allowedBlClassifications.has(drama.blClassification), `${label} has an invalid BL classification.`);
  ensure(isNonEmptyText(drama.synopsis), `${label} needs a synopsis.`);
  ensure(isNonEmptyText(drama.dataProvider), `${label} needs a dataProvider.`);
  ensure(isOptionalIsoDate(drama.lastUpdated), `${label}.lastUpdated must be an ISO date or null.`);
  ensure(allowedArtworkThemes.has(drama.artworkTheme), `${label} has an unsupported artworkTheme.`);
  validateTitles(drama.titles, label);

  ensure(Array.isArray(drama.countryCodes) && drama.countryCodes.length > 0,
    `${label}.countryCodes must contain at least one production country.`);
  ensure(new Set(drama.countryCodes).size === drama.countryCodes.length,
    `${label}.countryCodes cannot contain duplicates.`);
  drama.countryCodes.forEach((code) => ensure(countries.has(code), `${label} references unknown country code ${code}.`));

  ensure(Array.isArray(drama.genres) && drama.genres.length > 0, `${label}.genres must contain at least one genre.`);
  ensure(new Set(drama.genres).size === drama.genres.length, `${label}.genres cannot contain duplicates.`);
  drama.genres.forEach((genreId) => ensure(genres.has(genreId), `${label} references unknown genre ${genreId}.`));

  ensure(Array.isArray(drama.cast), `${label}.cast must be an array.`);
  drama.cast.forEach((person, personIndex) => {
    ensure(person && isNonEmptyText(person.name), `${label}.cast[${personIndex}] needs a name.`);
    ensure(person.role === undefined || person.role === null || typeof person.role === "string",
      `${label}.cast[${personIndex}].role must be text or null.`);
    ensure(person.character === undefined || person.character === null || typeof person.character === "string",
      `${label}.cast[${personIndex}].character must be text or null.`);
  });

  ensure(Array.isArray(drama.productionCompanies), `${label}.productionCompanies must be an array.`);
  drama.productionCompanies.forEach((company, companyIndex) => {
    ensure(company && isNonEmptyText(company.name), `${label}.productionCompanies[${companyIndex}] needs a name.`);
    ensure(company.countryCode === undefined || company.countryCode === null || countries.has(company.countryCode),
      `${label}.productionCompanies[${companyIndex}] has an unknown country code.`);
  });

  ensure(drama.releaseDates && isOptionalIsoDate(drama.releaseDates.start)
    && isOptionalIsoDate(drama.releaseDates.end), `${label}.releaseDates must contain valid ISO dates or null.`);
  ensure(!drama.releaseDates.start || !drama.releaseDates.end || drama.releaseDates.start <= drama.releaseDates.end,
    `${label} release date range ends before it starts.`);
  ensure(drama.episodeCount === null || (Number.isInteger(drama.episodeCount) && drama.episodeCount > 0),
    `${label}.episodeCount must be a positive integer or null.`);
  ensure(allowedAiringStatuses.has(drama.airingStatus), `${label} has an invalid airingStatus.`);

  ensure(Array.isArray(drama.officialViewingLinks), `${label}.officialViewingLinks must be an array.`);
  drama.officialViewingLinks.forEach((link, linkIndex) => {
    ensure(link && isNonEmptyText(link.platform) && isHttpsUrl(link.url) && link.isOfficial === true,
      `${label}.officialViewingLinks[${linkIndex}] must be an official HTTPS link.`);
    ensure(link.availableInCountries === undefined
      || (Array.isArray(link.availableInCountries) && link.availableInCountries.every((code) => countries.has(code))),
    `${label}.officialViewingLinks[${linkIndex}] has invalid country availability.`);
    ensure(link.languageCodes === undefined
      || (Array.isArray(link.languageCodes) && link.languageCodes.every(isNonEmptyText)),
    `${label}.officialViewingLinks[${linkIndex}] has invalid language availability.`);
  });

  ensure(drama.poster && (drama.poster.url === null || isHttpsUrl(drama.poster.url)),
    `${label}.poster.url must be an HTTPS URL or null.`);
  if (drama.poster.url === null) {
    ensure(drama.poster.imageCredit === null, `${label} must not include image credits without a poster URL.`);
  } else {
    const credit = drama.poster.imageCredit;
    ensure(credit && isNonEmptyText(credit.attribution) && isHttpsUrl(credit.sourceUrl) && isNonEmptyText(credit.license),
      `${label} poster needs attribution, an HTTPS image source, and license details.`);
  }

  ensure(Array.isArray(drama.externalIds), `${label}.externalIds must be an array.`);
  drama.externalIds.forEach((externalId, externalIdIndex) => {
    ensure(externalId && isNonEmptyText(externalId.provider) && isNonEmptyText(externalId.id)
      && (externalId.url === undefined || externalId.url === null || isHttpsUrl(externalId.url)),
    `${label}.externalIds[${externalIdIndex}] is invalid.`);
  });

  const verification = drama.verification;
  ensure(verification && ["pending", "verified", "rejected", "not-applicable"].includes(verification.status),
    `${label} has an invalid verification status.`);
  validateSources(verification.sources, `${label}.verification.sources`);
  ensure(isOptionalIsoDate(verification.verifiedAt), `${label}.verification.verifiedAt must be an ISO date or null.`);

  if (drama.recordType === "fictional-demo") {
    ensure(isNonEmptyText(drama.fictionalDisclosure), `${label} must clearly disclose that it is fictional.`);
    ensure(verification.status === "not-applicable" && verification.verifiedAt === null
      && verification.sources.length === 0, `${label} must not be presented as verified real-world information.`);
  } else {
    ensure(["pending", "verified", "rejected"].includes(verification.status),
      `${label} real records must use pending, verified, or rejected verification.`);
    if (verification.status === "pending") {
      ensure(verification.verifiedAt === null, `${label} pending records cannot have a verification date.`);
    } else {
      ensure(isIsoDate(verification.verifiedAt) && verification.sources.length > 0,
        `${label} verified/rejected records need a verification date and at least one source.`);
    }
  }
}

function validateDataset(payload, countries, genres) {
  ensure(payload && payload.schemaVersion === 3, "data/dramas.json must use schemaVersion 3.");
  ensure(isNonEmptyText(payload.notice), "data/dramas.json needs a dataset notice.");
  ensure(Array.isArray(payload.dramas) && payload.dramas.length > 0, "data/dramas.json needs a dramas array.");

  const ids = new Set();
  payload.dramas.forEach((drama, index) => {
    validateDrama(drama, index, countries, genres);
    ensure(!ids.has(drama.id), `Drama ID ${drama.id} is duplicated.`);
    ids.add(drama.id);
  });

  expectedDemoIds.forEach((id) => {
    const demo = payload.dramas.find((drama) => drama.id === id);
    ensure(demo && demo.recordType === "fictional-demo", `The fictional demo record "${id}" must be preserved.`);
  });

  const demoCount = payload.dramas.filter((drama) => drama.recordType === "fictional-demo").length;
  const realCount = payload.dramas.length - demoCount;
  const expectedStatus = realCount === 0 ? "demo-only" : demoCount === 0 ? "real-only" : "mixed";
  ensure(payload.status === expectedStatus, `Dataset status must be "${expectedStatus}".`);
  return { demoCount, realCount };
}

function main() {
  const schema = readJson(path.join(dataDirectory, "dramas.schema.json"));
  ensure(schema.$schema === "https://json-schema.org/draft/2020-12/schema"
    && schema.$defs && schema.$defs.drama
    && schema.properties && schema.properties.schemaVersion
    && schema.properties.schemaVersion.const === 3,
  "data/dramas.schema.json is missing its schema version or drama definition.");

  const countries = validateCountries(readJson(path.join(dataDirectory, "countries.json")));
  const genres = validateGenres(readJson(path.join(dataDirectory, "genres.json")));
  const counts = validateDataset(readJson(path.join(dataDirectory, "dramas.json")), countries, genres);
  console.log(`Data validation passed: ${counts.demoCount} fictional demos, ${counts.realCount} real records, ${countries.size} country codes, ${genres.size} genres.`);
}

try {
  main();
} catch (error) {
  console.error(`Data validation failed: ${error.message}`);
  process.exitCode = 1;
}
