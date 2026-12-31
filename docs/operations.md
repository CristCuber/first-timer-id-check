# Operations

[ไทย](operations.th.md) | English

For whoever looks after the live site. The code is explained in [development](development.md).

## The live site

| | |
|---|---|
| Address | https://first-timer.thailand-check-in.workers.dev |
| Runs on | Cloudflare's free plan: Worker `first-timer`, D1 database `first-timer`, R2 bucket `first-timer-photos` |
| Sign-in | An OAuth application on the WCA website |
| Nightly job | 01:00 Thai time (`0 18 * * *` in UTC). To change it, change `wrangler.jsonc` and `public/config.js` together. |

You need access to the Cloudflare account, to the WCA application, and to this repository. In a terminal, `npx wrangler login` once.

## Deploy

1. Raise the version in `public/version.js`, and run `npm test`.
2. Merge to `main`, so that `main` is always what is live.
3. `npm run deploy`. It stops if a copy of the site still has the name of the one for Thailand. Then it applies new files in `migrations/` to the live database, and uploads the code last.
4. Open the form of a competition and `/staff`. Then give the commit the git tag of its version.

Do not deploy while documents are being checked at a competition, unless it fixes something that stops the work.

## Undo a deployment

```
npx wrangler rollback
```

This goes back to the version before, with the secrets that it had: if one was replaced since then, replace it again. It does not undo changes to the database. Afterwards, fix `main` too, or the next deployment brings the problem back.

Old versions cannot be opened in any other way. Keep `preview_urls` in `wrangler.jsonc` at `false`, or each has an address of its own that reaches the live data.

If you go back to a version from before delegates could delete data, forms that wait to be deleted are shown again and are not deleted on time. Check first whether there are any:

```
npx wrangler d1 execute first-timer --remote --command "SELECT competition_id, forms, datetime(delete_at / 1000, 'unixepoch', '+7 hours') AS due FROM deletions WHERE person_key IS NOT NULL"
```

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
| The record of deletions: which competition, how many forms, who asked and when, with nothing about the competitor | D1 | 82 days after the last day |
| Names and dates of competitions, and the last alert sent | D1 | Not deleted |

```mermaid
flowchart LR
  a0["Photos, details entered,<br>birth dates, remarks, helpers"] --> a1["Day 22<br>deleted at 01:00"] -->|"restorable 7 days"| a2["Day 29"] -->|"1 spare night"| a3["Day 30<br>promised"]
  b0["The other results"] --> b1["Day 82<br>deleted at 01:00"] -->|"restorable 7 days"| b2["Day 89"] -->|"1 spare night"| b3["Day 90<br>promised"]
  classDef real fill:#ffd91a,stroke:#14182b,color:#14182b
  class a1,b1 real
```

