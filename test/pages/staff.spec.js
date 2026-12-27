// The staff page.
import { execFileSync } from "node:child_process";
import { COMP, ONE, TWO, button, expect, heading, send, signIn, stored, test } from "./app.js";

const row = (page, name) => page.locator("#rows tr").filter({ hasText: name });
const status = (page, name) => row(page, name).locator(".chip");
const panel = (page) => page.locator("#panel");
async function open(page, name) {
  const back = button(page, "กลับไปที่รายชื่อ");
  if (await back.isVisible()) await back.click(); // on a phone the person covers the list
  await button(row(page, name), name).click();
  await expect(heading(panel(page), name)).toBeVisible();
}
// The page loads the list again every 20 seconds. Needs page.clock.install().
async function refresh(page) {
  const answer = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/staff/competitions/${COMP}`);
  await page.clock.fastForward(20_000);
  await (await answer).finished();
}

test("a delegate signs in with WCA and sees who still has to be checked", async ({ app, page, photo }) => {
  await send(app, photo);
  await page.goto("/staff");
  await page.getByRole("link", { name: "เข้าสู่ระบบด้วย WCA" }).click();
  await expect(heading(page, "รอตรวจ 1 คน")).toBeVisible();
  await expect(page.locator("#menu-name")).toHaveText("Test Delegate");
  await expect(page.locator("#rows tr")).toHaveCount(5); // without those who have a WCA ID or are not accepted
  await expect(status(page, ONE)).toHaveText("รอตรวจ");
  await expect(status(page, TWO)).toHaveText("ยังไม่ส่ง");
  await page.locator("#tabs").getByRole("button", { name: /^รอตรวจ/ }).click();
  await expect(page.locator("#rows tr")).toHaveCount(1);
});

test("a document that matches is saved, and can be undone", async ({ app, page, photo }) => {
  await send(app, photo);
  await signIn(app, page);
  await open(page, ONE);
  await expect.poll(() => panel(page).locator("img").evaluate((img) => img.naturalWidth)).toBe(2400);
  await expect(panel(page)).toContainText("1 มกราคม 2011");
  await expect(panel(page)).toContainText("ไทย");
  await button(page, "เห็นตัวจริงแล้ว ข้อมูลตรงกัน").click();
  await expect(page.locator("#saved-text")).toHaveText(`บันทึกแล้ว: ${ONE} · ตรวจแล้ว`);
  await expect(status(page, ONE)).toHaveText("ตรวจแล้ว");
  expect((await stored(app, page)).checks).toMatchObject([{ person: "u101", status: "ok", by: "Test Delegate" }]);
  await button(page, "เลิกทำ").click();
  await expect(status(page, ONE)).toHaveText("รอตรวจ");
  expect((await stored(app, page)).checks).toEqual([]);
});

test("what does not match needs a reason, and a new document has to be checked again", async ({ app, page, photo }) => {
  await page.clock.install();
  await send(app, photo);
  await signIn(app, page);
  await open(page, ONE);
  await button(page, "ไม่ตรง ต้องแก้ข้อมูล").click();
  await button(page, "บันทึก").click();
  await expect(page.getByText("เลือกอย่างน้อย 1 ข้อ")).toBeVisible();
  await page.getByRole("checkbox", { name: "อื่น ๆ" }).check();
  await button(page, "บันทึก").click();
  await expect(page.locator("#other-error")).toBeVisible();
  await page.locator("#draft-other").fill("เพศไม่ตรง");
  await page.getByRole("checkbox", { name: /^ชื่อ/ }).check();
  await page.locator("#draft-name").fill("Test Newcomer One");
  await button(page, "บันทึก").click();
  await expect(status(page, ONE)).toHaveText("ต้องแก้ข้อมูล");
  await expect(row(page, ONE)).toContainText("ชื่อ: Test Newcomer One");
  await expect(row(page, ONE)).toContainText("อื่น ๆ: เพศไม่ตรง");

  await send(app, photo);
  await refresh(page);
  await expect(status(page, ONE)).toHaveText("รอตรวจ");
  await open(page, ONE);
  await expect(panel(page)).toContainText("หมายเหตุก่อนส่งเอกสารใหม่");
  await expect(panel(page)).toContainText("ส่งมา 2 ครั้ง");
});

test("someone without a document waits for one", async ({ app, page }) => {
  await signIn(app, page);
  await open(page, TWO);
  await button(page, "ไม่มีเอกสารมา").click();
  await page.locator("#draft-note").fill("ลืมบัตรไว้ที่บ้าน");
  await button(page, "ยืนยันแล้ว").click();
  await expect(status(page, TWO)).toHaveText("รอเอกสาร");
  await expect(row(page, TWO)).toContainText("ลืมบัตรไว้ที่บ้าน");
});

test("a remark that is being typed survives the refresh", async ({ app, page, photo }) => {
  await page.clock.install();
  await send(app, photo);
  await signIn(app, page);
  await open(page, ONE);
  await button(page, "ไม่ตรง ต้องแก้ข้อมูล").click();
  await page.getByRole("checkbox", { name: /^ชื่อ/ }).check();
  const typed = page.locator("#draft-name");
  await typed.pressSequentially("Half a na");

  await send(app, photo, { userId: "102", wcaName: TWO, docName: TWO }); // someone else: the list changes
  await refresh(page);
  await expect(status(page, TWO)).toHaveText("รอตรวจ");
  await expect(typed).toBeFocused();
  await expect(typed).toHaveValue("Half a na");

  await send(app, photo); // the same person: the panel changes too
  await refresh(page);
  await expect(panel(page)).toContainText("ส่งมา 2 ครั้ง");
  await expect(typed).toBeFocused();
  await expect(typed).toHaveValue("Half a na");
  await expect(page.getByRole("checkbox", { name: /^ชื่อ/ })).toBeChecked();
});

test("a remark that was not saved is still there after looking at someone else", async ({ app, page }) => {
  await signIn(app, page);
  await open(page, ONE);
  await button(page, "ไม่มีเอกสารมา").click();
  await page.locator("#draft-note").fill("มาพรุ่งนี้");
  await open(page, TWO);
  await expect(page.locator("#draft-note")).toHaveCount(0);
  await open(page, ONE);
  await expect(page.locator("#draft-note")).toHaveValue("มาพรุ่งนี้");
});

test("a result that could not be saved can be saved again", async ({ app, page, photo }) => {
  await send(app, photo);
  await signIn(app, page);
  await open(page, ONE);
  await button(page, "ไม่ตรง ต้องแก้ข้อมูล").click();
  await page.getByRole("checkbox", { name: /^ชื่อ/ }).check();
  await page.locator("#draft-name").fill("Test Newcomer One");
  await page.route("**/checks", (route) => route.abort());
  await button(page, "บันทึก").click();
  await expect(page.getByText("บันทึกไม่สำเร็จ ลองกดอีกครั้ง")).toBeVisible();
  await expect(page.locator("#draft-name")).toHaveValue("Test Newcomer One");
  await page.unroute("**/checks");
  await button(page, "บันทึก").click();
  await expect(status(page, ONE)).toHaveText("ต้องแก้ข้อมูล");
});

test("the phone's back button closes one thing at a time", async ({ app, page, isMobile }) => {
  test.skip(!isMobile, "only phones have it");
  await signIn(app, page);
  await open(page, ONE);
  await page.goBack();
  await expect(panel(page)).toBeHidden();
  await expect(row(page, ONE)).toBeVisible();

  await button(page, "ผู้ช่วยตรวจ").click();
  await button(page, "เพิ่มผู้ช่วย").click();
  await expect(heading(page, "เพิ่มผู้ช่วยตรวจ")).toBeVisible();
  await page.goBack();
  await expect(heading(page, "ผู้ช่วยตรวจ")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#helpers")).toBeHidden();

  await open(page, ONE);
  await button(page, "วิธีตรวจเอกสาร").click();
  await expect(page.locator("#guide .guide")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#guide")).toBeHidden();
  await expect(heading(panel(page), ONE)).toBeVisible();
});

test("a helper with a code checks documents, sees no contact details, and is out when removed", async ({ app, page, other, photo }) => {
  await other.clock.install();
  await send(app, photo);
  await signIn(app, page);
  await open(page, ONE);
  await expect(panel(page)).toContainText("one@example.com"); // a manager does see them
  await expect(panel(page)).toContainText("0805550101");
  if (await button(page, "กลับไปที่รายชื่อ").isVisible()) await button(page, "กลับไปที่รายชื่อ").click();
  await button(page, "ผู้ช่วยตรวจ").click();
  await button(page, "เพิ่มผู้ช่วย").click();
  await button(page, "ไม่มีบัญชี").click();
  await page.getByLabel("ชื่อจริงของผู้ช่วย").fill("Test Volunteer");
  await button(page, "สร้างรหัส").click();
  await expect(heading(page, "รหัสของ Test Volunteer")).toBeVisible();
  const code = await page.locator("#code-text").textContent();
  await button(page, "เสร็จแล้ว").click();
  await expect(page.locator("#helpers-list")).toContainText("รอใช้รหัส");

  await other.goto(`/staff#code=${code}`);
  await expect(other.getByLabel("รหัสผู้ช่วยตรวจ")).toHaveValue(code);
  expect(other.url()).not.toContain(code);
  const answers = [];
  other.on("response", async (r) => { if (r.url().includes("/api/")) answers.push(r.text().catch(() => "")); });
  await button(other, "เข้าตรวจเอกสาร").click();
  await open(other, ONE);
  await expect(panel(other)).toContainText("1 มกราคม 2011");
  await expect(button(other, "ผู้ช่วยตรวจ")).toBeHidden();
  await expect(button(other, "ดาวน์โหลด Excel")).toBeHidden();
  await expect(button(other, "ลบข้อมูลของคนนี้")).toHaveCount(0);
  const seen = (await Promise.all(answers)).join() + await other.content();
  expect(seen).toContain("Test Newcomer 1");
  expect(seen).not.toContain("one@example.com");
  expect(seen).not.toContain("0805550101");
  await button(other, "เห็นตัวจริงแล้ว ข้อมูลตรงกัน").click();
  await expect(status(other, ONE)).toHaveText("ตรวจแล้ว");
  expect((await stored(app, page)).checks).toMatchObject([{ person: "u101", by: "Test Volunteer" }]);

  await button(page, "ถอนสิทธิ์ Test Volunteer").click();
  await button(page, "ถอนสิทธิ์ Test Volunteer").click(); // "are you sure"
  await expect(page.getByText("ยังไม่มีผู้ช่วย")).toBeVisible();
  await refresh(other);
  await expect(other.getByText(/^คุณไม่มีสิทธิ์ดูงานนี้แล้ว/)).toBeVisible();
  expect(await other.locator("body").innerText()).not.toContain("Test Newcomer");
});

