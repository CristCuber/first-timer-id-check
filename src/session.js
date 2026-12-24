// The session is an encrypted cookie: it holds the person's WCA access token,
// which must not be readable in the browser or stored in the database. Helpers
// who signed in with a code have a negative id and no token.
import { HttpError, readCookie } from "./http.js";

export const SESSION = "session";

async function key(env) {
  if (!env.SESSION_SECRET) throw new Error("SESSION_SECRET is not set");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.SESSION_SECRET));
  return crypto.subtle.importKey("raw", hash, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function seal(env, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(env), new TextEncoder().encode(JSON.stringify(data)));
  const all = new Uint8Array(12 + body.byteLength);
  all.set(iv);
  all.set(new Uint8Array(body), 12);
  return btoa(String.fromCharCode(...all)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export async function unseal(env, text) {
  const k = await key(env);
  try {
    const all = Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, k, all.slice(12));
    const data = JSON.parse(new TextDecoder().decode(plain));
    return data.exp > Date.now() ? data : null;
  } catch {
    return null; // tampered with, or sealed with an older secret
  }
}

export async function requireSession(request, env) {
  const text = readCookie(request, SESSION);
  const session = text && (await unseal(env, text));
  if (!session?.token && !(session?.id < 0)) throw new HttpError(401, "signed_out");
  return session;
}
