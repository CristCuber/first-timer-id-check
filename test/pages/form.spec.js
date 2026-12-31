// The competitors' form.
import { TUTORIAL } from "../../public/config.js";
import { RELEASE } from "../../public/version.js";
import { addDays, today } from "../../src/dates.js";
import { COMP, ONE, TWO, button, expect, heading, signIn, stored, test } from "./app.js";

test.skip(({ isMobile }) => !isMobile, "competitors use their phones");

const open = (page) => page.goto(`/?c=${COMP}`);
async function choose(page, name = ONE) {
  await button(page, name).click();
  await button(page, "ใช่ ฉันเอง").click();
}
async function takePhoto(page, photo) {
  await page.locator("#library").setInputFiles(photo);
  await button(page, "อ่านออกครบ ใช้รูปนี้").click();
  await expect(heading(page, "ตรวจข้อมูลแล้วส่ง")).toBeVisible();
}
// At a competition without registration at the venue there is a question first.
async function notListed(page) {
  await button(page, "ไม่พบชื่อของฉัน").click();
  if (await page.locator("#ask").isVisible()) await button(page, "สมัครแล้ว กรอกชื่อเอง").click();
}
const right = (page) => page.getByRole("radio", { name: "ถูกต้อง", exact: true });
const wrong = (page) => page.getByRole("radio", { name: "ไม่ถูกต้อง ขอแก้" });
const submit = (page) => button(page, "ส่งข้อมูล").click();
const sent = (page) => expect(heading(page, "ส่งข้อมูลแล้ว")).toBeVisible();

test("someone on the list sends the form, and the photo arrives small and without its place", async ({ app, page, photo }) => {
  await open(page);
  await choose(page);
  await takePhoto(page, photo);
  await right(page).check();
  await page.getByLabel("อีเมล", { exact: true }).fill("one@example.com");
  await page.getByLabel(/เบอร์โทรศัพท์/).fill("0805550101");
  await submit(page);
  await sent(page);
  await expect(page.locator("#done-name")).toHaveText("Test Newcomer 1");

  const { submissions } = await stored(app, page);
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({ userId: 101, wcaName: ONE, docName: "Test Newcomer 1", email: "one@example.com", phone: "0805550101" });
  expect(photo.buffer.includes("PLACE-OF-THE-PHOTO")).toBe(true);
  const got = await (await page.request.get(`/api/staff/photos/${submissions[0].id}`)).body();
  expect(got.includes("PLACE-OF-THE-PHOTO")).toBe(false);
  const width = await page.evaluate(async (id) => (await createImageBitmap(await (await fetch(`/api/staff/photos/${id}`)).blob())).width, submissions[0].id);
  expect(width).toBe(1800);
});

test("someone who is not on the list types their name", async ({ app, page, photo }) => {
  await open(page);
  await page.getByLabel("ค้นหาชื่อภาษาอังกฤษ").fill("nobody");
  await expect(page.getByText("ไม่มีชื่อที่ตรงกับคำค้น")).toBeVisible();
  await notListed(page);
  await takePhoto(page, photo);
  await expect(page.locator("#spelling")).toBeHidden();
  await page.getByLabel("ชื่อ-นามสกุลภาษาอังกฤษที่ถูกต้อง").fill("Walk In");
  await page.getByLabel("อีเมล", { exact: true }).fill("walk@example.com");
  await submit(page);
  await sent(page);
  expect((await stored(app, page)).submissions[0]).toMatchObject({ userId: null, wcaName: "Walk In", docName: "Walk In" });
});

const WCA = `https://www.worldcubeassociation.org/competitions/${COMP}`, GROUPS = `https://www.competitiongroups.com/competitions/${COMP}`;
const hrefs = (page) => page.locator("#links a").evaluateAll((all) => all.map((a) => a.href));
async function sendAs(page, photo, name) {
  await open(page);
  if (name) await choose(page, name);
  else await notListed(page);
  await takePhoto(page, photo);
  if (name) await right(page).check();
  else await page.getByLabel("ชื่อ-นามสกุลภาษาอังกฤษที่ถูกต้อง").fill("Walk In");
  await page.getByLabel("อีเมล", { exact: true }).fill("one@example.com");
  await submit(page);
  await sent(page);
}

