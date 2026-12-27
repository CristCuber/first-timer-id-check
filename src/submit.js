import { manyForms } from "./alert.js";
import { addDays, today } from "./dates.js";
import { HttpError, json } from "./http.js";
import { competition } from "./wca.js";

const MAX_PHOTO = 3 * 1024 * 1024; // the page sends about 0.5 MB
const MAX_PER_COMPETITION = 1000;

/** @param {FormData} form @param {SubmissionField} name @param {number} max */
const text = (form, name, max, required = true) => {
  const value = form.get(name);
  const s = typeof value === "string" ? value.normalize("NFC").replace(/\s+/g, " ").trim() : "";
  if ((required && !s) || s.length > max) throw new HttpError(400, "bad_" + name);
  return s;
};

/** @param {Request} request @param {Env} env @param {ExecutionContext} ctx */
export async function submit(request, env, ctx) {
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  if (!(await env.SUBMIT_LIMIT.limit({ key: ip })).success) throw new HttpError(429, "too_many");
  // No length means a chunked upload, which the page never sends.
  const length = Number(request.headers.get("Content-Length"));
  if (!length || length > MAX_PHOTO + 20_000) throw new HttpError(413, "bad_photo");

  const form = await request.formData().catch(() => {
    throw new HttpError(400, "bad_form");
  });
  const id = text(form, "competition", 60);
  if (!/^[A-Za-z0-9]+$/.test(id)) throw new HttpError(400, "bad_competition");
  const wcaName = text(form, "wcaName", 200);
  const docName = text(form, "docName", 200);
  const email = text(form, "email", 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "bad_email");
  const phone = text(form, "phone", 40, false);
  const userId = text(form, "userId", 12, false);
  if (userId && !/^[1-9]\d*$/.test(userId)) throw new HttpError(400, "bad_userId");

  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size > MAX_PHOTO) throw new HttpError(400, "bad_photo");
  const bytes = await photo.arrayBuffer();
  const head = new Uint8Array(bytes.slice(0, 3));
  if (head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) throw new HttpError(400, "bad_photo");

  const comp = await competition(env, id);
  if (today() > addDays(comp.end_date, 1)) throw new HttpError(410, "closed");
  const { n } = /** @type {{ n: number }} */ (await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE competition_id = ?").bind(comp.id).first());
  if (n >= MAX_PER_COMPETITION) {
    ctx.waitUntil(manyForms(env, comp, n, MAX_PER_COMPETITION));
    throw new HttpError(429, "full");
  }

  // Sending again never replaces what is there: anyone can pick any name, so
  // staff must be able to see every version.
  const sid = crypto.randomUUID();
  const key = `${comp.id}/${sid}.jpg`;
  await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: "image/jpeg" } });
  try {
    await env.DB.prepare(
      "INSERT INTO submissions (id, competition_id, wca_user_id, wca_name, doc_name, email, phone, photo_key, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(sid, comp.id, userId ? Number(userId) : null, wcaName, docName, email, phone, key, Date.now()).run();
  } catch (e) {
    await env.PHOTOS.delete(key); // no photo without a row, or it would never be cleaned up
    throw e;
  }
  ctx.waitUntil(manyForms(env, comp, n + 1, MAX_PER_COMPETITION));
  return json({ ok: true }, 201);
}
