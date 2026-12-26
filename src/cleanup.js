import { KEEP_CHECK_DAYS, KEEP_DAYS, addDays, today } from "./dates.js";

// Photos by competition, from the bucket itself: one whose row was never
// written must go too.
async function photosOf(env, ids) {
  const found = new Map(ids.map((id) => [id, []]));
  let cursor;
  do {
    const page = await env.PHOTOS.list({ cursor });
    for (const { key } of page.objects) found.get(key.split("/")[0])?.push(key);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return found;
}

// Deletes what people sent, the birth dates, the helpers and the text of the
// remarks of every competition whose time is up. Which WCA user was checked,
// the result with its reasons, by whom and when stays longer.
export async function deleteOldData(env, now = Date.now()) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM checks WHERE competition_id IN (SELECT id FROM competitions WHERE end_date <= ?)").bind(addDays(today(now), -KEEP_CHECK_DAYS)),
    env.DB.prepare("DELETE FROM staff_access WHERE expires_at < ?").bind(now),
  ]);

  const { results: due } = await env.DB.prepare(
    `SELECT id, EXISTS (SELECT 1 FROM submissions WHERE competition_id = c.id)
       OR EXISTS (SELECT 1 FROM helpers WHERE competition_id = c.id)
       OR EXISTS (SELECT 1 FROM birthdates WHERE competition_id = c.id)
       OR EXISTS (SELECT 1 FROM checks WHERE competition_id = c.id AND remark <> '') AS has_rows
     FROM competitions c WHERE end_date <= ?`,
  ).bind(addDays(today(now), -KEEP_DAYS)).all();
  const photos = await photosOf(env, due.map((c) => c.id));

  const deleted = [], failed = [];
  for (const { id, has_rows } of due) {
    const keys = photos.get(id);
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