Days are counted from the last day of the competition. The form and the [privacy notice](https://first-timer.thailand-check-in.workers.dev/privacy) promise 30 and 90 days. The system deletes 8 days earlier, because D1 can restore deleted rows for 7 more days, and one day is left for a failed run.

Excel files that staff have downloaded, and documents sent to a delegate by email, are not in the system. Staff delete those themselves.

What a delegate deletes goes before these dates. See [When someone asks for their data, or to delete it](#when-someone-asks-for-their-data-or-to-delete-it).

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
| Names or competitions do not load | WCA is down or has changed its API. Competitors can type their name. While WCA is down, their form is accepted only if the site already knows the competition: someone has sent a form for it before, or opened it on the staff page. Staff can always check original documents. |
| Nobody can sign in with WCA | The logs say `WCA refused the login`. `invalid_client`: the ID or secret is wrong. Otherwise check the redirect URI. Helpers with a code can still sign in. |
| "Sign-in has not been set up on this site yet" | `WCA_CLIENT_ID` or `WCA_CLIENT_SECRET` is missing. |
| Delegates and organizers sign in, but see "You are not a delegate, organizer or helper of any competition around now." | First check that the competition on WCA names them. If it does, WCA may have changed its answer: `managed` in `src/wca.js` looks for them in `delegates` and `organizers`. Helpers can still check documents. |
| "Many people are sending at once" | More than 40 forms in a minute from one IP address, or with IPv6 from one network (/64). It passes after a minute. The limit is `SUBMIT_LIMIT` in `wrangler.jsonc`. |
| A competition accepts no more forms (`full` in the answer) | It has 1,000. See [Unusually many forms](#unusually-many-forms). |
| A link on the last page of the form does not open | The other site has moved or removed the page. For the guide, change the link in `TUTORIAL` in `public/config.js`. For the others, change `links()` in `public/form.js`. Then deploy. |
| No messages arrive in Discord | The logs say `Discord refused a message` or `Discord could not be reached`. With 401 or 404 the webhook was deleted: make a new one. With neither message, check that `DISCORD_WEBHOOK` is stored. |

## Unusually many forms

Discord tells you when a competition has 200, 500, 900 and 1,000 forms. At 1,000 it accepts no more. One IP address sending as fast as it may, 40 a minute, gets there in about 25 minutes. With IPv6 a whole /64 network counts as one address. Someone with several networks gets there sooner.

1. Look on the staff page at how many first-timers the competition has. If it really is a big one, do nothing until it is nearly full.
2. If someone is sending forms to disrupt, tell the delegate to check the people on WCA's list and their original documents, without waiting for forms.
3. If it is nearly full and real people still have to send theirs, raise `MAX_PER_COMPETITION` in `src/submit.js` and deploy. This may be done during a competition.

The unwanted forms are deleted with everything else of the competition.

## Secrets

`WCA_CLIENT_ID`, `WCA_CLIENT_SECRET`, `SESSION_SECRET` and `DISCORD_WEBHOOK` are stored in Cloudflare and cannot be read back. Never put them in git. To replace one: `npx wrangler secret put <name>`.

- **WCA secret leaked:** make a new one in the WCA application, then store it here.
- **`SESSION_SECRET` leaked:** store a new random text. Everyone is signed out, and helpers with a code need a new one.
- **`DISCORD_WEBHOOK` leaked:** delete the webhook in Discord, make a new one and store it. Whoever has the address can post in the channel, but cannot read it.

### Set up Discord

1. Make a private channel, and turn on its notifications on your phone.
2. In the channel's settings, under Integrations > Webhooks, make a webhook and copy its URL.
3. `npx wrangler secret put DISCORD_WEBHOOK`, and paste the URL when it asks.
4. To test it, send a form yourself at a competition where you are a delegate, then delete it. A message must arrive.

## Restore the database

D1 can go back to any moment in the last 7 days on the free plan. On the paid plan it is 30, and then the promise to delete within 30 days is not true: change the days in `src/dates.js` before changing the plan.

First save the list of what delegates asked to delete, because the restore changes it too:

```
npx wrangler d1 execute first-timer --remote --command "SELECT competition_id, asked_by_name, forms, person_key, datetime(asked_at / 1000, 'unixepoch', '+7 hours') AS asked FROM deletions ORDER BY asked_at"
```

Then restore:

```
npx wrangler d1 time-travel restore first-timer --timestamp=<time, such as 2027-01-24T03:00:00Z>
```

This replaces the whole database. Everything sent and checked after that moment is lost, and personal data that had been deleted comes back. **Photos cannot be restored.**

The nightly job deletes again, at 01:00, the data of competitions whose time is up. Make sure that it did. It does not put these right, so do them the same day:

- **Deletions asked for after that moment are forgotten.** The person's data is shown again, and stays until day 22. Ask the delegates who, on the saved list, asked after that moment to delete it again.
- **Deletions cancelled after that moment are waiting again.** Ask the delegates to look at “Waiting to be deleted” on the staff page and cancel those before 01:00.
- **Helpers removed after that moment have access again.** Ask the managers to check their list of helpers.

## When someone asks for their data, or to delete it

Requests arrive at the address in the privacy notice. First make sure that the request comes from the person or their parent.

### To delete it

1. Pass it on to the delegate of the competition, with the name and email of the person who asked.
2. The delegate opens that name on the staff page and presses “Delete this person’s data”. Discord tells you that a deletion was asked for.
3. The data is hidden at once, and deleted for good at 01:00 once 24 hours have passed. Until then a delegate can cancel.
4. The delegate asks the staff of the competition to delete their Excel files and emails, and tells the person who asked that D1 can restore the rows for 7 more days.

A birth date comes back when a manager opens the staff page, if the competition has helpers and the person is still registered on WCA.

### By hand

For when someone asks to see or have a copy of their data, when the delegate cannot be reached, or more than 45 days after the first day of the competition, when delegates can no longer open it.

Find what they sent. The email is stored as they typed it: if nothing comes up, search by name, as they may have mistyped it.

```
npx wrangler d1 execute first-timer --remote --command "SELECT id, competition_id, wca_user_id, wca_name, doc_name, email, phone, photo_key, datetime(submitted_at / 1000, 'unixepoch', '+7 hours') AS sent FROM submissions WHERE lower(email) = lower('<their email>')"
```

Find the results of their checks. `person_key` is `u` and the `wca_user_id` above, or `s` and the `id` if there is none:

```
npx wrangler d1 execute first-timer --remote --command "SELECT * FROM checks WHERE person_key = '<person_key>'"
```

Get a photo:

```
npx wrangler r2 object get first-timer-photos/<photo_key> --remote --file photo.jpg
```

Delete the photo first and then the row of the form, because the name of the photo is in that row. A deleted photo cannot be brought back, and the command says `Delete complete` even if the name is wrong, so check the values first:

```
npx wrangler r2 object delete first-timer-photos/<photo_key> --remote
```

```
npx wrangler d1 execute first-timer --remote --command "DELETE FROM submissions WHERE id = '<id>' RETURNING id"
```

One row with the `id` must come back. If none does, nothing was deleted. The same goes for the commands below. To check that the photo is gone, use the command that gets it: it must say `The specified key does not exist`.

If the request covers the result of the check:

```
npx wrangler d1 execute first-timer --remote --command "DELETE FROM checks WHERE competition_id = '<competition_id>' AND person_key = '<person_key>' RETURNING person_key"
```

If it covers the birth date, and there is a `wca_user_id`:

```
npx wrangler d1 execute first-timer --remote --command "DELETE FROM birthdates WHERE competition_id = '<competition_id>' AND wca_user_id = <wca_user_id> RETURNING wca_user_id"
```

A birth date comes back when a manager opens the page while the person is still registered. Ask the staff of the competition to delete their Excel files and emails.

Deleting a photo, a form and a result was tried on the live site on December 29, 2026. Deleting a birth date has not been tried there.

## Set up a new site

Follow [a site for another country](new-country.md): part 3 for the settings and part 4 to put it online. To set up the site for Thailand again, for example in another Cloudflare account, only part 4 is needed, and the new `database_id` goes in `test/left-over.js` too, or `npm run deploy` takes it for someone else's site.

If the address changes, change it in `README.md`, `README.th.md` and `docs/` too, and print the QR codes again.

## Known risks

- **One maintainer.** Nobody else can deploy or reach the data if the maker of the application is away. A second person needs access to Cloudflare, the WCA application and this repository.
- **Requests about personal data are passed on by hand.** Delegates can delete on the site, but requests reach the maintainer first, and showing someone their data still takes commands.
- **Alerts do not stop anyone from flooding a competition.** They only tell you before it is full.
- **No backup beyond the 7 days of D1,** and none of the photos. This is on purpose: a backup would outlive the promise to delete.
