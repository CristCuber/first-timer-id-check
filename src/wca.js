import { COUNTRY } from "../public/config.js";
import { addDays, today } from "./dates.js";
import { HttpError } from "./http.js";

const HOUR = 3600e3;
/** @param {Env} env @param {string} path @param {RequestInit} [init] */
const get = (env, path, init) =>
  fetch(env.WCA_ORIGIN + path, { ...init, headers: { Accept: "application/json", "User-Agent": "first-timer-form", ...init?.headers } });

// WCA's answers can be half a megabyte. They are passed on unread, because
// parsing them could use up the 10 ms of CPU time that the free plan allows.
/** @param {Env} env @param {string} path @param {string} [token] */
export async function relay(env, path, token) {
  const res = await get(env, path, token ? { headers: { Authorization: `Bearer ${token}` } } : { cf: { cacheTtl: 300, cacheEverything: true } });
  if (token && res.status === 401) throw new HttpError(401, "signed_out");
  if (res.status === 404) throw new HttpError(404, "no_competition");
  if (!res.ok) throw new HttpError(502, "wca_down");
  return new Response(res.body, {
    headers: { "Content-Type": "application/json", "Cache-Control": token ? "no-store" : "public, max-age=60" },
  });
}

/** @param {Env} env */
export const listPath = (env) =>
  `/api/v0/competitions?country_iso2=${COUNTRY}&ongoing_and_future=${today()}&include_cancelled=false&sort=start_date&per_page=50`;

// WCA has one address for both: with a manager's token it answers with birth
// dates and emails, without one with the public WCIF. relay() keeps public
// answers in Cloudflare's cache by address, so the two must never be the same
// here. WCA ignores "?public".
/** @param {string} id */
export const privateWcif = (id) => `/api/v0/competitions/${id}/wcif/version/2`;
/** @param {string} id */
export const publicWcif = (id) => `${privateWcif(id)}?public`;

// The competition's name and last day, from our copy when it is fresh. Only
// this country's are accepted: if photos could be sent to every competition in
// the world, anyone could fill the free 10 GB of storage.
/** @param {Env} env @param {string} id @returns {Promise<CompetitionRow>} */
export async function competition(env, id) {
  /** @type {CompetitionRow | null} */
  const saved = await env.DB.prepare("SELECT * FROM competitions WHERE id = ?").bind(id).first();
  if (saved && saved.refreshed_at > Date.now() - HOUR) return saved;

  const res = await get(env, `/api/v0/competitions/${id}`).catch(() => null);
  if (res?.status === 404) throw new HttpError(404, "no_competition");
  if (!res?.ok) {
    if (saved) return saved;
    throw new HttpError(502, "wca_down");
  }
  /** @type {WcaCompetition} */
  const c = await res.json();
  if (c.cancelled_at || c.country_iso2 !== COUNTRY) throw new HttpError(404, "no_competition");
  const row = { id: c.id, name: c.name, end_date: c.end_date, refreshed_at: Date.now() };
  await env.DB.prepare(
    "INSERT INTO competitions (id, name, end_date, refreshed_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (id) DO UPDATE SET name = ?2, end_date = ?3, refreshed_at = ?4",
  ).bind(row.id, row.name, row.end_date, row.refreshed_at).run();
  return row;
}

/** @param {Env} env @param {string} code @param {string} redirectUri @returns {Promise<{ access_token: string, expires_in?: number }>} */
export async function exchangeCode(env, code, redirectUri) {
  const res = await get(env, "/oauth/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: env.WCA_CLIENT_ID,
      client_secret: env.WCA_CLIENT_SECRET,
      redirect_uri: redirectUri,
      code,
    }),
  });
  if (!res.ok) {
    // invalid_client: the ID or secret is wrong. invalid_grant: the code was.
    const { error } = await res.json().catch(() => ({}));
    console.error("WCA refused the login:", res.status, error);
    throw new HttpError(502, "login_failed");
  }
  return res.json();
}

/** @param {Env} env @param {string} path @param {string} token @returns {Promise<any>} */
async function withToken(env, path, token) {
  const res = await get(env, path, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) throw new HttpError(401, "signed_out");
  if (!res.ok) throw new HttpError(502, "wca_down");
  return res.json();
}

/** @param {Env} env @param {number} id @returns {Promise<WcaUser>} */
export async function user(env, id) {
  const res = await get(env, `/api/v0/users/${id}`);
  if (res.status === 404) throw new HttpError(404, "no_user");
  if (!res.ok) throw new HttpError(502, "wca_down");
  return (await res.json()).user;
}

/** @param {Env} env @param {string} token @returns {Promise<WcaUser>} */
export const me = async (env, token) => (await withToken(env, "/api/v0/me", token)).me;

// The delegates that WCA names for a competition. Trainees are on that list
// too, but do not count here.
/** @param {WcaCompetition} c */
const delegatesOf = (c) => (c.delegates ?? []).filter((d) => d.delegate_status && d.delegate_status !== "trainee_delegate").map((d) => d.id);
/** @param {WcaCompetition} c @param {number} userId */
export const isDelegate = (c, userId) => delegatesOf(c).includes(userId);
/** @param {Env} env @param {string} id */
export async function delegateIds(env, id) {
  const res = await get(env, `/api/v0/competitions/${id}`).catch(() => null);
  if (!res?.ok) throw new HttpError(502, "wca_down");
  return delegatesOf(await res.json());
}

// Who may see a competition's documents is decided by this list, and not by
// asking for the private WCIF: to someone who may not see that, WCA answers
// 200 with the public one. Each competition must also name the person: if WCA
// ever ignored managed_by_me, this would be every competition.
/** @param {Env} env @param {string} token @param {number} userId @returns {Promise<WcaCompetition[]>} */
export async function managed(env, token, userId) {
  /** @type {WcaCompetition[]} */
  const list = await withToken(env, `/api/v0/competitions?managed_by_me=true&start=${addDays(today(), -45)}&sort=start_date&per_page=100`, token);
  return list.filter((c) => [...(c.delegates ?? []), ...(c.organizers ?? [])].some((p) => p.id === userId));
}
