# Development

[ไทย](development.th.md) | English

For whoever changes the code next. How to set up, deploy and look after the live site is in [operations](operations.md).

## Start

Needs Node.js 22.19 or later.

```
npm install
npm run demo
```

The demo is the whole app with made-up people and a stand-in for WCA. It needs no Cloudflare or WCA account, and starts empty each time.

| Address | What it is |
|---|---|
| http://localhost:8787/?c=TestCubeOpen | The competitors' form |
| http://localhost:8787/staff | The staff page. Signing in needs no password. |
| http://localhost:8787/guide | The guide for checkers. `/guide#manager` is the one for managers. |
| http://127.0.0.1:8790/be-helper | Makes the next sign-in the helper. `/be-delegate` switches back. |
| http://localhost:8787/__scheduled | Runs the nightly job |

`npm run dev` runs against the real WCA instead. It needs `.dev.vars`, copied from `.dev.vars.example`, and a WCA application whose redirect URI is `http://localhost:8787/auth/callback`.

## How it fits together

One Cloudflare Worker serves the pages and the API. The pages are plain HTML, CSS and JavaScript modules: there is no framework and no build step. Data is in D1 (SQLite), photos in a private R2 bucket.

```
competitor's phone ──> /            ──> Worker ──> D1, R2
staff's phone      ──> /staff       ──> Worker ──> WCA (sign-in, competitions, names)
01:00 every night  ──> scheduled()  ──> deletes what is due
```

| Where | What |
|---|---|
| `src/index.js` | All routes, the origin check, and the entry of the nightly job |
| `src/submit.js` | Receives the form |
| `src/staff.js` | WCA sign-in, who may see what, the list, photos and results |
| `src/helpers.js`, `src/codes.js` | Helpers, and codes for helpers without a WCA account |
| `src/session.js` | The encrypted session cookie |
| `src/wca.js` | Every request to WCA |
| `src/cleanup.js`, `src/dates.js` | What is deleted, and on which day |
| `public/form.js`, `public/staff.js` | The two pages |
| `public/guide.html`, `public/guide.js` | The guide: a page of its own, and a window on the staff page |
| `public/dom.js`, `public/lang.js`, `public/en.js` | Shared helpers, language switching, the English texts |
| `public/xlsx.js` | Writes the Excel file in the browser |
| `public/icon.svg` | The site's icon. `favicon.ico` (16 and 32 px) and `apple-touch-icon.png` (180 px, square corners) are made from it: change all three together. |
| `public/_headers` | Security headers |
| `migrations/` | The database, in numbered steps |
| `test/` | Automated tests, the demo and its stand-in for WCA |

## API

Every request other than `GET` must come from the site itself (`Origin`), or it gets 403. Errors are `{"error": "<code>"}`.

| Request | Who | What |
|---|---|---|
| `GET /api/competitions` | Anyone | Current and coming competitions, from WCA |
| `GET /api/competitions/:id` | Anyone | One competition, from WCA |
| `GET /api/competitions/:id/wcif` | Anyone | The public WCIF |
| `GET /api/competitions/:id/qr` | Anyone | QR code of the form, as SVG |
| `POST /api/submissions` | Anyone | Sends the form |
| `GET /auth/login`, `GET /auth/callback` | Anyone | Sign-in with WCA |
| `POST /auth/code` | Anyone | Sign-in with a helper's code |
| `POST /auth/logout` | Anyone | Signs out |
| `GET /api/staff/me` | Signed in | Name and competitions. Also renews access. |
| `GET /api/staff/competitions/:id` | Managers, helpers | What was sent, results, and helpers or birth dates |
| `PUT /api/staff/competitions/:id/checks` | Managers, helpers | Saves or undoes a result |
| `GET /api/staff/photos/:id` | Managers, helpers | One photo |
| `GET /api/staff/competitions/:id/wcif` | Managers | The private WCIF |
| `GET /api/staff/competitions/:id/people?q=` | Managers | Searches WCA accounts |
| `POST /api/staff/competitions/:id/helpers` | Managers | Adds a helper |
| `DELETE /api/staff/competitions/:id/helpers/:user` | Managers | Removes a helper |
| `POST /api/staff/competitions/:id/helpers/:user/code` | Managers | Makes a new code |
| `PUT /api/staff/competitions/:id/birthdates` | Managers | Saves birth dates for the helpers |

Managers are the delegates and organizers of a competition.

## Database

