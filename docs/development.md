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
| http://127.0.0.1:8790/be-helper | Makes the next sign-in the helper. `/be-organizer` and `/be-delegate` work the same way. |
| http://localhost:8787/__scheduled | Runs the nightly job |
| http://127.0.0.1:8790/messages | What would have been sent to Discord |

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
  worker -->|"alerts"| discord["Discord"]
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
| `src/deletions.js` | Deleting what one person sent, for delegates |
| `src/alert.js` | Messages to the maintainer in Discord |
| `src/cleanup.js`, `src/dates.js` | What is deleted, and on which day |
| `public/form.js` | The competitors' form |
| `public/staff.js` | The staff page: signing in, loading, the back button, QR code, Excel and guide |
| `public/staff-state.js` | What the parts of the staff page share: the state and small helpers |
| `public/staff-list.js`, `staff-person.js`, `staff-erase.js`, `staff-helpers.js` | Its parts: the list, one person and their result, deleting, the helpers |
| `public/guide.html`, `public/guide.js` | The guide: a page of its own, and a window on the staff page |
| `public/config.js` | What differs in each country: the country, its time zone, the hour of the nightly job, the language beside English, the guide for competitors, and the texts. The server reads it too. |
| `public/time.js` | Days and times in that country, for the server and the pages |
| `public/dom.js`, `public/lang.js`, `public/lang/th.js` | Shared helpers, language switching, the Thai texts |
| `public/version.js` | The version on the first page of the form and of the staff |
| `public/xlsx.js` | Writes the Excel file in the browser |
| `public/icon.svg` | The site's icon. `favicon.ico` (16 and 32 px) and `apple-touch-icon.png` (180 px, square corners) are made from it: change all three together. |
| `public/_headers` | Security headers |
| `migrations/` | The database, in numbered steps |
| `types/` | The shape of the data, for `npm run check`. Not part of the live site. |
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
| `POST /api/staff/competitions/:id/deletions` | Delegates | Hides what one person sent, to be deleted later |
| `DELETE /api/staff/competitions/:id/deletions/:id` | Delegates | Takes that back |

Managers are the delegates and organizers of a competition. Delegates here are those that WCA names for the competition, without trainees.

## Database

| Table | One row is |
|---|---|
| `competitions` | Name and last day, copied from WCA and refreshed after an hour |
| `submissions` | One sent form. The photo is in R2 under `<competition>/<id>.jpg`. |
| `checks` | The latest result for one person. `person_key` is `u<WCA user ID>`, or `s<submission ID>` for someone not on WCA's list. |
| `staff_access` | A competition that a signed-in person manages, until their sign-in runs out |
| `helpers` | A helper at one competition. Those with a code have a negative `user_id`. |
| `birthdates` | Birth dates for helpers to see. Exists only while the competition has helpers. |
| `deletions` | What a delegate asked to delete. When it is done, `person_key` is emptied and the rest stays as a record. |

