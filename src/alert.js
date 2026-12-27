// Messages to the maintainer, in a private Discord channel. Whoever is in the
// channel can read them, so they never say anything about a competitor.
import { ALERT_LANGUAGE, TIME_ZONE } from "../public/config.js";

const STEPS = [200, 500, 900];
const RECENT = 10 * 60e3;

const LOCALE = { th: "th-TH", en: "en-GB" }[ALERT_LANGUAGE];
const day = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", timeZone: TIME_ZONE });
const clock = new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
/** @param {number} n */
const count = (n) => n.toLocaleString("en-US");

const MESSAGES = {
  th: {
    /** @param {string} name @param {number} n @param {number} left @param {number} recent */
    forms: (name, n, left, recent) => [
      left > 0 ? `**${name} ได้รับฟอร์ม ${count(n)} ใบแล้ว**` : `**${name} ได้รับฟอร์มครบ ${count(n)} ใบ และไม่รับเพิ่มแล้ว**`,
      (left > 0 ? `รับได้อีก ${count(left)} ใบ ` : "") + `ใน 10 นาทีล่าสุดมี ${count(recent)} ใบ`,
      "ถ้าไม่ใช่งานใหญ่ ดูขั้นตอนใน docs/operations หัวข้อ “ฟอร์มมากผิดปกติ”",
    ],
    /** @param {string} name @param {number} forms @param {Time} at */
    deletion: (name, forms, at) => [
      `**มี Delegate สั่งลบข้อมูลของผู้แข่ง 1 คนในงาน ${name}**`,
      `ฟอร์ม ${forms} ใบ ลบถาวร ${day.format(at)} เวลา ${clock.format(at)}`,
      "ถ้าไม่ได้ตั้งใจลบ Delegate ของงานกดยกเลิกได้ก่อนเวลานั้น ที่ “รอลบ” ในหน้าเจ้าหน้าที่",
    ],
  },
  en: {
    /** @param {string} name @param {number} n @param {number} left @param {number} recent */
    forms: (name, n, left, recent) => [
      left > 0 ? `**${name} has ${count(n)} forms**` : `**${name} has ${count(n)} forms and accepts no more**`,
      (left > 0 ? `It accepts ${count(left)} more. ` : "") + `In the last 10 minutes: ${count(recent)}.`,
      "If it is not a big competition, see “Unusually many forms” in docs/operations.",
    ],
    /** @param {string} name @param {number} forms @param {Time} at */
    deletion: (name, forms, at) => [
      `**A delegate asked to delete the data of 1 competitor at ${name}**`,
      `Forms: ${forms}. Deleted for good on ${day.format(at)} at ${clock.format(at)}.`,
      "If this was a mistake, a delegate of the competition can cancel it before then, under “Waiting to be deleted” on the staff page.",
    ],
  },
}[ALERT_LANGUAGE];

// Never throws: what people do on the site must not depend on Discord. The
// address of the webhook is a secret, so it must not get into the log.
/** @param {Env} env @param {string} content */
async function tell(env, content) {
  if (!env.DISCORD_WEBHOOK) return;
  try {
    const res = await fetch(env.DISCORD_WEBHOOK, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) console.error("Discord refused a message:", res.status);
  } catch (e) {
    console.error("Discord could not be reached:", e.name);
  }
}

// n is at least how many forms the competition has. Each step is told once,
// also when many arrive together: the database decides who tells it.
/** @param {Env} env @param {CompetitionRow} comp @param {number} n @param {number} max */
export async function manyForms(env, comp, n, max) {
  const step = [...STEPS, max].findLast((s) => n >= s);
  if (!step) return;
  const { results } = await env.DB.prepare("UPDATE competitions SET alerted = ?2 WHERE id = ?1 AND alerted < ?2 RETURNING id").bind(comp.id, step).all();
  if (!results.length) return;
  const { recent } = /** @type {{ recent: number }} */ (await env.DB.prepare("SELECT COUNT(*) AS recent FROM submissions WHERE competition_id = ? AND submitted_at > ?")
    .bind(comp.id, Date.now() - RECENT).first());
  await tell(env, MESSAGES.forms(comp.name, step >= max ? max : n, step >= max ? 0 : max - n, recent).join("\n"));
}

/** @param {Env} env @param {CompetitionRow} comp @param {number} forms @param {Time} deleteAt */
export const deletionAsked = (env, comp, forms, deleteAt) => tell(env, MESSAGES.deletion(comp.name, forms, deleteAt).join("\n"));
