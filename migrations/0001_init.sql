CREATE TABLE competitions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  end_date TEXT NOT NULL,
  refreshed_at INTEGER NOT NULL
);

CREATE TABLE submissions (
  id TEXT PRIMARY KEY,
  competition_id TEXT NOT NULL REFERENCES competitions(id),
  wca_user_id INTEGER,            -- NULL when the person did not find their name
  wca_name TEXT NOT NULL,
  doc_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  photo_key TEXT NOT NULL,
  photo_deleted_at INTEGER,
  submitted_at INTEGER NOT NULL
);
CREATE INDEX submissions_by_competition ON submissions (competition_id, submitted_at);

CREATE TABLE checks (
  competition_id TEXT NOT NULL,
  person_key TEXT NOT NULL,       -- u<WCA user id>, or s<submission id>
  status TEXT NOT NULL CHECK (status IN ('ok', 'bad')),
  checked_at INTEGER NOT NULL,
  checked_by_id INTEGER NOT NULL,
  checked_by_name TEXT NOT NULL,
  PRIMARY KEY (competition_id, person_key)
);

-- Competitions that WCA said a signed-in person manages.
CREATE TABLE staff_access (
  user_id INTEGER NOT NULL,
  competition_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, competition_id)
);