test("a code works only once", async ({ app, page, other }) => {
  await signIn(app, page);
  const made = await page.evaluate(async (c) => (await fetch(`/api/staff/competitions/${c}/helpers`, { method: "POST", body: JSON.stringify({ name: "Test Volunteer" }) })).json(), COMP);
  for (const [i, text] of ["รหัสไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว ขอรหัสใหม่จาก Delegate หรือผู้จัด", null].reverse().entries()) {
    await other.context().clearCookies();
    await other.goto("/staff");
    await other.getByLabel("รหัสผู้ช่วยตรวจ").fill(made.code.toLowerCase());
    await button(other, "เข้าตรวจเอกสาร").click();
    await expect(i ? other.getByText(text) : row(other, ONE)).toBeVisible();
  }
});

test("a helper with a WCA account is found and added", async ({ app, page, other }) => {
  await signIn(app, page);
  await button(page, "ผู้ช่วยตรวจ").click();
  await button(page, "เพิ่มผู้ช่วย").click();
  await page.getByLabel("ค้นหาบัญชี WCA").fill("test helper");
  await button(page, "เพิ่ม Test Helper").click();
  await expect(page.locator("#helpers-list")).toContainText("Test Helper");
  await signIn(app, other, "helper");
  await open(other, ONE);
  await expect(panel(other)).toContainText("1 มกราคม 2011");
});

