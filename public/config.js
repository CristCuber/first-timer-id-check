// The country that this site is for. The server and the pages both read this
// file, and anyone can open it: secrets do not belong here.

/** Two letters, as WCA writes it. Only this country's competitions are accepted. @type {string} */
export const COUNTRY = "TH";

/** A name from the IANA list, such as "Europe/Berlin". It knows about summer time. @type {string} */
export const TIME_ZONE = "Asia/Bangkok";

/**
 * When the nightly job runs, in UTC: 18 is 01:00 in Thailand. Cloudflare cannot
 * read it here, so the cron in wrangler.jsonc must say the same hour.
 */
export const NIGHTLY_UTC_HOUR = 18;
