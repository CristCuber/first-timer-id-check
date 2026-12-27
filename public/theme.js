// Dark or light. This runs before the page is drawn, so nobody sees a flash of
// the other one. It follows the device until someone presses the button.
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
  document.addEventListener("DOMContentLoaded", apply); // now the buttons are there
  device.addEventListener("change", apply);
  document.addEventListener("click", (/** @type {any} */ e) => {
    if (!e.target.closest(".theme")) return;
    chosen = root.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("theme", chosen); } catch { /* it lasts until the page closes */ }
    apply();
  });
})();
