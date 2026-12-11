const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const configuredPath = process.env.STRAWBERRY_DB_PATH;
const databasePath = configuredPath
  ? path.resolve(configuredPath)
  : path.join(__dirname, "strawberry.sqlite");

fs.mkdirSync(path.dirname(databasePath), { recursive: true });

const database = new DatabaseSync(databasePath);
database.exec("PRAGMA foreign_keys = ON;");
database.exec("PRAGMA journal_mode = WAL;");

function closeDatabase() {
  database.close();
}

module.exports = { database, databasePath, closeDatabase };