```mermaid
erDiagram
  competitions ||--o{ submissions : "competition_id"
  competitions ||--o{ helpers : "competition_id"
  competitions ||--o{ birthdates : "competition_id"
  competitions ||..o{ checks : "competition_id"
  competitions ||--o{ deletions : "competition_id"
  competitions |o..o{ staff_access : "competition_id"
  deletions |o..o{ submissions : "deletion_id"
  checks |o..o{ submissions : "person_key"
  competitions {
    TEXT id PK
    TEXT name
    TEXT end_date
    INTEGER refreshed_at
    INTEGER alerted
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
    TEXT deletion_id "empty if not being deleted"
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
    INTEGER delegate "0 or 1"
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
  deletions {
    TEXT id PK
    TEXT competition_id FK
    TEXT person_key "empty when done"
    INTEGER forms
    INTEGER with_check "0 or 1"
    INTEGER asked_by_id
    TEXT asked_by_name
    INTEGER asked_at
    INTEGER delete_at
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
| Delete what one person sent, and take that back | – | – | – | Delegates only |
| Which competitions | Those in Thailand | One | Every one they were added to | Every one they manage on WCA |
| Until | The end of the day after the last day (the form closes) | The end of the day after the last day | Day 22 after the last day | 45 days after the first day (`managed` in `src/wca.js`) |

- Access is decided by WCA's list of competitions that the person manages (`managed_by_me`), and each competition must also name them as a delegate or organizer (`managed` in `src/wca.js`). If WCA ever ignored the filter, nobody would get the competitions of others. Do not decide it by requesting the private WCIF: WCA answers people who may not see it with status 200 and the public version.
- Helpers are looked up on every request, so that removing one works at once.
- What someone typed in the form but has not sent stays in their tab's `sessionStorage`, so that a reload does not lose it. It goes when they send it, go back to choose another name or close the tab. What is older than 30 minutes is not filled in again: it is deleted the next time the form opens. The photo is never stored there. The privacy notice says so too.
- The staff member's WCA token is kept only in an encrypted cookie in their browser, never in the database.

**What people send**
- Anyone can pick any name, so sending the form again adds a version and never replaces the first. Staff see all versions.
- Only competitions in the country set as `COUNTRY` in `public/config.js` are accepted. The server and the form both check it. Otherwise anyone could fill the free storage with photos for competitions all over the world.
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
- `bad` turns back into "To check" when the person sends a new document. "Checked" does not change, so the guide has checkers wait for the new photo before they save a result.
- A photo that is unclear, when a new one has to wait, is `bad` with the reason `other` and a remark. It has no status of its own.
- The guide has people fill in the form first, but a result can be saved without one, for those who cannot. So "Not sent" and "Awaiting ID" can also go straight to "Checked" or "Needs a fix". "Undo the check" goes back to "To check" or "Not sent".
- A new result replaces the one before it, with its remark. There is no history.

**Deleting one person's data**

```mermaid
flowchart LR
  ask["A delegate asks"] --> hidden["Hidden from everyone<br>at least 24 hours"]
  hidden -->|"a delegate cancels"| back["As before"]
  hidden -->|"01:00"| gone["Deleted for good"]
  classDef hold fill:#ffd91a,stroke:#14182b,color:#14182b
  classDef red fill:#b3261e,stroke:#b3261e,color:#ffffff
  class hidden hold
  class gone red
```

- The server asks WCA for the delegates again for every deletion (`delegateIds` in `src/wca.js`), because the sign-in can be two hours old. When WCA does not answer, nothing is deleted. Cancelling does not need WCA.
- Hiding is done by the queries. Every new query on `submissions` for people to see needs `deletion_id IS NULL`, and one on `checks` has to leave out what `HIDDEN` in `src/staff.js` finds.
- A result that is saved after the delegate asked is a new one: it is shown, and it stays.
- A form sent later is not part of the deletion either.
- Deleting always takes the birth date and the text of the remarks with it. The result goes only if the delegate chose that, or if the person is not on WCA's list.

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

**Alerts**
- `DISCORD_WEBHOOK` is optional. Without it nothing is sent.
- A message goes out when a competition reaches 200, 500, 900 and `MAX_PER_COMPETITION` forms, once for each, and whenever a delegate asks for a deletion. `competitions.alerted` holds the last step.
- Messages never say anything about a competitor. What people do on the site does not wait for Discord, and does not fail with it.
- The bar on the staff page is worked out in the browser (`drawFlood` in `public/staff-list.js`): more than 50 forms, and more than 3 for each first-timer.

**Limits**
- The limits on sending and on trying codes count by IP address, and with IPv6 by /64 network (`sender` in `src/http.js`), because one connection has a whole network of addresses.
- WCA's large answers are passed to the browser unread, because parsing them could go over the free plan's 10 ms of CPU time per request.

**Pages**

All screens of the form are in `index.html`, and those for staff in `staff.html`. The script shows one at a time. The lower line in a box is its `id` or class in the code.

The competitors' form:

```mermaid
flowchart TD
  home["Choose a competition<br>home"]
  closed["Closed<br>closed"]
  s1["Step 1: choose a name<br>step1"]
  ask["Step 1: have you registered<br>ask"]
  shoot["Step 2: take the photo<br>step2, shoot"]
  look["Step 2: is it readable<br>step2, look"]
  s3["Step 3: check and send<br>step3"]
  done["Sent<br>done"]
  qr(["Scans the QR code"]) --> s1
  home -->|"chooses one"| s1
  qr -.->|"too late"| closed
  s1 -->|"a name, or not listed"| shoot
  s1 -->|"not listed, and no registration at the venue"| ask
  ask -->|"has registered"| shoot
  shoot -->|"has a photo"| look
  look -->|"uses it"| s3
  s3 -->|"sent"| done
  done -->|"someone else"| s1
