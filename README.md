# ExpiryTrack

An interactive portfolio demo for tracking product batches and reviewing expiry dates. Add stock, update quantities, explore upcoming expiry and preview monthly reminders from one responsive interface.

**[Open the live demo](https://expirytrack-demo.vercel.app/)** | [Source code](https://github.com/MuhdArshadd/ExpiryTrack)

**Try it:** open the dashboard -> add a batch -> check the saved record -> preview an Email or Telegram update.

## What you can try

- **Batch tracking:** create separate records for the same SKU when expiry dates differ.
- **Flexible expiry:** exact date, month and year, or an estimate from the date checked.
- **Stock management:** edit, mark sold out, delete/restore and archive expired stock as disposed.
- **Review tools:** dashboard totals, product/SKU search, status/month filters and expiry views.
- **Newest first:** All Records defaults to newest added. Saving offers an eight-second confirmation with a link to the record; navigation happens only after clicking.
- **In-app alerts:** read and mark alerts through the bell; read state survives refresh.
- **Reminder showcase:** one Preview reminder button opens Email and Telegram tabs. Try current inventory, nothing due or empty-stock scenarios.
- **Portable data:** export a CSV or reset the demo to its fictional samples.
- **Responsive layout:** desktop tables and phone-friendly record cards.

## Demo boundaries

This repository is the **public frontend showcase**, based on an inventory workflow implemented separately with Google Apps Script and Sheets. It contains no production backend or client connection.

All records, settings and alerts are saved in `localStorage` under `expirytrack:portfolio:v1`. Your changes stay in this browser and origin after refresh; they are not shared with other visitors or devices. Clearing site storage or resetting the demo removes them. Use fictional data only.

Email addresses displayed in previews are fictional. No email is sent, no Telegram bot is contacted and no job runs while the page is closed. In production the monthly stock check-in runs on the 1st, including empty/no-due updates; here it is simulated on demand. The optional Telegram image is an **anonymous illustration**, not a screenshot or proof of delivery.

## Technology

| Layer | Tools |
| --- | --- |
| Interface | React 19, TypeScript, Lucide icons |
| Styling | Tailwind CSS 4 and custom responsive CSS |
| Build | Vite 8 |
| Persistence | Browser localStorage |
| Hosting | Static Vercel deployment |

```text
Visitor -> React interface -> validation and date rules -> localStorage
                          -> Email / Telegram preview (browser only)
```

Month-only records use the start of their month for reminders and become expired after the month ends. Estimated expiry is calculated from Date checked. Sold-out, deleted, disposed and expired batches do not appear in upcoming-reminder lists.

## Run locally

Use Node.js 22.12+ (or a newer supported even-numbered release) and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. No environment variables, accounts or API keys are required.

```sh
npm run check    # TypeScript
npm run build    # TypeScript + production bundle in dist
npm run preview  # Serve the built bundle locally
```

## Deploy on Vercel

Import [this repository](https://github.com/MuhdArshadd/ExpiryTrack) into Vercel. Select Vite, with the repository root as the root directory. The included `vercel.json` uses:

| Setting | Value |
| --- | --- |
| Install command | npm ci |
| Build command | npm run build |
| Output directory | dist |

No secrets or environment variables are needed. A connected Vercel Git project can redeploy new commits to `main`. The live demo is available at https://expirytrack-demo.vercel.app/ .

## Project map

```text
src/main.tsx            Navigation, dashboard, filters and confirmations
src/RecordForm.tsx      Batch form and accessible dialog
src/InventoryList.tsx   Record tables/cards
src/ReminderSettings.tsx Alert preferences, CSV export and reset
src/DemoDigest.tsx      Email/Telegram simulation and example image
src/repository.ts       Local persistence and record lifecycle
src/domain.ts           Validation, transitions and alert generation
src/inventory.ts        Types, date/status rules and fictional seed data
src/styles.css          Shared styles and responsive layout
public/                 Anonymous illustrations and app icon
scripts/                Portable browser smoke check
```

## Validation

The build and local desktop/mobile-sized Chromium checks passed on 10 December 2026. Checks cover newest-added persistence, click-only navigation, timer expiry and continued progression on hover, channel/scenario previews, image disclosure and horizontal containment. Browser emulation does not establish physical-device or Safari compatibility.

To repeat the browser check with an independently installed Playwright runtime:

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run dev -- --host 127.0.0.1 --port 4177
# In another terminal:
node scripts/smoke.mjs
```

## Privacy

No passwords, bot tokens, chat IDs, client email addresses, production project IDs or original private screenshots are required or included. Temporary files, private assets, local configuration, environment files and build output are excluded from version control. Keep them excluded when adding features.
