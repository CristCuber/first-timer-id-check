// One person: their document, the result of the check and the remark.
import { $, api, dates, dayAfter, h } from "./dom.js";
import { T, country, dateFormat, say, t } from "./lang.js";
import { DETAILS, STATUS, redraw, showSaved, state, when } from "./staff-state.js";
import { failed, openGuide, refresh, sync } from "./staff.js";
import { openErase } from "./staff-erase.js";
import { draw } from "./staff-list.js";
import { today } from "./time.js";

/** @param {Person | null} p */
export function openPerson(p) {
  const written = state.draft && (state.draft.reasons.size || Object.values(state.draft.remark).some((text) => text.trim()));
  if (written) state.drafts.set(state.open.key, state.draft);
  document.activeElement?.blur(); // or drawPanel() would wait for the typing to end
  const from = state.open;
  state.open = p;
  if (p) $("saved").hidden = true; // it would cover the buttons
  state.draft = state.drafts.get(p?.key) ?? null;
  state.version = 0;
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
export const phone = matchMedia("(max-width: 960px)");
function cover() {
  for (const el of document.querySelectorAll("#app > header, #desk > main")) el.inert = !!state.open && phone.matches;
}
phone.onchange = cover;
export const toList = () => openPerson(null);

// What did not match and what was written about it, as [detail, text]. The text
// goes away with the photos, the details stay with the result.
/** @param {Check} check @returns {Noted[]} */
export const remarks = (check) => /** @type {any[]} */ ([.../** @type {Detail[]} */ (check.reasons.filter((r) => DETAILS[r])).map((r) => [T(DETAILS[r]), check.remark[r]]), check.remark.note && ["", check.remark.note]]).filter(Boolean);
/** @param {Noted} remark */
export const remarkText = ([detail, text]) => (detail && text ? `${detail()}: ${text}` : text ?? detail());
/** @param {Check} check */
export const whyText = (check) => remarks(check).map(remarkText).join(" · ").replace(/ (?=\u0e46)/g, "\u00a0"); // no line starts with the sign that repeats a word

const longMonth = dateFormat({ month: "long", timeZone: "UTC" });
/** @param {Day} d */
const birthday = (d) => `${Number(d.slice(8))} ${longMonth(new Date(d))} ${d.slice(0, 4)}`;
// Who chose a name on the list did not type one, unless the two differ (forms
// from before the name field went away).
/** @param {Person} p @param {Submission | undefined} s */
export const typedName = (p, s) => (s && (!s.userId || (p.wca && plain(s.docName) !== plain(p.name))) ? s.docName : "");
/** @param {string} name */
export const plain = (name) => name.replace(/\s*\(.*\)\s*$/, "").replace(/\s+/g, " ").trim().toLowerCase();
/** @param {any[]} rows */
const facts = (rows) => h("dl", rows.filter((r) => r && r[1]).map(([k, v, differs]) => h(differs ? "div.differs" : "div", h("dt", k), h("dd", v))));

export function drawPanel() {
  const p = state.open;
  // Someone is typing. A new document is shown all the same.
  if (state.draft && document.activeElement?.closest(".draft") && state.draft.sent === p.sent.length) return;
  $("panel").hidden = !p;
  cover();
  if (!p) return $("panel").replaceChildren();
  const fix = p.status === "bad" && state.data.manager; // helpers cannot change anything on WCA
  const s = p.sent[state.version];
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
        h("div.versions", p.sent.map((x, i) => h("button", { type: "button", "aria-pressed": String(i === state.version), onclick: () => { state.version = i; drawPanel(); } }, () => `${i ? t("ครั้งที่ {n}", { n: p.sent.length - i }) : t("ล่าสุด")} · ${when(x.at)}`)))),
      s && h("a.photo", { href: `/api/staff/photos/${s.id}`, target: "_blank", rel: "noopener" }, h("img", { src: `/api/staff/photos/${s.id}`, alt: T("รูปเอกสาร กดเพื่อดูขนาดเต็ม") })),
      p.wca && state.draft?.kind !== "bad" && h("div", h("p.small", T("ข้อมูลในระบบ WCA ที่ต้องตรงกับเอกสาร")),
        facts([[T("ชื่อ"), p.name], [T("สัญชาติ"), () => country(p.wca.countryIso2)], [T("วันเกิด"), p.wca.birthdate ? () => birthday(p.wca.birthdate) : T("ถาม Delegate หรือผู้จัด")]])),
      typed && h("div", h("p.small", T("ข้อมูลที่ผู้แข่งกรอก")),
        facts([[T("ชื่อตามเอกสาร"), typed, differs]]),
        differs && h("p.small", T("ชื่อที่กรอกไม่ตรงกับชื่อใน WCA"))),
      !p.wca && h("p", T("คนนี้ไม่อยู่ในรายชื่อผู้แข่งใหม่ของ WCA ต้องตรวจข้อมูลในเว็บ WCA เอง")),
      !s && h("p", T("ยังไม่ได้ส่งข้อมูล ให้สแกน QR ของงานนี้ หรือตรวจจากเอกสารตัวจริงได้เลย")),
      ...(state.draft ? [draftForm(p)] : [
        fix && h("p", T("แก้ข้อมูลในเว็บ WCA ก่อน แล้วกดปุ่มนี้")),
        p.status !== "ok" && h("button.btn", { type: "button", onclick: () => mark(p, "ok") }, T(fix ? "แก้ใน WCA แล้ว" : "เห็นตัวจริงแล้ว ข้อมูลตรงกัน")),
        p.status !== "ok" && p.status !== "bad" && h("button.btn.plain", { type: "button", onclick: () => startDraft("bad") }, T("ไม่ตรง ต้องแก้ข้อมูล")),
        p.status === "unsent" && h("button.btn.plain", { type: "button", onclick: () => startDraft("nodoc") }, T("ไม่มีเอกสารมา")),
        p.check && p.status !== "wait" && h("button.btn.plain", { type: "button", onclick: () => startDraft(/** @type {Draft["kind"]} */ (p.status), p.check) }, T(remarks(p.check).length ? "แก้หมายเหตุ" : "เพิ่มหมายเหตุ")),
        p.check && h("button.btn.plain", { type: "button", onclick: () => mark(p, null) }, T("ยกเลิกผลตรวจ")),
      ]),
      contact?.some((r) => r[1]) && h("div", h("p.small", T("ติดต่อผู้แข่ง")), facts(contact)),
      h("button.guide-link", { type: "button", onclick: () => openGuide("checker") }, T("วิธีตรวจเอกสาร")),
      state.data.delegate && (s || p.check) && h("button.guide-link.erase-open", { type: "button", onclick: () => openErase(p) }, T("ลบข้อมูลของคนนี้")),
    ].filter(Boolean),
  );
  if (state.draft) state.draft.sent = p.sent.length;
}

