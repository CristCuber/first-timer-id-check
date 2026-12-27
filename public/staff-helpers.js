// The helpers of a competition and their codes, for managers.
import { $, api, dates, dayAfter, h } from "./dom.js";
import { T, country, put, say, t } from "./lang.js";
import { post, problem, state, when } from "./staff-state.js";
import { failed, refresh, sync } from "./staff.js";

// Helpers cannot get birth dates from WCA, so a manager's browser leaves a
// copy for them, for this competition's first-timers only.
export async function shareBirthdates() {
  if (!state.data?.manager || !state.data.helpers.length) return;
  /** @type {BirthdatesRequest} */
  const list = state.wcif.filter((p) => p.birthdate).map((p) => [p.wcaUserId, p.birthdate]);
  await api(`/api/staff/competitions/${state.comp.id}/birthdates`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(list),
  }).catch(() => problem("Could not share the birth dates with the helpers. Try reloading this page."));
}

// The helpers dialog shows one of three sections: main, add or code.
/** @param {"main" | "add" | "code"} view */
function helperView(view, title = T("Helpers")) {
  for (const v of ["main", "add", "code"]) $(`helpers-${v}`).hidden = v !== view;
  $("add-bar").hidden = view !== "add";
  put($("helpers-title"), title);
  $("helper-error").hidden = true;
  removing = null;
  if (view === "main") drawHelpers();
  sync();
}
// From adding someone or from their code to the list of helpers.
export function helperBack() {
  if (!$("helpers-main").hidden) return false;
  forgetCode();
  helperView("main");
  return true;
}
/** @param {any} e */
function helperFailed(e) {
  if (e.status === 401) { $("helpers").close(); return failed(e); }
  say("helper-error", e.code === "closed" ? "This competition is over, so no code can be made." : "Not saved. Try again.");
}

/** @param {Helper} p */
function codeState(p) {
  if (p.signedIn) return h("span.chip.ok", T("Signed in"));
  return p.codeUntil > Date.now() ? h("span.chip.wait", T("Code not used yet")) : h("span.chip.unsent", T("Code expired"));
}
/** @type {number | null} */
let removing; // the helper who is about to be removed
/** @param {Helper} p */
function helperRow(p) {
  const byCode = p.userId < 0;
  const facts = () => [
    ...(byCode
      ? [t("With a code"), p.signedIn ? t("signed in {when}", { when: when(p.signedIn) }) : p.codeUntil > Date.now() && t("valid until {when}", { when: when(p.codeUntil) })]
      : [t("WCA account"), p.wcaId]),
    t("added by {name}", { name: p.by }),
  ].filter(Boolean).join(" · ");
  if (removing === p.userId) {
    return h("li.ask",
      h("span", h("b", T("Remove {name}?", { name: p.name })), h("div.small", T("They are signed out at once."))),
      h("span.actions",
        h("button", { type: "button", onclick: () => askToRemove(null) }, T("Keep")),
        h("button.danger", { type: "button", "aria-label": T("Remove {name}", { name: p.name }), onclick: (e) => removeHelper(e.target, p) }, T("Remove"))));
  }
  return h("li",
    h("span", h("b", p.name), " ", byCode && codeState(p), h("div.small", facts)),
    h("span.actions",
      byCode && h("button", { type: "button", "aria-label": T("New code for {name}", { name: p.name }), onclick: (e) => renewCode(e.target, p) }, T("New code")),
      h("button", { type: "button", "aria-label": T("Remove {name}", { name: p.name }), onclick: () => askToRemove(p.userId) }, T("Remove"))));
}
/** @param {number | null} id */
function askToRemove(id) {
  removing = id;
  drawHelpers();
  $("helpers-list").querySelector(".ask button")?.focus();
}
export function drawHelpers() {
  const { deletedOn } = state.data;
  put($("helpers-about"), T("Helpers see the ID photos, names, nationalities and birth dates of first-timers at {name}, but no emails or phone numbers. Those with a code have access until the end of {code}, those with a WCA account until {wca}.",
    { name: state.comp.name, code: () => dates(dayAfter(state.comp.end)), wca: () => dates(deletedOn) }));
  $("helpers-list").replaceChildren(...(state.data.helpers.length ? state.data.helpers.map(helperRow) : [h("li", T("No helpers yet"))]));
}

