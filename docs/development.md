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

```mermaid
flowchart LR
  phone["Competitor's phone<br>/"]
  staff["Staff's device<br>/staff"]
  cron["01:00 every night<br>scheduled()"]
  worker["Cloudflare Worker"]
  d1[("D1<br>details, results")]
  r2[("R2<br>photos")]
  wca["WCA"]
  phone -->|"loads names, sends the form"| worker
  staff -->|"sees names and photos, saves results"| worker
  staff -.->|"sign-in page"| wca
  cron -->|"deletes what is due"| worker
  worker --> d1
  worker --> r2
  worker -->|"competitions, names, access"| wca
```

The pages never call WCA's API themselves: every request goes through the Worker. The dotted line is the browser opening WCA's own sign-in page.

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

```mermaid
erDiagram
  competitions ||--o{ submissions : "competition_id"
  competitions ||--o{ helpers : "competition_id"
  competitions ||--o{ birthdates : "competition_id"
  competitions ||..o{ checks : "competition_id"
  competitions |o..o{ staff_access : "competition_id"
  checks |o..o{ submissions : "person_key"
  competitions {
    TEXT id PK
    TEXT name
    TEXT end_date
    INTEGER refreshed_at
  }
  submissions {
    TEXT id PK
    TEXT competition_id FK
    INTEGER wca_user_id "empty if not on the list"
    TEXT wca_name
    TEXT doc_name
    TEXT email
    TEXT phone
    TEXT photo_key
    INTEGER submitted_at
  }
  checks {
    TEXT competition_id PK
    TEXT person_key PK
    TEXT status "ok or bad"
    INTEGER checked_at
    INTEGER checked_by_id
    TEXT checked_by_name
    TEXT reasons
    TEXT remark "JSON"
  }
  staff_access {
    INTEGER user_id PK
    TEXT competition_id PK
    INTEGER expires_at
  }
  helpers {
    TEXT competition_id PK, FK
    INTEGER user_id PK "negative with a code"
    TEXT name
    TEXT wca_id
    TEXT added_by_name
    INTEGER added_at
    TEXT code_hash UK
    INTEGER code_expires_at
    INTEGER signed_in_at
  }
  birthdates {
    TEXT competition_id PK, FK
    INTEGER wca_user_id PK
    TEXT birthdate
  }
```

A solid line is a foreign key in the database. A dotted one exists only in the code, and the database does not check it. `staff_access` can name a competition that is not in `competitions` yet. All times are Unix times in milliseconds.

## Before you change something

**Access**

|  | Not signed in | Helper with a code | Helper with a WCA account | Manager |
|---|---|---|---|---|
| Names and nationalities of first-timers (public on WCA) | Yes | Yes | Yes | Yes |
| Send the form, and open the competition's QR code | Yes | Yes | Yes | Yes |
| See photos, names entered, results and remarks | – | Yes | Yes | Yes |
| Save and undo results | – | Yes | Yes | Yes |
| See birth dates | – | From the copy in D1 | From the copy in D1 | From WCA |
| See emails and phone numbers, and download the Excel file | – | – | – | Yes |
| Add and remove helpers, and make codes | – | – | – | Yes |
| Which competitions | Those in Thailand | One | Every one they were added to | Every one they manage on WCA |
| Until | The end of the day after the last day (the form closes) | The end of the day after the last day | Day 22 after the last day | 45 days after the first day (`managed` in `src/wca.js`) |

- Access is decided by WCA's list of competitions that the person manages (`managed_by_me`). Do not decide it by requesting the private WCIF: WCA answers people who may not see it with status 200 and the public version.
- Helpers are looked up on every request, so that removing one works at once.
- What someone typed in the form but has not sent stays in their tab's `sessionStorage`, so that a reload does not lose it. It goes when they send it, go back to choose another name or close the tab. What is older than 30 minutes is not filled in again: it is deleted the next time the form opens. The photo is never stored there. The privacy notice says so too.
- The staff member's WCA token is kept only in an encrypted cookie in their browser, never in the database.

**What people send**
- Anyone can pick any name, so sending the form again adds a version and never replaces the first. Staff see all versions.
- Only competitions in the country set as `COUNTRY` in `wrangler.jsonc` are accepted (`public/form.js` checks it too). Otherwise anyone could fill the free storage with photos for competitions all over the world.
- The form closes at the end of the day after the competition.

**Results**

```mermaid
flowchart TD
  unsent["Not sent"]
  wait["To check"]
  nodoc["Awaiting ID<br>bad + nodoc"]
  bad["Needs a fix<br>bad"]
  ok["Checked<br>ok"]
  unsent -->|"sends the form"| wait
  unsent -->|"no document"| nodoc
  wait -->|"does not match"| bad
  wait -->|"matches"| ok
  nodoc -->|"sends it"| wait
  bad -->|"sends a new one"| wait
  bad -->|"corrected on WCA"| ok
  classDef wait fill:#ffd91a,stroke:#14182b,color:#14182b
  classDef bad fill:#b3261e,stroke:#b3261e,color:#ffffff
  classDef ok fill:#d6e2fb,stroke:#0b318c,color:#0b318c
  classDef plain fill:#e9ebf1,stroke:#8d93a8,color:#14182b
  class wait wait
  class bad bad
  class ok ok
  class unsent,nodoc plain
```

