const express = require("express");
const path = require("node:path");
const { createDramaRouter } = require("./routes/dramas");
const { createReferenceDataRouter } = require("./routes/reference-data");

const projectRoot = path.resolve(__dirname, "..");

function createApp(database) {
  const app = express();
  const healthCheck = database.prepare("SELECT 1 AS ok");
  const publicFiles = new Map([
    ["/", path.join(projectRoot, "index.html")],
    ["/index.html", path.join(projectRoot, "index.html")],
    ["/style.css", path.join(projectRoot, "style.css")],
    ["/script.js", path.join(projectRoot, "script.js")],
    ["/data/dramas.json", path.join(projectRoot, "data", "dramas.json")],
    ["/data/countries.json", path.join(projectRoot, "data", "countries.json")],
    ["/data/genres.json", path.join(projectRoot, "data", "genres.json")],
    ["/data/dramas.schema.json", path.join(projectRoot, "data", "dramas.schema.json")]
  ]);

  app.disable("x-powered-by");
  app.use((request, response, next) => {
    response.set("X-Content-Type-Options", "nosniff");
    next();
  });

  app.get("/api/v1/health", (_request, response) => {
    const result = healthCheck.get();
    if (result.ok !== 1) {
      throw new Error("SQLite health check returned an unexpected result.");
    }
    response.json({ status: "ok", database: "ok" });
  });

  app.use("/api/v1/dramas", createDramaRouter(database));
  app.use("/api/v1", createReferenceDataRouter(database));

  app.get([...publicFiles.keys()], (request, response, next) => {
    const filePath = publicFiles.get(request.path);
    if (!filePath) {
      return next();
    }
    response.sendFile(filePath, (error) => {
      if (error) {
        next(error);
      }
    });
  });

  app.use("/api", (_request, response) => {
    response.status(404).json({ error: "API endpoint not found." });
  });

  app.use((_request, response) => {
    response.status(404).type("text/plain").send("Not found.");
  });

  app.use((error, _request, response, next) => {
    console.error("Request failed:", error);
    if (response.headersSent) {
      return next(error);
    }
    response.status(500).json({ error: "Internal server error." });
  });

  return app;
}

module.exports = { createApp };
