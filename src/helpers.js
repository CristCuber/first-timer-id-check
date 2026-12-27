// Managers can let other people check documents at one competition.
import { addWithCode } from "./codes.js";
import { HttpError, json } from "./http.js";
import { requireManager } from "./staff.js";
import { competition, relay, user } from "./wca.js";

/** @param {Request} request @param {Env} env @param {string} id */
export async function search(request, env, id) {
  const session = await requireManager(request, env, id);
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 3) throw new HttpError(400, "too_short");
  return relay(env, `/api/v0/search/users?q=${encodeURIComponent(q)}`, session.token);
}

/** @param {Request} request @param {Env} env @param {string} id */
export async function add(request, env, id) {
  const session = await requireManager(request, env, id);
  /** @type {Unchecked<HelperRequest>} */
  const { userId, name } = await request.json().catch(() => ({}));
  if (name !== undefined) return addWithCode(request, env, id, session, name);
  if (typeof userId !== "number" || !Number.isInteger(userId) || userId < 1) throw new HttpError(400, "bad_user");
  await competition(env, id); // makes sure that we know its last day
  const person = await user(env, userId);
  await env.DB.prepare(
    "INSERT INTO helpers (competition_id, user_id, name, wca_id, added_by_name, added_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
  ).bind(id, person.id, person.name, person.wca_id ?? null, session.name, Date.now()).run();
  return json({ ok: true }, 201);
}

/** @param {Request} request @param {Env} env @param {string} id @param {string} userId */
export async function remove(request, env, id, userId) {
  await requireManager(request, env, id);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM helpers WHERE competition_id = ? AND user_id = ?").bind(id, Number(userId)),
    env.DB.prepare("DELETE FROM birthdates WHERE competition_id = ?1 AND NOT EXISTS (SELECT 1 FROM helpers WHERE competition_id = ?1)").bind(id),
  ]);
  return json({ ok: true });
}

// A manager's browser sends these: it has read them from WCA anyway, and
// reading that large answer here could go over the free plan's CPU time.
/** @param {Request} request @param {Env} env @param {string} id */
export async function saveBirthdates(request, env, id) {
  await requireManager(request, env, id);
  /** @type {unknown} */
  const list = await request.json().catch(() => null);
  const ok = Array.isArray(list) && list.length <= 2000 &&
    list.every((x) => Array.isArray(x) && Number.isInteger(x[0]) && /^\d{4}-\d\d-\d\d$/.test(x[1]));
  if (!ok) throw new HttpError(400, "bad_birthdates");
  await env.DB.batch([
    env.DB.prepare("DELETE FROM birthdates WHERE competition_id = ?").bind(id),
    env.DB.prepare(
      `INSERT OR REPLACE INTO birthdates (competition_id, wca_user_id, birthdate)
       SELECT ?1, json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?2)
       WHERE EXISTS (SELECT 1 FROM helpers WHERE competition_id = ?1)`,
    ).bind(id, JSON.stringify(list)),
  ]);
  return json({ ok: true });
}
