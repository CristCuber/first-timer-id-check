// Thai or English. Pages are written in Thai; en.js holds the English. Texts
// made with T(), live() or put() change by themselves when the language does,
// so nothing that people have typed or chosen is lost.
import { EN } from "./en.js";

const THAI = /[\u0E00-\u0E7F]/;
function first() {
  try {
    const saved = localStorage.getItem("lang");
    if (saved === "th" || saved === "en") return saved;
  } catch { /* storage is blocked */ }
  return navigator.language.toLowerCase().startsWith("th") ? "th" : "en";
}
let lang = first();

export function t(key, values = {}, to = lang) {
  const text = to === "th" ? key : EN[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, k) => (typeof values[k] === "function" ? values[k]() : values[k]));
}
export const T = (key, values) => () => t(key, values);

const updates = new WeakMap();
function keep(node, update) {
  updates.set(node, [...(updates.get(node) ?? []), update]);
  update();
  return node;
}
export const live = (read) => {
  const node = new Text();
  return keep(node, () => { node.data = read(); });
};
export const liveAttr = (el, name, read) => keep(el, () => el.setAttribute(name, read()));
export const put = (el, read) => el.replaceChildren(...(read ? [live(read)] : []));
// Shows a message, or hides its element when there is none.
export function say(id, key) {
  const el = document.getElementById(id);
  put(el, key && T(key));
  el.hidden = !key;
}

const formatter = (Type, options) => {
  const made = {};
  return () => (made[lang] ??= new Type(lang === "th" ? "th-TH" : "en-GB", options));
};
export const dateFormat = (options) => {
  const get = formatter(Intl.DateTimeFormat, options);
  return (date) => get().format(date);
};
const regions = formatter(Intl.DisplayNames, { type: "region" });
export const country = (code) => regions().of(code);

const nodes = (root) => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const list = [];
  while (walker.nextNode()) list.push(walker.currentNode);
  return list;
};

function choose(to) {
  lang = to;
  try { localStorage.setItem("lang", to); } catch { /* it lasts until the page closes */ }
  document.documentElement.lang = to;
  for (const node of nodes(document.documentElement)) for (const update of updates.get(node) ?? []) update();
}

// For what is written in HTML: the page itself, or a part that is added later.
// data-both: always in both languages. data-other: in the one not chosen.
export function adopt(root) {
  for (const node of nodes(root)) {
    const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    if (el.closest("[data-both]")) continue;
    if (node === el) {
      for (const name of ["placeholder", "aria-label", "alt"]) {
        const key = el.getAttribute(name);
        if (key && THAI.test(key)) liveAttr(el, name, T(key));
      }
    } else if (THAI.test(node.data)) {
      const [, before, key, after] = node.data.match(/^(\s*)(.*?)(\s*)$/s);
      const other = el.closest("[data-other]");
      keep(node, () => {
        const to = other ? (lang === "th" ? "en" : "th") : lang;
        if (other) other.lang = to;
        node.data = before + t(key, {}, to) + after;
      });
    }
  }
}
adopt(document.documentElement);
for (const box of document.querySelectorAll(".lang")) {
  box.role = "group";
  box.ariaLabel = "ภาษา / Language";
  for (const [to, label, name] of [["th", "TH", "ไทย"], ["en", "EN", "English"]]) {
    const button = document.createElement("button");
    Object.assign(button, { type: "button", textContent: label, title: name, lang: to, onclick: () => choose(to) });
    liveAttr(button, "aria-pressed", () => String(lang === to));
    box.append(button);
  }
}
document.documentElement.lang = lang;
