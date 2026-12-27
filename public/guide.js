// The guide for checkers and managers. guide.html is the only copy of the text:
// it is a page of its own, and the staff page shows it in a window.
import { adopt } from "./lang.js";

/** @param {AnyElement} guide @param {string} kind */
export function show(guide, kind) {
  for (const b of guide.querySelectorAll("[data-kind]")) {
    b.setAttribute("aria-pressed", String(b.dataset.kind === kind));
    b.onclick = () => show(guide, b.dataset.kind);
  }
  for (const s of guide.querySelectorAll("[data-for]")) s.hidden = s.dataset.for !== kind;
}

export async function load() {
  const res = await fetch("/guide");
  if (!res.ok) throw new Error("guide");
  const guide = document.adoptNode(new DOMParser().parseFromString(await res.text(), "text/html").querySelector(".guide"));
  adopt(guide);
  return guide;
}

const own = document.querySelector("body > .guide");
if (own) show(own, location.hash === "#manager" ? "manager" : "checker");
