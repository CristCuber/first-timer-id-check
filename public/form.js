import { COUNTRY, TUTORIAL } from "./config.js";
import { $, api, dates, dayAfter, followBack, h, newcomers } from "./dom.js";
import { T, language, put, say, t } from "./lang.js";
import { today } from "./time.js";

const compId = new URLSearchParams(location.search).get("c");
/** @type {FormCompetition} */
let comp;
/** @type {WcaPerson[]} */
let people = [];
/** The names of those who have a WCA ID already. Empty until WCA's list has come. @type {string[] | undefined} */
let returning;
/** @type {Pick<WcaPerson, "wcaUserId" | "name"> & Partial<WcaPerson>} */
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
  const back = /** @type {Record<string, TextKey>} */ ({ ask: "Back to the names", step2: "Back to the names", step3: "Back to the photo" })[id];
  $("change").hidden = !!back;
  $("prev").hidden = !back;
  put($("prev-to"), back && T(back));
  const n = { step1: 1, ask: 1, step2: 2, step3: 3, done: 3 }[id] ?? 0;
  document.querySelectorAll(".bar i").forEach((el, i) => el.classList.toggle("on", i < n));
  put($("step-no"), n && id !== "done" ? T("Step {n} of 3", { n }) : null);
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
const sync = followBack(() => ({ ask: 1, step2: 1, step3: 2 }[step] ?? 0), goBack);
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
  put($("kept"), name ? T("We kept the details of {name}. You only need to take the photo.", { name }) : T("We kept what you typed. You only need to take the photo."));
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
      ...now.map((c) => h("a.today", { href: `/?c=${c.id}` }, h("span.tag", T("Today")), h("b", c.name), facts(c), h("span.go", T("Verify for this competition")))),
      ...(later.length ? [h("h2", T("Upcoming competitions"))] : []),
      ...later.map((c) => h("a", { href: `/?c=${c.id}` }, h("b", c.name), facts(c))),
      ...(list.length ? [] : [h("p", T("No competition is open for this form right now"))]),
    );
  } catch {
    $("comps").replaceChildren(h("p", T("Could not load the competitions from WCA. Try reloading this page.")));
  }
}

const wcaPage = () => `https://www.worldcubeassociation.org/competitions/${comp.id}`;
/** @type {Record<Guide["kind"], TextKey>} */
const KINDS = { video: "Video · {language}", pdf: "PDF · {language}", page: "Web page · {language}" };
const WEEK = 7 * 86_400_000;

// What helps after sending. Whatever WCA has not told us is left out: when it is
// down, neither the groups nor the place of the results are known.
function links() {
  /** @param {string | Live} href @param {TextKey} name @param {Live | false} about */
  const link = (href, name, about) => h("a", { href, target: "_blank", rel: "noopener" }, h("b", T(name)), about && h("span.small", about));
  const theirs = () => (TUTORIAL[document.documentElement.lang] ? document.documentElement.lang : "en");
  const guide = () => TUTORIAL[theirs()];

  // Someone who typed their name has no number, so they get the whole list.
  const groups = `https://www.competitiongroups.com/competitions/${comp.id}${person?.registrantId ? `/persons/${person.registrantId}` : ""}`;
  const announced = person ? person.assignments?.length : people.some((p) => p.assignments?.length);

  // WCA Live does not know a competition until shortly before it.
  const soon = Date.parse(comp.start_date) - Date.now() < WEEK;
  const live = {
    internal: `${wcaPage()}/live`,
    wca_live: soon && `https://live.worldcubeassociation.org/link/competitions/${comp.id}`,
  }[comp.scoretaking_software];

  $("links").replaceChildren(...[
    link(() => guide().url, "Guide for first-time competitors", () => t(KINDS[guide().kind], { language: language(theirs()) })),
    link(groups, "Your groups and times", !!people.length && T(announced ? "Announced. See Competition Groups." : "Not announced yet. Look again before the competition.")),
    live && link(live, "Live results", T("During the competition, {date}", { date: () => dates(comp.start_date, comp.end_date) })),
    link(wcaPage(), "Competition page on WCA", T("Schedule, venue and details")),
  ].filter(Boolean));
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
  $("wca-page").href = $("ask-no").href = wcaPage();
  $("comp").textContent = $("done-comp").textContent = comp.name;
  $("later").hidden = !comp.end_date;
  if (comp.end_date) put($("later-until"), T("Tell a staff member at the venue before you compete, then come back and send it here by {date}.", { date: () => dates(dayAfter(comp.end_date)) }));
  if (comp.registration_close) {
    const close = Date.parse(comp.registration_close), over = Date.now() > close, date = () => dates(today(close));
    put($("ask-until"), T(over ? "Registration closed on {date}. If you have not registered, talk to the delegate before you compete." : "Registration closes on {date}", { date }));
    put($("ask-no"), T(over ? "Open the competition on WCA" : "Not yet, open the competition on WCA"));
  } else put($("ask-no"), T("Open the competition on WCA"));
  if (comp.start_date) put($("when"), () => dates(comp.start_date, comp.end_date));
  put(document.querySelector("title"), T("Identity check – {name}", { name: comp.name }));
  if (comp.cancelled_at || (comp.end_date && today() > dayAfter(comp.end_date))) return show("closed");
  show("step1");
  $("people").append(h("p.small", T("Loading names…")));
  try {
    /** @type {Wcif} */
    const wcif = await api(`/api/competitions/${compId}/wcif`);
    people = newcomers(wcif);
    returning = wcif.persons.filter((p) => p.wcaId && p.registration?.status === "accepted").map((p) => p.name);
  } catch {
    say("people-note", "Could not load the names from WCA. Press “My name is not listed” to type it yourself.");
  }
  list();
  restore(kept());
}

