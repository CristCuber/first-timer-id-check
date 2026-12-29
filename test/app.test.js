import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { LANGUAGE, TEXTS } from "../public/config.js";
import { xlsx } from "../public/xlsx.js";
import { sender } from "../src/http.js";
import { KEEP_CHECK_DAYS, addDays, deleteOn, startOf, today } from "../src/dates.js";
import { startApp } from "./harness.js";

const STAFF = readdirSync(join(import.meta.dirname, "../public")).filter((name) => /^staff.*\.js$/.test(name));
// The Thai is the list of all texts, also on a site that does not use it.
const LANGUAGES = {};
for (const code of new Set(["th", LANGUAGE ?? "th"])) LANGUAGES[code] = (await import(`../public/lang/${code}.js`)).TEXTS;

let app;
before(async () => { app = await startApp({ port: 8797, wcaPort: 8798 }); });
after(() => app?.stop());

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Uint8Array(500)]);
function send(fields = {}, photo = JPEG, origin = app.base) {
  const body = new FormData();
  const all = { competition: "TestCubeOpen", userId: "101", wcaName: "Test Newcomer 1", docName: "Test Newcomer 1", email: "n1@example.com", phone: "", ...fields };
  for (const [k, v] of Object.entries(all)) body.set(k, v);
  if (photo) body.set("photo", new Blob([photo], { type: "image/jpeg" }), "id.jpg");
  return fetch(app.base + "/api/submissions", { method: "POST", body, headers: { Origin: origin } });
}
async function signIn(who) {
  app.wca.signInAs(who);
  const jar = new Map();
  let url = app.base + "/auth/login?c=TestCubeOpen";
  for (let i = 0; i < 4 && new URL(url).pathname !== "/staff"; i++) {
    const res = await fetch(url, { redirect: "manual", headers: { Cookie: [...jar].map((x) => x.join("=")).join("; ") } });
    for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(";")[0].split(/=(.*)/s); jar.set(k, v); }
    url = new URL(res.headers.get("Location"), url).href;
  }
  const cookie = `session=${jar.get("session")}`;
  return Object.assign((path, init) => fetch(app.base + path, { ...init, headers: { Cookie: cookie, Origin: app.base, ...init?.headers } }), { landed: url, cookie });
}

test("everything goes within the promised 30 and 90 days, backups included", () => {
  assert.equal(deleteOn("2027-01-24"), "2027-02-15"); // 23 Feb is the 30th day, less 7 days of backups and one to spare
  assert.equal(KEEP_CHECK_DAYS, 82);
});

test("public data is passed on, without private fields", async () => {
  const list = await (await fetch(app.base + "/api/competitions")).json();
  assert.deepEqual(list.map((c) => c.id), ["TestCubeOpen", "OtherTestOpen"]);
  const wcif = await (await fetch(app.base + "/api/competitions/TestCubeOpen/wcif")).json();
  assert.ok(wcif.persons.length && wcif.persons.every((p) => !("birthdate" in p)));
  assert.equal((await fetch(app.base + "/api/competitions/Nope")).status, 404);
  assert.match(await (await fetch(app.base + "/api/competitions/TestCubeOpen/qr")).text(), /^<svg/);
});

