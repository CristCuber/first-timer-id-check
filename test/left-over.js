// What a copy of this site still has from the one for Thailand. Someone else's
// name in the privacy notice would send people to the wrong person about their
// data.

// The database of the site for Thailand. A site with another one is not that
// site. If it ever moves to a new database, change it here too.
const DATABASE = "42cf864b-35a5-4d9c-9df4-f2ad1df4f2d9";

/** Takes what config.js exports, and the text of wrangler.jsonc. */
export function leftOver({ COUNTRY, EMAIL, TIME_ZONE, TEXTS }, wrangler) {
  const same = wrangler.includes(DATABASE), abroad = COUNTRY !== "TH";
  if (same && !abroad) return [];
  return [
    EMAIL.startsWith("tchaikraveephand@") && "EMAIL",
    abroad && TIME_ZONE === "Asia/Bangkok" && "TIME_ZONE",
    same && "database_id",
    TEXTS.owner.en.includes("Chaikraveephand") && "owner",
    ...["law", "storage", "rights"].filter((name) => abroad && /Thailand|Personal Data Protection Committee/.test(TEXTS[name].en)),
  ].filter(Boolean);
}
