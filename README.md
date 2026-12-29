# WCA first-timer form

[ไทย](README.th.md) | English

Verifies the identity of first-time competitors at WCA competitions in Thailand (WCA Regulation 2e). It replaces a Google Form, and works in Thai and English.

**Live site:** https://first-timer.thailand-check-in.workers.dev

> The form for competitions in Thailand is only at this address. Anyone may copy the code, so check the address before you send a photo of your document. A site at another address is run by someone else, who is responsible for its data.

- **Competitors** scan a QR code, pick their name, take a photo of their document and send it. They do not sign in.
- **Delegates and organizers** sign in with WCA on `/staff`, compare the document with the WCA details, and record the result. They can add helpers for one competition.
- **Helpers** check documents too, but see no emails or phone numbers. They sign in with WCA or with a code.

Photos and details are deleted automatically within 30 days after the competition, and results within 90.

## Documents

| You are | Read |
|---|---|
| Checking documents at the venue | [Guide for checkers](https://first-timer.thailand-check-in.workers.dev/guide) |
| A delegate or organizer | [Guide for delegates and organizers](https://first-timer.thailand-check-in.workers.dev/guide#manager) |
| Changing the code | [Development](docs/development.md) |
| Looking after the live site | [Operations](docs/operations.md) |
| Setting up a site for your own country | [A site for another country](docs/new-country.md) |

## Try it with made-up people

Needs Node.js 22.19 or later, and no Cloudflare or WCA account.

```
npm install
npm run demo
```

Then open http://localhost:8787/?c=TestCubeOpen for the form, or http://localhost:8787/staff for the staff page.

## Licence

[MIT](LICENSE)
