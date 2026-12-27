// Codes for helpers who have no WCA account. A code works once and for one
// day; the device that uses it stays signed in until the competition is over.
import { renderSVG } from "uqr";
import { addDays, today } from "./dates.js";
import { HttpError, cookie, json } from "./http.js";
import { SESSION, seal } from "./session.js";
import { requireManager } from "./staff.js";
import { competition } from "./wca.js";

const LETTERS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // 32, without 0 O 1 I
const VALID_MS = 24 * 3600e3;

// Code helpers have access up to the day after the last day, like the form.
export const oldestOpenEnd = () => addDays(today(), -1);
/** @param {Day} endDate */
const accessEnds = (endDate) => Date.parse(addDays(endDate, 2) + "T00:00:00+07:00");

const newCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => LETTERS[b & 31]).join("");
const newId = () => -1 - crypto.getRandomValues(new Uint8Array(6)).reduce((n, b) => n * 256 + b, 0);
/** @param {string} code */
async function hash(code) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The code goes after the # so that it never reaches a server log, and link
// previews in chat apps cannot use it up.
/** @param {Request} request @param {string} code */
function answer(request, code) {
  const shown = /** @type {string[]} */ (code.match(/.{4}/g)).join("-");
  const link = new URL(`/staff#code=${shown}`, request.url).href;
  return json(/** @satisfies {MadeCode} */ ({ code: shown, link, qr: renderSVG(link, { border: 2 }) }), 201);
}

/** @param {Env} env @param {string} id */
async function requireOpen(env, id) {
  if ((await competition(env, id)).end_date < oldestOpenEnd()) throw new HttpError(410, "closed");
}

/** @param {Request} request @param {Env} env @param {string} id @param {Session} session @param {unknown} rawName */
export async function addWithCode(request, env, id, session, rawName) {
  const name = typeof rawName === "string" ? rawName.normalize("NFC").replace(/\s+/g, " ").trim() : "";
  if (name.length < 2 || name.length > 80) throw new HttpError(400, "bad_name");
  await requireOpen(env, id);
  const code = newCode();
  await env.DB.prepare(
    "INSERT INTO helpers (competition_id, user_id, name, added_by_name, added_at, code_hash, code_expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).bind(id, newId(), name, session.name, Date.now(), await hash(code), Date.now() + VALID_MS).run();
  return answer(request, code);
}

/** @param {Request} request @param {Env} env @param {string} id @param {string} userId */
export async function renew(request, env, id, userId) {
  await requireManager(request, env, id);
  await requireOpen(env, id);
  const code = newCode();
  const { meta } = await env.DB.prepare(
    "UPDATE helpers SET user_id = ?, code_hash = ?, code_expires_at = ?, signed_in_at = NULL WHERE competition_id = ? AND user_id = ?",
  ).bind(newId(), await hash(code), Date.now() + VALID_MS, id, Number(userId)).run();
  if (!meta.changes) throw new HttpError(404, "no_helper");
  return answer(request, code);
}

/** @param {Request} request @param {Env} env */
export async function signIn(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  if (!(await env.CODE_LIMIT.limit({ key: ip })).success) throw new HttpError(429, "too_many");
  /** @type {Unchecked<CodeRequest>} */
  const { code } = await request.json().catch(() => ({}));
  const clean = typeof code === "string" ? code.toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
  if (clean.length !== 12) throw new HttpError(404, "bad_code");
  // One statement, so that two devices cannot both use the code.
  /** @type {{ id: number, name: string, competition: string } | null} */
  const helper = await env.DB.prepare(
    `UPDATE helpers SET code_hash = NULL, signed_in_at = ?1 WHERE code_hash = ?2 AND code_expires_at > ?1
       AND competition_id IN (SELECT id FROM competitions WHERE end_date >= ?3)
     RETURNING user_id AS id, name, competition_id AS competition`,
  ).bind(Date.now(), await hash(clean), oldestOpenEnd()).first();
  if (!helper) throw new HttpError(404, "bad_code");
  const { end_date: end } = /** @type {{ end_date: Day }} */ (await env.DB.prepare("SELECT end_date FROM competitions WHERE id = ?").bind(helper.competition).first());
  const exp = accessEnds(end);
  const session = await seal(env, { id: helper.id, name: helper.name, exp });
  return json({ competition: helper.competition }, 200, {
    "Set-Cookie": cookie(request, SESSION, session, Math.floor((exp - Date.now()) / 1000)),
  });
}
