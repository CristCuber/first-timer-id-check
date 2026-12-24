-- People who may check documents at one competition without managing it.
CREATE TABLE helpers (
  competition_id TEXT NOT NULL REFERENCES competitions(id),
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  wca_id TEXT,
  added_by_name TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (competition_id, user_id)
);
CREATE INDEX helpers_by_user ON helpers (user_id);

-- WCA shows birth dates to managers only, so helpers need this copy. It exists
-- only while a competition has helpers.
CREATE TABLE birthdates (
  competition_id TEXT NOT NULL REFERENCES competitions(id),
  wca_user_id INTEGER NOT NULL,
  birthdate TEXT NOT NULL,
  PRIMARY KEY (competition_id, wca_user_id)
);

-- Whole rows are deleted now, not only the photo.
ALTER TABLE submissions DROP COLUMN photo_deleted_at;
