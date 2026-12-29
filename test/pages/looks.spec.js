// Every screen in Thai, English and the language of the site, in both themes, on the narrowest phone that
// is still in use: nothing sticks out, nothing is left untranslated, and all
// text can be read against its background (WCAG AA).
import { LANGUAGE } from "../../public/config.js";
import { COMP, expect, send, signIn, test } from "./app.js";

test.use({ noFonts: false, viewport: ({ viewport, isMobile }, use) => use(isMobile ? { width: 320, height: 640 } : viewport) });

async function problems(lang) {
  const { TEXTS } = lang === "en" ? { TEXTS: {} } : await import(`/lang/${lang}.js`);
  const found = [];
  const name = (el) => `${el.tagName.toLowerCase()}${el.id && "#" + el.id}${el.className && "." + el.className}: ${el.textContent.trim().slice(0, 40)}`;
  const dialog = [...document.querySelectorAll("dialog[open]")].at(-1);
  const all = [...(dialog ?? document.body).querySelectorAll("*")].filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }));

  const wide = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > wide) found.push(`the page is ${document.documentElement.scrollWidth} wide`);
  if (dialog && dialog.scrollWidth > dialog.clientWidth) found.push(`the dialog is ${dialog.scrollWidth} wide`);
  const scrolls = (el) => el && (getComputedStyle(el).overflowX === "auto" || scrolls(el.parentElement)); // like the filters
  for (const el of all) {
    if (scrolls(el.parentElement)) continue;
    const { left, right, width } = el.getBoundingClientRect();
    if (width > 1 && (right > wide + 1 || left < -1)) found.push(`sticks out: ${name(el)}`);
  }

  // Colours are drawn and read back, so that every way to write one works.
  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (color) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    return [...canvas.getImageData(0, 0, 1, 1).data];
  };
  const light = (color) => rgba(color).slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const behind = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const { backgroundColor } = getComputedStyle(e);
      if (rgba(backgroundColor)[3] === 255) return backgroundColor;
    }
    return "white";
  };
  for (const el of all) {
    const text = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.data).join("").trim();
    if (!text) continue;
    if (lang !== "th" && /[\u0E00-\u0E7F]/.test(text.replace(/\(ผู้แข่งทดสอบ 1\)/, "")) && !el.closest("[data-both]")) found.push(`still Thai: ${name(el)}`);
    if (TEXTS[text] && TEXTS[text] !== text) found.push(`still English: ${name(el)}`);
    if (el.matches(":disabled")) continue;
    const style = getComputedStyle(el), size = parseFloat(style.fontSize);
    const [a, b] = [light(style.color), light(behind(el))].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05), need = size >= 24 || (size >= 18.66 && style.fontWeight >= 700) ? 3 : 4.5;
    if (ratio < need) found.push(`contrast ${ratio.toFixed(1)} of ${need}: ${name(el)}`);
  }
  return found;
}