test("the limits count one connection as one sender, also with IPv6", async () => {
  const from = (ip) => sender(new Request("http://localhost", { headers: ip ? { "CF-Connecting-IP": ip } : {} }));
  assert.equal(from("203.0.113.7"), "203.0.113.7");
  assert.equal(from("::ffff:203.0.113.7"), "203.0.113.7");
  assert.equal(from(null), "local");
  const same = ["2001:db8:1:2:3:4:5:6", "2001:DB8:1:2::1", "2001:0db8:0001:0002:ffff:ffff:ffff:ffff", "2001:db8:1:2::"];
  assert.deepEqual([...new Set(same.map(from))], ["2001:db8:1:2::/64"]);
  assert.equal(from("2001:db8:1:3::1"), "2001:db8:1:3::/64");
  assert.equal(from("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(from("::1"), "0:0:0:0::/64");

  // The same through the Worker, which refuses these for their missing photo.
  const post = (ip) => fetch(app.base + "/api/submissions", { method: "POST", body: new FormData(), headers: { Origin: app.base, "CF-Connecting-IP": ip } });
  const statuses = await Promise.all(Array.from({ length: 85 }, (_, i) => post(`2001:db8:9:9::${i + 1}`).then((r) => r.status)));
  assert.ok(statuses.includes(429)); // 85 is more than two minutes allow, if a new one begins meanwhile
  assert.equal((await post("2001:db8:9:a::1")).status, 400);
});

test("bad submissions are refused", async () => {
  const cases = [
    [{ email: "no" }, JPEG, 400, "bad_email"], [{ docName: " " }, JPEG, 400, "bad_docName"], [{ userId: "1 OR 1" }, JPEG, 400, "bad_userId"],
    [{}, null, 400, "bad_photo"], [{}, new TextEncoder().encode("<svg onload=alert(1)>"), 400, "bad_photo"],
    [{}, new Uint8Array(4 * 1024 * 1024).fill(0xff), 413, "bad_photo"],
    [{ competition: "Nope" }, JPEG, 404, "no_competition"], [{ competition: "../x" }, JPEG, 400, "bad_competition"],
    [{ competition: "FinishedTestOpen" }, JPEG, 410, "closed"], [{ competition: "ForeignTestOpen" }, JPEG, 404, "no_competition"],
  ];
  for (const [fields, photo, status, error] of cases) {
    const res = await send(fields, photo);
    assert.deepEqual([res.status, (await res.json()).error], [status, error]);
  }
  assert.equal((await send({}, JPEG, "https://evil.example")).status, 403);
});

test("staff see and check only the competitions they manage", async () => {
  assert.equal((await send()).status, 201);
  assert.equal((await send({ userId: "", wcaName: "Walk In", docName: "Walk In" })).status, 201);

  for (const path of ["/api/staff/me", "/api/staff/competitions/TestCubeOpen", "/api/staff/competitions/TestCubeOpen/wcif"]) {
    assert.equal((await fetch(app.base + path)).status, 401);
    assert.equal((await fetch(app.base + path, { headers: { Cookie: "session=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" } })).status, 401);
  }

  const staff = await signIn("delegate");
  assert.equal(staff.landed, app.base + "/staff?c=TestCubeOpen");
  assert.ok(!atob(staff.cookie.slice(8).replaceAll("-", "+").replaceAll("_", "/")).includes("token-"));
  assert.equal((await staff("/api/staff/competitions/TestCubeOpen")).status, 403, "no access before WCA has confirmed it");
  const me = await (await staff("/api/staff/me")).json();
  assert.deepEqual(me.competitions.map((c) => c.id), ["FinishedTestOpen", "TestCubeOpen"]); // by date

  const desk = await (await staff("/api/staff/competitions/TestCubeOpen")).json();
  assert.equal(desk.submissions.length, 2);
  assert.equal(desk.deletedOn, addDays(today(), 23));
  assert.ok(desk.manager && desk.submissions[0].email);
  assert.ok((await (await staff("/api/staff/competitions/TestCubeOpen/wcif")).json()).persons[0].birthdate);
  // Public answers are cached by address, so birth dates must never come from the same one.
  const asked = (signedIn) => new Set(app.wca.wcifs.filter((w) => !!w.token === signedIn).map((w) => w.address));
  assert.ok(asked(true).size && asked(false).size);
  assert.ok(asked(true).isDisjointFrom(asked(false)));
  const photo = "/api/staff/photos/" + desk.submissions[0].id;
  const res = await staff(photo);
  assert.deepEqual([res.status, res.headers.get("Content-Type"), res.headers.get("Cache-Control")], [200, "image/jpeg", "no-store"]);
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), JPEG);

  const outsider = await signIn("outsider");
  await outsider("/api/staff/me");
  for (const path of ["/api/staff/competitions/TestCubeOpen", "/api/staff/competitions/TestCubeOpen/wcif", photo]) {
    assert.equal((await outsider(path)).status, 403, path);
  }
  assert.equal((await fetch(app.base + photo)).status, 401);

  const mark = (who, body, headers) => who("/api/staff/competitions/TestCubeOpen/checks", { method: "PUT", body: JSON.stringify(body), headers });
  assert.equal((await mark(outsider, { person: "u101", status: "ok" })).status, 403);
  assert.equal((await mark(staff, { person: "u101", status: "ok" }, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await mark(staff, { person: "u101", status: "maybe" })).status, 400);
  assert.equal((await mark(staff, { person: "u101", status: "bad", reasons: ["name"] })).status, 200);
  assert.equal((await mark(staff, { person: "u101", status: "ok" })).status, 200);
  const [check] = (await (await staff("/api/staff/competitions/TestCubeOpen")).json()).checks;
  assert.deepEqual([check.person, check.status, check.by], ["u101", "ok", "Test Delegate"]);
});

test("a result says what did not match, and has a remark", async () => {
  const staff = await signIn("delegate");
  await staff("/api/staff/me");
  const at = "/api/staff/competitions/TestCubeOpen";
  const mark = (body) => staff(at + "/checks", { method: "PUT", body: JSON.stringify({ person: "u104", ...body }) });
  const saved = async () => (await (await staff(at)).json()).checks.find((c) => c.person === "u104");

  for (const [body, error] of [
    [{ status: "bad" }, "bad_reasons"], [{ status: "bad", reasons: [] }, "bad_reasons"], [{ status: "bad", reasons: "name" }, "bad_reasons"], [{ status: "bad", reasons: null }, "bad_reasons"],
    [{ status: "bad", reasons: ["gender"] }, "bad_reasons"], [{ status: "bad", reasons: ["name", "name"] }, "bad_reasons"], [{ status: "bad", reasons: ["nodoc", "name"] }, "bad_reasons"],
    [{ status: "ok", reasons: ["name"] }, "bad_reasons"],
    [{ status: "bad", reasons: ["other"] }, "bad_remark"], [{ status: "bad", reasons: ["other"], remark: { other: " " } }, "bad_remark"],
    [{ status: "bad", reasons: ["name"], remark: { name: "x".repeat(201) } }, "bad_remark"], [{ status: "ok", remark: { note: 5 } }, "bad_remark"],
  ]) {
    const res = await mark(body);
    assert.deepEqual([res.status, (await res.json()).error], [400, error], JSON.stringify(body).slice(0, 80));
  }
  assert.equal(await saved(), undefined);

  // Only the text of what is ticked is kept.
  assert.equal((await mark({ status: "bad", reasons: ["birthdate", "other"], remark: { birthdate: "  4 เมษายน   2015 ", other: "<b>\"x\"</b>", name: "not ticked" } })).status, 200);
  let check = await saved();
  assert.deepEqual([check.status, check.reasons, check.remark], ["bad", ["birthdate", "other"], { birthdate: "4 เมษายน 2015", other: "<b>\"x\"</b>" }]);
  assert.equal((await mark({ status: "bad", reasons: ["nodoc"], remark: { note: "ลืมบัตร" } })).status, 200);
  check = await saved();
  assert.deepEqual([check.status, check.reasons, check.remark], ["bad", ["nodoc"], { note: "ลืมบัตร" }]);
  // A new result leaves nothing of the one before.
  assert.equal((await mark({ status: "ok" })).status, 200);
  check = await saved();
  assert.deepEqual([check.status, check.reasons, check.remark], ["ok", [], {}]);
  assert.equal((await mark({ status: null })).status, 200);
  assert.equal(await saved(), undefined);
});

const eventually = async (read) => {
  for (let i = 0; i < 40; i++) {
    const value = await read();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 50));
  }
};

