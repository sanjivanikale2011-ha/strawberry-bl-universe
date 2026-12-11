const express = require("express");

function createReferenceDataRouter(database) {
  const router = express.Router();
  const countriesQuery = database.prepare(`
    SELECT code, name
    FROM countries
    ORDER BY code ASC
  `);
  const genresQuery = database.prepare(`
    SELECT id, name, genre_group
    FROM genres
    ORDER BY id ASC
  `);

  router.get("/countries", (_request, response) => {
    const countries = countriesQuery.all();
    response.json({
      countries: countries.map((country) => ({
        code: country.code,
        name: country.name
      })),
      totalRecords: countries.length
    });
  });

  router.get("/genres", (_request, response) => {
    const genres = genresQuery.all();
    response.json({
      genres: genres.map((genre) => ({
        id: genre.id,
        name: genre.name,
        group: genre.genre_group
      })),
      totalRecords: genres.length
    });
  });

  return router;
}

module.exports = { createReferenceDataRouter };
