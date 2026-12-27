// The list of first-timers, with its filters and the bars above it.
import { $, dates, h } from "./dom.js";
import { T, put, t } from "./lang.js";
import { STATUS, redraw, state, when } from "./staff-state.js";
import { sync } from "./staff.js";
import { keep } from "./staff-erase.js";
import { drawPanel, openPerson, whyText } from "./staff-person.js";
import { today } from "./time.js";

// One entry per newcomer on WCA's list, then those who sent details without
// being on it.
export function build() {
  if (!state.data.manager) {
    const birthdates = new Map(state.data.birthdates.map((b) => [b.userId, b.birthdate]));
    for (const p of state.wcif) p.birthdate = birthdates.get(p.wcaUserId);
  }
  /** @type {Map<PersonKey, Pick<Person, "key" | "name" | "wca" | "sent">>} */
  const byPerson = new Map(state.wcif.map((p) => [`u${p.wcaUserId}`, { key: `u${p.wcaUserId}`, name: p.name, wca: p, sent: /** @type {Submission[]} */ ([]) }]));
  for (const s of state.data.submissions) {
    const key = s.userId ? `u${s.userId}` : `s${s.id}`;
    if (!byPerson.has(key)) byPerson.set(key, { key, name: s.wcaName, sent: [] });
    byPerson.get(key).sent.push(s); // newest first
  }
  const checks = new Map(state.data.checks.map((c) => [c.person, c]));
  state.people = [...byPerson.values()].map((p) => {
    const check = checks.get(p.key);
    const last = p.sent[0];
    /** @type {Status} */
    let status = check?.reasons.includes("nodoc") ? "nodoc" : check?.status ?? (last ? "wait" : "unsent");
    if ((status === "bad" || status === "nodoc") && last && last.at > check.at) status = "wait"; // sent a new document
    return { ...p, check, last, status };
  });
  if (state.open) {
    const now = state.people.find((p) => p.key === state.open.key);
    if (now && now.sent.length !== state.open.sent.length) state.version = 0;
    state.open = now;
    if (!state.open) state.draft = null;
    sync();
  }
  draw();
  drawPanel();
}

// Many more forms than first-timers: someone may be sending them on purpose.
// Only for managers: a helper cannot do anything about it.
const MANY = 50, TIMES = 3;
function drawFlood() {
  const forms = state.data.submissions.length;
  const many = state.data.manager && state.listed && forms > MANY && forms > TIMES * state.wcif.length;
  put($("flood"), many && T("{forms} forms have arrived for {people} first-time competitors. Someone may be sending them to disrupt. Check the people on WCA’s list, at the top.", { forms, people: state.wcif.length }));
  $("flood").hidden = !many;
}

// What waits to be deleted, for delegates only.
function drawHeld() {
  const held = state.data.deletions ?? [];
  $("held").hidden = !held.length;
  put($("held-title"), T("Waiting to be deleted: {n}", { n: held.length }));
  redraw($("held-list"), ...held.map((d) => {
    const name = state.wcif.find((p) => `u${p.wcaUserId}` === d.person)?.name ?? d.name ?? d.person;
    return h("li",
      h("span", h("b", name),
        h("div.small", T("Forms: {n} · asked by {name} {when}", { n: d.forms, name: d.by, when: () => when(d.at) })),
        h("div", T("Deleted for good {when}", { when: () => when(d.deleteAt) }))),
      h("button", { type: "button", "data-key": d.id, "aria-label": T("Cancel the deletion for {name}", { name }), onclick: (e) => keep(e.target, d.id) }, T("Cancel the deletion")));
  }));
}

export function draw() {
  drawFlood();
  drawHeld();
  /** @param {Status} s */
  const count = (s) => state.people.filter((p) => p.status === s).length;
  const [waiting, unsent, ok] = /** @type {Status[]} */ (["wait", "unsent", "ok"]).map(count);
  put($("left"), T(!state.people.length ? "No first-timers yet" : waiting ? "{n} to check" : ok === state.people.length ? "Everyone is checked" : "Nobody to check right now", { n: waiting }));
  const { length: n } = state.people, { deletedOn } = state.data;
  const gone = deletedOn > today() ? "Photos and details will be deleted on {date}" : "Photos and details were deleted on {date}";
  put($("facts"), n && T("Not sent {unsent} · To follow up {follow} · Checked {ok} of {n}", { unsent, follow: n - waiting - unsent - ok, ok, n }));
  put($("gone"), T(gone, { date: () => dates(deletedOn) }));
  redraw($("tabs"), .../** @type {[string, TextKey][]} */ ([["all", "All"], ...Object.entries(STATUS)]).map(([k, label]) =>
    h("button", { type: "button", "data-key": k, "aria-pressed": String(state.filter === k), onclick: () => { state.filter = /** @type {State["filter"]} */ (k); draw(); } }, () => `${t(label)} ${k === "all" ? n : count(/** @type {Status} */ (k))}`)));
  const q = $("q").value.trim().toLowerCase();
  const rows = state.people.filter((p) => (state.filter === "all" || p.status === state.filter) && (p.name + " " + (p.last?.docName ?? "")).toLowerCase().includes(q));
  redraw($("rows"), ...rows.map((p) =>
    h(p === state.open ? "tr.on" : "tr",
      h("th", { scope: "row" }, h("button", { type: "button", "data-key": p.key, onclick: () => openPerson(p) }, p.name), !p.wca && h("div.small", T("Not on WCA's list")),
        ["bad", "nodoc"].includes(p.status) && whyText(p.check) && h("div.small.why", () => whyText(p.check))),
      h("td", p.last ? () => when(p.last.at) : "–"),
      h("td", h(`span.chip.${p.status}`, T(STATUS[p.status]))))));
  $("none").hidden = !!rows.length;
  put($("none"), T(n ? "Nobody matches this filter" : "Names appear here once competitors without a WCA ID have registered and been accepted."));
}
$("q").oninput = draw;
