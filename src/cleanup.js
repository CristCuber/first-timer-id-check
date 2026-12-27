import { KEEP_CHECK_DAYS, KEEP_DAYS, addDays, today } from "./dates.js";

// Photos by competition, from the bucket itself: one whose row was never
// written must go too.
/** @param {Env} env @param {string[]} ids */
async function photosOf(env, ids) {
  /** @type {Map<string, string[]>} */
  const found = new Map(ids.map((id) => [id, []]));
  /** @type {string | undefined} */
  let cursor;
  do {
    /** @type {R2Objects} */
    const page = await env.PHOTOS.list({ cursor });
    for (const { key } of page.objects) found.get(key.split("/")[0])?.push(key);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return found;
}

// Deletes what delegates asked for, once the day to take it back is over. The
// photos go first here too. A result from after they asked is a new one.
/** @param {Env} env @param {Time} now @param {string[]} failed */
async function deleteAsked(env, now, failed) {
  /** @type {D1Result<{ id: string, comp: string, person: PersonKey, with_check: number, asked: Time }>} */
  const { results: due } = await env.DB.prepare(
    "SELECT id, competition_id AS comp, person_key AS person, with_check, asked_at AS asked FROM deletions WHERE person_key IS NOT NULL AND delete_at <= ?",
  ).bind(now).all();
  for (const { id, comp, person, with_check, asked } of due) {
    try {
      /** @type {D1Result<{ photo_key: string }>} */
      const { results: photos } = await env.DB.prepare("SELECT photo_key FROM submissions WHERE deletion_id = ?").bind(id).all();
      if (photos.length) await env.PHOTOS.delete(photos.map((p) => p.photo_key));
      await env.DB.batch([
        env.DB.prepare("DELETE FROM submissions WHERE deletion_id = ?").bind(id),
        env.DB.prepare(`${with_check ? "DELETE FROM checks" : "UPDATE checks SET remark = ''"} WHERE competition_id = ? AND person_key = ? AND checked_at <= ?`).bind(comp, person, asked),
        env.DB.prepare("DELETE FROM birthdates WHERE competition_id = ? AND 'u' || wca_user_id = ?").bind(comp, person),
        env.DB.prepare("UPDATE deletions SET person_key = NULL WHERE id = ?").bind(id),
      ]);
    } catch (e) {
      failed.push(`one person at ${comp} (${e.message})`);
    }
  }
}

// Deletes what people sent, the birth dates, the helpers and the text of the
// remarks of every competition whose time is up. Which WCA user was checked,
// the result with its reasons, by whom and when stays longer, like the record
// of what delegates deleted.
/** @param {Env} env */
export async function deleteOldData(env, now = Date.now()) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM checks WHERE competition_id IN (SELECT id FROM competitions WHERE end_date <= ?)").bind(addDays(today(now), -KEEP_CHECK_DAYS)),
    env.DB.prepare("DELETE FROM deletions WHERE competition_id IN (SELECT id FROM competitions WHERE end_date <= ?)").bind(addDays(today(now), -KEEP_CHECK_DAYS)),
    env.DB.prepare("DELETE FROM staff_access WHERE expires_at < ?").bind(now),
  ]);
  /** @type {string[]} */
  const deleted = [];
  /** @type {string[]} */
  const failed = [];
  await deleteAsked(env, now, failed);

  /** @type {D1Result<{ id: string, has_rows: number }>} */
  const { results: due } = await env.DB.prepare(
    `SELECT id, EXISTS (SELECT 1 FROM submissions WHERE competition_id = c.id)
       OR EXISTS (SELECT 1 FROM helpers WHERE competition_id = c.id)
       OR EXISTS (SELECT 1 FROM birthdates WHERE competition_id = c.id)
       OR EXISTS (SELECT 1 FROM checks WHERE competition_id = c.id AND remark <> '') AS has_rows
     FROM competitions c WHERE end_date <= ?`,
  ).bind(addDays(today(now), -KEEP_DAYS)).all();
  const photos = await photosOf(env, due.map((c) => c.id));

  for (const { id, has_rows } of due) {
    const keys = /** @type {string[]} */ (photos.get(id));
    if (!has_rows && !keys.length) continue;
    try {
      // Photos first: if this fails, the rows stay and staff can still see them.
      for (let i = 0; i < keys.length; i += 1000) await env.PHOTOS.delete(keys.slice(i, i + 1000));
      await env.DB.batch([
        env.DB.prepare("DELETE FROM submissions WHERE competition_id = ?").bind(id),
        env.DB.prepare("DELETE FROM checks WHERE competition_id = ? AND person_key LIKE 's%'").bind(id),
        env.DB.prepare("UPDATE checks SET remark = '' WHERE competition_id = ?").bind(id),
        env.DB.prepare("DELETE FROM birthdates WHERE competition_id = ?").bind(id),
        env.DB.prepare("DELETE FROM helpers WHERE competition_id = ?").bind(id),
      ]);
      deleted.push(id);
    } catch (e) {
      failed.push(`${id} (${e.message})`); // the others still go, and this one is tried again the next night
    }
  }
  // Cloudflare shows a run that throws as failed.
  if (failed.length) throw new Error("not deleted: " + failed.join(", "));
  return deleted;
}
