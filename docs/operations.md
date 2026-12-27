# Operations

[ไทย](operations.th.md) | English

For whoever looks after the live site. The code is explained in [development](development.md).

## The live site

| | |
|---|---|
| Address | https://first-timer.thailand-check-in.workers.dev |
| Runs on | Cloudflare's free plan: Worker `first-timer`, D1 database `first-timer`, R2 bucket `first-timer-photos` |
| Sign-in | An OAuth application on the WCA website |
| Nightly job | 01:00 Thai time (`0 18 * * *` in UTC) |

You need access to the Cloudflare account, to the WCA application, and to this repository. In a terminal, `npx wrangler login` once.

## Deploy

1. `npm test`
2. Merge to `main`, so that `main` is always what is live.
3. `npm run deploy`. It applies new files in `migrations/` to the live database first, then uploads the code.
4. Open the form of a competition and `/staff`.

Do not deploy while documents are being checked at a competition, unless it fixes something that stops the work.

## Undo a deployment

```
npx wrangler rollback
```

This goes back to the version before. It does not undo changes to the database. Afterwards, fix `main` too, or the next deployment brings the problem back.

## What is stored, and for how long

| | Where | Until |
|---|---|---|
| Photo of the document | R2, private bucket | 22 days after the last day of the competition |
| Names, email, phone, time sent | D1 | The same day |
| Helpers of the competition, with a hash of any unused code | D1 | The same day, or when removed (they lose access at once) |
| Text of the remarks | D1 | The same day |
| Birth dates of the competition's first-timers, only if it has helpers | D1 | The same day, or when the last helper is removed |
| Results for people who are not on WCA's list | D1 | The same day |
| Results for people on WCA's list: which WCA user, the result, what did not match, by whom and when | D1 | 82 days after the last day of the competition |
| WCA user IDs of signed-in staff and the competitions they manage | D1 | The first night after the sign-in runs out |
| Names and dates of competitions | D1 | Not deleted |

```mermaid
flowchart LR
  a0["Photos, details entered,<br>birth dates, remarks, helpers"] --> a1["Day 22<br>deleted at 01:00"] -->|"restorable 7 days"| a2["Day 29"] -->|"1 spare night"| a3["Day 30<br>promised"]
  b0["The other results"] --> b1["Day 82<br>deleted at 01:00"] -->|"restorable 7 days"| b2["Day 89"] -->|"1 spare night"| b3["Day 90<br>promised"]
  classDef real fill:#ffd91a,stroke:#14182b,color:#14182b
  class a1,b1 real
```