- The second line in a box is what `checks` holds: "Awaiting ID" is not a status of its own, but `bad` with the reason `nodoc`. "Not sent" and "To check" are worked out from the forms sent.
- `bad` turns back into "To check" when the person sends a new document. "Checked" does not change.
- The original document can be checked without a form, so "Not sent" and "Awaiting ID" can also go straight to "Checked" or "Needs a fix". "Undo the check" goes back to "To check" or "Not sent".
- A new result replaces the one before it, with its remark. There is no history.

**Helpers**

```mermaid
sequenceDiagram
  participant M as Manager's browser
  participant W as Worker
  participant A as WCA
  participant D as D1
  participant H as Helper's browser
  Note over M: opens the staff page
  M->>W: GET …/wcif
  W->>A: private WCIF, with the manager's token
  A-->>M: names and birth dates (the Worker passes them on unread)
  M->>W: PUT …/birthdates, first-timers only
  W->>D: replaces the copy, if there are helpers
  Note over H: every 20 seconds
  H->>W: GET …/competitions/:id
  W->>D: reads the copy
  D-->>H: birth dates (through the Worker)
```

- A code works once, within 24 hours. In a link it comes after `#`, so it never reaches the server's logs. It is used only when the helper presses the button, so link previews in chat apps cannot use it up.
- WCA gives birth dates to managers only. When a manager opens the page or adds a helper, their browser saves a copy for the helpers. The refresh every 20 seconds does not fetch them again, so helpers do not see the birth date of someone who registers later until a manager opens the page again.

**Limits**
- WCA's large answers are passed to the browser unread, because parsing them could go over the free plan's 10 ms of CPU time per request.

**Pages**

All screens of the form are in `index.html`, and those for staff in `staff.html`. The script shows one at a time. The lower line in a box is its `id` or class in the code.

The competitors' form:

```mermaid
flowchart TD
  home["Choose a competition<br>home"]
  closed["Closed<br>closed"]
  s1["Step 1: choose a name<br>step1"]
  shoot["Step 2: take the photo<br>step2, shoot"]
  look["Step 2: is it readable<br>step2, look"]
  s3["Step 3: check and send<br>step3"]
  done["Sent<br>done"]
  qr(["Scans the QR code"]) --> s1
  home -->|"chooses one"| s1
  qr -.->|"too late"| closed
  s1 -->|"a name, or not listed"| shoot
  shoot -->|"has a photo"| look
  look -->|"uses it"| s3
  s3 -->|"sent"| done
  done -->|"someone else"| s1
```

- Going back is not drawn: step 3 goes to step 2, step 2 to step 1, and the other screens have a link to choose a competition.
- The link of a competition that does not exist, is cancelled or is not in Thailand does not open step 1: a cancelled one goes to `closed`, the others to `home`.
- A reload during step 2 or 3 comes back to taking the photo, with what was typed.

The staff page:

```mermaid
flowchart TD
  login["Sign in<br>login"]
  list["The list<br>desk"]
  person["One person<br>panel"]
  draft["What does not match, remark<br>draft"]
  qr["Competition QR<br>qr"]
  main["Helpers<br>helpers-main"]
  add["Add a helper<br>helpers-add"]
  code["The helper's code<br>helpers-code"]
  login -->|"WCA or a code"| list
  list --> person
  person -->|"no match, no document, remark"| draft
  list --> qr
  list -->|"managers"| main
  main --> add
  add -->|"no account"| code
  main -->|"new code"| code
```

- Going back is not drawn: every screen closes to the one before it, except that `helpers-code` always goes to `helpers-main`.
- A wide screen shows the list and the person side by side. On a phone the person covers the list, and saving a result goes back to the list.
- The guide (`guide`) opens on top, from the sign-in page, the account menu and a person.
- When the sign-in runs out or access is removed, every screen goes to `login`.

Rules for every page:

- The security headers allow no inline scripts or styles, and no `data:` images. Put an icon in its own file, like `user.svg`.
- The phone's back button closes one thing at a time, like the bar at the top (`followBack` in `public/dom.js`). Count a new step or dialog in the `depth` that its page gives. Add it to the diagram above too.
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

When you add a table or column, change the diagram under [Database](#database) too.

Add a new numbered file to `migrations/`. Never edit one that has been deployed. `npm run deploy` applies new files before it uploads the code, so the old code runs against the new tables for a moment: add columns with a default, and do not rename or drop what the live code still uses.

### Personal data

Whoever stores something new about a person has to change all of these together:

1. `src/cleanup.js`, so that it is deleted on time
2. `test/deletion.test.js`
3. `public/privacy.html` and its English
4. The table in [operations](operations.md#what-is-stored-and-for-how-long)
5. What is deleted, and when, in `public/guide.html`

### These documents

Every document exists in Thai (`.th.md`) and English (`.md`). Change both. The guides for checkers and managers are [on the site](#the-guide-on-the-site). Diagrams are written in Mermaid, which GitHub draws: change the labels in both files. If you add pictures, take them only from `npm run demo`, never from the live site.

## Tests

`npm test` runs the real Worker on your computer against made-up data. It uses the same ports as the demo, so stop the demo first.

| File | What it checks |
|---|---|
| `test/app.test.js` | The API, access, codes, translations, the Excel file and the nightly job |
| `test/deletion.test.js` | What is deleted on which day |
| `test/data-deletion.md`, `test/dark-mode.md` | Lists of cases with results, in Thai |

There are no automated tests of the pages. After changing one, go through it in the demo: Thai and English, light and dark, 320 px wide, and the phone's back button.
