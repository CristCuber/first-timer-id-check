// The days and times in the country of the site. Both the server and the pages
// use this, so that they agree on when a day is over.
import { TIME_ZONE } from "./config.js";

/** @type {Record<string, Intl.DateTimeFormat>} */
const made = {};
/** A time as "2027-01-24 13:05:00". @param {Time} time */
export function localTime(time, zone = TIME_ZONE) {
  made[zone] ??= new Intl.DateTimeFormat("en-US", {
    timeZone: zone, calendar: "gregory", numberingSystem: "latn", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  // By its parts: how a language orders them can change with the browser.
  const p = Object.fromEntries(made[zone].formatToParts(time).map(({ type, value }) => [type, value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

export const today = (now = Date.now(), zone = TIME_ZONE) => localTime(now, zone).slice(0, 10);
