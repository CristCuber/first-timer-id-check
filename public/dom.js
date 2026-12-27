import { dateFormat, live, liveAttr } from "./lang.js";

// h("p.small", { onclick }, "text", child): makes an element. Text is always
// set as text, so names that come from WCA or from people cannot add markup.
// A function gives a text or attribute that follows the language, as T() does.
/** @param {string} tag @param {...(AnyElement | Child)} rest @returns {any} */
export function h(tag, ...rest) {
  const [name, ...classes] = tag.split(".");
  /** @type {any} */
  const el = document.createElement(name || "div");
  if (classes.length) el.className = classes.join(" ");
  if (rest[0] && Object.getPrototypeOf(rest[0]) === Object.prototype) {
    for (const [k, v] of Object.entries(/** @type {AnyElement} */ (rest.shift()))) {
      if (typeof v === "function" && !k.startsWith("on")) liveAttr(el, k, v);
      else if (k.startsWith("on") || k in el) el[k] = v;
      else if (v != null && v !== false) el.setAttribute(k, v);
    }
  }
  el.append(.../** @type {Child[]} */ (rest).flat().filter((c) => c != null && c !== false).map((c) => (typeof c === "function" ? live(c) : c)));
  return el;
}

/** @type {(id: string) => AnyElement} */
export const $ = (id) => /** @type {any} */ (document.getElementById(id));

export class ApiError extends Error {
  /** @param {number} status @param {string} code */
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/** @param {string} path @param {RequestInit} [init] @returns {Promise<any>} */
export async function api(path, init) {
  const res = await fetch(path, init).catch(() => {
    throw new ApiError(0, "offline");
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "server");
  return data;
}

const month = dateFormat({ month: "short", timeZone: "UTC" });
/** @param {Day} d */
const day = (d) => new Date(d + "T00:00:00Z");
/** @param {Day} start */
export function dates(start, end = start) {
  const [a, b] = [day(start), day(end)];
  const tail = `${b.getUTCDate()} ${month(b)} ${b.getUTCFullYear()}`;
  if (start === end) return tail;
  return a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()}–${tail}` : `${a.getUTCDate()} ${month(a)} – ${tail}`;
}

// The phone's back button closes one thing at a time before it leaves the page.
// depth() says how many things are open, back() closes the last one, and the
// browser's history gets one entry for each. Call what this returns after every
// change.
/** @param {() => number} depth @param {() => void} back */
export function followBack(depth, back) {
  const at = () => history.state?.depth ?? 0;
  let closing = false, going = false;
  function sync() {
    if (closing || going) return;
    for (let d = at(); d < depth();) history.pushState({ depth: ++d }, "");
    if (at() > depth()) {
      going = true; // until popstate: a second go() would leave the page
      history.go(depth() - at());
    }
  }
  addEventListener("popstate", () => {
    if (!going) {
      closing = true;
      while (depth() > at()) back();
      closing = false;
    }
    going = false;
    sync();
  });
  return sync;
}

/** @param {Day} d */
export const dayAfter = (d) => new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10);
export const thaiDay = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);

// People with no WCA ID yet whose registration is accepted.
/** @param {Wcif} wcif */
export const newcomers = (wcif) =>
  wcif.persons
    .filter((p) => !p.wcaId && p.registration?.status === "accepted" && p.registration.isCompeting !== false)
    .sort((a, b) => a.name.localeCompare(b.name));
