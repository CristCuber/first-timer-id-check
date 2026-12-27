// Deleting what one person sent, for delegates. The dialog keeps the person as
// they were when it opened: the server refuses when a form has changed since.
import { $, api, h } from "./dom.js";
import { T, put, say, t } from "./lang.js";
import { post, showSaved, state, when } from "./staff-state.js";
import { failed, refresh, sync } from "./staff.js";
import { phone, plain, toList, typedName } from "./staff-person.js";
import { today } from "./time.js";

/** @type {Erasing} */
let erasing;
/** @param {string} name */
const bare = (name) => name.replace(/\s*\(.*\)\s*$/, "").trim() || name;
/** @param {string} name */
const typedAs = (name) => plain(bare(name)).normalize("NFC").replace(/[’‘`´]/g, "'"); // phones type curly ones
/** @param {StaffCompetition} c */
const deletionsUrl = (c) => `/api/staff/competitions/${c.id}/deletions`;

/** @param {Person} p */
export function openErase(p) {
  erasing = { comp: state.comp, p, forms: new Set(), check: false };
  /** @param {Live} label @param {string | Live | false} small @param {(on: boolean) => void} onchange */
  const row = (label, small, onchange) => h("label.check", h("input", { type: "checkbox", onchange: (e) => onchange(e.target.checked) }), h("span", label, small && h("span.small", small)));
  $("erase-forms").replaceChildren(...[
    ...p.sent.map((s) => row(() => t("ฟอร์มที่ส่ง {when}", { when: when(s.at) }), [s.email, s.phone, typedName(p, s)].filter(Boolean).join(" · "),
      (on) => erasing.forms[on ? "add" : "delete"](s.id))),
    // Without a place on WCA's list, the result always goes with the form.
    p.key[0] === "u" && p.check && row(T("ลบผลตรวจด้วย"), state.comp.end >= today() && T("ต้องตรวจคนนี้ใหม่"), (on) => { erasing.check = on; }),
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
export function eraseBack() {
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
  $("erase-early").hidden = state.comp.end < today();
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
    state.drafts.delete(p.key);
    state.draft = null;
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
export async function keep(button, id) {
  button.disabled = true;
  say("held-error", "");
  try {
    await api(`${deletionsUrl(state.comp)}/${id}`, { method: "DELETE" });
    $("saved").hidden = true;
  } catch (e) {
    if (e.status === 401) return failed(e);
    say("held-error", e.code === "too_late" ? "รายการนี้ลบถาวรหรือถูกยกเลิกไปแล้ว" : "ยกเลิกการลบไม่สำเร็จ ลองอีกครั้ง");
  } finally {
    button.disabled = false;
  }
  await refresh();
}
