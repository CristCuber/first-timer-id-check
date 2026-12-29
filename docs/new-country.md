# A site for another country

[ไทย](new-country.th.md) | English

For a delegate who wants this site for their own country, and whoever helps them with the technical part. It goes from an empty computer to a site that is open. The site in this repository is the one for Thailand; yours is separate, with its own address, data and sign-in.

You may use, change and share the code under the [MIT licence](../LICENSE): keep the file `LICENSE` in your copy. There is no warranty. You are responsible for your own site and its data.

If you need help, contact the maker through their GitHub account, [CristCuber](https://github.com/CristCuber), or ask in the [issues](https://github.com/CristCuber/first-timer-id-check/issues) of the repository. Never put personal data or secrets there.

## 1. Is it for you?

- One site is for one country and one time zone. A country with several time zones would need changes in the code.
- A site is in English, and in one other language if you want. Languages written from right to left do not work yet.
- Only delegates and organizers of a competition on the WCA website can see its forms, and the helpers they add.
- Someone has to look after the site: answer requests about personal data, and fix it when something breaks. It is best to have two people with access.
- That person should be able to use a terminal and git, and edit text files. No programming is needed, unless your rules differ from those in [part 5](#5-the-rules-for-checking).

## 2. What you need

- **A person who is responsible for the data.** Their name and email address are in the privacy notice.
- **The law on personal data in your country.** The site keeps photos of identity documents, also of children. Find out what allows you to do that, what people may ask for, which authority takes complaints, and whether the data has to stay in a certain region. This document cannot tell you: ask someone who knows the law there.
- **A Cloudflare account.** The site is made for the free plan. Turning on R2, where the photos are, goes through a checkout, also for the free amount.
- **A WCA account,** to make the application for signing in.
- **A computer** with git and Node.js 22.19 or later.

> **Stay on Cloudflare's free plan, or change the dates of deletion first.** On the free plan a deleted row can be restored for 7 days, and the promise to delete within 30 and 90 days counts on that. On the paid plan it is [30 days](https://developers.cloudflare.com/d1/reference/time-travel/), so the promise would not be true. The dates are in `src/dates.js`; see [what is stored, and for how long](operations.md#what-is-stored-and-for-how-long).

## 3. Set your country

Copy the code, with its history, to a repository of your own. Make an empty one first:

```
git clone https://github.com/CristCuber/first-timer-id-check.git
cd first-timer-id-check
git remote rename origin upstream
git remote add origin <address of your repository>
git push -u origin main
```

Then try it, with made-up people and without any account:

```
npm install
npm run demo
```

### Every value to change

| File | What | Write |
|---|---|---|
| `public/config.js` | `COUNTRY` | Two letters, as WCA writes it, such as `"DE"` |
| | `TIME_ZONE` | A name from the [IANA list](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones), such as `"Europe/Berlin"` |
| | `NIGHTLY_UTC_HOUR` | When old data is deleted, in UTC. Choose an hour soon after midnight in your country. Where there is summer time, it moves by an hour. |
| | `LANGUAGE` | The language beside English, such as `"de"`, or `null` for English only |
| | `EMAIL` | The address for questions about personal data |
| | `ALERT_LANGUAGE` | The language of the messages in Discord: `"en"` or `"th"` |
| | `POSTER` | The lines above the QR code. The first is the largest. |
| | `TUTORIAL` | The guide for first-time competitors, linked on the last page of the form. See below. |
| | `TEXTS` | See below |
| `public/theme.js` | `other` | The same as `LANGUAGE` |
| `wrangler.jsonc` | `crons` | The same hour as `NIGHTLY_UTC_HOUR`: `"0 18 * * *"` is 18:00 UTC |
| | `database_id` | From [part 4](#4-put-it-online) |
| `public/index.html` | `<title>` and `<noscript>` | In your language, or in English. See [the languages](development.md#the-languages). |

If your site has another language, translate its file as [the languages](development.md#the-languages) says.

### The texts in `config.js`

Each text is in English, and in your language if you have one. This is how one looks for a site in English and German:

```js
owner: {
  de: "<name of the person who is responsible>",
  en: "<name of the person who is responsible>",
},
```

| Name | What it says |
|---|---|
| `owner` | Who is responsible for the data |
| `law` | What in your law allows you to use the data |
| `storage` | Where Cloudflare keeps the data. It has to agree with the region you choose in part 4. |
| `rights` | What people may ask for, and the authority that takes complaints |
| `documents`, `checkerDocuments` | Which documents you accept, for competitors and for checkers |
| `cover`, `checkerCover` | What competitors may cover in the photo, for both |

Do not translate the texts of Thailand: the law, the authority and the region are different in your country.

### The guide for competitors

`TUTORIAL` in `config.js` has one link for each language. `en` is WCA's own PDF. Add one in your language if there is a good one, and take out the one in Thai:

```js
export const TUTORIAL = {
  de: { kind: "video", url: "https://…" },
  en: { kind: "pdf", url: "https://documents.worldcubeassociation.org/edudoc/competitor-tutorial/tutorial.pdf" },
};
```

`kind` is `"video"`, `"pdf"` or `"page"`. The form shows it under the link, with the language. Without a link in your language, everyone gets the English one. Read the guide again when the WCA Regulations change.

### See if something is left

```
npx playwright install chromium webkit
npm test
```

It fails when the site still has the name, address, law, database or language of the one for Thailand, when a translation is missing, or when two files do not agree. Before part 4, only the database is left. `npm run deploy` checks the name, address, law and database again, and stops if one is left. It cannot tell whether a text is right.

## 4. Put it online

1. `npx wrangler login`
2. Choose where the data is. It cannot be changed later, only by making a new database and bucket.
   - **A region that is near:** add `--location` and one of `weur`, `eeur`, `apac`, `oc`, `wnam`, `enam` to both commands below. This is a hint, not a guarantee.
   - **Only within the EU:** add `--jurisdiction eu` to both commands instead, and `"jurisdiction": "eu"` to the bucket in `r2_buckets` in `wrangler.jsonc`. The commands for photos in [operations](operations.md) then need `--jurisdiction eu` too. This is about where the data is stored; the code of a Worker can still run elsewhere. See Cloudflare on [D1](https://developers.cloudflare.com/d1/configuration/data-location/) and [R2](https://developers.cloudflare.com/r2/reference/data-location/).
3. `npx wrangler d1 create first-timer`, with the region. If it offers to change the configuration, say no. Put the `database_id` it prints into `wrangler.jsonc`, in place of the one that is there.
4. Turn on R2 in the Cloudflare dashboard (Storage & databases > R2), then `npx wrangler r2 bucket create first-timer-photos`, with the region. Leave public access off.
5. `npm test`, then `npm run deploy`. It prints the address of the site. From now on the form is open for the competitions in your country, so the privacy notice has to be right before this step.
6. Create an application at https://www.worldcubeassociation.org/oauth/applications with the redirect URI `<site address>/auth/callback` and the scopes `public manage_competitions`.
7. Store the secrets. Each command asks for the value:
   - `npx wrangler secret put WCA_CLIENT_ID`
   - `npx wrangler secret put WCA_CLIENT_SECRET`
   - `npx wrangler secret put SESSION_SECRET` (any long random text, such as the output of `openssl rand -base64 32`)
8. [Set up Discord](operations.md#set-up-discord) if you want alerts.
9. Change the address of the site for Thailand to yours in `README.md` and `docs/`. This finds it: `git grep thailand-check-in`. In [operations](operations.md), the commands that show a time say `+7 hours`, which is Thailand: change it to your own.

## 5. The rules for checking

The guide on the site tells checkers what to do. These are choices that were made for Thailand. Read the whole guide at `/guide`, compare it with the current [WCA Regulations](https://www.worldcubeassociation.org/regulations/) and with how competitions work in your country, and decide on each one:

| What the site says now | Where it is |
|---|---|
| Which documents are accepted. If there is no other, a birth certificate is fine. | `TEXTS` in `config.js`, and the guide |
| The document has the name in English. If not, the competitor or a parent confirms the spelling. | `TEXTS` in `config.js`, and the guide |
| People are checked with the photo they sent. If it is unclear, they send a new one, and can compete if that has to wait. The original is needed only when there are doubts. | The guide, and the last page of the form |
| Someone who has a document but has not sent the form fills it in first, so that there is a photo to look at later | The guide and the staff page |
| Someone without a document and without a photo can compete after saying their name and birth date, and sends the document later | The guide, and the button “No document with them” |
| Someone whose details do not match can compete, and the delegate corrects them on WCA later | The guide, and the button “Does not match, needs a fix” |
| Name, nationality and birth date are compared, and gender is not | The guide, the form and the staff page |
| A parent or guardian helps a child with the form | The form |
| Someone who is not on the list, at a competition without registration at the venue, is asked first whether they have registered. They can still send the form, and the result waits until a delegate or organizer confirms the registration. | The guide and the form |
| The form closes at the end of the day after the competition | The code |
| Photos and details are deleted within 30 days, and results within 90 | The code, and many texts |

- To change what the guide says, edit `public/guide.html` and the same text in the language files, as [texts](development.md#texts) says.
- A rule that a button or the code depends on takes a programmer. For the days, see [what is stored, and for how long](operations.md#what-is-stored-and-for-how-long).

## 6. Before you open it, and after

### Before you open it

- [ ] `npm test` passes.
- [ ] Someone who speaks the language has read every page: the form, the staff page, the guide and the privacy notice.
- [ ] Someone who knows the law has read the privacy notice.
- [ ] The first page shows the competitions in your country, with the right dates.
- [ ] A delegate can sign in on `/staff` and sees their own competitions only.
- [ ] You have sent a form from a phone with a made-up document, checked it on `/staff`, and [deleted it](operations.md#to-delete-it).
- [ ] The email address in the privacy notice works, and someone reads it.
- [ ] A second person can get into the Cloudflare account, the WCA application and the repository.
- [ ] The morning after, the log of the Worker in the Cloudflare dashboard has a line that starts with `data deleted for:`.
- [ ] The links on the last page of the form open, also the guide in each language.
- [ ] The poster has been printed, and its QR code opens the form.

Start with one small competition, and keep your old way of checking at hand.

### Later

Read [operations](operations.md): how to deploy, what to do when something is wrong, and what to do when someone asks for their data.

To get changes from this repository:

```
git fetch upstream
git merge upstream/main
npm install
npm test
```

Keep your own version of `public/config.js`, `wrangler.jsonc` and the `other` in `public/theme.js` when git asks, but look for new values in them. A new text shows in English until you add it to your language file, and `npm test` names it. Do not deploy while documents are being checked at a competition.
