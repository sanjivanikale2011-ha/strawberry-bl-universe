CREATE TABLE catalogue_metadata (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  schema_version INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('demo-only', 'real-only', 'mixed')),
  notice TEXT NOT NULL
);

CREATE TABLE countries (
  code TEXT PRIMARY KEY CHECK (code GLOB '[A-Z][A-Z]'),
  name TEXT NOT NULL
);

CREATE TABLE genres (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  genre_group TEXT NOT NULL CHECK (genre_group IN ('genre', 'trope', 'setting', 'tone'))
);

CREATE TABLE dramas (
  id TEXT PRIMARY KEY,
  record_type TEXT NOT NULL CHECK (record_type IN ('fictional-demo', 'real')),
  bl_classification TEXT NOT NULL CHECK (
    bl_classification IN ('bl', 'bromance', 'bl-adjacent', 'not-bl', 'unknown')
  ),
  original_title TEXT NOT NULL,
  original_language TEXT,
  synopsis TEXT NOT NULL,
  release_start TEXT,
  release_end TEXT,
  episode_count INTEGER CHECK (episode_count IS NULL OR episode_count > 0),
  airing_status TEXT NOT NULL CHECK (
    airing_status IN ('airing', 'upcoming', 'completed', 'unknown')
  ),
  poster_url TEXT,
  image_attribution TEXT,
  image_source_url TEXT,
  image_license TEXT,
  verification_status TEXT NOT NULL CHECK (
    verification_status IN ('pending', 'verified', 'rejected', 'not-applicable')
  ),
  verified_at TEXT,
  last_updated TEXT,
  data_provider TEXT NOT NULL,
  fictional_disclosure TEXT,
  artwork_theme TEXT NOT NULL CHECK (artwork_theme IN ('rose', 'lavender', 'peach', 'sky')),
  CHECK (release_start IS NULL OR release_end IS NULL OR release_start <= release_end),
  CHECK (
    (record_type = 'fictional-demo'
      AND verification_status = 'not-applicable'
      AND fictional_disclosure IS NOT NULL)
    OR
    (record_type = 'real'
      AND verification_status IN ('pending', 'verified', 'rejected'))
  )
);

CREATE TABLE alternate_titles (
  id INTEGER PRIMARY KEY,
  drama_id TEXT NOT NULL REFERENCES dramas(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  language TEXT,
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  UNIQUE (drama_id, position)
);

CREATE TABLE drama_countries (
  drama_id TEXT NOT NULL REFERENCES dramas(id) ON DELETE CASCADE,
  country_code TEXT NOT NULL REFERENCES countries(code),
  PRIMARY KEY (drama_id, country_code)
);

CREATE TABLE drama_genres (
  drama_id TEXT NOT NULL REFERENCES dramas(id) ON DELETE CASCADE,
  genre_id TEXT NOT NULL REFERENCES genres(id),
  PRIMARY KEY (drama_id, genre_id)
);

CREATE TABLE drama_sources (
  id INTEGER PRIMARY KEY,
  drama_id TEXT NOT NULL REFERENCES dramas(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  url TEXT NOT NULL
);

CREATE TABLE production_companies (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  country_code TEXT REFERENCES countries(code)
);

CREATE TABLE drama_companies (
  drama_id TEXT NOT NULL REFERENCES dramas(id) ON DELETE CASCADE,
  company_id INTEGER NOT NULL REFERENCES production_companies(id),
  PRIMARY KEY (drama_id, company_id)
);

CREATE TABLE official_viewing_links (
  id INTEGER PRIMARY KEY,
  drama_id TEXT NOT NULL REFERENCES dramas(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  url TEXT NOT NULL,
  is_official INTEGER NOT NULL DEFAULT 1 CHECK (is_official = 1)
);

CREATE TABLE viewing_link_countries (
  viewing_link_id INTEGER NOT NULL REFERENCES official_viewing_links(id) ON DELETE CASCADE,
  country_code TEXT NOT NULL REFERENCES countries(code),
  PRIMARY KEY (viewing_link_id, country_code)
);

CREATE TABLE viewing_link_languages (
  viewing_link_id INTEGER NOT NULL REFERENCES official_viewing_links(id) ON DELETE CASCADE,
  language_code TEXT NOT NULL,
  PRIMARY KEY (viewing_link_id, language_code)
);

CREATE TABLE external_ids (
  id INTEGER PRIMARY KEY,
  drama_id TEXT NOT NULL REFERENCES dramas(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  external_id TEXT NOT NULL,
  url TEXT,
  UNIQUE (drama_id, provider, external_id)
);

CREATE INDEX idx_drama_countries_country ON drama_countries(country_code, drama_id);
CREATE INDEX idx_drama_genres_genre ON drama_genres(genre_id, drama_id);
CREATE INDEX idx_drama_sources_drama ON drama_sources(drama_id);
CREATE INDEX idx_drama_companies_company ON drama_companies(company_id, drama_id);
CREATE INDEX idx_viewing_links_drama ON official_viewing_links(drama_id);
CREATE INDEX idx_external_ids_provider ON external_ids(provider, external_id);
