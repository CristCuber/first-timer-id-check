import { KEEP_DAYS, addDays, today } from "./dates.js";

// Deletes what people sent, the birth dates and the helpers of every
// competition whose time is up. What stays is which WCA user was checked, by
// whom and when.
export async function deleteOldData(env, now = Date.now()) {
  const { results } = await env.DB.prepare(
    `SELECT id FROM competitions c WHERE end_date <= ? AND (
       EXISTS (SELECT 1 FROM submissions WHERE competition_id = c.id)
       OR EXISTS (SELECT 1 FROM helpers WHERE competition_id = c.id)
       OR EXISTS (SELECT 1 FROM birthdates WHERE competition_id = c.id))`,
  ).bind(addDays(today(now), -KEEP_DAYS)).all();

  for (const { id } of results) {
    const photos = (await env.DB.prepare("SELECT photo_key FROM submissions WHERE competition_id = ?").bind(id).all()).results;
    // Photos first: if this fails, the rows still say which ones are left.
    for (let i = 0; i < photos.length; i += 1000) await env.PHOTOS.delete(photos.slice(i, i + 1000).map((p) => p.photo_key));
    await env.DB.batch([
      env.DB.prepare("DELETE FROM submissions WHERE competition_id = ?").bind(id),
      env.DB.prepare("DELETE FROM checks WHERE competition_id = ? AND person_key LIKE 's%'").bind(id),
      env.DB.prepare("DELETE FROM birthdates WHERE competition_id = ?").bind(id),
      env.DB.prepare("DELETE FROM helpers WHERE competition_id = ?").bind(id),
    ]);
  }
  return results.map((c) => c.id);
}
