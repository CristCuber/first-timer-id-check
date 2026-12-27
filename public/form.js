import { COUNTRY } from "./config.js";
import { $, api, dates, dayAfter, followBack, h, newcomers } from "./dom.js";
import { T, put, say, t } from "./lang.js";
import { today } from "./time.js";

const compId = new URLSearchParams(location.search).get("c");
/** @type {FormCompetition} */
let comp;
/** @type {WcaPerson[]} */
let people = [];
/** @type {Pick<WcaPerson, "wcaUserId" | "name">} */
let person;
/** @type {Blob | null | undefined} */
let photo;
/** @type {string | null | undefined} */
let preview;

let step = "";
/** @param {string} id */
const show = (id) => {
  step = id;
  for (const el of document.querySelectorAll(".step")) el.hidden = el.id !== id;
  const back = { step2: "กลับไปเลือกชื่อ", step3: "กลับไปถ่ายรูป" }[id];
  $("change").hidden = !!back;
  $("prev").hidden = !back;
  put($("prev-to"), back && T(back));
  const n = { step1: 1, step2: 2, step3: 3, done: 3 }[id] ?? 0;
  document.querySelectorAll(".bar i").forEach((el, i) => el.classList.toggle("on", i < n));
  put($("step-no"), n && id !== "done" ? T("ขั้นที่ {n} จาก 3", { n }) : null);
  scrollTo(0, 0);
  [...$(id).querySelectorAll("h1")].find((el) => !el.closest("[hidden]")).focus(); // the second step has two. Safari may not have drawn it yet.
  if (id === "step1") $("pick")?.scrollIntoView({ block: "center" }); // back from the photo
  if (id === "step2" || id === "step3") keep();
  else if (id !== "step1") forget();
  sync();
};
history.scrollRestoration = "manual"; // show() does it
// The phone's back button does the same as the bar at the top.
const goBack = () => {
  if (step === "step2") forget(); // someone else may be next
  show(step === "step3" ? "step2" : "step1");
};
const sync = followBack(() => ({ step2: 1, step3: 2 }[step] ?? 0), goBack);
$("prev").onclick = goBack;

// A reload, or a phone that drops the page while its camera is open, must not
// lose what was typed. It stays in this tab's own storage until it is sent, and
// is not filled in again after half an hour. The photo is never kept there.
const FIELDS = ["docName", "email", "phone"], KEEP = 30 * 60_000;
function keep() {
  const typed = Object.fromEntries(FIELDS.map((id) => [id, $(id).value]));
  if (!person && !FIELDS.some((id) => typed[id].trim())) return forget();
  try {
    sessionStorage.setItem("form", JSON.stringify({
      comp: compId, at: Date.now(), typed, spelling: spelling(),
      person: person && { wcaUserId: person.wcaUserId, name: person.name },
    }));
  } catch { /* storage is blocked: a reload starts over */ }
}
function forget() {
  try { sessionStorage.removeItem("form"); } catch { /* nothing was kept */ }
}
/** @returns {KeptForm | undefined} */
function kept() {
  try {
    const saved = JSON.parse(sessionStorage.getItem("form"));
    if (saved?.comp === compId && Date.now() - saved.at < KEEP) return saved;
  } catch { /* the same as nothing kept */ }
  forget();
}
/** @param {KeptForm | undefined} saved */
function restore(saved) {
  if (!saved || step !== "step1" || person) return;
  if (saved.person) {
    // WCA's list may have changed. Without the list, trust what was kept.
    person = people.length ? people.find((p) => p.wcaUserId === saved.person.wcaUserId) : saved.person;
    if (!person) return forget();
    list();
  }
  photoFor(person ? plainName(person) : "");
  if (saved.spelling) $("spelling").querySelector(`[value=${saved.spelling}]`).checked = true;
  $("name-field").hidden = !!person && saved.spelling !== "wrong";
  for (const id of FIELDS) $(id).value = saved.typed[id];
  keep();
  const name = $("docName").value.trim();
  put($("kept"), name ? T("เก็บข้อมูลของ {name} ไว้ให้แล้ว เหลือแค่ถ่ายรูป", { name }) : T("เก็บข้อมูลที่กรอกไว้ให้แล้ว เหลือแค่ถ่ายรูป"));
  $("kept").hidden = false;
}
$("step3").addEventListener("input", keep);

