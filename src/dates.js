import { NIGHTLY_UTC_HOUR, TIME_ZONE } from "../public/config.js";
import { localTime, today } from "../public/time.js";

// "Today" is the date in the country of the site.
export { today };

/** @param {Day} date @param {number} days */
export function addDays(date, days) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// The moment when a day begins there. Midnight is found from UTC, corrected
// twice because summer time may start or end in between. Where the clock skips
// midnight, the day begins at the first time that exists.
/** @param {Day} date */
export function startOf(date, zone = TIME_ZONE) {
  const utc = Date.parse(date + "T00:00:00Z");
  /** @param {Time} time */
  const ahead = (time) => Date.parse(localTime(time, zone).replace(" ", "T") + "Z") - time;
  const time = utc - ahead(utc - ahead(utc));
  return today(time, zone) < date ? time + 36e5 : time;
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
// nightly job after that.
const DAY = 864e5, NIGHTLY = NIGHTLY_UTC_HOUR * 3600e3;
/** @param {Time} asked */
export const deleteAfterWait = (asked) => Math.ceil((asked + DAY - NIGHTLY) / DAY) * DAY + NIGHTLY;
