-- Helpers without a WCA account sign in with a code that works once. They have
-- a random negative user_id, and a new one whenever they get a new code, which
-- signs the old device out. Only a hash of the code is kept, until it is used.
ALTER TABLE helpers ADD COLUMN code_hash TEXT;
ALTER TABLE helpers ADD COLUMN code_expires_at INTEGER;
ALTER TABLE helpers ADD COLUMN signed_in_at INTEGER;
CREATE UNIQUE INDEX helpers_by_code ON helpers (code_hash);
