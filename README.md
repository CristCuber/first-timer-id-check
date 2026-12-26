# WCA first-timer form

Replaces the Google Form that first-time competitors fill in to have their identity verified (WCA Regulation 2e). In Thai or English: a TH / EN switch on every page, which starts in the phone's language. Runs on Cloudflare's free plan.

- **Competitors** open `/?c=<competition ID>` from a QR code, pick their name from the WCA registration list, take a photo of their ID, confirm that the name is spelled correctly and send it. No sign-in. `/` lists the coming competitions.
- **Staff** open `/staff` and sign in with WCA. Delegates and organizers see only the competitions they manage: the photo next to the name, nationality and birth date from WCA, and buttons to mark the person as checked, to tick what does not match, or to note that they came without a document. Each result can have a remark. The QR code to print and an Excel export are there too.
- **Helpers** are people whom a delegate or organizer adds on `/staff` for one competition. They check documents like staff do, but see no emails or phone numbers, and cannot export or add others. They sign in with WCA or, without a WCA account, with a code that the delegate or organizer makes for them.

## Try it with made-up people

```
npm install
npm run demo
```

`npm test` runs the same setup through automated tests. Neither needs a Cloudflare or WCA account.

## Set up

1. `npx wrangler login`
2. `npx wrangler d1 create first-timer`, then put the `database_id` it prints into `wrangler.jsonc`.
3. Turn on R2 in the Cloudflare dashboard (Storage & databases > R2), then `npx wrangler r2 bucket create first-timer-photos`. Leave public access off.
4. `npm run deploy`. It prints the address of the site.
5. Create an application at https://www.worldcubeassociation.org/oauth/applications with the redirect URI `<site address>/auth/callback` and the scopes `public manage_competitions`.
6. Store the secrets. Each command asks for the value:
   - `npx wrangler secret put WCA_CLIENT_ID`
   - `npx wrangler secret put WCA_CLIENT_SECRET`
   - `npx wrangler secret put SESSION_SECRET` (any long random text, such as the output of `openssl rand -base64 32`)

After a change, `npm run deploy` is enough.

## What is stored, and for how long

| | Where | Until |
|---|---|---|
| Photo of the document | R2, private bucket | 22 days after the last day of the competition |
| Names, email, phone, time sent | D1 | The same day |
| Helpers of the competition, with a hash of any unused code | D1 | The same day, or when removed (they lose access at once) |
| What staff wrote in the remarks | D1 | The same day |
| Birth dates of the competition's first-timers, only if it has helpers | D1 | The same day, or when the last helper is removed |
| WCA user IDs of signed-in staff and the competitions they manage | D1 | The first night after the sign-in runs out |
| Which WCA user was checked, the result, which details did not match, by whom and when | D1 | 82 days after the last day of the competition |

A job that runs at 01:00 every day does the deleting. If one competition cannot be deleted, the others still are, the run shows as failed in the Cloudflare dashboard, and it is tried again the next night. The form and the privacy notice (`/privacy`) promise 30 days, and 90 for the results of the checks: D1 can restore deleted rows for 7 more days (Time Travel), and one day is left for a failed run. Excel files that staff have downloaded are theirs to delete: the notice promises that they do so within 30 days. When what is stored changes, change `public/privacy.html` too.

The staff member's WCA token is kept only in an encrypted cookie in their browser.

## Good to know

- Access is decided by WCA's list of competitions that the person manages (`managed_by_me`). Do not decide it by requesting the private WCIF: WCA answers people who may not see it with status 200 and the public version.
- Sending the form again adds a new version and never replaces the first, since anyone can pick any name. Staff see all versions.
- "Awaiting ID" is not a status in the database: it is `bad` with the reason `nodoc`. A result of `bad` turns back into "To check" when the person sends a new document.
- A new result replaces the one before it, with its remark. There is no history.
- The phone's back button closes one thing at a time, like the bar at the top (`followBack` in `public/dom.js`). A new step or dialog has to be counted in the `depth` that its page gives.
- Only competitions in the country set as `COUNTRY` in `wrangler.jsonc` are accepted (`public/form.js` checks it too). Otherwise anyone could fill the free storage by sending photos to competitions all over the world.
- The form closes at the end of the day after the competition.
- WCA's responses are passed to the browser unread, because parsing them could go over the free plan's 10 ms of CPU time per request.
- A helper's code works once, within 24 hours. The device that uses it stays signed in until the end of the day after the competition, unless the helper is removed or gets a new code. The name is what the manager typed: nobody has verified it.
- The code in a helper's link comes after `#`, so it never reaches the server's logs, and it is used only when the helper presses the button, so link previews in chat apps cannot use it up.
- WCA gives birth dates to managers only. When a delegate or organizer adds a helper or opens the page, their browser saves a copy for the helpers. Someone who registers later has no birth date on a helper's screen until a manager opens the page again.
- Texts are written in Thai in the pages and scripts. Their English is in `public/en.js`, and `npm test` fails when a text has none. The poster with the QR code and the last page of the form always show both languages.
