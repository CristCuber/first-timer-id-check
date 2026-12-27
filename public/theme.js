// Dark or light, and Thai or English. This runs before the page is drawn, so
// nobody sees a flash of the other one. Both follow the device until someone
// presses a button.
(() => {
  const root = document.documentElement;
  const device = matchMedia("(prefers-color-scheme: dark)");
  /** @type {string | null} */
  let chosen;
  try { chosen = localStorage.getItem("theme"); } catch { /* storage is blocked */ }
  if (chosen !== "dark" && chosen !== "light") chosen = null;

  function apply() {
    root.dataset.theme = chosen ?? (device.matches ? "dark" : "light");
    for (const button of document.querySelectorAll(".theme")) button.setAttribute("aria-pressed", String(root.dataset.theme === "dark"));
  }
  apply();

  // lang.js does the rest. The pages are in English: for Thai, base.css hides
  // the page until it has been translated, and the texts are fetched already.
  /** @type {string | null} */
  let lang = null;
  try { lang = localStorage.getItem("lang"); } catch { /* storage is blocked */ }
  if (lang !== "th" && lang !== "en") lang = navigator.language.toLowerCase().startsWith("th") ? "th" : "en";
  root.lang = lang;
  if (lang !== "en") {
    root.dataset.wait = "";
    document.head.append(Object.assign(document.createElement("link"), { rel: "modulepreload", href: `/lang/${lang}.js` }));
  }

  document.addEventListener("DOMContentLoaded", apply); // now the buttons are there
  device.addEventListener("change", apply);
  document.addEventListener("click", (/** @type {any} */ e) => {
    if (!e.target.closest(".theme")) return;
    chosen = root.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("theme", chosen); } catch { /* it lasts until the page closes */ }
    apply();
  });
})();
