CREATE TABLE drama_cast (
  drama_id TEXT NOT NULL REFERENCES dramas(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  role TEXT,
  role_present INTEGER NOT NULL CHECK (role_present IN (0, 1)),
  character TEXT,
  character_present INTEGER NOT NULL CHECK (character_present IN (0, 1)),
  PRIMARY KEY (drama_id, position),
  CHECK (role_present = 1 OR role IS NULL),
  CHECK (character_present = 1 OR character IS NULL),
  CHECK (role IS NULL OR typeof(role) = 'text'),
  CHECK (character IS NULL OR typeof(character) = 'text')
);
