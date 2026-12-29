// The site can be set up for another country in public/config.js. These check
// the clock of other countries, and that nothing else decides the country.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import * as config from "../public/config.js";
import { localTime, today } from "../public/time.js";
import { addDays, startOf } from "../src/dates.js";
import { leftOver } from "./left-over.js";

const root = join(import.meta.dirname, "..");
const read = (name) => readFileSync(join(root, name), "utf8");

test("a day is the one in the country, with summer time", () => {
  for (const [time, zone, local] of [
    ["2027-01-01T16:59:59Z", "Asia/Bangkok", "2027-01-01 23:59:59"],
    ["2027-01-01T17:00:00Z", "Asia/Bangkok", "2027-01-02 00:00:00"],
    ["2027-07-12T03:59:59Z", "America/New_York", "2027-07-11 23:59:59"],
    ["2027-01-12T04:59:59Z", "America/New_York", "2027-01-11 23:59:59"], // an hour later in winter
    ["2027-03-28T00:59:59Z", "Europe/Berlin", "2027-03-28 01:59:59"],
    ["2027-03-28T01:00:00Z", "Europe/Berlin", "2027-03-28 03:00:00"], // the clock skips an hour
    ["2027-01-01T18:30:00Z", "Asia/Kolkata", "2027-01-02 00:00:00"],
  ]) {
    assert.equal(localTime(Date.parse(time), zone), local);
    assert.equal(today(Date.parse(time), zone), local.slice(0, 10));
  }
});

test("a day begins when the one before it is over, in every time zone", () => {
  assert.equal(startOf("2027-01-24", "Asia/Bangkok"), Date.parse("2027-01-24T00:00:00+07:00"));
  assert.equal(startOf("2027-07-12", "America/New_York"), Date.parse("2027-07-12T00:00:00-04:00"));
  for (const zone of Intl.supportedValuesOf("timeZone")) {
    for (let day = "2027-01-01"; day < "2028-01-01"; day = addDays(day, 1)) {
      const time = startOf(day, zone);
      assert.deepEqual([today(time - 1, zone), today(time, zone)], [addDays(day, -1), day], zone);
    }
  }
});

test("the nightly job runs at the hour that the pages promise", () => {
  assert.match(read("wrangler.jsonc"), new RegExp(`"crons": \\["0 ${config.NIGHTLY_UTC_HOUR} \\* \\* \\*"\\]`));
});

test("old versions of the site have no address of their own", () => {
  assert.match(read("wrangler.jsonc"), /^  "preview_urls": false,$/m);
});

test("theme.js has the same language as config.js", () => {
  assert.ok(read("public/theme.js").includes(`const other = ${JSON.stringify(config.LANGUAGE)};`), `const other = ${JSON.stringify(config.LANGUAGE)}`);
  assert.notEqual(config.LANGUAGE, "en", "every site has English: null is for English only");
});

test("a site without Thai shows none", () => {
  if (config.LANGUAGE === "th") return;
  const thai = /[\u0E00-\u0E7F]/;
  assert.deepEqual(config.POSTER.filter(({ text }) => thai.test(text)), [], "POSTER in config.js");
  for (const page of ["index", "privacy", "staff", "guide"]) {
    assert.deepEqual(read(`public/${page}.html`).split("\n").filter((line) => thai.test(line)), [], `${page}.html`);
  }
});

test("the guide for competitors is there in English, and only in languages of the site", () => {
  const { TUTORIAL, LANGUAGE } = config;
  assert.ok(TUTORIAL.en);
  for (const [code, { kind, url }] of Object.entries(TUTORIAL)) {
    assert.ok([LANGUAGE, "en"].includes(code), `${code} in TUTORIAL is not a language of the site`);
    assert.ok(["video", "pdf", "page"].includes(kind), `${code}: ${kind}`);
    assert.equal(new URL(url).protocol, "https:", code);
  }
});

test("only config.js says which country and time zone it is", () => {
  const files = ["src", "public"].flatMap((dir) => readdirSync(join(root, dir)).filter((f) => f.endsWith(".js")).map((f) => `${dir}/${f}`));
  for (const file of files.filter((f) => f !== "public/config.js")) {
    assert.doesNotMatch(read(file), /[+-]\d\d:\d\d"|\b7 \* 36|Asia\/|country_iso2 [!=]== "/, file);
  }
  assert.doesNotMatch(read("wrangler.jsonc"), /COUNTRY/);
});

test("a site for another country does not keep the name, address, law and database of the one for Thailand", () => {
  assert.deepEqual(leftOver(config, read("wrangler.jsonc")), [], "change these in public/config.js, and database_id in wrangler.jsonc");
  const thai = { EMAIL: "tchaikraveephand@example.org", TIME_ZONE: "Asia/Bangkok", TEXTS: {
    owner: { en: "Tanai Chaikraveephand" }, law: { en: "Thailand's Act" }, storage: { en: "outside Thailand" }, rights: { en: "the Personal Data Protection Committee" },
  } };
  assert.deepEqual(leftOver({ ...thai, COUNTRY: "JP" }, '"database_id": "42cf864b-35a5-4d9c-9df4-f2ad1df4f2d9"'), ["EMAIL", "TIME_ZONE", "database_id", "owner", "law", "storage", "rights"]);
  // A copy for Thailand with a database of its own is someone else's site too.
  assert.deepEqual(leftOver({ ...thai, COUNTRY: "TH" }, '"database_id": "another"'), ["EMAIL", "owner"]);
  assert.deepEqual(leftOver({ ...thai, COUNTRY: "TH" }, '"database_id": "42cf864b-35a5-4d9c-9df4-f2ad1df4f2d9"'), []);
});

test("nothing is deployed before the check for what is left over", () => {
  assert.match(JSON.parse(read("package.json")).scripts.deploy, /^node test\/before-deploy\.js && /);
});
