const { createApp } = require("./app");
const { applyMigrations } = require("./db/migrate");
const { database, databasePath, closeDatabase } = require("./db/connection");

applyMigrations(database);

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const app = createApp(database);
const server = app.listen(port, () => {
  console.log(`STRAWBERRY is available at http://localhost:${port}`);
  console.log(`SQLite database: ${databasePath}`);
});

server.on("error", (error) => {
  console.error("Could not start the STRAWBERRY server:", error);
  closeDatabase();
  process.exitCode = 1;
});

function shutdown() {
  server.close((error) => {
    if (error) {
      console.error("Error while stopping the server:", error);
      process.exitCode = 1;
    }
    closeDatabase();
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
