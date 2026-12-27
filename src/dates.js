// Competitions are in Thailand, so "today" is the date there.
export const today = (now = Date.now()) => new Date(now + 7 * 3600e3).toISOString().slice(0, 10);

/** @param {Day} date @param {number} days */
export function addDays(date, days) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// The form promises that what people sent is gone within 30 days, and the
// results of the checks within 90. D1 can restore deleted rows for 7 more days,
// and one day is left for a failed run.
const PROMISED_DAYS = 30;
const PROMISED_CHECK_DAYS = 90;
const RESTORABLE_DAYS = 7;
export const KEEP_DAYS = PROMISED_DAYS - RESTORABLE_DAYS - 1;
export const KEEP_CHECK_DAYS = PROMISED_CHECK_DAYS - RESTORABLE_DAYS - 1;
/** @param {Day} endDate */
export const deleteOn = (endDate) => addDays(endDate, KEEP_DAYS);

// What a delegate deletes can be brought back for a day. It goes in the first
// nightly job after that, at 18:00 UTC like the cron in wrangler.jsonc.
const DAY = 864e5, NIGHTLY = 18 * 3600e3;
/** @param {Time} asked */
export const deleteAfterWait = (asked) => Math.ceil((asked + DAY - NIGHTLY) / DAY) * DAY + NIGHTLY;
