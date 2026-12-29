import { COUNTRY } from "../public/config.js";
import { oldestOpenEnd } from "./codes.js";
import { deleteOn } from "./dates.js";
import { HttpError, cookie, json, readCookie } from "./http.js";
import { SESSION, requireSession, seal, unseal } from "./session.js";
import { competition, exchangeCode, isDelegate, managed, me, relay } from "./wca.js";

const STATE = "login_state";
/** @param {string} to @param {string[]} cookies */
const redirect = (to, cookies = []) => {
  const headers = new Headers({ Location: to, "Cache-Control": "no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
};
/** @param {Request} request */
const callbackUrl = (request) => new URL("/auth/callback", request.url).href;

/** @param {Request} request @param {Env} env */
export async function login(request, env) {
  if (!env.WCA_CLIENT_ID || !env.WCA_CLIENT_SECRET) throw new HttpError(503, "login_not_set_up");
  const c = new URL(request.url).searchParams.get("c") ?? "";
  const state = crypto.randomUUID();
  const sealed = await seal(env, { state, c: /^[A-Za-z0-9]{1,60}$/.test(c) ? c : "", exp: Date.now() + 600e3 });
  const query = new URLSearchParams({
    client_id: env.WCA_CLIENT_ID,
    redirect_uri: callbackUrl(request),
    response_type: "code",
    scope: "public manage_competitions",
    state,
  });
  return redirect(`${env.WCA_ORIGIN}/oauth/authorize?${query}`, [cookie(request, STATE, sealed, 600)]);
}

/** @param {Request} request @param {Env} env */
export async function callback(request, env) {
  const query = new URL(request.url).searchParams;
  const saved = await unseal(env, readCookie(request, STATE) ?? "");
  const drop = cookie(request, STATE, "", 0);
  if (!saved?.state || saved.state !== query.get("state") || !query.get("code")) return redirect("/staff?login=failed", [drop]);

  const { access_token: token, expires_in: seconds = 7200 } = await exchangeCode(env, /** @type {string} */ (query.get("code")), callbackUrl(request));
  const user = await me(env, token);
  const session = await seal(env, { id: user.id, name: user.name, token, exp: Date.now() + seconds * 1000 });
  return redirect(saved.c ? `/staff?c=${saved.c}` : "/staff", [drop, cookie(request, SESSION, session, seconds)]);
}

/** @param {Request} request */
export function logout(request) {
  return json({ ok: true }, 200, { "Set-Cookie": cookie(request, SESSION, "", 0) });
}

// Helpers with a WCA account keep access until the data is deleted, those with
// a code only until the competition is over. ?1 is the person, ?2 the oldest
// last day that is still open to codes.
const HELPING = "helpers h JOIN competitions c ON c.id = h.competition_id WHERE h.user_id = ?1 AND (h.user_id > 0 OR c.end_date >= ?2)";

// Signed-in person and the competitions they manage. Also renews their access.
/** @param {Request} request @param {Env} env */
export async function mine(request, env) {
  const session = await requireSession(request, env);
  const list = session.token ? (await managed(env, session.token, session.id)).filter((c) => !c.cancelled_at && c.country_iso2 === COUNTRY) : [];
  if (session.token) await env.DB.batch([
    env.DB.prepare("DELETE FROM staff_access WHERE user_id = ? OR expires_at < ?").bind(session.id, Date.now()),
    ...list.map((c) =>
      env.DB.prepare("INSERT INTO staff_access (user_id, competition_id, expires_at, delegate) VALUES (?, ?, ?, ?)").bind(session.id, c.id, session.exp, isDelegate(c, session.id) ? 1 : 0)),
  ]);
  /** @type {D1Result<StaffCompetition>} */
  const { results: helping } = await env.DB.prepare(
    `SELECT c.id, c.name, c.end_date AS end FROM ${HELPING} ORDER BY c.end_date`,
  ).bind(session.id, oldestOpenEnd()).all();
  if (!session.token && !helping.length) throw new HttpError(401, "signed_out"); // removed, or has a new code
  const ids = new Set(list.map((c) => c.id));
  return json(/** @satisfies {Me} */ ({
    name: session.name,
    code: !session.token,
    competitions: [...list.map((c) => ({ id: c.id, name: c.name, end: c.end_date })), ...helping.filter((c) => !ids.has(c.id))]
      .sort((a, b) => a.end.localeCompare(b.end)),
  }));
}

// Managers are confirmed by WCA. Helpers are looked up every time, so that
// removing one takes effect at once.
/** @param {Request} request @param {Env} env @param {string} competitionId @returns {Promise<Access>} */
async function requireAccess(request, env, competitionId) {
  const session = await requireSession(request, env);
  const row = /** @type {{ manager: number, delegate: number, helper: number }} */ (await env.DB.prepare(
    `SELECT EXISTS (SELECT 1 FROM staff_access WHERE user_id = ?1 AND competition_id = ?3 AND expires_at > ?4) AS manager,
            EXISTS (SELECT 1 FROM staff_access WHERE user_id = ?1 AND competition_id = ?3 AND expires_at > ?4 AND delegate) AS delegate,
            EXISTS (SELECT 1 FROM ${HELPING} AND c.id = ?3) AS helper`,
  ).bind(session.id, oldestOpenEnd(), competitionId, Date.now()).first());
  if (!row.manager && !row.helper) throw new HttpError(403, "not_yours");
  return { ...session, manager: !!row.manager, delegate: !!row.delegate };
}

/** @param {Request} request @param {Env} env @param {string} competitionId */
export async function requireManager(request, env, competitionId) {
  const session = await requireAccess(request, env, competitionId);
  if (!session.manager) throw new HttpError(403, "managers_only");
  return session;
}

/** @param {Request} request @param {Env} env @param {string} competitionId */
export async function requireDelegate(request, env, competitionId) {
  const session = await requireAccess(request, env, competitionId);
  if (!session.delegate) throw new HttpError(403, "delegates_only");
  return session;
}

// The deletions that hide something of a result k. One that was made after the
// delegate asked is a new check, and stays.
const HIDDEN = "SELECT 1 FROM deletions d WHERE d.competition_id = k.competition_id AND d.person_key = k.person_key AND k.checked_at <= d.asked_at";

/** @param {Request} request @param {Env} env @param {string} id */
export async function desk(request, env, id) {
  const { manager, delegate } = await requireAccess(request, env, id);
  const comp = await competition(env, id);
  // Helpers compare documents, and need no contact details for that.
  const contact = manager ? ", email, phone" : "";
  const [submissions, checks, extra, deletions] = /** @type {[D1Result<Submission>, D1Result<CheckRow>, D1Result<any>, D1Result<Deletion>]} */ (await env.DB.batch([
    env.DB.prepare(
      `SELECT id, wca_user_id AS userId, wca_name AS wcaName, doc_name AS docName${contact}, submitted_at AS at FROM submissions WHERE competition_id = ? AND deletion_id IS NULL ORDER BY submitted_at DESC`,
    ).bind(id),
    env.DB.prepare(
      `SELECT person_key AS person, status, reasons, CASE WHEN EXISTS (${HIDDEN}) THEN '' ELSE remark END AS remark, checked_at AS at, checked_by_name AS by
       FROM checks k WHERE competition_id = ? AND NOT EXISTS (${HIDDEN} AND d.with_check)`,
    ).bind(id),
    manager
      ? env.DB.prepare("SELECT user_id AS userId, name, wca_id AS wcaId, added_by_name AS by, code_expires_at AS codeUntil, signed_in_at AS signedIn FROM helpers WHERE competition_id = ? ORDER BY name").bind(id)
      : env.DB.prepare("SELECT wca_user_id AS userId, birthdate FROM birthdates WHERE competition_id = ?").bind(id),
    ...(delegate ? [env.DB.prepare(
      `SELECT id, person_key AS person, (SELECT wca_name FROM submissions WHERE deletion_id = d.id LIMIT 1) AS name, forms, with_check AS withCheck, asked_by_name AS by, asked_at AS at, delete_at AS deleteAt
       FROM deletions d WHERE competition_id = ? AND person_key IS NOT NULL ORDER BY delete_at, asked_at`,
    ).bind(id)] : []),
  ]));
  return json(/** @satisfies {Desk} */ ({
    manager,
    delegate,
    deletedOn: deleteOn(comp.end_date),
    submissions: submissions.results,
    checks: checks.results.map((c) => ({ ...c, reasons: /** @type {Reason[]} */ (c.reasons ? c.reasons.split(",") : []), remark: c.remark ? JSON.parse(c.remark) : {} })),
    ...(manager ? { helpers: /** @type {Helper[]} */ (extra.results) } : { birthdates: /** @type {Birthdate[]} */ (extra.results) }),
    ...(delegate && { deletions: deletions.results }),
  }));
}

// Birth dates and nationalities, for managers.
/** @param {Request} request @param {Env} env @param {string} id */
export async function wcif(request, env, id) {
  const session = await requireManager(request, env, id);
  return relay(env, `/api/v0/competitions/${id}/wcif`, session.token);
}

/** @param {Request} request @param {Env} env @param {string} submissionId */
export async function photo(request, env, submissionId) {
  await requireSession(request, env);
  /** @type {{ competition_id: string, photo_key: string } | null} */
  const row = await env.DB.prepare("SELECT competition_id, photo_key FROM submissions WHERE id = ? AND deletion_id IS NULL").bind(submissionId).first();
  if (!row) throw new HttpError(404, "no_photo");
  await requireAccess(request, env, row.competition_id);
  const object = await env.PHOTOS.get(row.photo_key);
  if (!object) throw new HttpError(404, "no_photo");
  return new Response(object.body, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

// What did not match, and the text about it. "Does not match" needs a reason:
// some of the details, or that the person had no document with them.
const DETAILS = ["name", "country", "birthdate", "other"];
const MAX_REMARK = 200;
/** @param {CheckStatus} status @param {any} [reasons] @param {any} [remark] */
function readRemark(status, reasons = [], remark = {}) {
  const known = Array.isArray(reasons) && (reasons.length === 1 && reasons[0] === "nodoc" || reasons.every((r) => DETAILS.includes(r)));
  if (!known || new Set(reasons).size !== reasons.length || (status === "bad") !== !!reasons.length) throw new HttpError(400, "bad_reasons");
  /** @type {Record<string, string>} */
  const texts = {};
  for (const key of [...reasons.filter((r) => r !== "nodoc"), "note"]) {
    const value = remark?.[key] ?? "";
    if (typeof value !== "string") throw new HttpError(400, "bad_remark");
    const text = value.normalize("NFC").replace(/\s+/g, " ").trim();
    if (text.length > MAX_REMARK || (key === "other" && !text)) throw new HttpError(400, "bad_remark");
    if (text) texts[key] = text;
  }
  return [reasons.join(","), Object.keys(texts).length ? JSON.stringify(texts) : ""];
}

/** @param {Request} request @param {Env} env @param {string} id */
export async function check(request, env, id) {
  const session = await requireAccess(request, env, id);
  /** @type {Unchecked<CheckRequest>} */
  const { person, status, reasons, remark } = await request.json().catch(() => ({}));
  if (typeof person !== "string" || !/^(u\d{1,12}|s[0-9a-f-]{36})$/.test(person)) throw new HttpError(400, "bad_person");
  if (status === null) {
    await env.DB.prepare("DELETE FROM checks WHERE competition_id = ? AND person_key = ?").bind(id, person).run();
  } else if (status === "ok" || status === "bad") {
    await env.DB.prepare(
      "INSERT INTO checks (competition_id, person_key, status, checked_at, checked_by_id, checked_by_name, reasons, remark) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) ON CONFLICT (competition_id, person_key) DO UPDATE SET status = ?3, checked_at = ?4, checked_by_id = ?5, checked_by_name = ?6, reasons = ?7, remark = ?8",
    ).bind(id, person, status, Date.now(), session.id, session.name, ...readRemark(status, reasons, remark)).run();
  } else throw new HttpError(400, "bad_status");
  return json({ ok: true });
}
