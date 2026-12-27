import { $, api, dates, dayAfter, followBack, h, newcomers, thaiDay } from "./dom.js";
import { load, show } from "./guide.js";
import { T, country, dateFormat, put, say, t } from "./lang.js";
import { xlsx } from "./xlsx.js";

/** @type {Record<Status, string>} */
const STATUS = { wait: "รอตรวจ", bad: "ต้องแก้ข้อมูล", nodoc: "รอเอกสาร", unsent: "ยังไม่ส่ง", ok: "ตรวจแล้ว" };
/** @type {Record<string, string>} */
const DETAILS = { name: "ชื่อ", country: "สัญชาติ", birthdate: "วันเกิด", other: "อื่น ๆ" };
const query = new URLSearchParams(location.search);
/** @type {StaffCompetition[]} */
let comps = [];
/** @type {StaffCompetition} */
let comp;
/** @type {WcaPerson[]} */
let wcif = [];
/** @type {Desk} */
let data;
/** @type {Person[]} */
let people = [];
/** @type {Person | null | undefined} */
let open;
let listed = false, filter = "all", version = 0, saving = false, byCode = false;
// What is being written about the open person, and what was left unsaved about
// others. It is only in the page's memory.
/** @type {Draft | null} */
let draft = null;
/** @type {Map<PersonKey, Draft>} */
const drafts = new Map();

