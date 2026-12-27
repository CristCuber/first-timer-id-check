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
  put($("flood"), many && T("ได้รับฟอร์ม {forms} ใบ แต่มีผู้แข่งใหม่ {people} คน อาจมีคนส่งก่อกวน ให้ตรวจจากคนในรายชื่อ WCA ซึ่งอยู่ด้านบน", { forms, people: state.wcif.length }));
  $("flood").hidden = !many;
}

// What waits to be deleted, for delegates only.
function drawHeld() {
  const held = state.data.deletions ?? [];
  $("held").hidden = !held.length;
  put($("held-title"), T("รอลบ {n} รายการ", { n: held.length }));
  redraw($("held-list"), ...held.map((d) => {
    const name = state.wcif.find((p) => `u${p.wcaUserId}` === d.person)?.name ?? d.name ?? d.person;
    return h("li",
      h("span", h("b", name),
        h("div.small", T("ฟอร์ม {n} ใบ · สั่งโดย {name} {when}", { n: d.forms, name: d.by, when: () => when(d.at) })),
        h("div", T("ลบถาวร {when}", { when: () => when(d.deleteAt) }))),
      h("button", { type: "button", "data-key": d.id, "aria-label": T("ยกเลิกการลบ {name}", { name }), onclick: (e) => keep(e.target, d.id) }, T("ยกเลิกการลบ")));
  }));
}

export function draw() {
  drawFlood();
  drawHeld();
  /** @param {Status} s */
  const count = (s) => state.people.filter((p) => p.status === s).length;
  const [waiting, unsent, ok] = /** @type {Status[]} */ (["wait", "unsent", "ok"]).map(count);
  put($("left"), T(!state.people.length ? "งานนี้ยังไม่มีผู้แข่งใหม่" : waiting ? "รอตรวจ {n} คน" : ok === state.people.length ? "ตรวจครบทุกคนแล้ว" : "ตอนนี้ไม่มีคนรอตรวจ", { n: waiting }));
  const { length: n } = state.people, { deletedOn } = state.data;
  const gone = deletedOn > today() ? "รูปและข้อมูลที่กรอกจะถูกลบวันที่ {date}" : "ลบรูปและข้อมูลที่กรอกแล้วเมื่อ {date}";
  put($("facts"), n && T("ยังไม่ส่ง {unsent} · ต้องตามต่อ {follow} · ตรวจแล้ว {ok} จาก {n} คน", { unsent, follow: n - waiting - unsent - ok, ok, n }));
  put($("gone"), T(gone, { date: () => dates(deletedOn) }));
  redraw($("tabs"), ...[["all", "ทั้งหมด"], ...Object.entries(STATUS)].map(([k, label]) =>
    h("button", { type: "button", "data-key": k, "aria-pressed": String(state.filter === k), onclick: () => { state.filter = /** @type {State["filter"]} */ (k); draw(); } }, () => `${t(label)} ${k === "all" ? n : count(/** @type {Status} */ (k))}`)));
  const q = $("q").value.trim().toLowerCase();
  const rows = state.people.filter((p) => (state.filter === "all" || p.status === state.filter) && (p.name + " " + (p.last?.docName ?? "")).toLowerCase().includes(q));
  redraw($("rows"), ...rows.map((p) =>
    h(p === state.open ? "tr.on" : "tr",
      h("th", { scope: "row" }, h("button", { type: "button", "data-key": p.key, onclick: () => openPerson(p) }, p.name), !p.wca && h("div.small", T("ไม่อยู่ในรายชื่อของ WCA")),
        ["bad", "nodoc"].includes(p.status) && whyText(p.check) && h("div.small.why", () => whyText(p.check))),
      h("td", p.last ? () => when(p.last.at) : "–"),
      h("td", h(`span.chip.${p.status}`, T(STATUS[p.status]))))));
  $("none").hidden = !!rows.length;
  put($("none"), T(n ? "ไม่มีคนที่ตรงกับตัวกรองนี้" : "รายชื่อจะขึ้นเมื่อมีผู้แข่งที่ยังไม่มี WCA ID สมัครและได้รับการยืนยัน"));
}
$("q").oninput = draw;