test("only a delegate deletes what someone sent, and can take it back", async () => {
  const at = "/api/staff/competitions/TestCubeOpen";
  const boss = await signIn("delegate");
  await boss("/api/staff/me");
  const desk = async (who = boss) => (await who(at)).json();
  const sent = async (userId) => (await desk()).submissions.filter((s) => s.userId === userId);
  const ask = (who, body) => who(at + "/deletions", { method: "POST", body: JSON.stringify(body) });
  const answer = async (res) => [res.status, (await res.json()).error];
  const mark = (body) => boss(at + "/checks", { method: "PUT", body: JSON.stringify(body) });

  for (const email of ["mine@example.com", "other@example.com"]) await send({ userId: "105", wcaName: "Test Newcomer 5", docName: "Test Newcomer 5", email });
  const [other, mine] = await sent(105);
  await mark({ person: "u105", status: "bad", reasons: ["name"], remark: { name: "Private Text" } });

  // Organizers and trainees see the forms, but may not delete them.
  for (const who of ["organizer", "trainee"]) {
    const go = await signIn(who);
    await go("/api/staff/me");
    const seen = await desk(go);
    assert.deepEqual([seen.manager, seen.delegate, seen.deletions], [true, false, undefined], who);
    assert.deepEqual(await answer(await ask(go, { person: "u105", forms: [mine.id] })), [403, "delegates_only"], who);
  }
  assert.equal((await ask(await signIn("outsider"), { person: "u105", forms: [mine.id] })).status, 403);
  assert.equal((await fetch(app.base + at + "/deletions", { method: "POST", body: "{}", headers: { Origin: app.base } })).status, 401);

  for (const [body, status, error] of [
    [{ person: "x", forms: [mine.id] }, 400, "bad_person"], [{ person: "u105" }, 400, "bad_forms"], [{ person: "u105", forms: ["1' OR 1"] }, 400, "bad_forms"],
    [{ person: "u105", forms: [mine.id, mine.id] }, 400, "bad_forms"], [{ person: "u105", forms: [] }, 400, "nothing"],
    [{ person: "u101", forms: [mine.id] }, 409, "changed"], [{ person: "s" + mine.id, forms: [mine.id] }, 409, "changed"],
  ]) assert.deepEqual(await answer(await ask(boss, body)), [status, error], JSON.stringify(body));

  // WCA has the last word, and nothing is deleted when it does not answer.
  app.wca.goDown(true);
  assert.deepEqual(await answer(await ask(boss, { person: "u105", forms: [mine.id] })), [502, "wca_down"]);
  app.wca.goDown(false);
  assert.equal((await sent(105)).length, 2);

  app.wca.messages.length = 0;
  const res = await ask(boss, { person: "u105", forms: [mine.id] });
  const { id, deleteAt } = await res.json();
  assert.equal(res.status, 201);
  assert.ok(deleteAt - Date.now() > 864e5 - 5000 && deleteAt - Date.now() <= 2 * 864e5);
  assert.deepEqual((await sent(105)).map((s) => s.id), [other.id]);
  assert.equal((await boss("/api/staff/photos/" + mine.id)).status, 404);
  let now = await desk();
  assert.deepEqual(now.checks.find((c) => c.person === "u105").remark, {});
  assert.deepEqual(now.deletions, [{ id, person: "u105", name: "Test Newcomer 5", forms: 1, withCheck: 0, by: "Test Delegate", at: now.deletions[0].at, deleteAt }]);
  assert.deepEqual(await answer(await ask(boss, { person: "u105", forms: [mine.id] })), [409, "changed"]);
  const message = await eventually(() => app.wca.messages[0]);
  assert.match(message.content, /Test Cube Open/);
  assert.doesNotMatch(message.content, /Newcomer|example\.com|105/, "nothing about the person");
  assert.deepEqual(message.allowed_mentions, { parse: [] });

  // Taken back, also while WCA is down.
  const organizer = await signIn("organizer");
  await organizer("/api/staff/me");
  assert.equal((await organizer(`${at}/deletions/${id}`, { method: "DELETE" })).status, 403);
  app.wca.goDown(true);
  assert.equal((await boss(`${at}/deletions/${id}`, { method: "DELETE" })).status, 200);
  app.wca.goDown(false);
  now = await desk();
  assert.deepEqual([(await sent(105)).length, now.deletions.length, now.checks.find((c) => c.person === "u105").remark], [2, 0, { name: "Private Text" }]);
  assert.deepEqual(await answer(await boss(`${at}/deletions/${id}`, { method: "DELETE" })), [404, "too_late"]);

  // With the result. A new check after that is not hidden, and stays.
  const second = await (await ask(boss, { person: "u105", forms: [mine.id, other.id], withCheck: true })).json();
  assert.equal((await desk()).checks.find((c) => c.person === "u105"), undefined);
  await mark({ person: "u105", status: "ok" });
  assert.equal((await desk()).checks.find((c) => c.person === "u105").status, "ok");
  const job = () => fetch(app.base + "/__scheduled?cron=0+18+*+*+*");
  assert.equal((await job()).status, 200);
  app.photo(`TestCubeOpen/${mine.id}.jpg`);
  app.sql("UPDATE deletions SET delete_at = 1");
  assert.equal((await job()).status, 200);
  for (const s of [mine, other]) assert.throws(() => app.photo(`TestCubeOpen/${s.id}.jpg`), /does not exist/);
  now = await desk();
  assert.deepEqual([(await sent(105)).length, now.deletions.length, now.checks.find((c) => c.person === "u105").status], [0, 0, "ok"]);
  assert.equal((await boss(`${at}/deletions/${second.id}`, { method: "DELETE" })).status, 404);
  await mark({ person: "u105", status: null });
  app.sql("DELETE FROM deletions");
});

