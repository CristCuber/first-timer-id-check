import { $, api, dates, h, newcomers, thaiDay } from "./dom.js";
import { T, country, dateFormat, put, say, t } from "./lang.js";
import { xlsx } from "./xlsx.js";

const STATUS = { wait: "รอตรวจ", bad: "ต้องแก้ข้อมูล", unsent: "ยังไม่ส่ง", ok: "ตรวจแล้ว" };
const query = new URLSearchParams(location.search);
let comps = [], comp, wcif = [], data, people = [], filter = "all", open, version = 0, saving = false, byCode = false;

const clock = dateFormat({ hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
const dayMonth = dateFormat({ day: "numeric", month: "short", timeZone: "Asia/Bangkok" });
const when = (time) => (dayMonth(time) === dayMonth(Date.now()) ? "" : dayMonth(time) + " ") + clock(time);
const problem = (key) => say("problem", key);

function login(message) {
  // Nothing about the competitors stays on the screen, or in the page.
  $("app").hidden = $("panel").hidden = true;
  $("panel").replaceChildren();
  $("rows").replaceChildren();
  $("helpers").close();
  $("login").hidden = false;
  $("login-link").href = "/auth/login" + (comp ?? query.get("c") ? `?c=${encodeURIComponent(comp?.id ?? query.get("c"))}` : "");
  say("login-error", message);
}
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
  let me;
  try {
    me = await api("/api/staff/me");
  } catch (e) {
    return login(e.status === 401 ? null : "ติดต่อ WCA ไม่ได้ ลองอีกครั้ง");
  }
  $("app").hidden = false;
  $("me").textContent = me.name;
  byCode = me.code;
  comps = me.competitions;
  if (!comps.length) {
    $("comp").hidden = $("desk").hidden = $("qr-open").hidden = true;
    return problem("ไม่พบงานที่คุณเป็น Delegate ผู้จัด หรือผู้ช่วยตรวจในช่วงนี้");
  }
  $("comp").replaceChildren(...comps.map((c) => h("option", { value: c.id }, c.name)));
  choose(comps.find((c) => c.id === query.get("c")) ?? comps.find((c) => c.end >= thaiDay()) ?? comps.at(-1));
  setInterval(() => document.hidden || saving || $("app").hidden || refresh(), 20_000);
}

async function choose(c) {
  comp = c;
  $("comp").value = c.id;
  history.replaceState(null, "", `/staff?c=${c.id}`);
  [data, open, wcif, people, filter] = [null, null, [], [], "all"];
  $("q").value = "";
  put($("left"), T("กำลังโหลด…"));
  $("facts").textContent = "";
  $("tabs").replaceChildren();
  $("rows").replaceChildren();
  $("none").hidden = true;
  drawPanel();
  $("helpers-open").hidden = $("export").hidden = true;
  await refresh(true);
}
$("comp").onchange = () => choose(comps.find((c) => c.id === $("comp").value));

async function refresh(all = false) {
  const c = comp;
  try {
    const d = await api(`/api/staff/competitions/${c.id}`);
    // Only managers get birth dates from WCA. Helpers read the public list.
    const source = d.manager ? "/api/staff/competitions" : "/api/competitions";
    const w = all || !wcif.length || data?.manager !== d.manager
      ? await api(`${source}/${c.id}/wcif`).catch((e) => { if (e.status === 401) throw e; }) : null;
    if (c !== comp || saving) return; // someone switched or pressed a button meanwhile
    const before = JSON.stringify(data);
    data = d;
    if (w) {
      wcif = newcomers(w);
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
  const byPerson = new Map(wcif.map((p) => [`u${p.wcaUserId}`, { key: `u${p.wcaUserId}`, name: p.name, wca: p, sent: [] }]));
  for (const s of data.submissions) {
    const key = s.userId ? `u${s.userId}` : `s${s.id}`;
    if (!byPerson.has(key)) byPerson.set(key, { key, name: s.wcaName, sent: [] });
    byPerson.get(key).sent.push(s); // newest first
  }
  const checks = new Map(data.checks.map((c) => [c.person, c]));
  people = [...byPerson.values()].map((p) => {
    const check = checks.get(p.key);
    const last = p.sent[0];
    let status = check?.status ?? (last ? "wait" : "unsent");
    if (status === "bad" && last && last.at > check.at) status = "wait"; // sent a correction
    return { ...p, check, last, status };
  });
  if (open) {
    const now = people.find((p) => p.key === open.key);
    if (now && now.sent.length !== open.sent.length) version = 0;
    open = now;
  }
  draw();
  drawPanel();
}

function draw() {
  const count = (s) => people.filter((p) => p.status === s).length;
  const left = people.length - count("ok");
  put($("left"), T(!people.length ? "งานนี้ยังไม่มีผู้แข่งใหม่" : left ? "เหลือตรวจอีก {n} คน" : "ตรวจครบทุกคนแล้ว", { n: left }));
  const { length: n } = people, { deletedOn } = data;
  const gone = deletedOn > thaiDay() ? "รูปและข้อมูลที่กรอกจะถูกลบวันที่ {date}" : "ลบรูปและข้อมูลที่กรอกแล้วเมื่อ {date}";
  put($("facts"), () => `${t("ผู้แข่งใหม่ {n} คน", { n })} · ${t(gone, { date: dates(deletedOn) })}`);
  $("tabs").replaceChildren(...[["all", "ทั้งหมด"], ...Object.entries(STATUS)].map(([k, label]) =>
    h("button", { type: "button", "aria-pressed": String(filter === k), onclick: () => { filter = k; draw(); } }, () => `${t(label)} ${k === "all" ? n : count(k)}`)));
  const q = $("q").value.trim().toLowerCase();
  const rows = people.filter((p) => (filter === "all" || p.status === filter) && (p.name + " " + (p.last?.docName ?? "")).toLowerCase().includes(q));
  $("rows").replaceChildren(...rows.map((p) =>
    h(p === open ? "tr.on" : "tr",
      h("th", { scope: "row" }, h("button", { type: "button", onclick: () => select(p) }, p.name), !p.wca && h("div.small", T("ไม่อยู่ในรายชื่อของ WCA"))),
      h("td", p.last ? () => when(p.last.at) : "–"),
      h("td", h(`span.chip.${p.status}`, T(STATUS[p.status]))))));
  $("none").hidden = !!rows.length;
  put($("none"), T(n ? "ไม่มีคนที่ตรงกับตัวกรองนี้" : "รายชื่อจะขึ้นเมื่อมีผู้แข่งที่ยังไม่มี WCA ID สมัครและได้รับการยืนยัน"));
}
$("q").oninput = draw;

function select(p) {
  open = p;
  version = 0;
  draw();
  drawPanel();
  $("panel").scrollTop = 0;
}

const longMonth = dateFormat({ month: "long", timeZone: "UTC" });
const birthday = (d) => `${Number(d.slice(8))} ${longMonth(new Date(d))} ${d.slice(0, 4)}`;
// Who chose a name on the list did not type one, unless the two differ (forms
// from before the name field went away).
const typedName = (p, s) => (s && (!s.userId || (p.wca && plain(s.docName) !== plain(p.name))) ? s.docName : "");
const plain = (name) => name.replace(/\s*\(.*\)\s*$/, "").replace(/\s+/g, " ").trim().toLowerCase();
const facts = (rows) => h("dl", rows.filter((r) => r && r[1]).map(([k, v, differs]) => h(differs ? "div.differs" : "div", h("dt", k), h("dd", v))));

function drawPanel() {
  const p = open;
  $("panel").hidden = !p;
  if (!p) return $("panel").replaceChildren();
  const s = p.sent[version];
  const differs = s && p.wca && plain(s.docName) !== plain(p.name);
  const typed = s && [[T("ชื่อตามเอกสาร"), typedName(p, s), differs], [T("อีเมล"), s.email], [T("โทรศัพท์"), s.phone]];
  $("panel").replaceChildren(
    ...[
      h("button.btn.plain", { id: "close", type: "button", onclick: () => { open = null; draw(); drawPanel(); } }, T("กลับไปที่รายชื่อ")),
      h("div", h("h2", p.name), h(`span.chip.${p.status}`, T(STATUS[p.status])),
        p.check && h("span.small", () => " " + t("โดย {name} {when}", { name: p.check.by, when: when(p.check.at) }))),
      p.sent.length > 1 && h("div", h("p", T("ส่งมา {n} ครั้ง ดูให้แน่ใจว่าเป็นคนเดียวกัน", { n: p.sent.length })),
        h("div.versions", p.sent.map((x, i) => h("button", { type: "button", "aria-pressed": String(i === version), onclick: () => { version = i; drawPanel(); } }, () => when(x.at))))),
      s && h("a.photo", { href: `/api/staff/photos/${s.id}`, target: "_blank", rel: "noopener" }, h("img", { src: `/api/staff/photos/${s.id}`, alt: T("รูปเอกสาร กดเพื่อดูขนาดเต็ม") })),
      p.wca && h("div", h("p.small", T("ข้อมูลในระบบ WCA ที่ต้องตรงกับเอกสาร")),
        facts([[T("ชื่อ"), p.name], [T("สัญชาติ"), () => country(p.wca.countryIso2)], [T("วันเกิด"), p.wca.birthdate ? () => birthday(p.wca.birthdate) : T("ถาม Delegate หรือผู้จัด")]])),
      typed?.some((r) => r[1]) && h("div", h("p.small", T("ข้อมูลที่ผู้แข่งกรอก")),
        facts(typed),
        differs && h("p.small", T("ชื่อที่กรอกไม่ตรงกับชื่อใน WCA"))),
      !p.wca && h("p", T("คนนี้ไม่อยู่ในรายชื่อผู้แข่งใหม่ของ WCA ต้องตรวจข้อมูลในเว็บ WCA เอง")),
      !s && h("p", T("ยังไม่ได้ส่งข้อมูล ให้สแกน QR ของงานนี้ หรือตรวจจากเอกสารตัวจริงได้เลย")),
      p.status !== "ok" && h("button.btn", { type: "button", onclick: () => mark(p, "ok") }, T("เห็นตัวจริงแล้ว ข้อมูลตรงกัน")),
      p.status !== "ok" && p.status !== "bad" && h("button.btn.plain", { type: "button", onclick: () => mark(p, "bad") }, T("ไม่ตรง ต้องแก้ข้อมูล")),
      p.check && h("button.btn.plain", { type: "button", onclick: () => mark(p, null) }, T("ยกเลิกผลตรวจ")),
    ].filter(Boolean),
  );
}

async function mark(p, status) {
  if (saving) return;
  saving = true;
  for (const b of $("panel").querySelectorAll("button")) b.disabled = true;
  try {
    await api(`/api/staff/competitions/${comp.id}/checks`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ person: p.key, status }),
    });
    saving = false;
    await refresh();
  } catch (e) {
    saving = false;
    if (e.status === 401) return failed(e);
    drawPanel();
    $("panel").prepend(h("p.error", { role: "alert" }, T("บันทึกไม่สำเร็จ ลองกดอีกครั้ง")));
  }
}