test("after sending there are links to the guide, one's own groups, the results and the competition", async ({ page, photo }) => {
  await sendAs(page, photo, ONE);
  const own = TUTORIAL.th ?? TUTORIAL.en, links = page.locator("#links a");
  expect(await hrefs(page)).toEqual([own.url, `${GROUPS}/persons/1`, `${WCA}/live`, WCA]);
  await expect(links.nth(0)).toContainText(TUTORIAL.th ? "ภาษาไทย" : "ภาษาอังกฤษ");
  await expect(links.nth(1)).toContainText("ประกาศแล้ว");
  for (const link of await links.all()) await expect(link).toHaveAttribute("target", "_blank"); // coming back must not empty the page
  await page.locator("#form .lang [lang=en]").click();
  await expect(links.nth(0)).toContainText("English");
  expect((await hrefs(page))[0]).toBe(TUTORIAL.en.url);

  // The next person has other groups.
  await page.locator("#form .lang [lang=th]").click();
  await button(page, "กรอกข้อมูลผู้แข่งอีกคน").click();
  await choose(page, TWO);
  await takePhoto(page, photo);
  await right(page).check();
  await page.getByLabel("อีเมล", { exact: true }).fill("two@example.com");
  await submit(page);
  await sent(page);
  expect((await hrefs(page))[1]).toBe(`${GROUPS}/persons/2`);
  await expect(links.nth(1)).toContainText("ยังไม่ประกาศ");
});

test("the link to the results is the one that the competition uses, or none", async ({ page, photo }) => {
  const live = "https://live.worldcubeassociation.org/link/competitions/" + COMP;
  for (const [software, days, expected] of [["wca_live", 2, [live]], ["wca_live", 30, []], ["something_new", 2, []]]) {
    await page.route(`**/api/competitions/${COMP}`, async (route) => {
      const response = await route.fetch(), day = addDays(today(), days);
      await route.fulfill({ response, json: { ...await response.json(), scoretaking_software: software, start_date: day, end_date: day } });
    });
    await sendAs(page, photo); // typed their name, so there is no page of their own
    expect((await hrefs(page)).slice(1), `${software}, ${days} days before`).toEqual([GROUPS, ...expected, WCA]);
    await page.unroute(`**/api/competitions/${COMP}`);
  }
});

// What WCA says about the competition, changed for one test.
const says = (page, change) => page.route(`**/api/competitions/${COMP}`, async (route) => {
  const response = await route.fetch();
  await route.fulfill({ response, json: { ...await response.json(), ...change } });
});
const ask = (page) => heading(page, "คุณสมัครงานนี้แล้วหรือยัง"), shoot = (page) => heading(page, "ถ่ายรูปเอกสาร");

test("without registration at the venue, someone who is not listed is asked first", async ({ page }) => {
  await says(page, { registration_close: `${addDays(today(), 3)}T13:00:00.000Z` });
  await open(page);
  await button(page, "ไม่พบชื่อของฉัน").click();
  await expect(ask(page)).toBeVisible();
  await expect(page.locator("#ask-until")).toHaveText(/^ปิดรับสมัครวันที่/);
  await expect(page.getByRole("link", { name: "ยังไม่ได้สมัคร เปิดหน้างานใน WCA" })).toHaveAttribute("href", WCA);
  await page.goBack();
  await expect(heading(page, "คุณคือใคร")).toBeVisible();
  await button(page, "ไม่พบชื่อของฉัน").click();
  await button(page, "สมัครแล้ว กรอกชื่อเอง").click();
  await expect(shoot(page)).toBeVisible();
  await page.goBack();
  await expect(heading(page, "คุณคือใคร")).toBeVisible();
});

test("when registration is over, the question says so", async ({ page }) => {
  await says(page, { registration_close: `${addDays(today(), -3)}T13:00:00.000Z` });
  await open(page);
  await button(page, "ไม่พบชื่อของฉัน").click();
  await expect(page.locator("#ask-until")).toHaveText(/^ปิดรับสมัครแล้ว.*Delegate/);
  await expect(page.locator("#ask-no")).toHaveText("เปิดหน้างานใน WCA");
});

test("nothing is asked with registration at the venue, or when WCA does not say", async ({ page }) => {
  for (const on_the_spot_registration of [true, null, undefined]) {
    await says(page, { on_the_spot_registration });
    await open(page);
    await expect(button(page, ONE)).toBeVisible();
    await button(page, "ไม่พบชื่อของฉัน").click();
    await expect(shoot(page)).toBeVisible();
    await page.unroute(`**/api/competitions/${COMP}`);
  }
  await page.route("**/wcif", (route) => route.fulfill({ status: 502, json: { error: "wca_down" } }));
  await open(page);
  await expect(page.getByText(/^โหลดรายชื่อจาก WCA ไม่ได้/)).toBeVisible();
  await button(page, "ไม่พบชื่อของฉัน").click();
  await expect(shoot(page)).toBeVisible();
});