// Up to the last button.
async function startErasing(page) {
  await open(page, ONE);
  await button(page, "ลบข้อมูลของคนนี้").click();
  await page.getByRole("checkbox", { name: /^ฟอร์มที่ส่ง/ }).check();
  await page.getByRole("checkbox", { name: /^ผู้ขอใช้อีเมลเดียวกับในฟอร์ม/ }).check();
  await button(page, "ต่อไป").click();
  await page.getByLabel("พิมพ์ Test Newcomer 1 เพื่อยืนยัน").fill("Test Newcomer 1");
}

test("a delegate deletes what one person sent, and takes that back", async ({ app, page, photo }) => {
  await send(app, photo);
  await signIn(app, page);
  await open(page, ONE);
  await button(page, "ลบข้อมูลของคนนี้").click();
  await button(page, "ต่อไป").click();
  await expect(page.getByText("เลือกสิ่งที่จะลบอย่างน้อย 1 ข้อ")).toBeVisible();
  await page.getByRole("checkbox", { name: /^ฟอร์มที่ส่ง/ }).check();
  await button(page, "ต่อไป").click();
  await expect(page.getByText("ยืนยันตัวผู้ขอก่อน แล้วติ๊กข้อสุดท้าย")).toBeVisible();
  await page.getByRole("checkbox", { name: /^ผู้ขอใช้อีเมลเดียวกับในฟอร์ม/ }).check();
  await button(page, "ต่อไป").click();
  const go = button(page, "ลบข้อมูล"), name = page.getByLabel("พิมพ์ Test Newcomer 1 เพื่อยืนยัน");
  await name.fill("Test Newcomer 2");
  await expect(go).toBeDisabled();
  await name.fill("test newcomer 1");
  await go.click();
  await expect(page.locator("#saved-text")).toContainText(`ซ่อนข้อมูลของ ${ONE} แล้ว`);
  await expect(status(page, ONE)).toHaveText("ยังไม่ส่ง");
  await expect(heading(page, "รอลบ 1 รายการ")).toBeVisible();
  expect((await stored(app, page)).submissions).toHaveLength(0);

  await button(page, `ยกเลิกการลบ ${ONE}`).click();
  await expect(status(page, ONE)).toHaveText("รอตรวจ");
  await expect(page.locator("#held")).toBeHidden();
  expect((await stored(app, page)).submissions).toHaveLength(1);
});