for (const lang of new Set(["th", "en", LANGUAGE ?? "en"])) {
  for (const theme of ["light", "dark"]) {
    test.describe(`${lang}, ${theme}`, () => {
      test.use({ colorScheme: theme, language: lang === "en" ? "th" : lang });
      let looks;
      test.beforeEach(async ({ page }) => {
        await page.addInitScript((to) => localStorage.setItem("lang", to), lang);
        looks = async (screen) => {
          await expect(page.locator("html")).toHaveAttribute("lang", lang);
          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
          await page.evaluate(() => document.fonts.ready);
          expect.soft(await page.evaluate(problems, lang), screen).toEqual([]);
        };
      });

      test("the form", async ({ page, photo, isMobile }) => {
        test.skip(!isMobile, "competitors use their phones");
        await page.goto("/");
        await expect(page.locator("#comps a")).toHaveCount(2);
        await looks("choose a competition");
        await page.goto("/?c=FinishedTestOpen");
        await expect(page.locator("#closed")).toBeVisible();
        await looks("closed");
        await page.goto(`/?c=${COMP}`);
        await page.locator("#q").fill("returning");
        await expect(page.locator("#people .note")).toBeVisible();
        await looks("step 1, someone with a WCA ID");
        await page.locator(".foot .manual").click();
        await expect(page.locator("#ask")).toBeVisible();
        await looks("step 1, have you registered");
        await page.locator("#prev").click();
        await page.locator("#q").fill("");
        await page.locator("#people button").first().click();
        await looks("step 1");
        await page.locator("#pick").click();
        await expect(page.locator("#shoot")).toBeVisible();
        await looks("step 2, take the photo");
        await page.locator("#library").setInputFiles(photo);
        await expect(page.locator("#look")).toBeVisible();
        await looks("step 2, is it readable");
        await page.locator("#look > button").click();
        await page.locator("#send").click();
        await expect(page.locator("#email-error")).toBeVisible();
        await looks("step 3, with everything missing");
        await page.locator("#spelling [value=wrong]").check();
        await page.locator("#email").fill("one@example.com");
        await looks("step 3, another spelling");
        await page.locator("#send").click();
        await expect(page.locator("#done")).toBeVisible();
        await looks("sent");
      });

      test("the staff page", async ({ app, page, photo, isMobile }) => {
        await send(app, photo);
        await send(app, photo, { userId: "", wcaName: "Someone With A Rather Long Name Indeed", docName: "Someone With A Rather Long Name Indeed" });
        await page.goto("/staff");
        await expect(page.locator("#login")).toBeVisible();
        await looks("sign in");
        await signIn(app, page);
        await looks("the list");
        await page.locator("#account").click();
        await looks("the account menu");
        await page.keyboard.press("Escape");

        const person = page.locator('#rows [data-key="u101"]'), actions = page.locator("#panel > .btn");
        await page.locator('#rows [data-key="u102"]').click();
        await looks("someone who has not sent the form");
        await actions.nth(2).click();
        await expect(page.locator("#draft-note")).toBeVisible();
        await looks("someone without a document");
        await page.locator(".draft .btn").first().click();
        if (isMobile) await page.locator("#close button").click();

        await person.click();
        await looks("one person");
        await actions.nth(1).click();
        await page.locator(".draft .btn").last().click();
        for (const box of await page.locator(".draft [type=checkbox]").all()) await box.check();
        await page.locator(".draft .btn").last().click();
        await expect(page.locator("#other-error")).toBeVisible();
        await looks("what does not match");
        await page.locator("#draft-other").fill("x");
        await page.locator(".draft .btn").last().click();
        await expect(page.locator("#saved")).toBeVisible();
        await expect(page.locator("#rows .chip.bad")).toBeVisible();
        await looks("the list with a result");
        if (isMobile) await person.click();
        await looks("one person with a result");
        await page.locator(".erase-open").click();
        await page.locator("#erase-ask .btn").first().click();
        await looks("what to delete");
        for (const box of await page.locator("#erase-ask [type=checkbox]").all()) await box.check();
        await page.locator("#erase-ask .btn").first().click();
        await expect(page.locator("#erase-sure")).toBeVisible();
        await looks("type the name");
        await page.locator("#erase-name").fill("Test Newcomer 1");
        await page.locator("#erase-go").click();
        await expect(page.locator("#held")).toBeVisible();
        await looks("the list with a deletion");

        await page.locator("#qr-open").click();
        await looks("the QR code");
        await page.locator("#qr-close").click();
        await page.locator("#helpers-open").click();
        await looks("no helpers");
        await page.locator("#helper-new").click();
        await page.locator("#helper-q").fill("test");
        await expect(page.locator("#helper-results li")).toHaveCount(5);
        await looks("a helper with an account");
        await page.locator("#kind-code").click();
        await page.locator("#helper-name").fill("Test Volunteer");
        await looks("a helper without an account");
        await page.locator("#helper-make").click();
        await expect(page.locator("#helpers-code")).toBeVisible();
        await looks("the helper's code");
        await page.locator("#code-done").click();
        await expect(page.locator("#helpers-list button")).toHaveCount(2);
        await looks("the helpers");
        await page.locator("#helpers-list button").last().click();
        await looks("remove a helper");
        await page.locator("#helpers-close").click();
        await page.locator("#account").click();
        await page.locator("#menu-guide").click();
        await expect(page.locator("#guide .guide")).toBeVisible();
        await looks("the guide on the staff page");
      });

      test("the guide and the privacy notice", async ({ page }) => {
        for (const path of ["/guide", "/privacy", "/guide#manager"]) { // only a change of # would not load the page again
          await page.goto(path);
          await looks(path);
        }
      });
    });
  }
}

test("no page may run a script or style that is written inside it", async ({ request }) => {
  for (const path of ["/", "/staff", "/guide", "/privacy"]) {
    const csp = (await request.get(path)).headers()["content-security-policy"] ?? "";
    expect(csp, path).toContain("default-src 'none'; script-src 'self'; style-src 'self' ");
    expect(csp, path).not.toContain("unsafe");
  }
});
