// The cases A to D of data-deletion.md: the daily job on the real tables, with
// a bucket that can be told to fail.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, test } from "node:test";
import { deleteOldData } from "../src/cleanup.js";
import { NIGHTLY_UTC_HOUR } from "../public/config.js";
import { TEXTS } from "../public/lang/th.js";
import { KEEP_CHECK_DAYS, KEEP_DAYS, addDays, deleteAfterWait, startOf } from "../src/dates.js";

const root = join(import.meta.dirname, "..");
const END = "2027-01-10";
// When the job runs on a day in the country of the site.
const night = (days) => {
  const day = startOf(addDays(END, days)), at = new Date(day).setUTCHours(NIGHTLY_UTC_HOUR);
  return at < day ? at + 864e5 : at;
};

// The parts of D1 and R2 that the job uses, with their limits.
function d1(db) {
  const statement = (sql, args = []) => ({
    bind: (...values) => statement(sql, values),
    exec: () => db.prepare(sql).all(...args),
    async all() { return { results: this.exec() }; },
    async run() { return this.exec(); },
  });
  return {
    prepare: (sql) => statement(sql),
    async batch(list) {
      db.exec("BEGIN");
      try {
        const out = list.map((s) => ({ results: s.exec() }));
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
function bucket() {
  const keys = new Set();
  return {
    keys, stuck: "",
    async list({ prefix = "", cursor, limit = 1000 } = {}) {
      const left = [...keys].sort().filter((k) => k.startsWith(prefix) && (!cursor || k > cursor));
      const page = left.slice(0, Math.min(limit, 1000));
      const truncated = left.length > page.length;
      return { objects: page.map((key) => ({ key })), truncated, ...(truncated && { cursor: page.at(-1) }) };
    },
    async delete(which) {
      const list = [which].flat();
      assert.ok(list.length <= 1000, "R2 deletes at most 1,000 at once");
      if (this.stuck && list.some((k) => k.startsWith(this.stuck))) throw new Error("R2 is down");
      for (const k of list) keys.delete(k);
    },
  };
}

let db, env;
const n = (table, where = "1") => db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get().n;
const photos = (id) => [...env.PHOTOS.keys].filter((k) => k.startsWith(id + "/")).length;
const job = (days) => deleteOldData(env, night(days));
function competition(id, end = END, { rows = true } = {}) {
  db.prepare("INSERT INTO competitions (id, name, end_date, refreshed_at) VALUES (?, ?, ?, 0)").run(id, id, end);
  if (!rows) return;
  for (const [sid, user] of [[id + "-a", 101], [id + "-b", null]]) {
    const key = `${id}/${sid}.jpg`;
    db.prepare("INSERT INTO submissions (id, competition_id, wca_user_id, wca_name, doc_name, email, phone, photo_key, submitted_at) VALUES (?, ?, ?, 'Secret Name', 'Secret Name', 'secret@example.com', '', ?, 0)").run(sid, id, user, key);
    env.PHOTOS.keys.add(key);
  }
  for (const person of ["u101", `s${id}-b`]) db.prepare("INSERT INTO checks VALUES (?, ?, 'bad', 0, 1, 'Secret Staff', 'name', '{\"name\":\"Secret Remark\"}')").run(id, person);
  db.prepare("INSERT INTO helpers (competition_id, user_id, name, added_by_name, added_at) VALUES (?, 3, 'Secret Helper', 'Secret Staff', 0)").run(id);
  db.prepare("INSERT INTO birthdates VALUES (?, 101, '2011-01-11')").run(id);
}
const access = (user, expires) => db.prepare("INSERT INTO staff_access (user_id, competition_id, expires_at) VALUES (?, 'Cube', ?)").run(user, expires);
// A delegate asked to delete some forms of a person, as src/deletions.js does.
function asked(id, person, forms, at, withCheck = false) {
  const deletion = `${id} ${person} ${at}`;
  db.prepare("INSERT INTO deletions VALUES (?, ?, ?, ?, ?, 1, 'Test Delegate', ?, ?)").run(deletion, id, person, forms.length, withCheck ? 1 : 0, at, deleteAfterWait(at));
  for (const f of forms) db.prepare("UPDATE submissions SET deletion_id = ? WHERE id = ?").run(deletion, f);
}
// What is left of one competition: photos, submissions, birth dates, helpers, typed and chosen people's checks.
const left = (id) => [photos(id), n("submissions", `competition_id='${id}'`), n("birthdates", `competition_id='${id}'`), n("helpers", `competition_id='${id}'`),
  n("checks", `competition_id='${id}' AND person_key LIKE 's%'`), n("checks", `competition_id='${id}' AND person_key LIKE 'u%'`)];
const ALL = [2, 2, 1, 1, 1, 1], ONLY_CHECKS = [0, 0, 0, 0, 0, 1], NOTHING = [0, 0, 0, 0, 0, 0];

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  for (const f of readdirSync(join(root, "migrations")).sort()) db.exec(readFileSync(join(root, "migrations", f), "utf8"));
  env = { DB: d1(db), PHOTOS: bucket() };
});

test("A1–A4: what people sent goes on day 22, the results of the checks on day 82", async () => {
  competition("Cube");
  for (const [day, expected] of [[21, ALL], [22, ONLY_CHECKS], [81, ONLY_CHECKS], [82, NOTHING]]) {
    await job(day);
    assert.deepEqual(left("Cube"), expected, `day ${day}`);
  }
});

test("A5: after day 82 every table is empty, except the names and dates of competitions", async () => {
  competition("Cube");
  access(1, night(0));
  asked("Cube", "u101", ["Cube-a"], night(-1));
  asked("Cube", "u102", [], night(80));
  await job(82);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((t) => t.name);
  assert.ok(tables.length >= 6);
  assert.deepEqual(tables.filter((t) => n(t)), ["competitions"]);
  assert.deepEqual(db.prepare("SELECT * FROM competitions").columns().map((c) => c.name), ["id", "name", "end_date", "refreshed_at", "alerted"]);
});

test("A6: a competition whose time is not up keeps everything", async () => {
  competition("Cube");
  competition("Later", addDays(END, 1));
  await job(22);
  assert.deepEqual([left("Cube"), left("Later")], [ONLY_CHECKS, ALL]);
});

test("A7: running again, or with nothing there, is fine", async () => {
  await job(22);
  competition("Cube");
  await job(22);
  await job(22);
  await job(82);
  await job(83);
  assert.deepEqual(left("Cube"), NOTHING);
});

test("A8: the form and the notice promise what the job does", () => {
  const RESTORABLE = 7, SPARE = 1;
  assert.deepEqual([KEEP_DAYS + RESTORABLE + SPARE, KEEP_CHECK_DAYS + RESTORABLE + SPARE], [30, 90]);
  for (const page of ["index.html", "privacy.html"]) {
    const days = [...readFileSync(join(root, "public", page), "utf8").matchAll(/(\d+) days/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(days)].sort(), ["30", "90"], page);
  }
  const days = (text, word) => [...text.matchAll(word)].map((m) => m[1]);
  for (const [en, th] of Object.entries(TEXTS)) assert.deepEqual(days(th, /(\d+) วัน/g), days(en, /(\d+) days/g), en);
});

test("A9: the text of a remark goes on day 22, even when nobody sent anything, and the reasons stay until day 82", async () => {
  competition("Cube");
  competition("Bare", END, { rows: false });
  db.prepare("INSERT INTO checks VALUES ('Bare', 'u101', 'bad', 0, 1, 'Secret Staff', 'nodoc', '{\"note\":\"Secret Remark\"}')").run();
  const kept = () => db.prepare("SELECT competition_id AS id, status, reasons, remark <> '' AS text FROM checks WHERE person_key = 'u101' ORDER BY id").all().map((r) => Object.values(r));
  await job(21);
  assert.deepEqual(kept(), [["Bare", "bad", "nodoc", 1], ["Cube", "bad", "name", 1]]);
  await job(22);
  assert.deepEqual(kept(), [["Bare", "bad", "nodoc", 0], ["Cube", "bad", "name", 0]]);
  await job(82);
  assert.deepEqual(kept(), []);
});

test("B1–B2: access that has run out goes without anyone signing in, the rest stays", async () => {
  access(1, night(0) - 1);
  access(2, night(0) + 60_000);
  await job(0);
  assert.deepEqual(db.prepare("SELECT user_id FROM staff_access").all().map((r) => r.user_id), [2]);
});

test("C1–C3: photos without a row go with their competition, and not before", async () => {
  competition("Cube");
  competition("Bare", END, { rows: false });
  competition("Later", addDays(END, 1), { rows: false });
  for (const id of ["Cube", "Bare", "Later"]) env.PHOTOS.keys.add(`${id}/orphan.jpg`);
  await job(21);
  assert.deepEqual([photos("Cube"), photos("Bare"), photos("Later")], [3, 1, 1]);
  await job(22);
  assert.deepEqual([photos("Cube"), photos("Bare"), photos("Later")], [0, 0, 1]);
  await job(23);
  assert.equal(photos("Later"), 0);
});

test("C4: a competition whose name starts the same is left alone", async () => {
  competition("Cube");
  competition("CubeOpen", addDays(END, 5));
  await job(22);
  assert.deepEqual([left("Cube"), left("CubeOpen")], [ONLY_CHECKS, ALL]);
});

test("C5: more than 1,000 photos go in one night", async () => {
  competition("Cube");
  for (let i = 0; i < 2300; i++) env.PHOTOS.keys.add(`Cube/${i}.jpg`);
  await job(22);
  assert.equal(photos("Cube"), 0);
});

// Runs a night in which one competition fails, and gives back what was reported.
async function badNight(days) {
  const logged = [], { error } = console;
  console.error = (...args) => logged.push(args.map(String).join(" "));
  try {
    await job(days);
    return { logged };
  } catch (failure) {
    return { failure, logged };
  } finally {
    console.error = error;
  }
}
for (const [name, breakIt, mend] of [
  ["D1: when the photos of one competition cannot be deleted", () => { env.PHOTOS.stuck = "Bad/"; }, () => { env.PHOTOS.stuck = ""; }],
  ["D2: when the rows of one competition cannot be deleted",
    () => db.exec("CREATE TRIGGER stuck BEFORE DELETE ON submissions WHEN OLD.competition_id = 'Bad' BEGIN SELECT RAISE(ABORT, 'stuck'); END"),
    () => db.exec("DROP TRIGGER stuck")],
]) {
  test(`${name}, the others go, and it goes the next night (D3–D5)`, async () => {
    competition("Aaa");
    competition("Bad");
    competition("Zzz");
    competition("Old", addDays(END, -60));
    access(1, night(0));
    breakIt();
    const { failure, logged } = await badNight(22);
    assert.deepEqual([left("Aaa"), left("Zzz")], [ONLY_CHECKS, ONLY_CHECKS], "D1, D2");
    assert.equal(left("Bad")[1], 2, "D3: its rows are still there");
    assert.ok(failure, "D4: the run is shown as failed");
    assert.match(failure.message, /Bad/);
    assert.doesNotMatch(failure.message, /Aaa|Zzz|Old/);
    assert.doesNotMatch(failure.message + logged.join(), /secret/i);
    assert.deepEqual(left("Old"), NOTHING, "D5");
    assert.equal(n("staff_access"), 0, "D5");
    mend();
    await job(23);
    assert.deepEqual(left("Bad"), ONLY_CHECKS, "D3: the next night");
  });
}

test("G1: there is a whole day to take a deletion back, and never two", () => {
  for (const [ask, due] of [[night(0) + 9 * 36e5, 2], [night(0) - 1000, 1], [night(0), 1], [night(0) + 1000, 2]]) {
    assert.equal(deleteAfterWait(ask), night(due));
  }
});

test("G2: what a delegate deletes goes when the wait is over, and nothing else does", async () => {
  competition("Cube");
  competition("Other");
  asked("Cube", "u101", ["Cube-a"], night(-3) + 60_000);
  await job(-2);
  assert.deepEqual(left("Cube"), ALL, "not yet");
  await job(-1);
  assert.deepEqual(left("Cube"), [1, 1, 0, 1, 1, 1], "the other person's form, the helper and the results");
  assert.deepEqual({ ...db.prepare("SELECT status, reasons, remark FROM checks WHERE competition_id = 'Cube' AND person_key = 'u101'").get() }, { status: "bad", reasons: "name", remark: "" });
  assert.equal(n("checks", "competition_id = 'Cube' AND person_key LIKE 's%' AND remark <> ''"), 1);
  assert.deepEqual(left("Other"), ALL);
});

test("G3: the record says who deleted how much, but not whose data it was", async () => {
  competition("Cube");
  asked("Cube", "u101", ["Cube-a"], night(-3));
  await job(0);
  const row = db.prepare("SELECT * FROM deletions").get();
  assert.deepEqual([row.person_key, row.forms, row.asked_by_name], [null, 1, "Test Delegate"]);
  await job(81);
  assert.equal(n("deletions"), 1);
  await job(82);
  assert.equal(n("deletions"), 0);
});

test("G4: the result goes too when asked, but not one from after that", async () => {
  competition("Cube");
  asked("Cube", "u101", ["Cube-a"], night(-3), true);
  asked("Cube", "sCube-b", ["Cube-b"], night(-3), true);
  await job(0);
  assert.deepEqual(left("Cube"), [0, 0, 0, 1, 0, 0]);
  competition("New");
  asked("New", "u101", ["New-a"], night(-3), true);
  db.prepare("UPDATE checks SET checked_at = ? WHERE competition_id = 'New' AND person_key = 'u101'").run(night(-2));
  await job(0);
  assert.equal(n("checks", "competition_id = 'New' AND person_key = 'u101' AND remark <> ''"), 1);
});

test("G5: a photo that cannot be deleted keeps its row, holds up nobody, and goes the next night", async () => {
  competition("Bad");
  competition("Cube");
  competition("Old", addDays(END, -60));
  asked("Bad", "u101", ["Bad-a"], night(-3));
  asked("Cube", "u101", ["Cube-a"], night(-3));
  env.PHOTOS.stuck = "Bad/";
  const { failure } = await badNight(0);
  assert.match(failure.message, /Bad/);
  assert.doesNotMatch(failure.message, /Cube|u101|secret/i);
  assert.deepEqual([left("Bad")[1], left("Cube")[1], left("Old")[1]], [2, 1, 0]);
  env.PHOTOS.stuck = "";
  await job(1);
  assert.deepEqual([photos("Bad"), left("Bad")[1]], [1, 1]);
});

test("G6: day 22 does not wait for a deletion", async () => {
  competition("Cube");
  asked("Cube", "u101", ["Cube-a"], night(21) + 60_000, true);
  await job(22);
  assert.deepEqual(left("Cube"), ONLY_CHECKS);
  await job(23);
  assert.deepEqual(left("Cube"), NOTHING);
});