test("the maintainer hears once about each step of many forms", async () => {
  const messages = () => app.wca.messages.filter((m) => m.content.includes("Other Test Open")).map((m) => m.content);
  const other = (n) => send({ competition: "OtherTestOpen", userId: "", wcaName: `Private ${n}`, docName: `Private ${n}` });
  const fill = (n) => app.sql(`WITH RECURSIVE i(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM i WHERE x < ${n})
    INSERT INTO submissions (id, competition_id, wca_name, doc_name, email, phone, photo_key, submitted_at) SELECT 'fill-' || x || '-' || ${n}, 'OtherTestOpen', 'x', 'x', 'x', '', 'x', 0 FROM i`);
  assert.equal((await other(1)).status, 201);
  fill(197);
  assert.equal((await other(2)).status, 201); // the 199th
  assert.deepEqual((await Promise.all([other(3), other(4), other(5)])).map((r) => r.status), [201, 201, 201]);
  assert.equal((await other(6)).status, 201);
  const [first] = await eventually(() => messages().length && messages());
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(messages().length, 1);
  assert.match(first, / 20\d /);
  assert.doesNotMatch(first, /Private|example/);
  fill(796); // 999
  assert.equal((await other(7)).status, 201);
  assert.equal((await other(8)).status, 429);
  await eventually(() => messages().length > 1);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(messages().length, 2, "900 was passed in one go, so only the last step is told");
  assert.match(messages()[1], / 1,000 /);
  app.sql("DELETE FROM submissions WHERE competition_id = 'OtherTestOpen'");
});