| Table | One row is |
|---|---|
| `competitions` | Name and last day, copied from WCA and refreshed after an hour |
| `submissions` | One sent form. The photo is in R2 under `<competition>/<id>.jpg`. |
| `checks` | The latest result for one person. `person_key` is `u<WCA user ID>`, or `s<submission ID>` for someone not on WCA's list. |
| `staff_access` | A competition that a signed-in person manages, until their sign-in runs out |
| `helpers` | A helper at one competition. Those with a code have a negative `user_id`. |
| `birthdates` | Birth dates for helpers to see. Exists only while the competition has helpers. |

## Before you change something

**Access**
- Access is decided by WCA's list of competitions that the person manages (`managed_by_me`). Do not decide it by requesting the private WCIF: WCA answers people who may not see it with status 200 and the public version.
- Helpers are looked up on every request, so that removing one works at once.
- What someone typed in the form but has not sent stays in their tab's `sessionStorage`, so that a reload does not lose it. It goes when they send it, go back to choose another name or close the tab. What is older than 30 minutes is not filled in again: it is deleted the next time the form opens. The photo is never stored there. The privacy notice says so too.
- The staff member's WCA token is kept only in an encrypted cookie in their browser, never in the database.

**What people send**
- Anyone can pick any name, so sending the form again adds a version and never replaces the first. Staff see all versions.
- Only competitions in the country set as `COUNTRY` in `wrangler.jsonc` are accepted (`public/form.js` checks it too). Otherwise anyone could fill the free storage with photos for competitions all over the world.
- The form closes at the end of the day after the competition.

**Results**
- "Awaiting ID" is not a status in the database: it is `bad` with the reason `nodoc`. `bad` turns back into "To check" when the person sends a new document.
- A new result replaces the one before it, with its remark. There is no history.

**Helpers**
- A code works once, within 24 hours. In a link it comes after `#`, so it never reaches the server's logs. It is used only when the helper presses the button, so link previews in chat apps cannot use it up.
- WCA gives birth dates to managers only. When a manager opens the page or adds a helper, their browser saves a copy for the helpers.

**Limits**
- WCA's large answers are passed to the browser unread, because parsing them could go over the free plan's 10 ms of CPU time per request.

**Pages**
- The security headers allow no inline scripts or styles, and no `data:` images. Put an icon in its own file, like `user.svg`.
- The phone's back button closes one thing at a time, like the bar at the top (`followBack` in `public/dom.js`). Count a new step or dialog in the `depth` that its page gives.
- The staff page refreshes every 20 seconds. Anything that is being typed must survive that.

## Common changes

### Texts

1. Write the Thai in the page or script.
2. Add the English to `public/en.js`, with the Thai as the key. Delete keys that are no longer used.
3. Update `TRANSLATIONS.md`, the table in which the texts are reviewed.

`npm test` fails when a text has no English, or when a key is not used. The poster with the QR code and the last page of the form always show both languages.

### The guide on the site

`public/guide.html` holds the text of both guides: the part `data-for="checker"` and the part `data-for="manager"`. Change it like any other text (see above). There is no other copy.

- Write the name of a button in “ ”, exactly as it is on the page. `npm test` fails when no button has that name.
- When you change how checking works, or how long data is kept, change the guide too.

### Database

Add a new numbered file to `migrations/`. Never edit one that has been deployed. `npm run deploy` applies new files before it uploads the code, so the old code runs against the new tables for a moment: add columns with a default, and do not rename or drop what the live code still uses.

### Personal data

Whoever stores something new about a person has to change all of these together:

1. `src/cleanup.js`, so that it is deleted on time
2. `test/deletion.test.js`
3. `public/privacy.html` and its English
4. The table in [operations](operations.md#what-is-stored-and-for-how-long)
5. What is deleted, and when, in `public/guide.html`

### These documents

Every document exists in Thai (`.th.md`) and English (`.md`). Change both. The guides for checkers and managers are [on the site](#the-guide-on-the-site). If you add pictures, take them only from `npm run demo`, never from the live site.

## Tests

`npm test` runs the real Worker on your computer against made-up data. It uses the same ports as the demo, so stop the demo first.

| File | What it checks |
|---|---|
| `test/app.test.js` | The API, access, codes, translations, the Excel file and the nightly job |
| `test/deletion.test.js` | What is deleted on which day |
| `test/data-deletion.md`, `test/dark-mode.md` | Lists of cases with results, in Thai |

There are no automated tests of the pages. After changing one, go through it in the demo: Thai and English, light and dark, 320 px wide, and the phone's back button.