Days are counted from the last day of the competition. The form and the [privacy notice](https://first-timer.thailand-check-in.workers.dev/privacy) promise 30 and 90 days. The system deletes 8 days earlier, because D1 can restore deleted rows for 7 more days, and one day is left for a failed run.

Excel files that staff have downloaded, and documents sent to a delegate by email, are not in the system. Staff delete those themselves.

## The nightly job

See its runs in the Cloudflare dashboard: Workers & Pages > `first-timer`, under the cron triggers and logs. A good run logs `data deleted for:` with the competitions it cleaned, which is often an empty list.

If one competition cannot be deleted, the others still are, the run shows as failed, and it is tried again the next night. **One failed night is within the promise. After two in a row, act the same day.** The error names the competition and the reason.

## Logs

- Live: `npx wrangler tail`
- Earlier: the Worker's logs in the Cloudflare dashboard. Cloudflare keeps them for at most 7 days.

## When something is wrong

| Problem | Likely cause, and what to do |
|---|---|
| The whole site is down | Look at https://www.cloudflarestatus.com and the logs. If it began with a deployment, roll back. |
| Names or competitions do not load | WCA is down or has changed its API. Competitors can type their name, and staff can check original documents. |
| Nobody can sign in with WCA | The logs say `WCA refused the login`. `invalid_client`: the ID or secret is wrong. Otherwise check the redirect URI. Helpers with a code can still sign in. |
| "Sign-in has not been set up on this site yet" | `WCA_CLIENT_ID` or `WCA_CLIENT_SECRET` is missing. |
| "Many people are sending at once" | More than 40 forms in a minute from one IP address. It passes after a minute. The limit is `SUBMIT_LIMIT` in `wrangler.jsonc`. |
| A competition accepts no more forms (`full` in the answer) | It has 1,000. Look for abuse before raising `MAX_PER_COMPETITION` in `src/submit.js`. |

## Secrets

`WCA_CLIENT_ID`, `WCA_CLIENT_SECRET` and `SESSION_SECRET` are stored in Cloudflare and cannot be read back. Never put them in git. To replace one: `npx wrangler secret put <name>`.

- **WCA secret leaked:** make a new one in the WCA application, then store it here.
- **`SESSION_SECRET` leaked:** store a new random text. Everyone is signed out, and helpers with a code need a new one.

## Restore the database

D1 can go back to any moment in the last 7 days:

```
npx wrangler d1 time-travel restore first-timer --timestamp=<time, such as 2027-01-24T03:00:00Z>
```

This replaces the whole database. Everything sent and checked after that moment is lost, and personal data that had been deleted comes back. The nightly job deletes it again at 01:00: make sure that it did. **Photos cannot be restored.**

## When someone asks for their data, or to delete it

There is no button for this yet. It is done by hand, and requests arrive at the address in the privacy notice. First make sure that the request comes from the person or their parent.

Find what they sent:

```
npx wrangler d1 execute first-timer --remote --command "SELECT id, competition_id, wca_user_id, wca_name, doc_name, email, phone, photo_key, datetime(submitted_at / 1000, 'unixepoch', '+7 hours') AS sent FROM submissions WHERE email = '<their email>'"
```

Find the results of their checks. `person_key` is `u` and the `wca_user_id` above, or `s` and the `id` if there is none:

```
npx wrangler d1 execute first-timer --remote --command "SELECT * FROM checks WHERE person_key = '<person_key>'"
```

Get a photo:

```
npx wrangler r2 object get first-timer-photos/<photo_key> --remote --file photo.jpg
```

Delete a photo, then its row. This cannot be undone for the photo, so check the values first:

```
npx wrangler r2 object delete first-timer-photos/<photo_key> --remote
```

```
npx wrangler d1 execute first-timer --remote --command "DELETE FROM submissions WHERE id = '<id>'"
```

If the request covers them, delete the row in `checks` and the one in `birthdates` (by `wca_user_id`) too. A birth date comes back when a manager opens the page while the person is still registered. Ask the staff of the competition to delete their Excel files and emails.

The two delete commands have not been tried yet. Try them on a form that you sent yourself first.

## Set up a new site

1. `npx wrangler login`
2. `npx wrangler d1 create first-timer`, then put the `database_id` it prints into `wrangler.jsonc`.
3. Turn on R2 in the Cloudflare dashboard (Storage & databases > R2), then `npx wrangler r2 bucket create first-timer-photos`. Leave public access off.
4. `npm run deploy`. It prints the address of the site.
5. Create an application at https://www.worldcubeassociation.org/oauth/applications with the redirect URI `<site address>/auth/callback` and the scopes `public manage_competitions`.
6. Store the secrets. Each command asks for the value:
   - `npx wrangler secret put WCA_CLIENT_ID`
   - `npx wrangler secret put WCA_CLIENT_SECRET`
   - `npx wrangler secret put SESSION_SECRET` (any long random text, such as the output of `openssl rand -base64 32`)

If the address changes, change it in `docs/` too, and print the QR codes again.

## Known risks

- **One maintainer.** Nobody else can deploy or reach the data if the maker of the application is away. A second person needs access to Cloudflare, the WCA application and this repository.
- **Requests about personal data are handled by hand,** as described above.
- **No backup beyond the 7 days of D1,** and none of the photos. This is on purpose: a backup would outlive the promise to delete.