test("people get only the competitions that name them, also when WCA sends every competition", async () => {
  app.wca.stopFiltering(true);
  try {
    const seen = async (who) => {
      const go = await signIn(who);
      const { competitions } = await (await go("/api/staff/me")).json();
      return [competitions.map((c) => c.id), (await go("/api/staff/competitions/TestCubeOpen")).status];
    };
    assert.deepEqual(await seen("outsider"), [["OtherTestOpen"], 403]);
    assert.deepEqual(await seen("helper"), [[], 403]);
    for (const who of ["delegate", "organizer", "trainee"]) assert.deepEqual(await seen(who), [["FinishedTestOpen", "TestCubeOpen"], 200], who);
  } finally {
    app.wca.stopFiltering(false);
  }
});

test("a login that was not started here is refused", async () => {
  const res = await fetch(app.base + "/auth/callback?code=code-delegate&state=x", { redirect: "manual" });
  assert.equal(res.headers.get("Location"), "/staff?login=failed");
  assert.ok(!res.headers.getSetCookie().some((c) => c.startsWith("session=")));
});

test("helpers check documents at one competition, and only while they are helpers", async () => {
  const at = "/api/staff/competitions/TestCubeOpen";
  const put = (who, path, method, body) => who(at + path, { method, body: body && JSON.stringify(body) });
  const rows = () => JSON.parse(app.sql("SELECT COUNT(*) AS n FROM birthdates"))[0].results[0].n;
  const [boss, helper] = [await signIn("delegate"), await signIn("helper")];
  await boss("/api/staff/me");
  assert.deepEqual((await (await helper("/api/staff/me")).json()).competitions, []);
  assert.equal((await helper(at)).status, 403);

  // Without helpers, no birth dates are kept.
  assert.equal((await put(boss, "/birthdates", "PUT", [[101, "2011-01-11"]])).status, 200);
  assert.equal(rows(), 0);

  const found = (await (await boss(at + "/people?q=helper")).json()).result;
  assert.deepEqual(found.map((p) => p.id), [3]);
  assert.equal((await put(boss, "/helpers", "POST", { userId: 999 })).status, 404);
  assert.equal((await put(helper, "/helpers", "POST", { userId: 3 })).status, 403);
  assert.equal((await put(boss, "/helpers", "POST", { userId: 3 })).status, 201);
  assert.equal((await put(boss, "/birthdates", "PUT", [[101, "2011-01-11"], [102, "2012-02-12"]])).status, 200);
  assert.equal((await put(boss, "/birthdates", "PUT", [[101, "x"]])).status, 400);

  assert.deepEqual((await (await helper("/api/staff/me")).json()).competitions.map((c) => c.id), ["TestCubeOpen"]);
  const desk = await (await helper(at)).json();
  assert.deepEqual([desk.manager, desk.birthdates.length, desk.helpers], [false, 2, undefined]);
  assert.ok(desk.submissions.length && desk.submissions.every((s) => !("email" in s) && !("phone" in s)));
  assert.equal((await helper("/api/staff/photos/" + desk.submissions[0].id)).status, 200);
  assert.equal((await put(helper, "/checks", "PUT", { person: "u102", status: "ok" })).status, 200);
  for (const [path, method, body] of [["/wcif", "GET"], ["/people?q=test", "GET"], ["/birthdates", "PUT", []], ["/helpers/3", "DELETE"]]) {
    assert.equal((await put(helper, path, method, body)).status, 403, path);
  }
  assert.equal((await helper("/api/staff/competitions/FinishedTestOpen")).status, 403);

  assert.equal((await put(boss, "/helpers/3", "DELETE")).status, 200);
  assert.equal((await helper(at)).status, 403);
  assert.equal((await helper("/api/staff/photos/" + desk.submissions[0].id)).status, 403);
  assert.equal(rows(), 0);
});