test("an organizer who is not a delegate cannot delete", async ({ app, page, photo }) => {
  await send(app, photo);
  await signIn(app, page, "organizer");
  await open(page, ONE);
  await expect(button(page, "เห็นตัวจริงแล้ว ข้อมูลตรงกัน")).toBeVisible();
  await expect(button(page, "ลบข้อมูลของคนนี้")).toHaveCount(0);
});

test("when the sign-in runs out, nothing about the competitors stays on the page", async ({ app, page, photo }) => {
  await page.clock.install();
  await send(app, photo);
  await signIn(app, page);
  await open(page, ONE);
  await page.context().clearCookies();
  await refresh(page);
  await expect(page.getByText("หมดเวลาการเข้าสู่ระบบ กรุณาเข้าใหม่")).toBeVisible();
  const left = await page.content();
  expect(left).not.toContain("Test Newcomer");
  expect(left).not.toContain("one@example.com");
});

test("the last saved name is gone from the page as well", async ({ app, page, photo }) => {
  await page.clock.install();
  await send(app, photo);
  await signIn(app, page);
  await open(page, ONE);
  await button(page, "เห็นตัวจริงแล้ว ข้อมูลตรงกัน").click();
  await expect(page.locator("#saved")).toBeVisible();
  await page.context().clearCookies();
  await refresh(page);
  await expect(page.locator("#login")).toBeVisible();
  expect(await page.content()).not.toContain("Test Newcomer");
});

test("a name in the dialog for deleting is gone when the sign-in runs out", async ({ app, page, photo }) => {
  await page.clock.install();
  await send(app, photo);
  await signIn(app, page);
  await startErasing(page);
  await page.context().clearCookies();
  await refresh(page);
  await expect(page.locator("#login")).toBeVisible();
  await expect.poll(() => page.content()).not.toContain("Test Newcomer"); // the dialog empties its fields a moment later
});

test("when the sign-in runs out right after deleting, the message does not show the name", async ({ app, page, photo }) => {
  await send(app, photo);
  await signIn(app, page);
  await startErasing(page);
  await page.route(`**/api/staff/competitions/${COMP}`, (route) => route.fulfill({ status: 401, json: { error: "signed_out" } }));
  const deleted = page.waitForResponse((r) => r.url().endsWith("/deletions") && r.status() === 201);
  await button(page, "ลบข้อมูล").click();
  await deleted;
  await expect(page.locator("#login")).toBeVisible();
  await page.waitForTimeout(300); // time for a message to appear
  await expect(page.locator("#saved")).toBeHidden();
  expect(await page.content()).not.toContain("Test Newcomer");
});

test("the Excel file has everyone, and the QR code is the form's", async ({ app, page, photo }) => {
  await send(app, photo);
  await signIn(app, page);
  const wait = page.waitForEvent("download");
  await button(page, "ดาวน์โหลด Excel").click();
  const file = await wait;
  expect(file.suggestedFilename()).toBe(`first-timers-${COMP}.xlsx`);
  const sheet = execFileSync("unzip", ["-p", await file.path(), "xl/worksheets/sheet1.xml"], { encoding: "utf8" });
  for (const text of [ONE, TWO, "one@example.com", "0805550101", "รอตรวจ"]) expect(sheet).toContain(text);

  await button(page, "QR ของงานนี้").click();
  await expect(page.locator("#qr-link")).toHaveText(`${app.base}/?c=${COMP}`);
  await expect.poll(() => page.locator("#qr-img").evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
});