async function home() {
  $("home").hidden = false;
  try {
    /** @type {WcaCompetition[]} */
    const list = await api("/api/competitions"); // only those that are not over
    const day = today();
    const [now, later] = [list.filter((c) => c.start_date <= day), list.filter((c) => c.start_date > day)];
    /** @param {WcaCompetition} c */
    const facts = (c) => h("span.small", () => `${dates(c.start_date, c.end_date)} · ${c.city}`);
    $("comps").replaceChildren(
      ...now.map((c) => h("a.today", { href: `/?c=${c.id}` }, h("span.tag", T("แข่งวันนี้")), h("b", c.name), facts(c), h("span.go", T("ยืนยันตัวตนงานนี้")))),
      ...(later.length ? [h("h2", T("งานที่กำลังจะมาถึง"))] : []),
      ...later.map((c) => h("a", { href: `/?c=${c.id}` }, h("b", c.name), facts(c))),
      ...(list.length ? [] : [h("p", T("ตอนนี้ยังไม่มีงานที่เปิดรับข้อมูล"))]),
    );
  } catch {
    $("comps").replaceChildren(h("p", T("โหลดรายการงานจาก WCA ไม่ได้ ลองเปิดหน้านี้ใหม่อีกครั้ง")));
  }
}

async function start() {
  if (!/^[A-Za-z0-9]{1,60}$/.test(compId ?? "")) return home();
  try {
    comp = await api(`/api/competitions/${compId}`);
  } catch (e) {
    if (e.status === 404) return home();
    // WCA is down: people can still send their details if the server knows the competition.
    comp = { id: compId, name: compId };
  }
  if (comp.country_iso2 && comp.country_iso2 !== COUNTRY) return home(); // the server refuses these
  $("form").hidden = false;
  $("wca-page").href = `https://www.worldcubeassociation.org/competitions/${comp.id}`;
  $("comp").textContent = $("done-comp").textContent = comp.name;
  $("later").hidden = !comp.end_date;
  if (comp.end_date) put($("later-until"), T("แจ้งเจ้าหน้าที่ที่หน้างานก่อนลงแข่ง แล้วกลับมาส่งในหน้านี้ภายในวันที่ {date}", { date: () => dates(dayAfter(comp.end_date)) }));
  if (comp.start_date) put($("when"), () => dates(comp.start_date, comp.end_date));
  put(document.querySelector("title"), T("ยืนยันตัวตน – {name}", { name: comp.name }));
  if (comp.cancelled_at || (comp.end_date && today() > dayAfter(comp.end_date))) return show("closed");
  show("step1");
  $("people").append(h("p.small", T("กำลังโหลดรายชื่อ…")));
  try {
    people = newcomers(await api(`/api/competitions/${compId}/wcif`));
  } catch {
    say("people-note", "โหลดรายชื่อจาก WCA ไม่ได้ กด “ไม่พบชื่อของฉัน” เพื่อกรอกชื่อเองได้เลย");
  }
  list();
  restore(kept());
}

function list() {
  const q = $("q").value.trim().toLowerCase();
  const found = people.filter((p) => p.name.toLowerCase().includes(q));
  if (person && people.length && !found.includes(/** @type {WcaPerson} */ (person))) person = undefined;
  $("people").replaceChildren(
    ...found.map((p) => h("div.person", h("button", { type: "button", "aria-pressed": String(p === person), onclick: (e) => choose(p, e.currentTarget) }, p.name))),
    ...(people.length && !found.length ? [h("p", T("ไม่มีชื่อที่ตรงกับคำค้น"))] : []),
  );
  // In a short list the button below the names is close enough.
  $("manual-top").hidden = found.length <= 5;
  confirmUnder($("people").querySelector("[aria-pressed=true]"));
}
/** @param {any} row */
function confirmUnder(row) {
  $("pick")?.remove();
  row?.after(h("button.btn", { id: "pick" }, T("ใช่ ฉันเอง")));
}
/** @param {WcaPerson} p @param {any} row */
function choose(p, row) {
  const { top } = row.getBoundingClientRect();
  person = p;
  for (const b of $("people").querySelectorAll("[aria-pressed]")) b.setAttribute("aria-pressed", String(b === row));
  $("q").blur(); // closes the phone's keyboard, which could cover the button
  confirmUnder(row);
  // The name stays under the finger when the button above it goes away.
  scrollBy(0, row.getBoundingClientRect().top - top);
  $("pick").scrollIntoView({ block: "nearest" });
}
$("q").oninput = list;

// "Somchai Jaidee (สมชาย ใจดี)" is how WCA writes a name with its local form.
/** @param {{ name: string }} p */
const plainName = (p) => p.name.replace(/\s*\(.*\)\s*$/, "");

// Someone who chose a name has said who they are. Only the others type it.
/** @param {string} name */
function photoFor(name) {
  $("docName").value = $("chosen-name").textContent = name;
  $("chosen").hidden = !name;
  $("name-field").hidden = !!name;
  for (const radio of $("spelling").querySelectorAll("input")) radio.checked = false;
  $("spelling-error").hidden = $("kept").hidden = true;
  show("step2");
}
$("step1").onsubmit = (e) => {
  e.preventDefault();
  if (!person) return;
  photoFor(plainName(person));
};
for (const el of document.querySelectorAll(".manual")) {
  el.onclick = () => {
    person = undefined;
    list();
    photoFor("");
  };
}