test("a code lets one device in, once, for one competition", async () => {
  const at = "/api/staff/competitions/TestCubeOpen";
  const boss = await signIn("delegate");
  await boss("/api/staff/me");
  const make = (path, body = {}) => boss(at + "/helpers" + path, { method: "POST", body: JSON.stringify(body) });
  const enter = async (code) => {
    const res = await fetch(app.base + "/auth/code", { method: "POST", body: JSON.stringify({ code }), headers: { Origin: app.base } });
    const cookie = res.headers.getSetCookie()[0]?.split(";")[0];
    const go = (path, init) => fetch(app.base + path, { ...init, headers: { Cookie: cookie, Origin: app.base } });
    return Object.assign(go, { status: res.status, header: res.headers.getSetCookie()[0], body: await res.json() });
  };
  const helpers = async () => (await (await boss(at)).json()).helpers;

  assert.equal((await make("", { name: " " })).status, 400);
  assert.equal((await boss("/api/staff/competitions/FinishedTestOpen/helpers", { method: "POST", body: '{"name":"Too Late"}' })).status, 410);
  const first = await make("", { name: "  สมมติ   ใจดี " });
  assert.equal(first.status, 201);
  const { code, link, qr } = await first.json();
  assert.match(code, /^[2-9A-HJ-NP-Z]{4}(-[2-9A-HJ-NP-Z]{4}){2}$/);
  assert.equal(link, `${app.base}/staff#code=${code}`);
  assert.match(qr, /^<svg/);
  const [row] = await helpers();
  assert.ok(row.name === "สมมติ ใจดี" && row.userId < 0 && row.codeUntil > Date.now() + 23 * 36e5 && !row.signedIn);
  assert.ok(!app.sql("SELECT * FROM helpers").includes(code.replaceAll("-", "")), "only a hash is stored");

  for (const wrong of ["", null, "AAAA-AAAA-AAAA", code.slice(1)]) assert.equal((await enter(wrong)).status, 404);
  const tries = await Promise.all([enter(code), enter(code.toLowerCase().replaceAll("-", " ")), enter(code)]);
  assert.deepEqual(tries.map((t) => t.status).sort(), [200, 404, 404]);
  const helper = tries.find((t) => t.status === 200);
  assert.deepEqual(helper.body, { competition: "TestCubeOpen" });
  assert.match(helper.header, /HttpOnly; SameSite=Lax; Max-Age=\d+/);
  const age = Number(helper.header.match(/Max-Age=(\d+)/)[1]) * 1000;
  assert.ok(Math.abs(Date.now() + age - startOf(addDays(today(), 3))) < 10_000, "until the end of the day after the last day");

  const me = await (await helper("/api/staff/me")).json();
  assert.deepEqual([me.name, me.code, me.competitions.map((c) => c.id)], ["สมมติ ใจดี", true, ["TestCubeOpen"]]);
  const desk = await (await helper(at)).json();
  assert.ok(!desk.manager && !desk.helpers && desk.submissions.every((s) => !("email" in s) && !("phone" in s)));
  assert.equal((await helper("/api/staff/photos/" + desk.submissions[0].id)).status, 200);
  assert.equal((await helper(at + "/checks", { method: "PUT", body: '{"person":"u103","status":"ok"}' })).status, 200);
  assert.equal((await (await boss(at)).json()).checks.find((c) => c.person === "u103").by, "สมมติ ใจดี");
  const mine = (await helpers())[0].userId;
  for (const [path, method, body] of [["/wcif"], ["/people?q=test"], ["/helpers", "POST", '{"name":"Friend"}'], [`/helpers/${mine}/code`, "POST", "{}"], ["/birthdates", "PUT", "[]"]]) {
    assert.equal((await helper(at + path, { method, body })).status, 403, path);
  }
  assert.equal((await helper("/api/staff/competitions/FinishedTestOpen")).status, 403);
  assert.ok((await helpers())[0].signedIn);

  // A new code signs the old device out. An unused one runs out.
  const second = await (await make(`/${mine}/code`)).json();
  assert.equal((await helper(at)).status, 403);
  assert.equal((await helper("/api/staff/me")).status, 401);
  assert.equal((await make(`/${mine}/code`)).status, 404);
  app.sql(`UPDATE helpers SET code_expires_at = ${Date.now() - 1}`);
  assert.equal((await enter(second.code)).status, 404);

  // The day after the last day is the last one with access.
  const third = await enter((await (await make(`/${(await helpers())[0].userId}/code`)).json()).code);
  assert.equal(third.status, 200);
  const setEnd = (days) => app.sql(`UPDATE competitions SET end_date = '${addDays(today(), days)}', refreshed_at = ${Date.now()} WHERE id = 'TestCubeOpen'`);
  setEnd(-1);
  assert.equal((await third(at)).status, 200);
  setEnd(-2);
  assert.equal((await third(at)).status, 403);
  setEnd(1);
  assert.equal((await third(at)).status, 200);

  assert.equal((await boss(`${at}/helpers/${(await helpers())[0].userId}`, { method: "DELETE" })).status, 200);
  assert.equal((await third(at)).status, 403);
  assert.deepEqual(await helpers(), []);

  const statuses = [];
  for (let i = 0; i < 25; i++) statuses.push((await enter("BBBB-BBBB-BBBB")).status);
  assert.ok(statuses.includes(429), "guessing is slowed down");
});