function list() {
  const q = $("q").value.trim().toLowerCase();
  const found = people.filter((p) => p.name.toLowerCase().includes(q));
  if (person && people.length && !found.includes(/** @type {WcaPerson} */ (person))) person = undefined;
  // Someone with a WCA ID looks for their name in vain: they do not need this form.
  const known = !found.length && q.length > 2 ? (returning ?? []).filter((name) => name.toLowerCase().includes(q)) : [];
  $("people").replaceChildren(
    ...found.map((p) => h("div.person", h("button", { type: "button", "aria-pressed": String(p === person), onclick: (e) => choose(p, e.currentTarget) }, p.name))),
    ...(known.length && known.length <= 3 ? known.map((name) => h("div.note", h("p", h("b", T("{name} has a WCA ID already", { name }))), h("p", T("You do not need this form. If this is not you, press “My name is not listed”."))))
      : people.length && !found.length ? [h("p", T("No name matches your search"))] : []),
  );
  // In a short list the button below the names is close enough.
  $("manual-top").hidden = found.length <= 5;
  confirmUnder($("people").querySelector("[aria-pressed=true]"));
}
/** @param {any} row */
function confirmUnder(row) {
  $("pick")?.remove();
  row?.after(h("button.btn", { id: "pick" }, T("Yes, that's me")));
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
const typeName = () => {
  person = undefined;
  list();
  photoFor("");
};
// Without registration at the venue, someone who is not on the list may not have
// registered at all. Nothing is asked when WCA has not told us both.
for (const el of document.querySelectorAll(".manual")) el.onclick = () => (returning && comp.on_the_spot_registration === false ? show("ask") : typeName());
$("ask-yes").onclick = typeName;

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
      say("photo-error", "Could not open this photo. Take a new one or choose another.");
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

/** @type {Record<string, TextKey>} */
const problems = {
  offline: "Not sent: there is no internet connection. Press Submit again.",
  too_many: "Many people are sending at once. Wait 1 minute, then press Submit again.",
  closed: "This form is closed. Please talk to a staff member.",
  bad_photo: "This photo cannot be used. Press “Back to the photo” at the top and choose another.",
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
  put($("send"), T("Sending…"));
  try {
    await api("/api/submissions", { method: "POST", body });
    $("done-name").textContent = $("docName").value.trim();
    links();
    show("done");
  } catch (err) {
    say("send-error", problems[err.code] ?? "Not sent. Press Submit again. If it still fails, tell a staff member.");
  } finally {
    $("send").disabled = false;
    put($("send"), T("Submit"));
  }
};

$("change").onclick = (e) => {
  const unsent = photo && $("done").hidden;
  if (unsent && !confirm(t("The photo and details you entered will be lost. Go back and choose another competition?"))) e.preventDefault();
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
