-- A delegate can delete what one person sent. It is hidden at once and deleted
-- by the nightly job after delete_at, so that a mistake can be taken back.
-- person_key is emptied then: what stays says who deleted how much, and when,
-- but not whose data it was.
CREATE TABLE deletions (
  id TEXT PRIMARY KEY,
  competition_id TEXT NOT NULL REFERENCES competitions(id),
  person_key TEXT,                -- NULL when it is done
  forms INTEGER NOT NULL,
  with_check INTEGER NOT NULL,    -- 1: the result of the check goes too
  asked_by_id INTEGER NOT NULL,
  asked_by_name TEXT NOT NULL,
  asked_at INTEGER NOT NULL,
  delete_at INTEGER NOT NULL
);
CREATE INDEX deletions_by_competition ON deletions (competition_id);

-- The deletion that a form waits for. Such a form is shown to nobody.
ALTER TABLE submissions ADD COLUMN deletion_id TEXT;

-- Only delegates may delete, so they are told apart from organizers.
ALTER TABLE staff_access ADD COLUMN delegate INTEGER NOT NULL DEFAULT 0;

-- The highest number of forms that the maintainer was told about.
ALTER TABLE competitions ADD COLUMN alerted INTEGER NOT NULL DEFAULT 0;