```

- Going back is not drawn: step 3 goes to step 2, step 2 and `ask` to step 1, and the other screens have a link to choose a competition.
- The link of a competition that does not exist, is cancelled or is not in Thailand does not open step 1: a cancelled one goes to `closed`, the others to `home`.
- `ask` opens only when WCA says that people cannot register at the venue (`on_the_spot_registration` is `false`) and its list of names has loaded. Otherwise “My name is not listed” goes straight to the photo. It warns and never stops anyone: someone whose registration is waiting to be accepted is not on the list either. `registration_close` decides what it says.
- The search in step 1 tells people who have a WCA ID that they do not need the form: from 3 letters, when no first-timer matches and at most 3 of the others do.
- A reload during step 2 or 3 comes back to taking the photo, with what was typed.
- `done` has links to other sites, made by `links()` in `form.js` from what the form has already loaded from WCA. They open in a new tab, because coming back would empty the form.
  - **Guide:** `TUTORIAL` in `config.js`.
  - **Groups:** Competition Groups. `registrantId` leads to the person's own page, and those who typed their name get the whole competition. `assignments` says whether the groups are made.
  - **Live results:** by `scoretaking_software`. `internal` is WCA's own site. `wca_live` is WCA Live, which shows only from a week before, as it does not know the competition earlier. Anything else hides the link.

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
  ask["What to delete<br>erase-ask"]
  sure["Type the name<br>erase-sure"]
  login -->|"WCA or a code"| list
  list --> person
  person -->|"no match, no document, remark"| draft
  person -->|"delegates"| ask
  ask --> sure
  sure -->|"waits to be deleted"| list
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

### The staff page

What several parts need to know, such as the competition or the person on the screen, is in the object `state` in `public/staff-state.js`. `types/pages.d.ts` says what each field means. What only one part uses stays in that part.

The parts call each other, for example the list opens a person. So code that runs while a file is loading may only use its own file, `staff-state.js`, `dom.js`, `lang.js`, `time.js` and `config.js`: the other parts may not be ready yet. Inside a function or a button's handler everything can be used. `npm run test:pages` fails if this goes wrong.

### Data that the server and the pages share

`types/data.d.ts` says what every answer of the API, every request and every row holds, and what we read from WCA. When you add or rename a field, change it there first: `npm run check` then lists each place that does not fit.

- The files stay JavaScript. The types are in comments, such as `/** @param {Submission} s */`, and nothing is built.
- A new function needs the types of its parameters, or the check fails.
- It does not know the columns in an SQL text, nor whether WCA still answers like this. The tests and the live site show those.
- On the pages it does not say whether something can be empty, nor whether an element exists. The tests of the pages do that.

### The country and the time

To set up a whole site for another country, follow [a site for another country](new-country.md). This is how it works in the code.

`public/config.js` has the country, the time zone and the hour of the nightly job. Do not write any of them anywhere else: use `today()` and `localTime()` from `public/time.js`, and `startOf()` from `src/dates.js` on the server.

- The hour of the nightly job is in `wrangler.jsonc` as well, because Cloudflare cannot read it from `config.js`. `npm test` fails when the two differ. The hour is in UTC, so summer time moves the job by an hour on the local clock.
- A site has one time zone. A country with several would need one for each competition.
- `TEXTS` holds what the pages say differently in each country, in English and the language of the site: who is responsible, the law, where the data is, people's rights, and the accepted documents. An element shows one with `data-text="<name>"`. `EMAIL`, `POSTER` and `ALERT_LANGUAGE` are for the privacy notice, the poster and the messages in Discord.
- `TUTORIAL` has the link to the guide for first-time competitors, by language. The English one is for everyone whose language has none.
- A text in HTML can say `{country}`, `{nightly}`, the time of the nightly job in the country, and `{version}`, the number in `public/version.js`.
- `npm test` fails when the site is set to another country and still has the name, address, time zone or law of the one for Thailand, or when a site for Thailand with a database of its own still has the name and address. `npm run deploy` checks the same first (`test/before-deploy.js`).
- The rules for checking in the guide, such as competing without a document, are the same for every country. Where they differ, change `public/guide.html`.

### Texts

A text that differs in each country goes in `public/config.js`, in each language of the site: see [above](#the-country-and-the-time). For all others:

1. Write the English in the page or script.
2. Add the Thai to `public/lang/th.js`, with the English as the key. Delete keys that are no longer used. When you change the English, change the key too.
3. Update `TRANSLATIONS.md`, the table in which the texts are reviewed.
4. On a site with another language, add it to that file as well.

Where one English text needs two in Thai, end the key with `#` and a word, such as `Date of birth#document`. In HTML the key then goes in `data-key`.