// kind is the status that saving gives: "bad" ticks the details that do not
// match, "nodoc" and "ok" have a remark only.
/** @param {Draft["kind"]} kind @param {Check} [check] */
function startDraft(kind, check) {
  state.draft = { kind, reasons: new Set(check?.reasons.filter((r) => DETAILS[r])), remark: { ...check?.remark } };
  drawPanel();
  $("draft-title").focus({ preventScroll: true });
  $("panel").querySelector(".draft").scrollIntoView({ block: "nearest" });
}
function cancelDraft() {
  state.drafts.delete(state.open.key);
  document.activeElement?.blur();
  state.draft = null;
  drawPanel();
  toHeading();
}
/** @param {Person} p */
function saveDraft(p) {
  const { kind, reasons, remark } = state.draft;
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
const field = (key) => ({ id: `draft-${key}`, maxLength: 200, value: state.draft.remark[key] ?? "", oninput: (/** @type {any} */ e) => { state.draft.remark[key] = e.target.value; } });
/** @param {Person} p */
function draftForm(p) {
  const { kind } = state.draft;
  return h("form.draft", { onsubmit: (e) => { e.preventDefault(); saveDraft(p); } },
    h("h3", { id: "draft-title", tabIndex: -1 }, T({ bad: "เลือกข้อมูลที่ไม่ตรงกับเอกสาร", nodoc: "ไม่มีเอกสารมา", ok: "หมายเหตุ" }[kind])),
    kind === "bad" && h("div.details", { role: "group", "aria-labelledby": "draft-title" }, /** @type {Detail[]} */ (Object.keys(DETAILS)).map((k) => detailRow(p, k))),
    kind === "nodoc" && h("div",
      h("p", T("1. ให้ผู้แข่งบอกชื่อและวันเกิดเอง แล้วเทียบกับข้อมูลด้านบน")),
      h("p", today() > dayAfter(state.comp.end) ? T("2. แจ้งให้ส่งเอกสารให้ Delegate ทางอีเมล เพราะฟอร์มปิดแล้ว") : T("2. แจ้งให้ส่งเอกสารในเว็บภายในวันที่ {date}", { date: () => dates(dayAfter(state.comp.end)) }))),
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
  const more = h("div.more", { hidden: !state.draft.reasons.has(key) },
    h("label", { htmlFor: input.id }, T(key === "other" ? "ต้องแก้อะไร" : "ในเอกสารเป็น"), " ", key !== "other" && optional()), input,
    key === "other" && h("p.wrong", { id: "other-error", hidden: true }, T("เขียนว่าต้องแก้อะไร")));
  /** @param {any} e */
  const tick = (e) => {
    state.draft.reasons[e.target.checked ? "add" : "delete"](key);
    say("draft-error", "");
    more.hidden = !e.target.checked;
    if (e.target.checked) input.focus();
  };
  return h("div",
    h("label.check", h("input", { type: "checkbox", checked: state.draft.reasons.has(key), onchange: tick }),
      h("span", now ? h("span.small", T(DETAILS[key])) : T(DETAILS[key]), now && h("b", now))),
    more);
}

/** @param {StaffCompetition} c @param {Person} p @param {{ status: CheckStatus | null, reasons?: Reason[], remark?: Remark }} check */
const sendCheck = (c, p, { status, reasons, remark }) => api(`/api/staff/competitions/${c.id}/checks`, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(/** @satisfies {CheckRequest} */ ({ person: p.key, status, reasons, remark })),
});

// p is the person as they were before the result.
/** @param {StaffCompetition} c @param {Person} p */
const undoCheck = (c, p) => async function undo() {
  if (state.saving) return;
  state.saving = true;
  $("saved").hidden = true;
  try {
    await sendCheck(c, p, p.check ?? { status: null });
  } catch (e) {
    if (e.status === 401) return failed(e);
    showSaved(T("เลิกทำไม่สำเร็จ ลองอีกครั้ง"), undo);
  } finally {
    state.saving = false;
  }
  await refresh();
};

/** @param {Person} p @param {CheckStatus | null} status @param {Reason[]} [reasons] @param {Remark} [remark] */
async function mark(p, status, reasons = [], remark = {}) {
  if (state.saving) return;
  state.saving = true;
  for (const b of $("panel").querySelectorAll("button")) b.disabled = true;
  try {
    await sendCheck(state.comp, p, { status, reasons, remark });
    state.saving = false;
    state.drafts.delete(p.key);
    state.draft = null;
    await refresh();
    if ($("app").hidden) return;
    if (document.activeElement === document.body) toHeading(); // the button is gone
    if (!status) return;
    // On a phone the person covers the list, and the next one is waiting.
    if (state.open?.key === p.key && phone.matches) toList();
    const now = STATUS[reasons.includes("nodoc") ? "nodoc" : status];
    // After a new document the old result cannot come back: it would count as newer.
    const undo = p.check && p.status === "wait" ? null : undoCheck(state.comp, p);
    showSaved(T("บันทึกแล้ว: {name} · {status}", { name: p.name, status: T(now) }), undo);
  } catch (e) {
    state.saving = false;
    if (e.status === 401) return failed(e);
    document.activeElement?.blur();
    drawPanel(); // with what was typed
    const error = h("p.error", { role: "alert" }, T("บันทึกไม่สำเร็จ ลองกดอีกครั้ง"));
    $("panel").append(error); // next to the buttons
    error.scrollIntoView({ block: "nearest" });
  }
}
