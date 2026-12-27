// Delegates can delete what one person sent. Everything is hidden at once, and
// deleted for good by the nightly job (cleanup.js) a day later or more.
import { deletionAsked } from "./alert.js";
import { deleteAfterWait } from "./dates.js";
import { HttpError, json } from "./http.js";
import { requireDelegate } from "./staff.js";
import { competition, delegateIds } from "./wca.js";

const FORM = /^[0-9a-f-]{36}$/;
const MAX_FORMS = 100;

/** @param {Request} request @param {Env} env @param {string} id @param {ExecutionContext} ctx */
export async function ask(request, env, id, ctx) {
  const session = await requireDelegate(request, env, id);
  /** @type {Unchecked<DeletionRequest>} */
  const { person, forms, withCheck } = await request.json().catch(() => ({}));
  if (typeof person !== "string" || !/^(u\d{1,12}|s[0-9a-f-]{36})$/.test(person)) throw new HttpError(400, "bad_person");
  if (!Array.isArray(forms) || forms.length > MAX_FORMS || new Set(forms).size !== forms.length || !forms.every((f) => typeof f === "string" && FORM.test(f))) {
    throw new HttpError(400, "bad_forms");
  }
  // Without a place on WCA's list, the form is all there is of a person.
  const listed = person[0] === "u";
  const all = !listed || withCheck === true;
  if (!forms.length && !(listed && all)) throw new HttpError(400, "nothing");
  // WCA is asked again: the sign-in may be two hours old.
  if (!(await delegateIds(env, id)).includes(session.id)) throw new HttpError(403, "delegates_only");
  const comp = await competition(env, id);

  const mine = `competition_id = ?1 AND deletion_id IS NULL AND id IN (SELECT value FROM json_each(?2)) AND ${listed ? "wca_user_id = ?3" : "wca_user_id IS NULL AND id = ?3"}`;
  const key = listed ? Number(person.slice(1)) : person.slice(1);
  const list = JSON.stringify(forms);
  const { n, checked } = /** @type {{ n: number, checked: number }} */ (await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM submissions WHERE ${mine}) AS n, EXISTS (SELECT 1 FROM checks WHERE competition_id = ?1 AND person_key = ?4) AS checked`,
  ).bind(id, list, key, person).first());
  if (n !== forms.length || (!n && !checked)) throw new HttpError(409, "changed");

  const now = Date.now(), deleteAt = deleteAfterWait(now), deletion = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO deletions (id, competition_id, person_key, forms, with_check, asked_by_id, asked_by_name, asked_at, delete_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(deletion, id, person, n, all ? 1 : 0, session.id, session.name, now, deleteAt),
    env.DB.prepare(`UPDATE submissions SET deletion_id = ?4 WHERE ${mine}`).bind(id, list, key, deletion),
  ]);
  ctx.waitUntil(deletionAsked(env, comp, n, deleteAt));
  return json(/** @satisfies {MadeDeletion} */ ({ id: deletion, deleteAt }), 201);
}

// Taking it back needs no answer from WCA: it must work when WCA is down.
/** @param {Request} request @param {Env} env @param {string} id @param {string} deletion */
export async function cancel(request, env, id, deletion) {
  await requireDelegate(request, env, id);
  const [, gone] = await env.DB.batch([
    env.DB.prepare("UPDATE submissions SET deletion_id = NULL WHERE competition_id = ?1 AND deletion_id = ?2").bind(id, deletion),
    env.DB.prepare("DELETE FROM deletions WHERE competition_id = ?1 AND id = ?2 AND person_key IS NOT NULL RETURNING id").bind(id, deletion),
  ]);
  if (!gone.results.length) throw new HttpError(404, "too_late");
  return json({ ok: true });
}
