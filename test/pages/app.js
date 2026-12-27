// What every test of the pages starts with: the whole app with an empty
// database, and a check that the page itself reported no errors.
import { test as base, expect } from "@playwright/test";
import { LANGUAGE } from "../../public/config.js";
import { startApp } from "../harness.js";

export { expect };
export const COMP = "TestCubeOpen";
export const ONE = "Test Newcomer 1 (ผู้แข่งทดสอบ 1)", TWO = "Test Newcomer 2";
const TABLES = ["submissions", "checks", "staff_access", "helpers", "birthdates", "deletions", "competitions"];

export const test = base.extend({
  // Tests of the layout set this to false: they need the site's real font.
  noFonts: [true, { option: true }],

  // workerIndex is never used twice, so neither are the ports.
  app: [async ({}, use, { workerIndex }) => {
    const port = 8810 + 2 * workerIndex;
    const app = await startApp({ port, wcaPort: port + 1 });
    await use(app);
    app.stop();
  }, { scope: "worker", timeout: 60_000 }],

  // A picture larger than the page sends, with a place in it like phones add.
  photo: [async ({ browser }, use) => {
    const page = await browser.newPage({ viewport: { width: 2400, height: 1500 } });
    await page.setContent("<h1 style='font-size:200px'>MADE-UP DOCUMENT</h1>");
    const jpeg = await page.screenshot({ type: "jpeg", scale: "css" });
    await page.close();
    const exif = Buffer.from("Exif\0\0II*\0\x08\0\0\0\0\0\0\0\0\0PLACE-OF-THE-PHOTO", "latin1");
    const head = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, exif.length + 2]);
    await use({ name: "id.jpg", mimeType: "image/jpeg", buffer: Buffer.concat([head, exif, jpeg.subarray(2)]) });
  }, { scope: "worker" }],

  baseURL: ({ app }, use) => use(app.base),

  // The language beside English. The tests press buttons by their Thai names, so
  // they have Thai whatever the site is set to.
  language: ["th", { option: true }],

  empty: [async ({ app }, use) => {
    app.sql(TABLES.map((t) => `DELETE FROM ${t};`).join(" "));
    app.wca.signInAs("delegate");
    await use();
  }, { auto: true }],

  // Every page must be free of errors. The security headers block things without
  // telling the visitor, so listen for that too.
  watch: [async ({ context, noFonts, language }, use) => {
    const errors = [];
    const watch = async (c) => {
      await c.addInitScript(() => addEventListener("securitypolicyviolation", (e) => console.error(`CSP blocked ${e.blockedURI} (${e.violatedDirective})`)));
      c.on("weberror", (e) => errors.push(e.error().stack));
      c.on("console", (m) => { if (m.text().startsWith("CSP blocked")) errors.push(m.text()); });
      if (noFonts) await c.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
      if (language === LANGUAGE) return;
      for (const [file, name] of [["config.js", "LANGUAGE"], ["theme.js", "other"]]) {
        await c.route(`**/${file}`, async (route) => {
          const response = await route.fetch(), line = `const ${name} = ${JSON.stringify(LANGUAGE)};`, body = await response.text();
          expect(body).toContain(line);
          await route.fulfill({ response, body: body.replace(line, `const ${name} = ${JSON.stringify(language)};`) });
        });
      }
    };
    await watch(context);
    await use(watch);
    expect(errors, "errors in the page").toEqual([]);
  }, { auto: true }],

  // The device of a second person, with its own cookies.
  other: async ({ browser, watch }, use) => {
    const context = await browser.newContext();
    await watch(context);
    await use(await context.newPage());
    await context.close();
  },
});

// Sends a form as someone's phone would, without opening the page.
export async function send(app, photo, fields = {}) {
  const body = new FormData();
  const all = { competition: COMP, userId: "101", wcaName: ONE, docName: "Test Newcomer 1", email: "one@example.com", phone: "0805550101", ...fields };
  for (const [k, v] of Object.entries(all)) body.set(k, v);
  body.set("photo", new Blob([photo.buffer], { type: "image/jpeg" }), "id.jpg");
  const res = await fetch(app.base + "/api/submissions", { method: "POST", body, headers: { Origin: app.base } });
  expect(res.status).toBe(201);
}

export async function signIn(app, page, who = "delegate") {
  app.wca.signInAs(who);
  await page.goto(`/auth/login?c=${COMP}`);
  await expect(page.locator("#facts")).not.toBeEmpty();
}

// What the server has, as the delegate sees it.
export async function stored(app, page) {
  app.wca.signInAs("delegate");
  await page.request.get(`/auth/login?c=${COMP}`);
  await page.request.get("/api/staff/me");
  return (await page.request.get(`/api/staff/competitions/${COMP}`)).json();
}

export const button = (at, name) => at.getByRole("button", { name, exact: true });
export const heading = (at, name) => at.getByRole("heading", { name, exact: true });
