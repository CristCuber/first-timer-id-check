// What all parts of the staff page share: the state, the names of the results,
// and small helpers. It uses no other part. The parts use each other, so while
// they load they may only use this file; the rest is for when something happens.
import { TIME_ZONE } from "./config.js";
import { $, api } from "./dom.js";
import { dateFormat, put, say } from "./lang.js";

/** @type {Record<Status, TextKey>} */
export const STATUS = { wait: "To check", bad: "Needs a fix", nodoc: "Awaiting ID", unsent: "Not sent", ok: "Checked" };
/** @type {Record<string, TextKey>} */
export const DETAILS = { name: "Name", country: "Nationality", birthdate: "Date of birth", other: "Other" };

// Only in the page's memory.
/** @type {State} */
export const state = { comp: undefined, wcif: [], listed: false, data: undefined, people: [], filter: "all", open: undefined, version: 0, draft: null, drafts: new Map(), saving: false };

const clock = dateFormat({ hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
const dayMonth = dateFormat({ day: "numeric", month: "short", timeZone: TIME_ZONE });
/** @param {Time} time */
export const when = (time) => (dayMonth(time) === dayMonth(Date.now()) ? "" : dayMonth(time) + " ") + clock(time);
/** @param {TextKey | ""} key */
export const problem = (key) => say("problem", key);
/** @param {string} url @param {object} body */
export const post = (url, body) => api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// Replaces what is in an element. The keyboard and the screen reader stay at the
// button they were on, or go to the heading when that is gone.
/** @param {AnyElement} box @param {...any} children */
export function redraw(box, ...children) {
  const was = box.contains(document.activeElement) && document.activeElement;
  box.replaceChildren(...children);
  if (!was) return;
  /** @param {any} el */
  const sign = (el) => el.id || el.dataset.key || el.textContent;
  const same = sign(was) && [...box.querySelectorAll(was.tagName)].find((el) => sign(el) === sign(was));
  (same || box.querySelector("h2"))?.focus({ preventScroll: true });
}

// The bar that says that something was done, with a button to undo it.
/** @type {ReturnType<typeof setTimeout>} */
let hiding;
/** @param {Live} text @param {(() => void) | null} undo */
export function showSaved(text, undo) {
  put($("saved-text"), text);
  $("undo").hidden = !undo;
  $("undo").onclick = undo;
  $("saved").hidden = false;
  clearTimeout(hiding);
  hiding = setTimeout(() => { $("saved").hidden = true; }, 12_000);
}