// Shrinks the photo on the phone. Drawing it again also drops the location
// that phones store in photo files.
/** @param {Blob} file @returns {Promise<Blob>} */
async function shrink(file) {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 1800 / Math.max(image.width, image.height));
  const canvas = h("canvas", { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((ok, no) => canvas.toBlob((/** @type {Blob | null} */ b) => (b ? ok(b) : no(new Error("empty"))), "image/jpeg", 0.85));
}

/** @param {Blob | null} blob */
function setPhoto(blob) {
  if (preview) URL.revokeObjectURL(preview);
  photo = blob;
  preview = blob && URL.createObjectURL(blob);
  if (blob) $("preview").src = preview;
  $("shoot").hidden = !!blob;
  $("look").hidden = !blob;
}
for (const id of ["camera", "library", "camera-again", "library-again"]) {
  $(id).onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    say("photo-error", "");
    try {
      setPhoto(await shrink(file));
      $("look").querySelector("h1").focus();
    } catch {
      say("photo-error", "เปิดรูปนี้ไม่ได้ ลองถ่ายใหม่หรือเลือกรูปอื่น");
    }
    scrollTo(0, 0); // the whole photo, or the message
  };
}
$("step2").onsubmit = (e) => {
  e.preventDefault();
  if (photo) show("step3");
};

const spelling = () => $("spelling").querySelector(":checked")?.value;
$("spelling").onchange = () => {
  const wrong = spelling() === "wrong";
  $("spelling-error").hidden = true;
  $("name-field").hidden = !wrong;
  if (wrong) $("docName").focus();
  else $("docName").value = $("chosen-name").textContent;
};
/** @param {string} id */
const valid = (id) => {
  const el = $(id);
  const ok = el.value.trim() && (id !== "email" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim()));
  el.setAttribute("aria-invalid", String(!ok));
  $(id + "-error").hidden = !!ok;
  return !!ok;
};
for (const id of ["docName", "email"]) $(id).oninput = () => $(id).getAttribute("aria-invalid") === "true" && valid(id);

/** @type {Record<string, string>} */
const problems = {
  offline: "ส่งไม่ได้เพราะไม่มีสัญญาณอินเทอร์เน็ต ลองกดส่งอีกครั้ง",
  too_many: "มีคนส่งพร้อมกันหลายคน รอ 1 นาทีแล้วกดส่งอีกครั้ง",
  closed: "งานนี้ปิดรับข้อมูลแล้ว กรุณาติดต่อเจ้าหน้าที่",
  bad_photo: "รูปนี้ใช้ไม่ได้ กด “กลับไปถ่ายรูป” ด้านบนแล้วเลือกรูปใหม่",
};
$("step3").onsubmit = async (e) => {
  e.preventDefault();
  // Everything that is wrong shows at once, and the page goes to the first.
  const unsure = person && !spelling();
  $("spelling-error").hidden = !unsure;
  const wrong = ["docName", "email"].filter((id) => !valid(id)).map($);
  if (unsure) wrong.unshift($("spelling").querySelector("input"));
  if (wrong.length) {
    wrong[0].focus({ preventScroll: true });
    return (unsure ? $("chosen") : wrong[0].closest(".field")).scrollIntoView();
  }
  const body = new FormData();
  body.set("competition", comp.id);
  body.set("userId", /** @type {any} */ (person?.wcaUserId ?? ""));
  body.set("wcaName", person?.name ?? $("docName").value);
  for (const id of ["docName", "email", "phone"]) body.set(id, $(id).value);
  body.set("photo", photo, "id.jpg");
  say("send-error", "");
  $("send").disabled = true;
  put($("send"), T("กำลังส่ง…"));
  try {
    await api("/api/submissions", { method: "POST", body });
    $("done-name").textContent = $("docName").value.trim();
    show("done");
  } catch (err) {
    say("send-error", problems[err.code] ?? "ส่งไม่สำเร็จ ลองกดส่งอีกครั้ง ถ้ายังไม่ได้ให้แจ้งเจ้าหน้าที่");
  } finally {
    $("send").disabled = false;
    put($("send"), T("ส่งข้อมูล"));
  }
};

$("change").onclick = (e) => {
  const unsent = photo && $("done").hidden;
  if (unsent && !confirm(t("รูปและข้อมูลที่กรอกไว้จะหาย กลับไปเลือกงานใหม่ไหม"))) e.preventDefault();
  else forget();
};
$("again").onclick = () => {
  // The next person may use the same phone: leave nothing of the last one.
  person = undefined;
  setPhoto(null);
  for (const id of ["q", "docName", "email", "phone"]) $(id).value = "";
  list();
  show("step1");
};

start();