const clock = dateFormat({ hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
const dayMonth = dateFormat({ day: "numeric", month: "short", timeZone: "Asia/Bangkok" });
/** @param {Time} time */
const when = (time) => (dayMonth(time) === dayMonth(Date.now()) ? "" : dayMonth(time) + " ") + clock(time);
/** @param {string} key */
const problem = (key) => say("problem", key);

/** @param {string | null} [message] */
function login(message) {
  // Nothing about the competitors stays on the screen, or in the page.
  open = draft = null;
  drafts.clear();
  $("app").hidden = $("panel").hidden = true;
  $("panel").replaceChildren();
  $("rows").replaceChildren();
  $("held-list").replaceChildren();
  $("helpers").close();
  $("erase").close();
  $("saved").hidden = true;
  for (const id of ["saved-text", "erase-title", "erase-type"]) put($(id)); // these hold a name
  $("login").hidden = false;
  $("login-link").href = "/auth/login" + (comp ?? query.get("c") ? `?c=${encodeURIComponent(comp?.id ?? query.get("c"))}` : "");
  say("login-error", message);
  sync();
}
/** @param {any} e */
const failed = (e) => {
  if (e.status === 401) return login(data ? "หมดเวลาการเข้าสู่ระบบ กรุณาเข้าใหม่" : null);
  if (e.status === 403) return login("คุณไม่มีสิทธิ์ดูงานนี้แล้ว ถ้ายังต้องช่วยตรวจ ให้ติดต่อ Delegate หรือผู้จัด");
  problem(e.status === 0 ? "ไม่มีสัญญาณอินเทอร์เน็ต ข้อมูลบนหน้านี้อาจไม่ใช่ล่าสุด" : "โหลดข้อมูลไม่สำเร็จ ระบบจะลองใหม่เอง");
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
  if (err) return login(err === "login_not_set_up" ? "ยังไม่ได้ตั้งค่าการเข้าสู่ระบบของเว็บนี้" : "เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง");
  /** @type {Me} */
  let me;
  try {
    me = await api("/api/staff/me");
  } catch (e) {
    return login(e.status === 401 ? null : "ติดต่อ WCA ไม่ได้ ลองอีกครั้ง");
  }
  $("app").hidden = false;
  $("me").textContent = $("menu-name").textContent = me.name;
  byCode = me.code;
  comps = me.competitions;
  if (!comps.length) {
    $("desk").hidden = true;
    return problem("ไม่พบงานที่คุณเป็น Delegate ผู้จัด หรือผู้ช่วยตรวจในช่วงนี้");
  }
  $("switch").hidden = comps.length < 2;
  $("comp").replaceChildren(...comps.map((c) => h("option", { value: c.id }, c.name)));
  choose(comps.find((c) => c.id === query.get("c")) ?? comps.find((c) => c.end >= thaiDay()) ?? comps.at(-1));
  setInterval(() => document.hidden || saving || $("app").hidden || refresh(), 20_000);
}

// The phone's back button does the same as the bar at the top.
const sync = followBack(
  () => ($("guide").open ? 1 : 0) + ($("app").hidden ? 0 : (open ? 1 : 0) + ($("qr").open ? 1 : 0) + ($("helpers").open ? ($("helpers-main").hidden ? 2 : 1) : 0) + ($("erase").open ? ($("erase-ask").hidden ? 2 : 1) : 0)),
  () => {
    if ($("guide").open) $("guide").close();
    else if ($("qr").open) $("qr").close();
    else if ($("erase").open) eraseBack();
    else if (!$("helpers").open) toList();
    else if (!helperBack()) $("helpers").close();
  },
);
const setUrl = () => comp && history.replaceState(history.state, "", `/staff?c=${comp.id}`);
addEventListener("popstate", setUrl);

/** @param {StaffCompetition} c */
async function choose(c) {
  comp = c;
  $("saved").hidden = true;
  $("comp").value = c.id;
  $("job-name").textContent = c.name;
  setUrl();
  [data, open, draft, wcif, listed, people, filter] = [null, null, null, [], false, [], "all"];
  drafts.clear();
  sync();
  $("q").value = "";
  put($("left"), T("กำลังโหลด…"));
  $("facts").textContent = "";
  $("tabs").replaceChildren();
  $("rows").replaceChildren();
  $("none").hidden = true;
  drawPanel();
  $("helpers-open").hidden = $("export").hidden = $("flood").hidden = $("held").hidden = true;
  await refresh(true);
}
$("comp").onchange = () => choose(comps.find((c) => c.id === $("comp").value));

async function refresh(all = false) {
  const c = comp;
  try {
    /** @type {Desk} */
    const d = await api(`/api/staff/competitions/${c.id}`);
    // Only managers get birth dates from WCA. Helpers read the public list.
    const source = d.manager ? "/api/staff/competitions" : "/api/competitions";
    /** @type {Wcif | null | undefined} */
    const w = all || !wcif.length || data?.manager !== d.manager
      ? await api(`${source}/${c.id}/wcif`).catch((e) => { if (e.status === 401) throw e; }) : null;
    if (c !== comp || saving) return; // someone switched or pressed a button meanwhile
    const before = JSON.stringify(data);
    data = d;
    if (w) {
      wcif = newcomers(w);
      listed = true;
      shareBirthdates();
    }
    $("helpers-open").hidden = $("export").hidden = !d.manager;
    problem(wcif.length || w ? "" : "โหลดรายชื่อจาก WCA ไม่ได้ ตอนนี้เห็นเฉพาะคนที่ส่งข้อมูลแล้ว");
    if (w || before !== JSON.stringify(d)) {
      build();
      if ($("helpers").open && !$("helpers-main").hidden) drawHelpers();
    }
  } catch (e) {
    if (c === comp) failed(e);
  }
}

// One entry per newcomer on WCA's list, then those who sent details without
// being on it.
function build() {
  if (!data.manager) {
    const birthdates = new Map(data.birthdates.map((b) => [b.userId, b.birthdate]));
    for (const p of wcif) p.birthdate = birthdates.get(p.wcaUserId);
  }
  /** @type {Map<PersonKey, Pick<Person, "key" | "name" | "wca" | "sent">>} */
  const byPerson = new Map(wcif.map((p) => [`u${p.wcaUserId}`, { key: `u${p.wcaUserId}`, name: p.name, wca: p, sent: /** @type {Submission[]} */ ([]) }]));
  for (const s of data.submissions) {
    const key = s.userId ? `u${s.userId}` : `s${s.id}`;
    if (!byPerson.has(key)) byPerson.set(key, { key, name: s.wcaName, sent: [] });
    byPerson.get(key).sent.push(s); // newest first
  }
  const checks = new Map(data.checks.map((c) => [c.person, c]));
  people = [...byPerson.values()].map((p) => {
    const check = checks.get(p.key);
    const last = p.sent[0];
    /** @type {Status} */
    let status = check?.reasons.includes("nodoc") ? "nodoc" : check?.status ?? (last ? "wait" : "unsent");
    if ((status === "bad" || status === "nodoc") && last && last.at > check.at) status = "wait"; // sent a new document
    return { ...p, check, last, status };
  });
  if (open) {
    const now = people.find((p) => p.key === open.key);
    if (now && now.sent.length !== open.sent.length) version = 0;
    open = now;
    if (!open) draft = null;
    sync();
  }
  draw();
  drawPanel();
}

// Replaces what is in an element. The keyboard and the screen reader stay at the
// button they were on, or go to the heading when that is gone.
/** @param {AnyElement} box @param {...any} children */
function redraw(box, ...children) {
  const was = box.contains(document.activeElement) && document.activeElement;
  box.replaceChildren(...children);
  if (!was) return;
  /** @param {any} el */
  const sign = (el) => el.id || el.dataset.key || el.textContent;
  const same = sign(was) && [...box.querySelectorAll(was.tagName)].find((el) => sign(el) === sign(was));
  (same || box.querySelector("h2"))?.focus({ preventScroll: true });
}

// Many more forms than first-timers: someone may be sending them on purpose.
// Only for managers: a helper cannot do anything about it.
const MANY = 50, TIMES = 3;
function drawFlood() {
  const forms = data.submissions.length;
  const many = data.manager && listed && forms > MANY && forms > TIMES * wcif.length;
  put($("flood"), many && T("ได้รับฟอร์ม {forms} ใบ แต่มีผู้แข่งใหม่ {people} คน อาจมีคนส่งก่อกวน ให้ตรวจจากคนในรายชื่อ WCA ซึ่งอยู่ด้านบน", { forms, people: wcif.length }));
  $("flood").hidden = !many;
}

// What waits to be deleted, for delegates only.
function drawHeld() {
  const held = data.deletions ?? [];
  $("held").hidden = !held.length;
  put($("held-title"), T("รอลบ {n} รายการ", { n: held.length }));
  redraw($("held-list"), ...held.map((d) => {
    const name = wcif.find((p) => `u${p.wcaUserId}` === d.person)?.name ?? d.name ?? d.person;
    return h("li",
      h("span", h("b", name),
        h("div.small", T("ฟอร์ม {n} ใบ · สั่งโดย {name} {when}", { n: d.forms, name: d.by, when: () => when(d.at) })),
        h("div", T("ลบถาวร {when}", { when: () => when(d.deleteAt) }))),
      h("button", { type: "button", "data-key": d.id, "aria-label": T("ยกเลิกการลบ {name}", { name }), onclick: (e) => keep(e.target, d.id) }, T("ยกเลิกการลบ")));
  }));
}

function draw() {
  drawFlood();
  drawHeld();
  /** @param {Status} s */
  const count = (s) => people.filter((p) => p.status === s).length;
  const [waiting, unsent, ok] = /** @type {Status[]} */ (["wait", "unsent", "ok"]).map(count);
  put($("left"), T(!people.length ? "งานนี้ยังไม่มีผู้แข่งใหม่" : waiting ? "รอตรวจ {n} คน" : ok === people.length ? "ตรวจครบทุกคนแล้ว" : "ตอนนี้ไม่มีคนรอตรวจ", { n: waiting }));
  const { length: n } = people, { deletedOn } = data;
  const gone = deletedOn > thaiDay() ? "รูปและข้อมูลที่กรอกจะถูกลบวันที่ {date}" : "ลบรูปและข้อมูลที่กรอกแล้วเมื่อ {date}";
  put($("facts"), n && T("ยังไม่ส่ง {unsent} · ต้องตามต่อ {follow} · ตรวจแล้ว {ok} จาก {n} คน", { unsent, follow: n - waiting - unsent - ok, ok, n }));
  put($("gone"), T(gone, { date: () => dates(deletedOn) }));
  redraw($("tabs"), ...[["all", "ทั้งหมด"], ...Object.entries(STATUS)].map(([k, label]) =>
    h("button", { type: "button", "data-key": k, "aria-pressed": String(filter === k), onclick: () => { filter = k; draw(); } }, () => `${t(label)} ${k === "all" ? n : count(/** @type {Status} */ (k))}`)));
  const q = $("q").value.trim().toLowerCase();
  const rows = people.filter((p) => (filter === "all" || p.status === filter) && (p.name + " " + (p.last?.docName ?? "")).toLowerCase().includes(q));
  redraw($("rows"), ...rows.map((p) =>
    h(p === open ? "tr.on" : "tr",
      h("th", { scope: "row" }, h("button", { type: "button", "data-key": p.key, onclick: () => openPerson(p) }, p.name), !p.wca && h("div.small", T("ไม่อยู่ในรายชื่อของ WCA")),
        ["bad", "nodoc"].includes(p.status) && whyText(p.check) && h("div.small.why", () => whyText(p.check))),
      h("td", p.last ? () => when(p.last.at) : "–"),
      h("td", h(`span.chip.${p.status}`, T(STATUS[p.status]))))));
  $("none").hidden = !!rows.length;
  put($("none"), T(n ? "ไม่มีคนที่ตรงกับตัวกรองนี้" : "รายชื่อจะขึ้นเมื่อมีผู้แข่งที่ยังไม่มี WCA ID สมัครและได้รับการยืนยัน"));
}
$("q").oninput = draw;

/** @param {Person | null} p */
function openPerson(p) {
  const written = draft && (draft.reasons.size || Object.values(draft.remark).some((text) => text.trim()));
  if (written) drafts.set(open.key, draft);
  document.activeElement?.blur(); // or drawPanel() would wait for the typing to end
  const from = open;
  open = p;
  if (p) $("saved").hidden = true; // it would cover the buttons
  draft = drafts.get(p?.key) ?? null;
  version = 0;
  draw();
  drawPanel();
  $("panel").scrollTop = 0;
  if (p) toHeading();
  else if (from) {
    const row = $("rows").querySelector(`[data-key="${from.key}"]`);
    if (row) row.focus();
    else $("left").focus({ preventScroll: true }); // the filter hides them now
  }
  sync();
}
const toHeading = () => $("panel").querySelector("h2")?.focus({ preventScroll: true });
// On a phone the person covers the list, so nothing in the list can be reached.
const phone = matchMedia("(max-width: 960px)");
function cover() {
  for (const el of document.querySelectorAll("#app > header, #desk > main")) el.inert = !!open && phone.matches;
}
phone.onchange = cover;
const toList = () => openPerson(null);

// What did not match and what was written about it, as [detail, text]. The text
// goes away with the photos, the details stay with the result.
/** @param {Check} check @returns {Noted[]} */
const remarks = (check) => /** @type {any[]} */ ([.../** @type {Detail[]} */ (check.reasons.filter((r) => DETAILS[r])).map((r) => [T(DETAILS[r]), check.remark[r]]), check.remark.note && ["", check.remark.note]]).filter(Boolean);
/** @param {Noted} remark */
const remarkText = ([detail, text]) => (detail && text ? `${detail()}: ${text}` : text ?? detail());
/** @param {Check} check */
const whyText = (check) => remarks(check).map(remarkText).join(" · ").replace(/ (?=\u0e46)/g, "\u00a0"); // no line starts with the sign that repeats a word

const longMonth = dateFormat({ month: "long", timeZone: "UTC" });
/** @param {Day} d */
const birthday = (d) => `${Number(d.slice(8))} ${longMonth(new Date(d))} ${d.slice(0, 4)}`;
// Who chose a name on the list did not type one, unless the two differ (forms
// from before the name field went away).
/** @param {Person} p @param {Submission | undefined} s */
const typedName = (p, s) => (s && (!s.userId || (p.wca && plain(s.docName) !== plain(p.name))) ? s.docName : "");
/** @param {string} name */
const plain = (name) => name.replace(/\s*\(.*\)\s*$/, "").replace(/\s+/g, " ").trim().toLowerCase();
/** @param {any[]} rows */
const facts = (rows) => h("dl", rows.filter((r) => r && r[1]).map(([k, v, differs]) => h(differs ? "div.differs" : "div", h("dt", k), h("dd", v))));

function drawPanel() {
  const p = open;
  // Someone is typing. A new document is shown all the same.
  if (draft && document.activeElement?.closest(".draft") && draft.sent === p.sent.length) return;
  $("panel").hidden = !p;
  cover();
  if (!p) return $("panel").replaceChildren();
  const fix = p.status === "bad" && data.manager; // helpers cannot change anything on WCA
  const s = p.sent[version];
  const differs = s && p.wca && plain(s.docName) !== plain(p.name);
  const typed = s && typedName(p, s);
  const contact = s && [[T("อีเมล"), s.email], [T("โทรศัพท์"), s.phone]];
  redraw($("panel"),
    ...[
      h("div.backbar", { id: "close" }, h("button", { type: "button", onclick: toList }, h("span", { "aria-hidden": "true" }, "‹"), h("span", T("กลับไปที่รายชื่อ")))),
      h("div", h("h2", { tabIndex: -1 }, p.name), h(`span.chip.${p.status}`, T(STATUS[p.status])),
        p.check && h("span.small", () => " " + t("โดย {name} {when}", { name: p.check.by, when: when(p.check.at) }))),
      p.check && !!remarks(p.check).length && h("div.remark", h("p.small", T(p.status === "wait" ? "หมายเหตุก่อนส่งเอกสารใหม่" : "หมายเหตุ")),
        remarks(p.check).map(([detail, text]) => h("p", detail && h("b", detail), detail && text ? ": " : "", text))),
      p.sent.length > 1 && h("div", h("p", T("ส่งมา {n} ครั้ง ดูให้แน่ใจว่าเป็นคนเดียวกัน", { n: p.sent.length })),
        h("div.versions", p.sent.map((x, i) => h("button", { type: "button", "aria-pressed": String(i === version), onclick: () => { version = i; drawPanel(); } }, () => `${i ? t("ครั้งที่ {n}", { n: p.sent.length - i }) : t("ล่าสุด")} · ${when(x.at)}`)))),
      s && h("a.photo", { href: `/api/staff/photos/${s.id}`, target: "_blank", rel: "noopener" }, h("img", { src: `/api/staff/photos/${s.id}`, alt: T("รูปเอกสาร กดเพื่อดูขนาดเต็ม") })),
      p.wca && draft?.kind !== "bad" && h("div", h("p.small", T("ข้อมูลในระบบ WCA ที่ต้องตรงกับเอกสาร")),
        facts([[T("ชื่อ"), p.name], [T("สัญชาติ"), () => country(p.wca.countryIso2)], [T("วันเกิด"), p.wca.birthdate ? () => birthday(p.wca.birthdate) : T("ถาม Delegate หรือผู้จัด")]])),
      typed && h("div", h("p.small", T("ข้อมูลที่ผู้แข่งกรอก")),
        facts([[T("ชื่อตามเอกสาร"), typed, differs]]),
        differs && h("p.small", T("ชื่อที่กรอกไม่ตรงกับชื่อใน WCA"))),
      !p.wca && h("p", T("คนนี้ไม่อยู่ในรายชื่อผู้แข่งใหม่ของ WCA ต้องตรวจข้อมูลในเว็บ WCA เอง")),
      !s && h("p", T("ยังไม่ได้ส่งข้อมูล ให้สแกน QR ของงานนี้ หรือตรวจจากเอกสารตัวจริงได้เลย")),
      ...(draft ? [draftForm(p)] : [
        fix && h("p", T("แก้ข้อมูลในเว็บ WCA ก่อน แล้วกดปุ่มนี้")),
        p.status !== "ok" && h("button.btn", { type: "button", onclick: () => mark(p, "ok") }, T(fix ? "แก้ใน WCA แล้ว" : "เห็นตัวจริงแล้ว ข้อมูลตรงกัน")),
        p.status !== "ok" && p.status !== "bad" && h("button.btn.plain", { type: "button", onclick: () => startDraft("bad") }, T("ไม่ตรง ต้องแก้ข้อมูล")),
        p.status === "unsent" && h("button.btn.plain", { type: "button", onclick: () => startDraft("nodoc") }, T("ไม่มีเอกสารมา")),
        p.check && p.status !== "wait" && h("button.btn.plain", { type: "button", onclick: () => startDraft(/** @type {Draft["kind"]} */ (p.status), p.check) }, T(remarks(p.check).length ? "แก้หมายเหตุ" : "เพิ่มหมายเหตุ")),
        p.check && h("button.btn.plain", { type: "button", onclick: () => mark(p, null) }, T("ยกเลิกผลตรวจ")),
      ]),
      contact?.some((r) => r[1]) && h("div", h("p.small", T("ติดต่อผู้แข่ง")), facts(contact)),
      h("button.guide-link", { type: "button", onclick: () => openGuide("checker") }, T("วิธีตรวจเอกสาร")),
      data.delegate && (s || p.check) && h("button.guide-link.erase-open", { type: "button", onclick: () => openErase(p) }, T("ลบข้อมูลของคนนี้")),
    ].filter(Boolean),
  );
  if (draft) draft.sent = p.sent.length;
}

// kind is the status that saving gives: "bad" ticks the details that do not
// match, "nodoc" and "ok" have a remark only.
/** @param {Draft["kind"]} kind @param {Check} [check] */
function startDraft(kind, check) {
  draft = { kind, reasons: new Set(check?.reasons.filter((r) => DETAILS[r])), remark: { ...check?.remark } };
  drawPanel();
  $("draft-title").focus({ preventScroll: true });
  $("panel").querySelector(".draft").scrollIntoView({ block: "nearest" });
}
function cancelDraft() {
  drafts.delete(open.key);
  document.activeElement?.blur();
  draft = null;
  drawPanel();
  toHeading();
}
/** @param {Person} p */
function saveDraft(p) {
  const { kind, reasons, remark } = draft;
  const none = kind === "bad" && !reasons.size;
  say("draft-error", none && "เลือกอย่างน้อย 1 ข้อ");
  const empty = kind === "bad" && reasons.has("other") && !remark.other?.trim();
  if (empty) {
    otherWrong(true);
    return $("draft-other").focus();
  }
  if (!none) mark(p, kind === "ok" ? "ok" : "bad", kind === "nodoc" ? ["nodoc"] : [...reasons], remark);
}

const optional = () => h("span.small", T("(ไม่บังคับ)"));
/** @param {keyof Remark} key */
const field = (key) => ({ id: `draft-${key}`, maxLength: 200, value: draft.remark[key] ?? "", oninput: (/** @type {any} */ e) => { draft.remark[key] = e.target.value; } });
/** @param {Person} p */
function draftForm(p) {
  const { kind } = draft;
  return h("form.draft", { onsubmit: (e) => { e.preventDefault(); saveDraft(p); } },
    h("h3", { id: "draft-title", tabIndex: -1 }, T({ bad: "เลือกข้อมูลที่ไม่ตรงกับเอกสาร", nodoc: "ไม่มีเอกสารมา", ok: "หมายเหตุ" }[kind])),
    kind === "bad" && h("div.details", { role: "group", "aria-labelledby": "draft-title" }, /** @type {Detail[]} */ (Object.keys(DETAILS)).map((k) => detailRow(p, k))),
    kind === "nodoc" && h("div",
      h("p", T("1. ให้ผู้แข่งบอกชื่อและวันเกิดเอง แล้วเทียบกับข้อมูลด้านบน")),
      h("p", thaiDay() > dayAfter(comp.end) ? T("2. แจ้งให้ส่งเอกสารให้ Delegate ทางอีเมล เพราะฟอร์มปิดแล้ว") : T("2. แจ้งให้ส่งเอกสารในเว็บภายในวันที่ {date}", { date: () => dates(dayAfter(comp.end)) }))),
    kind !== "bad" && h("label", T("หมายเหตุ"), " ", optional(),
      h("textarea", { ...field("note"), placeholder: T(kind === "nodoc" ? "เช่น ลืมบัตรไว้ที่บ้าน" : "เช่น ใช้สูติบัตร ผู้ปกครองยืนยันตัวสะกดแล้ว") })),
    h("p.small", T("อย่าใส่เลขบัตรหรือเบอร์โทร ผู้แข่งขอดูข้อความนี้ได้")),
    h("p.error", { id: "draft-error", role: "alert", hidden: true }),
    h("div.two",
      h("button.btn.plain", { type: "button", onclick: cancelDraft }, T("ยกเลิก")),
      h("button.btn", T(kind === "nodoc" ? "ยืนยันแล้ว" : "บันทึก"))));
}
/** @param {boolean} wrong */
function otherWrong(wrong) {
  $("draft-other").setAttribute("aria-invalid", String(wrong));
  $("other-error").hidden = !wrong;
}
// One of WCA's details, with a checkbox and room for what the document says.
/** @param {Person} p @param {Detail} key */
function detailRow(p, key) {
  const now = /** @type {{ [key in Detail]?: any }} */ ({ name: p.name, country: p.wca && (() => country(p.wca.countryIso2)), birthdate: p.wca?.birthdate && (() => birthday(p.wca.birthdate)) })[key];
  const input = h("input", { type: "text", autocomplete: "off", ...field(key) });
  if (key === "other") {
    input.setAttribute("aria-describedby", "other-error");
    input.addEventListener("input", () => otherWrong(false));
  }
  const more = h("div.more", { hidden: !draft.reasons.has(key) },
    h("label", { htmlFor: input.id }, T(key === "other" ? "ต้องแก้อะไร" : "ในเอกสารเป็น"), " ", key !== "other" && optional()), input,
    key === "other" && h("p.wrong", { id: "other-error", hidden: true }, T("เขียนว่าต้องแก้อะไร")));
  /** @param {any} e */
  const tick = (e) => {
    draft.reasons[e.target.checked ? "add" : "delete"](key);
    say("draft-error", "");
    more.hidden = !e.target.checked;
    if (e.target.checked) input.focus();
  };
  return h("div",
    h("label.check", h("input", { type: "checkbox", checked: draft.reasons.has(key), onchange: tick }),
      h("span", now ? h("span.small", T(DETAILS[key])) : T(DETAILS[key]), now && h("b", now))),
    more);
}

/** @param {StaffCompetition} c @param {Person} p @param {{ status: CheckStatus | null, reasons?: Reason[], remark?: Remark }} check */
const sendCheck = (c, p, { status, reasons, remark }) => api(`/api/staff/competitions/${c.id}/checks`, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(/** @satisfies {CheckRequest} */ ({ person: p.key, status, reasons, remark })),
});

/** @type {ReturnType<typeof setTimeout>} */
let hiding;
/** @param {Live} text @param {(() => void) | null} undo */
function showSaved(text, undo) {
  put($("saved-text"), text);
  $("undo").hidden = !undo;
  $("undo").onclick = undo;
  $("saved").hidden = false;
  clearTimeout(hiding);
  hiding = setTimeout(() => { $("saved").hidden = true; }, 12_000);
}
// p is the person as they were before the result.
/** @param {StaffCompetition} c @param {Person} p */
const undoCheck = (c, p) => async function undo() {
  if (saving) return;
  saving = true;
  $("saved").hidden = true;
  try {
    await sendCheck(c, p, p.check ?? { status: null });
  } catch (e) {
    if (e.status === 401) return failed(e);
    showSaved(T("เลิกทำไม่สำเร็จ ลองอีกครั้ง"), undo);
  } finally {
    saving = false;
  }
  await refresh();
};

/** @param {Person} p @param {CheckStatus | null} status @param {Reason[]} [reasons] @param {Remark} [remark] */
async function mark(p, status, reasons = [], remark = {}) {
  if (saving) return;
  saving = true;
  for (const b of $("panel").querySelectorAll("button")) b.disabled = true;
  try {
    await sendCheck(comp, p, { status, reasons, remark });
    saving = false;
    drafts.delete(p.key);
    draft = null;
    await refresh();
    if ($("app").hidden) return;
    if (document.activeElement === document.body) toHeading(); // the button is gone
    if (!status) return;
    // On a phone the person covers the list, and the next one is waiting.
    if (open?.key === p.key && phone.matches) toList();
    const now = STATUS[reasons.includes("nodoc") ? "nodoc" : status];
    // After a new document the old result cannot come back: it would count as newer.
    const undo = p.check && p.status === "wait" ? null : undoCheck(comp, p);
    showSaved(T("บันทึกแล้ว: {name} · {status}", { name: p.name, status: T(now) }), undo);
  } catch (e) {
    saving = false;
    if (e.status === 401) return failed(e);
    document.activeElement?.blur();
    drawPanel(); // with what was typed
    const error = h("p.error", { role: "alert" }, T("บันทึกไม่สำเร็จ ลองกดอีกครั้ง"));
    $("panel").append(error); // next to the buttons
    error.scrollIntoView({ block: "nearest" });
  }
}

// Deleting what one person sent, for delegates. The dialog keeps the person as
// they were when it opened: the server refuses when a form has changed since.
/** @type {Erasing} */
let erasing;
/** @param {string} name */
const bare = (name) => name.replace(/\s*\(.*\)\s*$/, "").trim() || name;
/** @param {string} name */
const typedAs = (name) => plain(bare(name)).normalize("NFC").replace(/[’‘`´]/g, "'"); // phones type curly ones
/** @param {StaffCompetition} c */
const deletionsUrl = (c) => `/api/staff/competitions/${c.id}/deletions`;

/** @param {Person} p */
function openErase(p) {
  erasing = { comp, p, forms: new Set(), check: false };
  /** @param {Live} label @param {string | Live | false} small @param {(on: boolean) => void} onchange */
  const row = (label, small, onchange) => h("label.check", h("input", { type: "checkbox", onchange: (e) => onchange(e.target.checked) }), h("span", label, small && h("span.small", small)));
  $("erase-forms").replaceChildren(...[
    ...p.sent.map((s) => row(() => t("ฟอร์มที่ส่ง {when}", { when: when(s.at) }), [s.email, s.phone, typedName(p, s)].filter(Boolean).join(" · "),
      (on) => erasing.forms[on ? "add" : "delete"](s.id))),
    // Without a place on WCA's list, the result always goes with the form.
    p.key[0] === "u" && p.check && row(T("ลบผลตรวจด้วย"), comp.end >= thaiDay() && T("ต้องตรวจคนนี้ใหม่"), (on) => { erasing.check = on; }),
  ].filter(Boolean));
  $("erase-emails").hidden = new Set(p.sent.map((s) => s.email.toLowerCase())).size < 2;
  $("erase-known").checked = false;
  eraseView("ask");
  $("erase").showModal();
  $("erase-title").focus();
  sync();
}
/** @param {"ask" | "sure"} view */
function eraseView(view) {
  for (const v of ["ask", "sure"]) $(`erase-${v}`).hidden = v !== view;
  put($("erase-title"), view === "ask" ? T("ลบข้อมูลของ {name}", { name: erasing.p.name }) : T("ยืนยันการลบ"));
  say("erase-error", "");
}
function eraseBack() {
  if (!$("erase-ask").hidden) return $("erase").close();
  eraseView("ask");
  $("erase-title").focus();
  sync();
}
/** @param {string} key */
function eraseFailed(key) {
  say("erase-error", key);
  $("erase").scrollTop = 0;
}
$("erase-ask").onsubmit = (e) => {
  e.preventDefault();
  const { p, forms, check } = erasing;
  if (!forms.size && !check) return eraseFailed("เลือกสิ่งที่จะลบอย่างน้อย 1 ข้อ");
  if (!$("erase-known").checked) return eraseFailed("ยืนยันตัวผู้ขอก่อน แล้วติ๊กข้อสุดท้าย");
  const result = p.check && (check || p.key[0] === "s");
  put($("erase-goes"), T(result ? "จะลบรูปและฟอร์ม {n} ใบ วันเกิด หมายเหตุ และผลตรวจ" : "จะลบรูปและฟอร์ม {n} ใบ วันเกิด และหมายเหตุ", { n: forms.size }));
  $("erase-stays").hidden = result || !p.check;
  $("erase-early").hidden = comp.end < thaiDay();
  put($("erase-type"), T("พิมพ์ {name} เพื่อยืนยัน", { name: bare(p.name) }));
  $("erase-name").value = "";
  $("erase-go").disabled = true;
  eraseView("sure");
  $("erase-name").focus();
  sync();
};
const nameTyped = () => typedAs($("erase-name").value) === typedAs(erasing.p.name);
$("erase-name").oninput = () => { $("erase-go").disabled = !nameTyped(); };
$("erase-sure").onsubmit = async (e) => {
  e.preventDefault();
  if (!nameTyped() || $("erase-go").disabled) return;
  $("erase-go").disabled = true;
  const { comp: c, p, forms, check } = erasing;
  try {
    /** @type {MadeDeletion} */
    const { id, deleteAt } = await post(deletionsUrl(c), /** @satisfies {DeletionRequest} */ ({ person: p.key, forms: [...forms], withCheck: check }));
    drafts.delete(p.key);
    draft = null;
    $("erase").close();
    if (phone.matches) toList();
    await refresh();
    if ($("app").hidden) return; // signed out meanwhile
    showSaved(T("ซ่อนข้อมูลของ {name} แล้ว จะลบถาวร {when}", { name: p.name, when: () => when(deleteAt) }), () => keep($("undo"), id));
  } catch (e) {
    if (e.status === 401) return failed(e);
    $("erase-go").disabled = !nameTyped();
    eraseFailed(/** @type {Record<string, string>} */ ({ delegates_only: "ลบได้เฉพาะ Delegate ของงานนี้", wca_down: "ติดต่อ WCA ไม่ได้ จึงยังลบไม่ได้ ลองอีกครั้ง", changed: "ข้อมูลของคนนี้เปลี่ยนไปแล้ว ปิดหน้านี้แล้วเปิดใหม่" })[e.code] ?? "บันทึกไม่สำเร็จ ลองอีกครั้ง");
  }
};
for (const b of $("erase").querySelectorAll(".plain")) b.onclick = () => $("erase").close();
$("erase").oncancel = (e) => { // Esc, and Android's back button
  if ($("erase-ask").hidden) {
    e.preventDefault();
    eraseBack();
  }
};
$("erase").onclose = () => {
  $("erase-forms").replaceChildren();
  $("erase-name").value = "";
  sync();
};

/** @param {any} button @param {string} id */
async function keep(button, id) {
  button.disabled = true;
  say("held-error", "");
  try {
    await api(`${deletionsUrl(comp)}/${id}`, { method: "DELETE" });
    $("saved").hidden = true;
  } catch (e) {
    if (e.status === 401) return failed(e);
    say("held-error", e.code === "too_late" ? "รายการนี้ลบถาวรหรือถูกยกเลิกไปแล้ว" : "ยกเลิกการลบไม่สำเร็จ ลองอีกครั้ง");
  } finally {
    button.disabled = false;
  }
  await refresh();
}

// Helpers cannot get birth dates from WCA, so a manager's browser leaves a
// copy for them, for this competition's first-timers only.
async function shareBirthdates() {
  if (!data?.manager || !data.helpers.length) return;
  /** @type {BirthdatesRequest} */
  const list = wcif.filter((p) => p.birthdate).map((p) => [p.wcaUserId, p.birthdate]);
  await api(`/api/staff/competitions/${comp.id}/birthdates`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(list),
  }).catch(() => problem("ส่งวันเกิดให้ผู้ช่วยตรวจไม่สำเร็จ ลองเปิดหน้านี้ใหม่"));
}

// The helpers dialog shows one of three sections: main, add or code.
/** @param {"main" | "add" | "code"} view */
function helperView(view, title = T("ผู้ช่วยตรวจ")) {
  for (const v of ["main", "add", "code"]) $(`helpers-${v}`).hidden = v !== view;
  $("add-bar").hidden = view !== "add";
  put($("helpers-title"), title);
  $("helper-error").hidden = true;
  removing = null;
  if (view === "main") drawHelpers();
  sync();
}
// From adding someone or from their code to the list of helpers.
function helperBack() {
  if (!$("helpers-main").hidden) return false;
  forgetCode();
  helperView("main");
  return true;
}
/** @param {any} e */
function helperFailed(e) {
  if (e.status === 401) { $("helpers").close(); return failed(e); }
  say("helper-error", e.code === "closed" ? "งานนี้จบแล้ว จึงสร้างรหัสไม่ได้" : "บันทึกไม่สำเร็จ ลองอีกครั้ง");
}

/** @param {Helper} p */
function codeState(p) {
  if (p.signedIn) return h("span.chip.ok", T("เข้าแล้ว"));
  return p.codeUntil > Date.now() ? h("span.chip.wait", T("รอใช้รหัส")) : h("span.chip.unsent", T("รหัสหมดอายุ"));
}
/** @type {number | null} */
let removing; // the helper who is about to be removed
/** @param {Helper} p */
function helperRow(p) {
  const byCode = p.userId < 0;
  const facts = () => [
    ...(byCode
      ? [t("ใช้รหัส"), p.signedIn ? t("เข้าเมื่อ {when}", { when: when(p.signedIn) }) : p.codeUntil > Date.now() && t("ใช้ได้ถึง {when}", { when: when(p.codeUntil) })]
      : [t("บัญชี WCA"), p.wcaId]),
    t("เพิ่มโดย {name}", { name: p.by }),
  ].filter(Boolean).join(" · ");
  if (removing === p.userId) {
    return h("li.ask",
      h("span", h("b", T("ถอนสิทธิ์ {name} ไหม", { name: p.name })), h("div.small", T("เครื่องที่ใช้อยู่จะเข้าไม่ได้ทันที"))),
      h("span.actions",
        h("button", { type: "button", onclick: () => askToRemove(null) }, T("ไม่ถอน")),
        h("button.danger", { type: "button", "aria-label": T("ถอนสิทธิ์ {name}", { name: p.name }), onclick: (e) => removeHelper(e.target, p) }, T("ถอนสิทธิ์"))));
  }
  return h("li",
    h("span", h("b", p.name), " ", byCode && codeState(p), h("div.small", facts)),
    h("span.actions",
      byCode && h("button", { type: "button", "aria-label": T("สร้างรหัสใหม่ให้ {name}", { name: p.name }), onclick: (e) => renewCode(e.target, p) }, T("สร้างรหัสใหม่")),
      h("button", { type: "button", "aria-label": T("ถอนสิทธิ์ {name}", { name: p.name }), onclick: () => askToRemove(p.userId) }, T("ถอนสิทธิ์"))));
}
/** @param {number | null} id */
function askToRemove(id) {
  removing = id;
  drawHelpers();
  $("helpers-list").querySelector(".ask button")?.focus();
}
function drawHelpers() {
  const { deletedOn } = data;
  put($("helpers-about"), T("ผู้ช่วยเห็นรูปเอกสาร ชื่อ สัญชาติ และวันเกิดของผู้แข่งใหม่ในงาน {name} แต่ไม่เห็นอีเมลและเบอร์โทรศัพท์ คนที่ใช้รหัสเข้าได้ถึงสิ้นวันที่ {code} คนที่ใช้บัญชี WCA เข้าได้ถึงวันที่ {wca}",
    { name: comp.name, code: () => dates(dayAfter(comp.end)), wca: () => dates(deletedOn) }));
  $("helpers-list").replaceChildren(...(data.helpers.length ? data.helpers.map(helperRow) : [h("li", T("ยังไม่มีผู้ช่วย"))]));
}

const helpersUrl = () => `/api/staff/competitions/${comp.id}/helpers`;
/** @param {string} url @param {object} body */
const post = (url, body) => api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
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
  if (p.signedIn && !confirm(t("เครื่องที่ {name} ใช้อยู่จะเข้าไม่ได้ทันที สร้างรหัสใหม่ไหม", { name: p.name }))) return;
  const made = await changeHelpers(button, () => post(`${helpersUrl()}/${p.userId}/code`, {}));
  if (made) showCode(p.name, made);
}
$("add-code").onsubmit = async (e) => {
  e.preventDefault();
  const name = $("helper-name").value.trim();
  if (name.length < 2) {
    say("helper-error", "ใส่ชื่อจริงของผู้ช่วยก่อน");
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
  put($("code-copy"), T("คัดลอกลิงก์"));
  helperView("code", T("รหัสของ {name}", { name }));
  $("helpers-title").focus();
}
function forgetCode() {
  URL.revokeObjectURL($("code-qr").src);
  $("code-qr").removeAttribute("src");
  $("code-text").textContent = codeLink = "";
}
$("code-copy").onclick = async () => {
  const copied = await navigator.clipboard.writeText(codeLink).then(() => true, () => false);
  put($("code-copy"), T(copied ? "คัดลอกแล้ว" : "คัดลอกไม่ได้ ให้สแกน QR หรือพิมพ์รหัสแทน"));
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
  helperView("add", T("เพิ่มผู้ช่วยตรวจ"));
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
    const found = await api(`/api/staff/competitions/${comp.id}/people?q=${encodeURIComponent(q)}`).catch(() => /** @type {any} */ (null));
    if (q !== $("helper-q").value.trim()) return;
    const added = new Set(data.helpers.map((p) => p.userId));
    const people = found?.result.slice(0, 8);
    $("helper-results").replaceChildren(...(!people ? [h("li", T("ค้นหาไม่สำเร็จ ลองอีกครั้ง"))] : !people.length ? [h("li", T("ไม่พบบัญชี WCA ที่ตรงกัน"))] : people.map((p) =>
      h("li", h("span", h("b", p.name), h("div.small", () => `${p.wca_id ?? t("ยังไม่มี WCA ID")} · ${country(p.country_iso2)}`)),
        h("button", { type: "button", disabled: added.has(p.id), "aria-label": T("เพิ่ม {name}", { name: p.name }), onclick: (e) => addWithAccount(e.target, p) }, T(added.has(p.id) ? "เพิ่มแล้ว" : "เพิ่ม"))))));
  }, 350);
};
$("helpers-open").onclick = () => {
  helperView("main");
  $("helpers").showModal();
  sync();
};
$("helpers-close").onclick = () => $("helpers").close();

/** @param {Time | undefined} t */
const stamp = (t) => (t ? new Date(t + 7 * 36e5).toISOString().slice(0, 16).replace("T", " ") : "");
$("export").onclick = () => {
  const columns = /** @type {[string, number][]} */ ([["ชื่อใน WCA", 34], ["ชื่อตามเอกสาร", 28], ["สัญชาติ", 14], ["อีเมล", 30], ["เบอร์โทรศัพท์", 16], ["ส่งล่าสุดเมื่อ", 18], ["จำนวนครั้งที่ส่ง", 16], ["สถานะ", 16], ["ข้อมูลที่ไม่ตรง", 22], ["หมายเหตุ", 44], ["ตรวจโดย", 24], ["ตรวจเมื่อ", 18]]).map(([name, width]) => /** @type {[string, number]} */ ([t(name), width]));
  const rows = people.map((p) => [
    p.name, typedName(p, p.last), p.wca ? country(p.wca.countryIso2) : "", p.last?.email, p.last?.phone, stamp(p.last?.at), p.sent.length,
    t(STATUS[p.status]), p.check?.reasons.filter((r) => DETAILS[r]).map((r) => t(DETAILS[r])).join(", "),
    p.check && remarks(p.check).filter(([, text]) => text).map(remarkText).join(" · "), p.check?.by, stamp(p.check?.at),
  ]);
  const url = URL.createObjectURL(xlsx(t("ผู้แข่งใหม่"), columns, rows));
  h("a", { href: url, download: `first-timers-${comp.id}.xlsx` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

$("qr-open").onclick = () => {
  const link = `${location.origin}/?c=${comp.id}`;
  $("qr-img").src = `/api/competitions/${comp.id}/qr`;
  $("qr-name").textContent = comp.name;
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
async function openGuide(kind) {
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
    say("guide-error", "โหลดคู่มือไม่ได้ ลองอีกครั้ง");
  }
}
$("login").querySelector(".guide-link").onclick = () => openGuide("checker");
$("menu-guide").onclick = () => openGuide(data?.manager ? "manager" : "checker");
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
    login(e.status === 404 ? "รหัสไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว ขอรหัสใหม่จาก Delegate หรือผู้จัด"
      : e.status === 429 ? "ลองหลายครั้งเกินไป รอ 1 นาทีแล้วลองใหม่" : "เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง");
  }
};
$("logout").onclick = async () => {
  if (byCode && !confirm(t("รหัสใช้ได้ครั้งเดียว ถ้าออกแล้วต้องขอรหัสใหม่จึงจะเข้าได้อีก ออกจากระบบไหม"))) return;
  await api("/auth/logout", { method: "POST" }).catch(() => {});
  location.href = "/staff";
};

start();
