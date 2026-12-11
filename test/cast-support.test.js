const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { DatabaseSync } = require("node:sqlite");
const { createApp } = require("../server/app");
const { importCatalogue, readSourceData } = require("../server/db/import-json");
const { applyMigrations } = require("../server/db/migrate");

function createTemporaryDatabase(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "strawberry-cast-test-"));
  const database = new DatabaseSync(path.join(directory, "test.sqlite"));
  database.exec("PRAGMA foreign_keys = ON;");

  t.after(() => {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  return { database, directory };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createDrama(id, countryCode = "TH", genreId = "romance") {
  return {
    id,
    recordType: "real",
    blClassification: "bl",
    titles: {
      original: { text: id, language: "en" },
      alternate: []
    },
    synopsis: "Cast support test fixture.",
    countryCodes: [countryCode],
    genres: [genreId],
    cast: [],
    productionCompanies: [],
    releaseDates: { start: null, end: null },
    episodeCount: null,
    airingStatus: "unknown",
    officialViewingLinks: [],
    poster: { url: null, imageCredit: null },
    externalIds: [],
    verification: { status: "pending", sources: [], verifiedAt: null },
    lastUpdated: null,
    dataProvider: "Cast support test fixture",
    artworkTheme: "rose"
  };
}

function createCastDataset(cast) {
  const sourceData = clone(readSourceData());
  sourceData.dataset.status = "mixed";
  const drama = createDrama("cast-roundtrip-fixture");
  drama.cast = cast;
  sourceData.dataset.dramas.push(drama);
  return sourceData;
}

function readDramaCast(database, dramaId) {
  return database.prepare(`
    SELECT position, name, role, role_present, character, character_present
    FROM drama_cast
    WHERE drama_id = ?
    ORDER BY position ASC
  `).all(dramaId);
}

async function startTestServer(t, database) {
  const server = createApp(database).listen(0);
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

test("migrations apply once and cast constraints and cascade work", (t) => {
  const { database } = createTemporaryDatabase(t);

  applyMigrations(database);
  applyMigrations(database);

  assert.equal(
    database.prepare("SELECT COUNT(*) AS count FROM sqlite_schema WHERE type = 'table' AND name = 'drama_cast'").get().count,
    1
  );
  assert.equal(
    database.prepare("SELECT COUNT(*) AS count FROM schema_migrations WHERE version = '002'").get().count,
    1
  );

  importCatalogue(database, readSourceData());
  const insertCast = database.prepare(`
    INSERT INTO drama_cast (
      drama_id, position, name, role, role_present, character, character_present
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  assert.throws(() => insertCast.run("missing-drama", 0, "Actor", null, 0, null, 0));
  assert.throws(() => insertCast.run("demo-moonlit-delivery", -1, "Actor", null, 0, null, 0));

  insertCast.run("demo-moonlit-delivery", 0, "Actor", null, 0, null, 0);
  assert.throws(() => insertCast.run("demo-moonlit-delivery", 0, "Another actor", null, 0, null, 0));

  database.prepare("DELETE FROM dramas WHERE id = ?").run("demo-moonlit-delivery");
  assert.equal(readDramaCast(database, "demo-moonlit-delivery").length, 0);
});

test("failed migration rolls back schema changes and migration record", (t) => {
  const { database, directory } = createTemporaryDatabase(t);
  const migrationDirectory = path.join(directory, "broken-migrations");
  fs.mkdirSync(migrationDirectory);
  fs.writeFileSync(
    path.join(migrationDirectory, "001-intentional-failure.sql"),
    "CREATE TABLE partial_migration_probe (id INTEGER PRIMARY KEY); INSERT INTO missing_table VALUES (1);"
  );

  assert.throws(() => applyMigrations(database, migrationDirectory));
  assert.equal(
    database.prepare("SELECT COUNT(*) AS count FROM sqlite_schema WHERE type = 'table' AND name = 'partial_migration_probe'").get().count,
    0
  );
  assert.equal(
    database.prepare("SELECT COUNT(*) AS count FROM schema_migrations WHERE version = '001'").get().count,
    0
  );
});

test("import preserves cast order and optional-field presence, and API returns it", async (t) => {
  const { database } = createTemporaryDatabase(t);
  applyMigrations(database);

  const cast = [
    { name: "Omitted optional fields" },
    { name: "Explicit nulls", role: null, character: null },
    { name: "Empty strings", role: "", character: "" },
    { name: "String values", role: "Lead", character: "Character" }
  ];
  const sourceData = createCastDataset(cast);
const expectedCastCount = sourceData.dataset.dramas.reduce(
  (total, drama) => total + drama.cast.length,
  0
);
const firstImport = importCatalogue(database, sourceData);

  assert.equal(firstImport.dramas.inserted, sourceData.dataset.dramas.length);
  assert.equal(firstImport.dramaCast.inserted, expectedCastCount);
  assert.equal(
    sourceData.dataset.dramas.filter((drama) => drama.recordType === "fictional-demo").length,
    4
  );
  assert.deepEqual(
    readDramaCast(database, "cast-roundtrip-fixture").map((row) => row.position),
    [0, 1, 2, 3]
  );

  const secondImport = importCatalogue(database, sourceData);
  assert.equal(secondImport.dramaCast.inserted, 0);
  assert.equal(secondImport.dramaCast.unchanged, expectedCastCount);
  assert.equal(readDramaCast(database, "cast-roundtrip-fixture").length, cast.length);

  const baseUrl = await startTestServer(t, database);
  const listResponse = await fetch(`${baseUrl}/api/v1/dramas?limit=100`);
  assert.equal(listResponse.status, 200);
  const listPayload = await listResponse.json();
  const listDrama = listPayload.dramas.find((drama) => drama.id === "cast-roundtrip-fixture");
  assert.deepEqual(listDrama.cast, cast);
  const listedDemos = listPayload.dramas.filter((drama) => drama.recordType === "fictional-demo");
  assert.equal(listedDemos.length, 4);
  listedDemos.forEach((drama) => assert.deepEqual(drama.cast, []));

  const detailResponse = await fetch(`${baseUrl}/api/v1/dramas/cast-roundtrip-fixture`);
  assert.equal(detailResponse.status, 200);
  const detail = await detailResponse.json();
  assert.deepEqual(detail.cast, cast);

  for (const demoId of [
    "demo-moonlit-delivery",
    "demo-space-between-us",
    "demo-accidentally-yours",
    "demo-little-more-summer"
  ]) {
    const response = await fetch(`${baseUrl}/api/v1/dramas/${demoId}`);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).cast, []);
  }
});

test("conflicting cast rows abort and roll back the entire import", (t) => {
  const { database } = createTemporaryDatabase(t);
  applyMigrations(database);
  const sourceData = createCastDataset([{ name: "Original actor" }]);
  importCatalogue(database, sourceData);

  const conflictingData = clone(sourceData);
  const targetDrama = conflictingData.dataset.dramas.find(
    (drama) => drama.id === "cast-roundtrip-fixture"
  );
  targetDrama.cast[0].name = "Conflicting actor";
  conflictingData.countryData.countries.push({ code: "ZZ", name: "Temporary Country" });
  conflictingData.genreData.genres.push({
    id: "temporary-test-genre",
    name: "Temporary test genre",
    group: "genre"
  });
  const temporaryDrama = createDrama("temporary-rollback-drama", "ZZ", "temporary-test-genre");
  const targetIndex = conflictingData.dataset.dramas.indexOf(targetDrama);
  conflictingData.dataset.dramas.splice(targetIndex, 0, temporaryDrama);

  assert.throws(() => importCatalogue(database, conflictingData), /Refusing to overwrite/);
  assert.equal(database.prepare("SELECT 1 FROM countries WHERE code = 'ZZ'").get(), undefined);
  assert.equal(database.prepare("SELECT 1 FROM genres WHERE id = 'temporary-test-genre'").get(), undefined);
  assert.equal(database.prepare("SELECT 1 FROM dramas WHERE id = 'temporary-rollback-drama'").get(), undefined);
  assert.equal(readDramaCast(database, "cast-roundtrip-fixture")[0].name, "Original actor");
});

test("stale cast rows are rejected and roll back earlier import work", (t) => {
  const { database } = createTemporaryDatabase(t);
  applyMigrations(database);
  const sourceData = createCastDataset([{ name: "Current actor" }]);
  importCatalogue(database, sourceData);
  database.prepare(`
    INSERT INTO drama_cast (
      drama_id, position, name, role, role_present, character, character_present
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run("cast-roundtrip-fixture", 1, "Stale actor", null, 0, null, 0);

  const staleData = clone(sourceData);
  staleData.countryData.countries.push({ code: "ZZ", name: "Temporary Country" });
  staleData.genreData.genres.push({
    id: "temporary-test-genre",
    name: "Temporary test genre",
    group: "genre"
  });
  staleData.dataset.dramas.splice(
    staleData.dataset.dramas.length - 1,
    0,
    createDrama("temporary-stale-rollback-drama", "ZZ", "temporary-test-genre")
  );

  assert.throws(() => importCatalogue(database, staleData), /stale cast rows/);
  assert.equal(database.prepare("SELECT 1 FROM countries WHERE code = 'ZZ'").get(), undefined);
  assert.equal(database.prepare("SELECT 1 FROM genres WHERE id = 'temporary-test-genre'").get(), undefined);
  assert.equal(database.prepare("SELECT 1 FROM dramas WHERE id = 'temporary-stale-rollback-drama'").get(), undefined);
  assert.deepEqual(
    readDramaCast(database, "cast-roundtrip-fixture").map((row) => row.name),
    ["Current actor", "Stale actor"]
  );
});