Apps show the `<title>` of a page for a link, without running the page, so it is as the file has it. It is in English, except on the form, whose link goes to competitors: `<title data-key="First-timer identity check">` holds the Thai. To change the language of a title, write the text of that language there, exactly as in its file, and the English in `data-key`. An English title needs no `data-key`.

`npm test` fails when a text has no Thai, or when a key is not used. Only those who read Thai load `th.js`. `theme.js` chooses the language and hides the page until it is translated; when `th.js` cannot be loaded, the page is in English. The last page of the form shows both languages, if the site has two, and the poster with the QR code every line of `POSTER`.

### The languages

A site is in English, and in one other language if it has one: `LANGUAGE` in `public/config.js`. It is a code such as `"th"` or `"de"`, or `null` for English only. Visitors get the language of their device if the site has it, and English if not. With `null` there are no buttons to change it.

To change the language of a site:

1. Copy `public/lang/th.js` to `public/lang/<code>.js` and translate each text on the right from the English on the left. Keep `{name}` and the like, and the names of buttons in “ ” exactly as they are translated elsewhere in the file. Skip this for English only.
2. Set `LANGUAGE` in `public/config.js`, and `other` in `public/theme.js` to the same. `theme.js` runs before the page is drawn and cannot read `config.js`.
3. In `public/config.js`, write `TEXTS` in English and that language, and `POSTER`. In `TUTORIAL`, take out the link of the language that goes, and add one for the new language if there is a good guide. `ALERT_LANGUAGE` can only be `"th"` or `"en"`.
4. In `public/index.html`, change the `<title>` (see [Texts](#texts)) and the line in `<noscript>`, which shows without JavaScript.

`npm test` finds what is missing or still in Thai. Keep `th.js` on every site: it is the list of all texts, and the page tests press the buttons by their Thai names, whatever the site is set to. Visitors do not load it.

- A text that is missing in the file shows in English.
- Languages written from right to left do not work yet, and there are no plural forms: write “Forms: {n}” where a language needs them.
- Letters that the font Anuphan does not have, such as Japanese, are in the font of the device.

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
3. `public/privacy.html`, its Thai in `public/lang/th.js`, and its texts in `public/config.js`
4. The table in [operations](operations.md#what-is-stored-and-for-how-long)
5. What is deleted, and when, in `public/guide.html`
6. `deleteAsked` in `src/cleanup.js`, so that it goes when a delegate deletes the person's data

### These documents

Every document exists in Thai (`.th.md`) and English (`.md`). Change both. The guides for checkers and managers are [on the site](#the-guide-on-the-site). Diagrams are written in Mermaid, which GitHub draws: change the labels in both files. If you add pictures, take them only from `npm run demo`, never from the live site.

## Tests

Once on each computer, and again after Playwright is updated:

```
npx playwright install chromium webkit
```

`npm test` runs the real Worker on your computer against made-up data. It uses its own ports, so the demo may stay open.

| Command | File | What it checks |
|---|---|---|
| `npm run check` | `src/`, `public/` | Names of fields and functions, with TypeScript. Takes a few seconds. |
| `npm run test:server` | `test/app.test.js` | The API, access, codes, translations, the Excel file and the nightly job |
| | `test/country.test.js` | Days in other time zones, that only `config.js` decides the country, the links in `TUTORIAL`, and that another country does not keep the texts, or the Thai, of the site for Thailand |
| | `test/deletion.test.js` | What is deleted on which day |
| `npm run test:pages` | `test/pages/form.spec.js` | The competitors' form, from choosing a name to the links after sending |
| | `test/pages/staff.spec.js` | The staff page: results, helpers, deleting, the refresh every 20 seconds |
| | `test/pages/looks.spec.js` | Every screen in Thai, English and the language of the site, light and dark: nothing sticks out at 320 px, nothing is untranslated, and text can be read against its background |

`test/data-deletion.md` and `test/dark-mode.md` are lists of cases with results, in Thai.

The tests of the pages use Chromium and WebKit, with the sizes of an Android phone, an iPhone and a computer. They fail on any error in a page, also when the security headers block something.

- To run one: `npm run test:pages -- staff -g "undone" --project=iphone`
- When one fails, its output names a `trace.zip`. `npx playwright show-trace <file>` shows every step.
- Write a new screen into `looks.spec.js` as well.
- `test.fail()` marks a known bug. When the bug is fixed, that test fails until you remove the mark.

Still try these on a real phone: taking a photo with the camera, and Safari on an iPhone. The WebKit of the tests is close to it, but not the same.
