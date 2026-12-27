// The staff page: signing in, loading, the back button, the QR code, the Excel
// file and the guide. The other parts are in staff-*.js.
import { POSTER } from "./config.js";
import { $, api, followBack, h, newcomers } from "./dom.js";
import { load, show } from "./guide.js";
import { T, country, put, say, t } from "./lang.js";
import { DETAILS, STATUS, post, problem, state } from "./staff-state.js";
import { eraseBack } from "./staff-erase.js";
import { drawHelpers, helperBack, shareBirthdates } from "./staff-helpers.js";
import { build } from "./staff-list.js";
import { drawPanel, remarkText, remarks, toList, typedName } from "./staff-person.js";
import { localTime, today } from "./time.js";
import { xlsx } from "./xlsx.js";

const query = new URLSearchParams(location.search);
/** @type {StaffCompetition[]} */
let comps = [];
let byCode = false; // signed in with a code, not with a WCA account
/** @param {TextKey | null} [message] */
function login(message) {
  // Nothing about the competitors stays on the screen, or in the page.
  state.open = state.draft = null;
  state.drafts.clear();
  $("app").hidden = $("panel").hidden = true;
  $("panel").replaceChildren();
  $("rows").replaceChildren();
  $("held-list").replaceChildren();
  $("helpers").close();
  $("erase").close();
  $("saved").hidden = true;
  for (const id of ["saved-text", "erase-title", "erase-type"]) put($(id)); // these hold a name
  $("login").hidden = false;
  $("login-link").href = "/auth/login" + (state.comp ?? query.get("c") ? `?c=${encodeURIComponent(state.comp?.id ?? query.get("c"))}` : "");
  say("login-error", message);
  sync();
}
/** @param {any} e */
export const failed = (e) => {
  if (e.status === 401) return login(state.data ? "You have been signed out. Please sign in again." : null);
  if (e.status === 403) return login("You no longer have access to this competition. If you are still helping, ask a delegate or organizer.");
  problem(e.status === 0 ? "No internet connection. This page may be out of date." : "Could not load the data. It will try again by itself.");
};

async function start() {
  // A helper's link. The code is used only when they press the button.
  const code = new URLSearchParams(location.hash.slice(1)).get("code");
  if (code) {
    history.replaceState(null, "", location.pathname + location.search);
    $("code").value = code;
    return login();
  }
  const err = query.get("login");
  if (err) return login(err === "login_not_set_up" ? "Sign-in has not been set up on this site yet" : "Could not sign in. Try again.");
  /** @type {Me} */
  let me;
  try {
    me = await api("/api/staff/me");
  } catch (e) {
    return login(e.status === 401 ? null : "Could not reach WCA. Try again.");
  }
  $("app").hidden = false;
  $("me").textContent = $("menu-name").textContent = me.name;
  byCode = me.code;
  comps = me.competitions;
  if (!comps.length) {
    $("desk").hidden = true;
    return problem("You are not a delegate, organizer or helper of any competition around now.");
  }
  $("switch").hidden = comps.length < 2;
  $("comp").replaceChildren(...comps.map((c) => h("option", { value: c.id }, c.name)));
  choose(comps.find((c) => c.id === query.get("c")) ?? comps.find((c) => c.end >= today()) ?? comps.at(-1));
  setInterval(() => document.hidden || state.saving || $("app").hidden || refresh(), 20_000);
}

// The phone's back button does the same as the bar at the top.
export const sync = followBack(
  () => ($("guide").open ? 1 : 0) + ($("app").hidden ? 0 : (state.open ? 1 : 0) + ($("qr").open ? 1 : 0) + ($("helpers").open ? ($("helpers-main").hidden ? 2 : 1) : 0) + ($("erase").open ? ($("erase-ask").hidden ? 2 : 1) : 0)),
  () => {
    if ($("guide").open) $("guide").close();
    else if ($("qr").open) $("qr").close();
    else if ($("erase").open) eraseBack();
    else if (!$("helpers").open) toList();
    else if (!helperBack()) $("helpers").close();
  },
);
const setUrl = () => state.comp && history.replaceState(history.state, "", `/staff?c=${state.comp.id}`);
addEventListener("popstate", setUrl);

/** @param {StaffCompetition} c */
async function choose(c) {
  state.comp = c;
  $("saved").hidden = true;
  $("comp").value = c.id;
  $("job-name").textContent = c.name;
  setUrl();
  state.data = state.open = state.draft = null;
  state.wcif = [];
  state.people = [];
  state.listed = false;
  state.filter = "all";
  state.drafts.clear();
  sync();
  $("q").value = "";
  put($("left"), T("Loading…"));
  $("facts").textContent = "";
  $("tabs").replaceChildren();
  $("rows").replaceChildren();
  $("none").hidden = true;
  drawPanel();
  $("helpers-open").hidden = $("export").hidden = $("flood").hidden = $("held").hidden = true;
  await refresh(true);
}
$("comp").onchange = () => choose(comps.find((c) => c.id === $("comp").value));