test("someone who has a WCA ID already is told that they do not need the form", async ({ page }) => {
  await open(page);
  const search = page.getByLabel("ค้นหาชื่อภาษาอังกฤษ"), told = page.getByText("Test Returning มี WCA ID แล้ว");
  await search.fill("te");
  await expect(told).toBeHidden();
  await search.fill("returning");
  await expect(told).toBeVisible();
  await search.fill("newcomer 2");
  await expect(told).toBeHidden();
  await expect(button(page, TWO)).toBeVisible();
});

test("a name that is spelled wrong can be corrected", async ({ app, page, photo }) => {
  await open(page);
  await choose(page, TWO);
  await takePhoto(page, photo);
  await wrong(page).check();
  await page.getByLabel("ชื่อ-นามสกุลภาษาอังกฤษที่ถูกต้อง").fill("Test Newcomer Two");
  await page.getByLabel("อีเมล", { exact: true }).fill("two@example.com");
  await submit(page);
  await sent(page);
  expect((await stored(app, page)).submissions[0]).toMatchObject({ userId: 102, wcaName: TWO, docName: "Test Newcomer Two" });
});

test("everything that is missing shows at once, and nothing is sent", async ({ app, page, photo }) => {
  await open(page);
  await choose(page);
  await takePhoto(page, photo);
  await submit(page);
  await expect(page.getByText("กรุณายืนยันตัวสะกดก่อนส่ง")).toBeVisible();
  await expect(page.getByText("กรุณากรอกอีเมลให้ถูกต้อง")).toBeVisible();
  await expect(right(page)).toBeFocused();
  await right(page).check();
  const email = page.getByLabel("อีเมล", { exact: true });
  await email.fill("not an address");
  await submit(page);
  await expect(email).toBeFocused();
  await expect(page.getByText("กรุณากรอกอีเมลให้ถูกต้อง")).toBeVisible();
  await email.fill("one@example.com");
  await expect(page.getByText("กรุณากรอกอีเมลให้ถูกต้อง")).toBeHidden();
  expect((await stored(app, page)).submissions).toHaveLength(0);
});

test("a file that is not a picture is refused", async ({ page, photo }) => {
  await open(page);
  await choose(page);
  await page.locator("#library").setInputFiles({ name: "id.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a picture") });
  await expect(page.getByText("เปิดรูปนี้ไม่ได้ ลองถ่ายใหม่หรือเลือกรูปอื่น")).toBeVisible();
  await takePhoto(page, photo);
});

test("a reload keeps what was typed, but not the photo", async ({ page, photo }) => {
  await open(page);
  await choose(page);
  await takePhoto(page, photo);
  await wrong(page).check();
  await page.getByLabel("ชื่อ-นามสกุลภาษาอังกฤษที่ถูกต้อง").fill("Test Newcomer One");
  await page.getByLabel("อีเมล", { exact: true }).fill("one@example.com");
  await page.reload();
  await expect(heading(page, "ถ่ายรูปเอกสาร")).toBeVisible();
  await expect(page.getByText("เก็บข้อมูลของ Test Newcomer One ไว้ให้แล้ว เหลือแค่ถ่ายรูป")).toBeVisible();
  await takePhoto(page, photo);
  await expect(wrong(page)).toBeChecked();
  await expect(page.getByLabel("ชื่อ-นามสกุลภาษาอังกฤษที่ถูกต้อง")).toHaveValue("Test Newcomer One");
  await expect(page.getByLabel("อีเมล", { exact: true })).toHaveValue("one@example.com");
});

test("what was typed is not filled in again after half an hour", async ({ page, photo }) => {
  await open(page);
  await choose(page);
  await takePhoto(page, photo);
  await page.getByLabel("อีเมล", { exact: true }).fill("one@example.com");
  await page.evaluate(() => {
    const saved = JSON.parse(sessionStorage.getItem("form"));
    sessionStorage.setItem("form", JSON.stringify({ ...saved, at: saved.at - 31 * 60_000 }));
  });
  await page.reload();
  await expect(button(page, ONE)).toBeVisible();
  await expect(heading(page, "คุณคือใคร")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("form"))).toBeNull();
});