test("every text has its translation, and the other way round", () => {
  const thai = /[\u0E00-\u0E7F]/, letter = /\p{L}/u, same = ["name@example.com", "XXXX-XXXX-XXXX"];
  const own = [LANGUAGE ?? "en", "en"];
  for (const [name, text] of Object.entries(TEXTS)) assert.ok(own.every((code) => text[code]) && !thai.test(text.en), `${name} in config.js: ${own}`);
  const read = (name) => readFileSync(join(import.meta.dirname, "../public", name), "utf8");
  const used = new Set(), named = new Set();
  for (const name of ["index.html", "privacy.html", "staff.html", "guide.html"]) {
    const page = read(name).replace(/<(\w+)[^>]* data-both[^>]*>.*?<\/\1>/gs, "").replace(/<!--.*?-->/gs, "");
    for (const [, name] of page.matchAll(/data-text="([^"]*)"/g)) named.add(name);
    for (const [, tag, text] of page.matchAll(/<([^<>]*)>([^<>]+)(?=<)/g)) {
      if (!letter.test(text)) continue;
      const key = tag.match(/data-key="([^"]*)"/)?.[1] ?? text.trim();
      used.add(key);
      // A title may be in the language of the site: apps show it for a link, without running scripts.
      const may = [key.replace(/#\w+$/, ""), ...(tag.startsWith("title") && LANGUAGE ? [LANGUAGES[LANGUAGE][key]] : [])];
      assert.ok(may.includes(text.trim()), `${name}: "${text.trim()}" is not one of: ${may.join(", ")}`);
    }
    for (const [, text] of page.matchAll(/(?:placeholder|aria-label|alt)="([^"]+)"/g)) if (letter.test(text)) used.add(text);
  }
  assert.deepEqual([...named].sort(), Object.keys(TEXTS).sort(), "the texts in config.js, and those that the pages show");
  // `npm run check` finds what the code uses and th.js does not have.
  for (const name of ["form.js", "lang.js", ...STAFF]) for (const [, text] of read(name).matchAll(/"([^"\n]*)"/g)) if (LANGUAGES.th[text]) used.add(text);
  const holes = (s) => (s.match(/\{\w+\}/g) ?? []).sort();
  for (const [code, texts] of Object.entries(LANGUAGES)) {
    assert.deepEqual([...used].filter((k) => !texts[k] && !same.includes(k)), [], `missing in lang/${code}.js`);
    assert.deepEqual(Object.keys(texts).filter((k) => !used.has(k)), [], `in lang/${code}.js but not used`);
    for (const [en, text] of Object.entries(texts)) {
      assert.deepEqual(holes(text), holes(en), `${code}: ${en}`);
      for (const [, days] of en.matchAll(/(\d+) days/g)) assert.ok(text.includes(days), `${code}: ${en}`);
      assert.ok(!thai.test(en), en);
    }
  }
});

test("the guide names buttons as they are on the pages", () => {
  const read = (name) => readFileSync(join(import.meta.dirname, "../public", name), "utf8");
  const pages = ["index.html", "staff.html", "form.js", ...STAFF].map(read).join();
  const named = (s) => [...s.matchAll(/“([^”]+)”/g)].map(([, label]) => label);
  const texts = [...read("guide.html").matchAll(/>([^<>]+)</g)].map(([, s]) => s.trim()).filter((s) => LANGUAGES.th[s]);
  assert.ok(texts.flatMap(named).length > 10);
  for (const text of texts) {
    for (const label of named(text)) assert.ok(pages.includes(`"${label}"`) || pages.includes(`>${label}<`), label);
    for (const [code, to] of Object.entries(LANGUAGES)) assert.deepEqual(named(to[text]), named(text).map((label) => to[label]), `${code}: ${text}`);
  }
});

test("the Excel file is a valid one that keeps text as text", async () => {
  const blob = xlsx("ผู้แข่งใหม่", [["ชื่อ", 20], ["โทร", 12]], [["=1+1 <สมชาย> & \"co\"", "0805550100"], [null, 2]]);
  const file = join(mkdtempSync(join(tmpdir(), "xlsx-")), "a.xlsx");
  writeFileSync(file, new Uint8Array(await blob.arrayBuffer()));
  execFileSync("unzip", ["-tq", file]); // checks every checksum
  const sheet = execFileSync("unzip", ["-p", file, "xl/worksheets/sheet1.xml"], { encoding: "utf8" });
  assert.ok(sheet.includes("=1+1 &lt;สมชาย&gt; &amp; &quot;co&quot;") && sheet.includes(">0805550100<") && !sheet.includes("<f>"));
});

// E1 to E3 of data-deletion.md.
test("the daily job deletes everything that people sent, but only when its time is up", async () => {
  const staff = await signIn("delegate");
  await staff("/api/staff/me");
  await staff("/api/staff/competitions/TestCubeOpen/helpers", { method: "POST", body: '{"userId":3}' });
  await staff("/api/staff/competitions/TestCubeOpen/birthdates", { method: "PUT", body: '[[101,"2011-01-11"]]' });
  const { submissions } = await (await staff("/api/staff/competitions/TestCubeOpen")).json();
  await staff("/api/staff/competitions/TestCubeOpen/checks", { method: "PUT", body: JSON.stringify({ person: "s" + submissions[0].id, status: "ok" }) });
  const job = async () => (await fetch(app.base + "/__scheduled?cron=0+18+*+*+*")).status;
  const setEnd = (days) => app.sql(`UPDATE competitions SET end_date = '${addDays(today(), days)}', refreshed_at = ${Date.now()} WHERE id = 'TestCubeOpen'`);
  const row = (q) => JSON.parse(app.sql(q))[0].results[0];
  const left = () => row(`SELECT (SELECT COUNT(*) FROM submissions) AS s, (SELECT COUNT(*) FROM birthdates) AS b, (SELECT COUNT(*) FROM helpers) AS h,
    (SELECT COUNT(*) FROM checks WHERE person_key LIKE 's%') AS typed, (SELECT COUNT(*) FROM checks WHERE person_key LIKE 'u%') AS u`);
  const expired = () => row(`SELECT COUNT(*) AS n FROM staff_access WHERE expires_at < ${Date.now()}`).n;
  app.sql("INSERT INTO staff_access (user_id, competition_id, expires_at) VALUES (77, 'TestCubeOpen', 1)");
  app.putPhoto("TestCubeOpen/orphan.jpg");

  setEnd(-21);
  assert.equal(await job(), 200);
  assert.deepEqual(left(), { s: 2, b: 1, h: 1, typed: 1, u: 3 });
  assert.equal(expired(), 0);
  assert.equal((await staff("/api/staff/competitions/TestCubeOpen")).status, 200, "access that has not run out stays");
  app.photo("TestCubeOpen/orphan.jpg");

  // One competition that cannot be deleted does not hold up another.
  setEnd(-22);
  app.sql(`INSERT INTO competitions (id, name, end_date, refreshed_at) VALUES ('AStuckOpen', 'A Stuck Open', '${addDays(today(), -30)}', 0)`);
  app.sql("INSERT INTO birthdates VALUES ('AStuckOpen', 101, '2011-01-11')");
  app.sql("CREATE TRIGGER stuck BEFORE DELETE ON birthdates WHEN OLD.competition_id = 'AStuckOpen' BEGIN SELECT RAISE(ABORT, 'stuck'); END");
  assert.notEqual(await job(), 200, "the run is shown as failed");
  assert.deepEqual(left(), { s: 0, b: 1, h: 0, typed: 0, u: 3 });
  app.sql("DROP TRIGGER stuck");
  assert.equal(await job(), 200);
  assert.deepEqual(left(), { s: 0, b: 0, h: 0, typed: 0, u: 3 });

  setEnd(-81);
  assert.equal(await job(), 200);
  assert.equal(left().u, 3);
  setEnd(-82);
  assert.equal(await job(), 200);
  assert.equal(left().u, 0);
  for (const s of submissions) assert.equal((await staff("/api/staff/photos/" + s.id)).status, 404);
  for (const name of [...submissions.map((s) => s.id), "orphan"]) assert.throws(() => app.photo(`TestCubeOpen/${name}.jpg`), /does not exist/);
});