const helpersUrl = () => `/api/staff/competitions/${state.comp.id}/helpers`;
// Runs one change with its button switched off, then loads the new list.
/** @param {any} button @param {() => Promise<any>} work */
async function changeHelpers(button, work) {
  button.disabled = true;
  $("helper-error").hidden = true;
  try {
    const result = await work();
    await refresh();
    return result;
  } catch (e) {
    helperFailed(e);
  } finally {
    button.disabled = false;
  }
}
/** @param {any} button @param {Helper} p */
async function removeHelper(button, p) {
  if (await changeHelpers(button, () => api(`${helpersUrl()}/${p.userId}`, { method: "DELETE" }))) drawHelpers();
}
/** @param {any} button @param {WcaUser} p */
async function addWithAccount(button, p) {
  if (!(await changeHelpers(button, () => post(helpersUrl(), /** @satisfies {HelperRequest} */ ({ userId: p.id }))))) return;
  await shareBirthdates();
  helperView("main");
}
/** @param {any} button @param {Helper} p */
async function renewCode(button, p) {
  if (p.signedIn && !confirm(t("The device that {name} uses now will be signed out at once. Make a new code?", { name: p.name }))) return;
  const made = await changeHelpers(button, () => post(`${helpersUrl()}/${p.userId}/code`, {}));
  if (made) showCode(p.name, made);
}
$("add-code").onsubmit = async (e) => {
  e.preventDefault();
  const name = $("helper-name").value.trim();
  if (name.length < 2) {
    say("helper-error", "Enter the helper's real name first");
    return $("helper-name").focus();
  }
  const made = await changeHelpers($("helper-make"), () => post(helpersUrl(), /** @satisfies {HelperRequest} */ ({ name })));
  if (!made) return;
  await shareBirthdates();
  showCode(name, made);
};

let codeLink = "";
/** @param {string} name @param {MadeCode} made */
function showCode(name, made) {
  codeLink = made.link;
  $("code-text").textContent = made.code;
  $("code-qr").src = URL.createObjectURL(new Blob([made.qr], { type: "image/svg+xml" }));
  put($("code-copy"), T("Copy the link"));
  helperView("code", T("Code for {name}", { name }));
  $("helpers-title").focus();
}
function forgetCode() {
  URL.revokeObjectURL($("code-qr").src);
  $("code-qr").removeAttribute("src");
  $("code-text").textContent = codeLink = "";
}
$("code-copy").onclick = async () => {
  const copied = await navigator.clipboard.writeText(codeLink).then(() => true, () => false);
  put($("code-copy"), T(copied ? "Copied" : "Could not copy. Scan the QR or type the code instead."));
};
$("code-done").onclick = $("add-back").onclick = helperBack;
$("helpers").onclose = () => { forgetCode(); sync(); };
$("helpers").oncancel = (e) => helperBack() && e.preventDefault(); // Esc, and Android's back button

/** @param {"wca" | "code"} kind */
function chooseKind(kind) {
  for (const k of ["wca", "code"]) {
    $(`kind-${k}`).setAttribute("aria-pressed", String(k === kind));
    $(`add-${k}`).hidden = k !== kind;
  }
  $("helper-error").hidden = true;
}
$("kind-wca").onclick = () => chooseKind("wca");
$("kind-code").onclick = () => chooseKind("code");
$("helper-new").onclick = () => {
  $("helper-q").value = $("helper-name").value = "";
  $("helper-results").replaceChildren();
  chooseKind("wca");
  helperView("add", T("Add a helper#title"));
};

/** @type {ReturnType<typeof setTimeout>} */
let typing;
$("helper-q").oninput = () => {
  clearTimeout(typing);
  $("helper-results").replaceChildren();
  const q = $("helper-q").value.trim();
  if (q.length < 3) return;
  typing = setTimeout(async () => {
    /** @type {{ result: WcaUser[] } | null} */
    const found = await api(`/api/staff/competitions/${state.comp.id}/people?q=${encodeURIComponent(q)}`).catch(() => /** @type {any} */ (null));
    if (q !== $("helper-q").value.trim()) return;
    const added = new Set(state.data.helpers.map((p) => p.userId));
    const people = found?.result.slice(0, 8);
    $("helper-results").replaceChildren(...(!people ? [h("li", T("The search failed. Try again."))] : !people.length ? [h("li", T("No matching WCA account"))] : people.map((p) =>
      h("li", h("span", h("b", p.name), h("div.small", () => `${p.wca_id ?? t("No WCA ID yet")} · ${country(p.country_iso2)}`)),
        h("button", { type: "button", disabled: added.has(p.id), "aria-label": T("Add {name}", { name: p.name }), onclick: (e) => addWithAccount(e.target, p) }, T(added.has(p.id) ? "Added" : "Add"))))));
  }, 350);
};
$("helpers-open").onclick = () => {
  helperView("main");
  $("helpers").showModal();
  sync();
};
$("helpers-close").onclick = () => $("helpers").close();
