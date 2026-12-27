// Messages to the maintainer, in a private Discord channel. Whoever is in the
// channel can read them, so they never say anything about a competitor.
import { TIME_ZONE } from "../public/config.js";

const STEPS = [200, 500, 900];
const RECENT = 10 * 60e3;

const day = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: TIME_ZONE });
const clock = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
/** @param {number} n */
const count = (n) => n.toLocaleString("en-US");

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
  await tell(env, [
    step >= max ? `**${comp.name} ได้รับฟอร์มครบ ${count(max)} ใบ และไม่รับเพิ่มแล้ว**` : `**${comp.name} ได้รับฟอร์ม ${count(n)} ใบแล้ว**`,
    (step >= max ? "" : `รับได้อีก ${count(max - n)} ใบ `) + `ใน 10 นาทีล่าสุดมี ${count(recent)} ใบ`,
    "ถ้าไม่ใช่งานใหญ่ ดูขั้นตอนใน docs/operations หัวข้อ “ฟอร์มมากผิดปกติ”",
  ].join("\n"));
}

/** @param {Env} env @param {CompetitionRow} comp @param {number} forms @param {Time} deleteAt */
export const deletionAsked = (env, comp, forms, deleteAt) => tell(env, [
  `**มี Delegate สั่งลบข้อมูลของผู้แข่ง 1 คนในงาน ${comp.name}**`,
  `ฟอร์ม ${forms} ใบ ลบถาวร ${day.format(deleteAt)} เวลา ${clock.format(deleteAt)}`,
  "ถ้าไม่ได้ตั้งใจลบ Delegate ของงานกดยกเลิกได้ก่อนเวลานั้น ที่ “รอลบ” ในหน้าเจ้าหน้าที่",
].join("\n"));
