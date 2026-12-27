// English, and the other language of the site if it has one. Pages are written
// in English; lang/<code>.js holds the other, and only those who read it load
// it. Texts made with T(), live() or put() change by themselves when the
// language does, so nothing that people have typed or chosen is lost.
import { COUNTRY, EMAIL, LANGUAGE, NIGHTLY_UTC_HOUR, TEXTS } from "./config.js";
import { localTime } from "./time.js";

const root = document.documentElement;
/** @type {Record<string, Partial<Record<TextKey, string>> | undefined>} */
const texts = { en: {} };
let lang = "en";

// A key is the English text. Some end with # and a word, see lang/th.js.
/** @param {TextKey} key @param {Record<string, any>} [values] */
export function t(key, values = {}) {
  const text = texts[lang]?.[key] ?? key.replace(/#\w+$/, "");
  return text.replace(/\{(\w+)\}/g, (_, k) => (typeof values[k] === "function" ? values[k]() : values[k]));
}
/** @param {TextKey} key @param {Record<string, any>} [values] @returns {Live} */
export const T = (key, values) => () => t(key, values);

/** @type {WeakMap<Node, (() => void)[]>} */
const updates = new WeakMap();
/** @template {Node} N @param {N} node @param {() => void} update */
function keep(node, update) {
  updates.set(node, [...(updates.get(node) ?? []), update]);
  update();
  return node;
}
/** @param {Live} read */
export const live = (read) => {
  const node = new Text();
  return keep(node, () => { node.data = read(); });
};
/** @param {Element} el @param {string} name @param {Live} read */
export const liveAttr = (el, name, read) => keep(el, () => el.setAttribute(name, read()));
/** @param {any} el @param {Live | false | null | ""} [read] */
export const put = (el, read) => el.replaceChildren(...(read ? [live(read)] : []));
// Shows a message, or hides its element when there is none.
/** @param {string} id @param {TextKey | "" | false | null} [key] */
export function say(id, key) {
  const el = document.getElementById(id);
  put(el, key && T(key));
  el.hidden = !key;
}

/** @param {any} Type @param {object} options @returns {() => any} */
const formatter = (Type, options) => {
  /** @type {Record<string, any>} */
  const made = {};
  return () => (made[lang] ??= new Type(lang === "en" ? "en-GB" : lang, options));
};
/** @param {Intl.DateTimeFormatOptions} options @returns {(date: Date | Time) => string} */
export const dateFormat = (options) => {
  const get = formatter(Intl.DateTimeFormat, options);
  return (date) => get().format(date);
};
const regions = formatter(Intl.DisplayNames, { type: "region" });
/** @param {string} code @returns {string} */
export const country = (code) => regions().of(code);

// What a text in HTML may name in braces: the country, and the time of the
// nightly job there. Thai has a word for the hours after midnight.
const VALUES = {
  country: () => country(COUNTRY),
  nightly() {
    const time = localTime(new Date().setUTCHours(NIGHTLY_UTC_HOUR, 0, 0, 0)).slice(11, 16);
    return lang === "th" ? time.replace(/$/, " น.").replace(/^0([1-5]):00 น\.$/, "ตี $1") : time;
  },
};

const LETTER = /\p{L}/u;
/** @param {Node} part @returns {any[]} */
const nodes = (part) => {
  const walker = document.createTreeWalker(part, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const list = [];
  while (walker.nextNode()) list.push(walker.currentNode);
  return list;
};

/** @type {string} */
let wanted;
/** @param {string} to */
async function change(to) {
  wanted = to;
  texts[to] ??= (await import(`./lang/${to}.js`)).TEXTS;
  if (wanted !== to) return; // another one was chosen since
  root.lang = lang = to;
  for (const node of nodes(root)) for (const update of updates.get(node) ?? []) update();
}
/** @param {string} to */
async function choose(to) {
  try { await change(to); } catch { /* no signal: the language stays as it is */ }
  if (lang !== to) return;
  try { localStorage.setItem("lang", to); } catch { /* it lasts until the page closes */ }
}

// For what is written in HTML: the page itself, or a part that is added later.
// data-both: as it is written, in every language. data-key: the key, where the
// text is not. data-text: a text of the country, from config.js, with data-other
// in the language not chosen, if there is one. data-email: the address of the country.
/** @param {Node} part */
export function adopt(part) {
  for (const node of nodes(part)) {
    const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    if (el.closest("[data-both]")) continue;
    if (node === el) {
      const text = TEXTS[el.dataset.text];
      if (text) {
        const other = "other" in el.dataset;
        if (other && !LANGUAGE) { el.remove(); continue; }
        el.append(live(() => {
          const to = !other ? lang : lang === "en" && LANGUAGE || "en";
          if (other) el.lang = to;
          return text[to] ?? text.en;
        }));
      }
      if ("email" in el.dataset) Object.assign(el, { href: `mailto:${EMAIL}`, textContent: EMAIL });
      for (const name of ["placeholder", "aria-label", "alt"]) {
        const key = el.getAttribute(name);
        if (key && LETTER.test(key)) liveAttr(el, name, T(key));
      }
    } else if (LETTER.test(node.data)) {
      const [, before, text, after] = node.data.match(/^(\s*)(.*?)(\s*)$/s);
      keep(node, () => { node.data = before + t(el.dataset.key ?? text, VALUES) + after; });
    }
  }
}
adopt(root);
for (const box of document.querySelectorAll(".lang")) {
  if (!LANGUAGE) { box.remove(); continue; }
  box.role = "group";
  liveAttr(box, "aria-label", T("Language"));
  for (const to of [LANGUAGE, "en"]) {
    const button = document.createElement("button"), name = new Intl.DisplayNames([to], { type: "language" }).of(to);
    Object.assign(button, { type: "button", textContent: to.split("-")[0].toUpperCase(), title: name, lang: to, onclick: () => choose(to) });
    liveAttr(button, "aria-pressed", () => String(lang === to));
    box.append(button);
  }
}

// theme.js has chosen the language, and hides the page until it is translated.
// Without the texts a page is still of use in English. This does not use await
// at the top: older versions of Safari then run other modules too early.
const first = root.lang;
root.lang = lang;
change(first).catch(() => {}).then(() => { delete root.dataset.wait; });
