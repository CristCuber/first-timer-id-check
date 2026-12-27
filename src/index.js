import { renderSVG } from "uqr";
import { deleteOldData } from "./cleanup.js";
import * as codes from "./codes.js";
import * as deletions from "./deletions.js";
import { HttpError, json } from "./http.js";
import * as helpers from "./helpers.js";
import * as staff from "./staff.js";
import { submit } from "./submit.js";
import { listPath, relay } from "./wca.js";

const ID = "([A-Za-z0-9]{1,60})";
const routes = /** @type {[string, string, Handler][]} */ ([
  ["GET", "/api/competitions", (req, env) => relay(env, listPath(env))],
  ["GET", `/api/competitions/${ID}`, (req, env, id) => relay(env, `/api/v0/competitions/${id}`)],
  ["GET", `/api/competitions/${ID}/wcif`, (req, env, id) => relay(env, `/api/v0/competitions/${id}/wcif/public`)],
  ["GET", `/api/competitions/${ID}/qr`, qr],
  ["POST", "/api/submissions", submit],
  ["GET", "/auth/login", staff.login],
  ["GET", "/auth/callback", staff.callback],
  ["POST", "/auth/code", codes.signIn],
  ["POST", "/auth/logout", staff.logout],
  ["GET", "/api/staff/me", staff.mine],
  ["GET", `/api/staff/competitions/${ID}`, staff.desk],
  ["GET", `/api/staff/competitions/${ID}/wcif`, staff.wcif],
  ["PUT", `/api/staff/competitions/${ID}/checks`, staff.check],
  ["GET", `/api/staff/competitions/${ID}/people`, helpers.search],
  ["POST", `/api/staff/competitions/${ID}/helpers`, helpers.add],
  ["DELETE", `/api/staff/competitions/${ID}/helpers/(-?\\d{1,15})`, helpers.remove],
  ["POST", `/api/staff/competitions/${ID}/helpers/(-\\d{1,15})/code`, codes.renew],
  ["PUT", `/api/staff/competitions/${ID}/birthdates`, helpers.saveBirthdates],
  ["POST", `/api/staff/competitions/${ID}/deletions`, deletions.ask],
  ["DELETE", `/api/staff/competitions/${ID}/deletions/([0-9a-f-]{36})`, deletions.cancel],
  ["GET", "/api/staff/photos/([0-9a-f-]{36})", staff.photo],
]).map(([method, path, run]) => ({ method, path: new RegExp(`^${path}$`), run }));

/** @param {Request} request @param {Env} env @param {string} id */
function qr(request, env, id) {
  const link = new URL(`/?c=${id}`, request.url).href;
  return new Response(renderSVG(link, { border: 2 }), { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=3600" } });
}

/** @type {ExportedHandler<Env>} */
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      // Another site must not be able to act with a signed-in person's cookie.
      if (request.method !== "GET" && request.headers.get("Origin") !== url.origin) throw new HttpError(403, "bad_origin");
      for (const r of routes) {
        const m = r.method === request.method && r.path.exec(url.pathname);
        if (m) return await r.run(request, env, ...m.slice(1), ctx);
      }
      throw new HttpError(404, "not_found");
    } catch (e) {
      if (!(e instanceof HttpError)) console.error(e);
      const status = e instanceof HttpError ? e.status : 500;
      if (url.pathname.startsWith("/auth/") && request.method === "GET") {
        return new Response(null, { status: 302, headers: { Location: `/staff?login=${e.code ?? "failed"}` } });
      }
      return json({ error: e.code ?? "server" }, status);
    }
  },

  async scheduled(event, env) {
    console.log("data deleted for:", await deleteOldData(env));
  },
};