export async function refresh(all = false) {
  const c = state.comp;
  try {
    /** @type {Desk} */
    const d = await api(`/api/staff/competitions/${c.id}`);
    // Only managers get birth dates from WCA. Helpers read the public list.
    const source = d.manager ? "/api/staff/competitions" : "/api/competitions";
    /** @type {Wcif | null | undefined} */
    const w = all || !state.wcif.length || state.data?.manager !== d.manager
      ? await api(`${source}/${c.id}/wcif`).catch((e) => { if (e.status === 401) throw e; }) : null;
    if (c !== state.comp || state.saving) return; // someone switched or pressed a button meanwhile
    const before = JSON.stringify(state.data);
    state.data = d;
    if (w) {
      state.wcif = newcomers(w);
      state.listed = true;
      shareBirthdates();
    }
    $("helpers-open").hidden = $("export").hidden = !d.manager;
    problem(state.wcif.length || w ? "" : "Could not load the names from WCA. You see only the people who have sent their details.");
    if (w || before !== JSON.stringify(d)) {
      build();
      if ($("helpers").open && !$("helpers-main").hidden) drawHelpers();
    }
  } catch (e) {
    if (c === state.comp) failed(e);
  }
}

/** @param {Time | undefined} t */
const stamp = (t) => (t ? localTime(t).slice(0, 16) : "");
$("export").onclick = () => {
  const columns = /** @type {[TextKey, number][]} */ ([["Name on WCA", 34], ["Name on the document", 28], ["Nationality", 14], ["Email", 30], ["Phone number", 16], ["Last sent", 18], ["Times sent", 16], ["Status", 16], ["Does not match", 22], ["Remark", 44], ["Checked by", 24], ["Checked at", 18]]).map(([name, width]) => /** @type {[string, number]} */ ([t(name), width]));
  const rows = state.people.map((p) => [
    p.name, typedName(p, p.last), p.wca ? country(p.wca.countryIso2) : "", p.last?.email, p.last?.phone, stamp(p.last?.at), p.sent.length,
    t(STATUS[p.status]), p.check?.reasons.filter((r) => DETAILS[r]).map((r) => t(DETAILS[r])).join(", "),
    p.check && remarks(p.check).filter(([, text]) => text).map(remarkText).join(" · "), p.check?.by, stamp(p.check?.at),
  ]);
  const url = URL.createObjectURL(xlsx(t("First-timers"), columns, rows));
  h("a", { href: url, download: `first-timers-${state.comp.id}.xlsx` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

$("poster").append(...POSTER.map(({ lang, text }, i) => h(i ? "p" : "p.qr-lead", { lang }, text)));
$("qr-open").onclick = () => {
  const link = `${location.origin}/?c=${state.comp.id}`;
  $("qr-img").src = `/api/competitions/${state.comp.id}/qr`;
  $("qr-name").textContent = state.comp.name;
  $("qr-link").textContent = link;
  $("qr").showModal();
  sync();
};
$("qr").onclose = sync;

// The guide opens over the page, so that whoever is checking comes back to the
// same person with everything they typed.
/** @type {Promise<any> | null} */
let guide;
/** @param {"checker" | "manager"} kind */
export async function openGuide(kind) {
  $("account-menu").hidePopover();
  $("guide").showModal();
  sync();
  say("guide-error", "");
  try {
    const page = await (guide ??= load());
    show(page, kind);
    $("guide").append(page);
    $("guide").scrollTop = 0;
  } catch {
    guide = null;
    say("guide-error", "Could not load the guide. Try again.");
  }
}
$("login").querySelector(".guide-link").onclick = () => openGuide("checker");
$("menu-guide").onclick = () => openGuide(state.data?.manager ? "manager" : "checker");
$("guide-back").onclick = () => $("guide").close();
$("guide").onclose = sync;
$("qr-close").onclick = () => $("qr").close();
$("qr-print").onclick = () => print();
addEventListener("hashchange", () => location.hash.startsWith("#code=") && location.reload());
$("code-form").onsubmit = async (e) => {
  e.preventDefault();
  $("code-go").disabled = true;
  try {
    const { competition } = await post("/auth/code", /** @satisfies {CodeRequest} */ ({ code: $("code").value }));
    location.href = `/staff?c=${competition}`;
  } catch (e) {
    $("code-go").disabled = false;
    login(e.status === 404 ? "This code is wrong, has expired or has been used. Ask a delegate or organizer for a new one."
      : e.status === 429 ? "Too many tries. Wait 1 minute, then try again." : "Could not sign in. Try again.");
  }
};
$("logout").onclick = async () => {
  if (byCode && !confirm(t("Your code worked only once. If you sign out, you need a new code to come back. Sign out?"))) return;
  await api("/auth/logout", { method: "POST" }).catch(() => {});
  location.href = "/staff";
};

start();
