-- What did not match, and what the checker wrote about it. The two are apart
-- because the text is deleted with the photos and the reasons stay with the
-- result. reasons: "name,birthdate", or "nodoc" for someone who came without a
-- document. remark: {"birthdate":"…","note":"…"} as JSON.
ALTER TABLE checks ADD COLUMN reasons TEXT NOT NULL DEFAULT '';
ALTER TABLE checks ADD COLUMN remark TEXT NOT NULL DEFAULT '';
