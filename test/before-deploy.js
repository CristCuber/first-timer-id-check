// `npm run deploy` starts with this, and stops here when a copy of the site
// still has the name of the person who is responsible for the one for Thailand.
import { readFileSync } from "node:fs";
import * as config from "../public/config.js";
import { leftOver } from "./left-over.js";

const left = leftOver(config, readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
if (left.length) {
  console.error(`Not deployed. These still belong to the site for Thailand: ${left.join(", ")}.
Change them in public/config.js, and database_id in wrangler.jsonc. See docs/new-country.md.
If this is the site for Thailand with a new database, change DATABASE in test/left-over.js.`);
  process.exit(1);
}
