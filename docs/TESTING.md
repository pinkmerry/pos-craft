# Test results

## Latest run (POS Craft 0.7.1, Jan 1, 2027)

All on Cloudflare's own local runtime (`npx wrangler dev`, local D1), each on a fresh, empty database.

| Test | What it covers | Result |
| --- | --- | --- |
| `scripts/test-install.cjs` | Setup, connect devices, staff, phone order, pickup TV, test mode off, install as an app | 56/56 |
| `scripts/test-sales.cjs` | Service charge, VAT, receipts on both sides, counter sales, Sales tab and CSV, rewards on and off, slides, points rules, cheating totals refused | 50/50 |
| `scripts/test-tables.cjs` | Restaurant: table codes, many tables at once, one bill per table, Close table clears every guest phone, order history on Me, LIFF table links | 45/45 |
| `scripts/test-security.cjs` | What a customer phone, a stranger or a stale tablet must not do: shop-only order fields, made-up discounts and points, coupons, earning twice, table code bypass, stale writes, Close table with an unseen order, removing a table with a bill, slides and menu colours, every line priced from the menu (built-in, the owner's edits and dishes, sizes, oat milk, toppings), hidden, sold-out and paused, sign-in limits, huge bodies | 38/38 |
| `scripts/test-slip.cjs` | Slip check with stand-ins for EasySlip, Thunder and SlipOK: only the owner sets it, the key never shows anywhere, wrong amount, wrong receiving account, bank not ready, not a slip, someone else's order, a slip used twice, a wrong key (customer told to use the counter, owner sees the error), keeping the key, SlipOK's Branch ID, one slip for a whole table, turning it off, Test connection for each service (right key, wrong key, wrong Branch ID, no bank account added) | 35/35 |
| `scripts/test-line.cjs` | LINE login with a stand-in for LINE, guest orders moving to LINE, sign-in inside LINE's browser, an expired LINE sign-in | all passed |
| `scripts/test-layout.cjs` | Every screen at 10 sizes, 320 px phone to 1920 px screen | 608/608 |
| `scripts/test-qr.cjs` | Every QR code the app draws, read back small and blurred | 15/15 |

Before this run, four reviewers checked the code at the same time, each from one side: security (OWASP), the server
and database, the customer side in a browser, and the store side with Shop setup, QR posters and the QR library.
Everything they proved is fixed in 0.6.4 and covered by a check above. Since 0.6.5 the server also prices every line from the menu and refuses paused and sold-out orders. What was left for
later: opening hours are checked on the phone, the customer screens are in English, and first-run setup is open until you finish it (set
`SETUP_CODE` to lock it, see CLOUDS.md).

The live test shop on Cloudflare was also checked by hand in Chrome and in LINE on a phone.

The sections below describe each test. The table under *Every cloud* is from v0.3 (Dec 28, 2026).

## The install test, step by step

Each run started from a fresh `git clone` of this repository and an empty database, then ran
`scripts/test-install.cjs` in headless Chromium. The test acts like the people who would really do it:

1. The owner opens the new address and meets the setup wizard (and, with Supabase, the SQL step).
2. Owner types the shop name and two branches, sets the password (a mismatched one is caught), finishes setup.
3. Owner makes a connect-device code; its QR is read back with a QR reader like a camera would.
4. Owner opens the store QR posters; the poster for branch 1 is read back as that branch's link.
5. A counter iPad (820 × 1180) opens the connect-device link and lands on the store screen, live.
6. A customer phone (390 × 844) opens the branch poster link and orders a drink tap by tap, PromptPay (pretend).
7. The order reaches the iPad with its pickup code; staff tap Start; the phone sees "making".
8. A second phone sees the order in the queue without the pickup code or customer; it cannot change the menu or cancel
   someone else's order; opening the store side sends it to sign-in; a wrong owner password is refused.
9. The owner opens the pickup TV for branch 1 and sees the order number.
10. The owner removes the iPad; the iPad loses the store screens.
11. The phone shows the shop's own name, pickup only (no delivery), no demo switches; the TV shows the shop name and address.
12. Test mode off: the phone sees only PromptPay and Pay at the counter, the order shows To pay, the server will not let
    a phone mark its own order paid, and staff tap Mark paid on the iPad.
13. The phone app is installable and opens with no internet.
14. No script errors on any device.

`scripts/test-line.cjs` then checks LINE login with a stand-in for LINE (`scripts/mock-line-verify.cjs`): the owner
saves a LIFF ID, a phone inside LINE is signed in at once and greeted by name, joins as a member with its LINE name,
a second phone in a web browser taps Log in with LINE and gets the same member card, and Shop setup lists the LINE
customer and makes the rich menu picture.

## Every cloud (v0.3, Dec 28, 2026)

| Where it ran | How | Result |
| --- | --- | --- |
| Cloudflare Workers + D1 (v0.3) | `npm install`, `npx wrangler dev` (Cloudflare's own local runtime, local D1) | 45/45, LINE 13/13 |
| Docker (SQLite file) | `docker compose up -d --build`; data still there after a restart | 31/31 |
| Supabase | `server/node.js` with SUPABASE_URL/SUPABASE_SECRET_KEY against local Postgres 16 + PostgREST 12 (the engine behind Supabase's REST API), schema pasted from `app/supabase-schema.sql` | 33/33 |
| Netlify Function + Supabase | `netlify/functions/api.mjs` called the way Netlify calls it, same database | 31/31 |
| Vercel Function + Supabase | `api/index.js` called through `vercel.json`'s rewrite, same database | 31/31 |
| Plain web host, no server (v0.3) | `python3 -m http.server` on `app/`: one-device demo, setup page explains it, demo QR works | 6/6 |
| Cloudflare deploy check | `npx wrangler deploy --dry-run`: bundles, finds the D1 and assets bindings | OK |

## Not tested yet (needs real accounts or devices)

- Pressing the real Deploy buttons: needs a public GitHub repository and Cloudflare, Netlify or Vercel accounts.
- A real Supabase project (the new `sb_secret_` keys go in the `apikey` header, as Supabase documents).
- AWS, Alibaba Cloud and Google Cloud: the guides use the tested Docker image, but no cloud account was used.
- Real iPhones, iPads, Android tablets, the LINE in-app browser and a TV browser (the live Cloudflare test shop is checked by hand).
- Docker, Supabase, Netlify and Vercel rows are from v0.2; v0.3 changed only the shared server file and the app.

## Layout on every screen size

`node scripts/test-layout.cjs http://127.0.0.1:8787` (after `test-install.cjs` set up the shop) opens every customer screen, every store tab, the order screen, Shop setup and the QR posters at 10 sizes, from a 320 px phone to a 1920 px screen. It checks that nothing is wider than the screen, no button text is cut off, the middle of each long screen scrolls, and its bottom can be reached.

## Receipts, service charge, VAT and sales

`node scripts/test-sales.cjs http://127.0.0.1:8787` (fresh database) sets a 10% service charge, VAT and a Tax ID in Shop setup,
orders as a customer, checks the bill and the receipt online on both sides, makes counter sales by cash and by PromptPay (the
QR shows first and counts as paid only after staff check the slip), hands over an unpaid order, checks the Sales tab and the CSV,
then does the same as a restaurant with a table bill, and checks that a service charge of 0 stays 0.

## QR codes are easy to scan

`node scripts/test-qr.cjs` (no server) draws every kind of QR the app makes (table and takeaway posters, receipts, table bills,
PromptPay, device pairing, LINE) the way the app draws them, shrinks each to 3 px per module, blurs it a little and reads it back.
It also checks that every QR in the app has a 4-module quiet zone and that live shops show no fake QR picture.
