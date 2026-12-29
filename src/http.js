export class HttpError extends Error {
  /** @param {number} status @param {string} code */
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/** @param {object} data @param {number} [status] @param {Record<string, string>} [headers] */
export const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** @param {Request} request @param {string} name */
export function readCookie(request, name) {
  for (const part of (request.headers.get("Cookie") ?? "").split(/;\s*/)) {
    const i = part.indexOf("=");
    if (part.slice(0, i) === name) return part.slice(i + 1);
  }
  return null;
}

// Who sends, for the limits. One connection with IPv6 has a whole network of
// addresses to choose from (a /64), so the network counts and not the address.
/** @param {Request} request */
export function sender(request) {
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  if (!ip.includes(":")) return ip;
  if (ip.includes(".")) return ip.slice(ip.lastIndexOf(":") + 1); // an IPv4 address written as IPv6
  const [start, end] = ip.split("::").map((part) => (part ? part.split(":") : []));
  const zeros = end ? Array(8 - start.length - end.length).fill("0") : [];
  return [...start, ...zeros, ...(end ?? [])].slice(0, 4).map((x) => parseInt(x, 16).toString(16)).join(":") + "::/64";
}

// Plain http only happens on localhost, where Safari refuses Secure cookies.
/** @param {Request} request @param {string} name @param {string} value @param {number} maxAge */
export function cookie(request, name, value, maxAge) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