test("the next person on the same phone finds nothing of the last one", async ({ page, photo }) => {
  await open(page);
  await choose(page);
  await takePhoto(page, photo);
  await right(page).check();
  await page.getByLabel("อีเมล", { exact: true }).fill("one@example.com");
  await page.getByLabel(/เบอร์โทรศัพท์/).fill("0805550101");
  await submit(page);
  await sent(page);
  expect(await page.evaluate(() => sessionStorage.getItem("form"))).toBeNull();
  await button(page, "กรอกข้อมูลผู้แข่งอีกคน").click();
  await expect(page.locator("#people [aria-pressed=true]")).toHaveCount(0);
  await choose(page, TWO);
  await expect(heading(page, "ถ่ายรูปเอกสาร")).toBeVisible(); // and not the last photo
  await takePhoto(page, photo);
  await expect(page.locator("#chosen-name")).toHaveText(TWO);
  await expect(right(page)).not.toBeChecked();
  await expect(page.getByLabel("อีเมล", { exact: true })).toHaveValue("");
  await expect(page.getByLabel(/เบอร์โทรศัพท์/)).toHaveValue("");
});

test("the phone's back button goes back one step at a time", async ({ page, photo }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Test Cube Open/ }).click();
  await choose(page);
  await takePhoto(page, photo);
  await page.goBack();
  await expect(heading(page, "อ่านออกครบไหม")).toBeVisible();
  await page.goBack();
  await expect(heading(page, "คุณคือใคร")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("form"))).toBeNull();
  await page.goBack();
  await expect(heading(page, "แข่งครั้งแรก มายืนยันตัวตนกัน")).toBeVisible();
});

test("a photo that was not sent is not thrown away without asking", async ({ page, photo }) => {
  await open(page);
  await choose(page);
  await takePhoto(page, photo);
  await page.goBack();
  await page.goBack();
  await expect(heading(page, "คุณคือใคร")).toBeVisible();
  let asked = "";
  page.once("dialog", (d) => { asked = d.message(); d.dismiss(); });
  await page.getByRole("link", { name: "เลือกงานใหม่" }).click();
  expect(asked).toBe("รูปและข้อมูลที่กรอกไว้จะหาย กลับไปเลือกงานใหม่ไหม");
  await expect(heading(page, "คุณคือใคร")).toBeVisible();
});

test("without a connection the form stays filled in, and can be sent again", async ({ app, page, photo }) => {
  await open(page);
  await choose(page);
  await takePhoto(page, photo);
  await right(page).check();
  await page.getByLabel("อีเมล", { exact: true }).fill("one@example.com");
  await page.route("**/api/submissions", (route) => route.abort());
  await submit(page);
  await expect(page.getByText("ส่งไม่ได้เพราะไม่มีสัญญาณอินเทอร์เน็ต ลองกดส่งอีกครั้ง")).toBeVisible();
  await page.unroute("**/api/submissions");
  await submit(page);
  await sent(page);
  expect((await stored(app, page)).submissions).toHaveLength(1);
});

test("when WCA's list does not load, people can still type their name", async ({ page, photo }) => {
  await page.route("**/wcif", (route) => route.fulfill({ status: 502, json: { error: "wca_down" } }));
  await open(page);
  await expect(page.getByText(/^โหลดรายชื่อจาก WCA ไม่ได้/)).toBeVisible();
  await sendAs(page, photo);
  // Nothing is said about groups that nobody could look up.
  await expect(page.locator("#links a").nth(1)).toHaveText("กลุ่มและเวลาแข่งของคุณ");
});

test("only competitions in the country that are not over can be chosen", async ({ page }) => {
  const home = heading(page, "แข่งครั้งแรก มายืนยันตัวตนกัน");
  await page.goto("/");
  await expect(page.locator("#comps a")).toHaveText([/Test Cube Open/, /Other Test Open/]);
  await page.goto("/?c=ForeignTestOpen");
  await expect(home).toBeVisible();
  await page.goto("/?c=Nope");
  await expect(home).toBeVisible();
  await page.goto("/?c=FinishedTestOpen");
  await expect(heading(page, "งานนี้ปิดรับข้อมูลแล้ว")).toBeVisible();
});

test("the first page of the form and of the staff show the same version, in both languages", async ({ page }) => {
  expect(RELEASE).toMatch(/^\d+\.\d+$/); // as in the git tag
  for (const path of ["/", "/staff"]) {
    await page.goto(path);
    const version = page.locator(".version");
    await expect(version).toBeVisible();
    await expect(version).toHaveText(`เวอร์ชัน ${RELEASE}`);
    await page.locator(".lang [lang=en]:visible").click();
    await expect(version).toHaveText(`Version ${RELEASE}`);
    await page.locator(".lang [lang=th]:visible").click();
  }
});

