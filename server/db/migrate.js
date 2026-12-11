const fs = require("node:fs");
const path = require("node:path");

const migrationDirectory = path.join(__dirname, "migrations");

function applyMigrations(database, directory = migrationDirectory) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
  `);

  const migrationFiles = fs.readdirSync(directory)
    .filter((fileName) => /^\d{3}-[a-z0-9-]+\.sql$/.test(fileName))
    .sort();
  const findMigration = database.prepare(
    "SELECT version FROM schema_migrations WHERE version = ?"
  );
  const recordMigration = database.prepare(
    "INSERT INTO schema_migrations (version) VALUES (?)"
  );

  migrationFiles.forEach((fileName) => {
    const version = fileName.slice(0, 3);
    if (findMigration.get(version)) {
      return;
    }

    const migrationPath = path.join(directory, fileName);
    const migrationSql = fs.readFileSync(migrationPath, "utf8");
    database.exec("BEGIN IMMEDIATE;");
    try {
      database.exec(migrationSql);
      recordMigration.run(version);
      database.exec("COMMIT;");
      console.log(`Applied database migration ${fileName}.`);
    } catch (error) {
      database.exec("ROLLBACK;");
      throw new Error(`Could not apply database migration ${fileName}: ${error.message}`);
    }
  });
}

module.exports = { applyMigrations };