// Helpers cannot get birth dates from WCA, so a manager's browser leaves a
// copy for them, for this competition's first-timers only.
async function shareBirthdates() {
  if (!data?.manager || !data.helpers.length) return;
  const list = wcif.filter((p) => p.birthdate).map((p) => [p.wcaUserId, p.birthdate]);
  await api(`/api/staff/competitions/${comp.id}/birthdates`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(list),
  }).catch(() => problem("ส่งวันเกิดให้ผู้ช่วยตรวจไม่สำเร็จ ลองเปิดหน้านี้ใหม่"));
}

// The helpers dialog shows one of three sections: main, add or code.
const dayAfter = (d) => new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10);
function helperView(view, title = T("ผู้ช่วยตรวจ")) {
  for (const v of ["main", "add", "code"]) $(`helpers-${v}`).hidden = v !== view;
  put($("helpers-title"), title);
  $("helper-error").hidden = true;
  if (view === "main") drawHelpers();
}
function helperFailed(e) {
  if (e.status === 401) { $("helpers").close(); return failed(e); }
  say("helper-error", e.code === "closed" ? "งานนี้จบแล้ว จึงสร้างรหัสไม่ได้" : "บันทึกไม่สำเร็จ ลองอีกครั้ง");
}

function codeState(p) {
  if (p.signedIn) return h("span.chip.ok", T("เข้าแล้ว"));
  return p.codeUntil > Date.now() ? h("span.chip.wait", T("รอใช้รหัส")) : h("span.chip.unsent", T("รหัสหมดอายุ"));
}
function helperRow(p) {
  const byCode = p.userId < 0;
  const facts = () => [
    ...(byCode
      ? [t("ใช้รหัส"), p.signedIn ? t("เข้าเมื่อ {when}", { when: when(p.signedIn) }) : p.codeUntil > Date.now() && t("ใช้ได้ถึง {when}", { when: when(p.codeUntil) })]
      : [t("บัญชี WCA"), p.wcaId]),
    t("เพิ่มโดย {name}", { name: p.by }),
  ].filter(Boolean).join(" · ");
  return h("li",
    h("span", h("b", p.name), " ", byCode && codeState(p), h("div.small", facts)),
    h("span.actions",
      byCode && h("button", { type: "button", "aria-label": T("สร้างรหัสใหม่ให้ {name}", { name: p.name }), onclick: (e) => renewCode(e.target, p) }, T("สร้างรหัสใหม่")),
      h("button", { type: "button", "aria-label": T("ถอนสิทธิ์ {name}", { name: p.name }), onclick: (e) => removeHelper(e.target, p) }, T("ถอนสิทธิ์"))));
}
function drawHelpers() {
  const { deletedOn } = data;
  put($("helpers-about"), T("ผู้ช่วยเห็นรูปเอกสาร ชื่อ สัญชาติ และวันเกิดของผู้แข่งใหม่ในงาน {name} แต่ไม่เห็นอีเมลและเบอร์โทรศัพท์ คนที่ใช้รหัสเข้าได้ถึงสิ้นวันที่ {code} คนที่ใช้บัญชี WCA เข้าได้ถึงวันที่ {wca}",
    { name: comp.name, code: () => dates(dayAfter(comp.end)), wca: () => dates(deletedOn) }));
  $("helpers-list").replaceChildren(...(data.helpers.length ? data.helpers.map(helperRow) : [h("li", T("ยังไม่มีผู้ช่วย"))]));
}