test("changing the language or the theme loses nothing that was typed", async ({ page, photo }) => {
  await open(page);
  await choose(page);
  await takePhoto(page, photo);
  await wrong(page).check();
  await page.locator("#docName").fill("Test Newcomer One");
  await page.locator("#form .lang [lang=en]").click();
  await page.locator("#form .theme").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("#step3 h1")).toHaveText("Check and submit");
  await expect(page.locator("#docName")).toHaveValue("Test Newcomer One");
  await expect(page.locator("#spelling [value=wrong]")).toBeChecked();
  // Both choices stay, also on the other pages.
  await page.goto("/staff");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("the Thai is loaded only by those who read it, and a page works without it", async ({ page }) => {
  const thai = [];
  page.on("request", (r) => r.url().endsWith("/lang/th.js") && thai.push(r.url()));
  await page.addInitScript(() => localStorage.getItem("lang") ?? localStorage.setItem("lang", "en"));
  await page.goto("/privacy");
  await expect(heading(page, "Privacy notice")).toBeVisible();
  expect(thai).toEqual([]);

  // Without a signal the language stays as it is.
  await page.route("**/lang/th.js", (route) => route.abort());
  await page.locator(".lang [lang=th]").click();
  await expect.poll(() => thai.length).toBeGreaterThan(0);
  await expect(page.locator(".lang [lang=en]")).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => localStorage.getItem("lang"))).toBe("en");

  await page.evaluate(() => localStorage.setItem("lang", "th"));
  await page.reload();
  await expect(heading(page, "Privacy notice")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.unroute("**/lang/th.js");
  await page.reload();
  await expect(heading(page, "ประกาศความเป็นส่วนตัว")).toBeVisible();
});

test.describe("a site in English only", () => {
  test.use({ language: null });
  test("has no other language, also on a device in Thai", async ({ app, page, photo }) => {
    const loaded = [];
    page.on("request", (r) => r.url().includes("/lang/") && loaded.push(r.url()));
    await page.addInitScript(() => localStorage.setItem("lang", "th"));
    // Also what is hidden. The poster, the title of the form and what shows without JavaScript are for each country to write.
    const thai = () => page.evaluate(() => {
      const list = [];
      for (const el of document.querySelectorAll("title, body :not([data-both], [data-both] *)")) {
        const own = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.data);
        for (const text of [...own, ...[...el.attributes].map((a) => a.value)]) {
          if (/[\u0E00-\u0E7F]/.test(text.replace(/\(ผู้แข่งทดสอบ 1\)/, ""))) list.push(text);
        }
      }
      return list;
    });
    for (const path of ["/", "/privacy", "/guide"]) {
      await page.goto(path);
      await expect(page.locator("h1").first()).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(page.locator(".lang")).toHaveCount(0);
      expect(await thai(), path).toEqual([]);
    }
    await page.goto(`/?c=${COMP}`);
    await page.locator("#people button").first().click();
    await page.locator("#pick").click();
    await page.locator("#library").setInputFiles(photo);
    await page.locator("#look > button").click();
    await page.locator("#spelling [value=right]").check();
    await page.locator("#email").fill("one@example.com");
    await page.locator("#send").click();
    await expect(heading(page, "Details sent")).toBeVisible();
    expect(await thai(), "the form").toEqual([]);
    await signIn(app, page);
    await expect(page.locator(".lang")).toHaveCount(0);
    expect(await thai(), "the staff page").toEqual([]);
    expect(loaded).toEqual([]);
  });
});

test("nobody who reads Thai sees the English first", async ({ page }) => {
  await page.route("**/lang/th.js", async (route) => {
    await new Promise((done) => setTimeout(done, 700));
    await route.continue();
  });
  await page.addInitScript(() => {
    window.seen = new Set();
    const look = () => {
      const h1 = document.querySelector("h1");
      if (h1?.checkVisibility({ visibilityProperty: true })) window.seen.add(h1.textContent);
      requestAnimationFrame(look);
    };
    look();
  });
  await page.goto("/privacy");
  await expect(heading(page, "ประกาศความเป็นส่วนตัว")).toBeVisible();
  expect(await page.evaluate(() => [...window.seen])).toEqual(["ประกาศความเป็นส่วนตัว"]);
});

// Safari draws nothing before the font's style sheet is there, but runs the
// script already.
test("the names appear although the font is slow to load", async ({ page }) => {
  await page.route(/fonts\.googleapis\.com/, async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.fulfill({ contentType: "text/css", body: "" });
  });
  await open(page);
  await expect(button(page, ONE)).toBeVisible();
});