const helpersUrl = () => `/api/staff/competitions/${comp.id}/helpers`;
const post = (url, body) => api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
// Runs one change with its button switched off, then loads the new list.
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
async function removeHelper(button, p) {
  if (await changeHelpers(button, () => api(`${helpersUrl()}/${p.userId}`, { method: "DELETE" }))) drawHelpers();
}
async function addWithAccount(button, p) {
  if (!(await changeHelpers(button, () => post(helpersUrl(), { userId: p.id })))) return;
  await shareBirthdates();
  helperView("main");
}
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
  const made = await changeHelpers($("helper-make"), () => post(helpersUrl(), { name }));
  if (!made) return;
  await shareBirthdates();
  showCode(name, made);
};

let codeLink = "";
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
$("code-done").onclick = () => { forgetCode(); helperView("main"); };
$("helpers").onclose = forgetCode;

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
$("add-back").onclick = () => helperView("main");

let typing;
$("helper-q").oninput = () => {
  clearTimeout(typing);
  $("helper-results").replaceChildren();
  const q = $("helper-q").value.trim();
  if (q.length < 3) return;
  typing = setTimeout(async () => {
    const found = await api(`/api/staff/competitions/${comp.id}/people?q=${encodeURIComponent(q)}`).catch(() => null);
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
};
$("helpers-close").onclick = () => $("helpers").close();

const stamp = (t) => (t ? new Date(t + 7 * 36e5).toISOString().slice(0, 16).replace("T", " ") : "");
$("export").onclick = () => {
  const columns = [["ชื่อใน WCA", 34], ["ชื่อตามเอกสาร", 28], ["สัญชาติ", 14], ["อีเมล", 30], ["เบอร์โทรศัพท์", 16], ["ส่งล่าสุดเมื่อ", 18], ["จำนวนครั้งที่ส่ง", 16], ["สถานะ", 16], ["ตรวจโดย", 24], ["ตรวจเมื่อ", 18]].map(([name, width]) => [t(name), width]);
  const rows = people.map((p) => [
    p.name, typedName(p, p.last), p.wca ? country(p.wca.countryIso2) : "", p.last?.email, p.last?.phone, stamp(p.last?.at), p.sent.length,
    t(STATUS[p.status]), p.check?.by, stamp(p.check?.at),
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
};
$("qr-close").onclick = () => $("qr").close();
$("qr-print").onclick = () => print();
addEventListener("hashchange", () => location.hash.startsWith("#code=") && location.reload());
$("code-form").onsubmit = async (e) => {
  e.preventDefault();
  $("code-go").disabled = true;
  try {
    const { competition } = await post("/auth/code", { code: $("code").value });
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
