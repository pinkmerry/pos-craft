# POS Craft

Free, open-source ordering and POS for food and drink shops in Thailand: tea, coffee, bakery, kiosk or small restaurant.
Customers order ahead for pickup in LINE or a web browser. The shop runs orders, kitchen screen, counter POS,
pickup TV screen, menu and members from the same app.

> **Status: v0.3 preview.** Phones, the counter iPad, the kitchen tablet and the pickup TV share orders through your
> own database, and store screens need a shop login. Customers can sign in with LINE. Payments: a test mode with
> pretend payment screens, or real mode where customers pay at the counter or by your PromptPay QR and staff tap
> **Mark paid**. Nothing checks the bank automatically yet, so treat it as a pilot, not a finished till.

ภาษาไทย: แอปสั่งอาหารและเครื่องดื่มล่วงหน้าและระบบหน้าร้าน ใช้ฟรี โอเพนซอร์ส ลูกค้าสั่งผ่าน LINE หรือเว็บแล้วมารับที่ร้าน ออเดอร์จากมือถือลูกค้าขึ้นที่ iPad หน้าร้าน
จอครัว และจอเรียกคิวพร้อมกัน ติดตั้งด้วยปุ่มเดียว ไม่ต้องดาวน์โหลดลงคอมพิวเตอร์

## Start here: what you need

| Account | Why | Cost |
| --- | --- | --- |
| [GitHub](https://github.com/signup) | Keeps your own copy of POS Craft | Free |
| [Cloudflare](https://dash.cloudflare.com/sign-up) | Puts it online and keeps your shop's data | Free |
| [LINE Official Account](https://manager.line.biz/) + [LINE Developers](https://developers.line.biz/console/) | Optional: LINE login and a rich menu | Free |

Then follow the step-by-step guide, with what you see on each screen: **[docs/SETUP.md](docs/SETUP.md)**
(ขั้นตอนติดตั้งทีละขั้น ภาษาอังกฤษและไทย). LINE: **[docs/LINE.md](docs/LINE.md)**.

## Cafes and restaurants

Pick the kind of shop at setup. A **cafe** takes orders ahead for pickup at the counter. A **restaurant** also has
tables: each table has its own QR poster, every order shows the table number, all orders at a table go on one bill,
and staff tap **Close table** after the guests pay. Guests get a table bar, a restaurant menu, **My table** (the bill)
and **Call staff**; staff get a floor view of tables and a kitchen screen where cooks tick off each dish. An optional 4-digit table code (given when seating) stops orders
from a photo of the QR. Steps: [docs/SETUP.md](docs/SETUP.md#a-restaurant-with-tables).

## Receipts and sales

Service charge and VAT (included or added) on every order, online receipts the customer keeps on their phone and the
shop prints, and a sales dashboard by day, week and month with top items and payment methods.

## Put your shop online (no download, no computer needed)

Pick one button. It copies POS Craft into your own account and puts it online. Then open your new address and a
setup screen walks you through the rest (shop name, branch, owner password, connect devices).

| | Button | Accounts you need | Database |
| --- | --- | --- | --- |
| **Easiest: everything at Cloudflare** | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/pinkmerry/pos-craft) | Cloudflare + GitHub (both free) | Cloudflare D1, made for you |
| App on Netlify, data in Supabase | [![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/pinkmerry/pos-craft) | Netlify + Supabase + GitHub (all free) | Supabase |
| App on Vercel, data in Supabase | [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fpinkmerry%2Fpos-craft&env=SUPABASE_URL,SUPABASE_SECRET_KEY&envDescription=Your%20Supabase%20project%20URL%20and%20secret%20key%20(Settings%20%3E%20API%20Keys).&envLink=https%3A%2F%2Fgithub.com%2Fpinkmerry%2Fpos-craft%2Fblob%2Fmain%2Fdocs%2FCLOUDS.md%23vercel) | Vercel + Supabase + GitHub (all free to start) | Supabase |
| AWS, Alibaba Cloud, Google Cloud or your own server | Guide: [docs/CLOUDS.md](docs/CLOUDS.md) | That cloud | A file on the server, or Supabase |

You can also keep the app on Cloudflare and the data in Supabase: add two settings after deploying
([how](docs/CLOUDS.md#cloudflare-with-supabase)).

If the Cloudflare button stops with *"Your GitHub authorization has expired"*, fork this repo and use Cloudflare's
**Workers & Pages > Create > Import a repository** page instead: [docs/SETUP.md, plan B](docs/SETUP.md#if-the-button-stops-with-an-error-plan-b).

## Try it on one device first

Download this repo (green **Code** button, then **Download ZIP**), unzip, and put the `app` folder on any plain web host,
or open it with any small web server. With no shop server behind it, POS Craft runs as a one-device demo:
good for a look and for training staff. (The demo shows 21 sample branches; your own shop runs one.)

## Store QR codes

After setup, open **Shop setup > Store QR posters** (`/qr.html`), pick the branch and print. The QR opens the order app
at that branch, locked to it, ready for pickup. It uses your site's own address, so add your own domain before you print.

![Store QR poster](docs/qr-poster.png)

## Updates

Shop setup shows **Up to date**, or that a new POS Craft is ready. Then on your copy's GitHub page press **Actions >
Update POS Craft > Run workflow**, and Cloudflare puts the new version online by itself. Your orders, menu and
members stay as they are. Step by step and what's new: [docs/UPDATE.md](docs/UPDATE.md).

## LINE login and rich menu

Paste one LIFF ID in **Shop setup > LINE** and your shop opens inside LINE with the customer signed in, so member cards
follow them and you keep a customer list. A ready-made rich menu picture and its three links come with it.
Step by step: [docs/LINE.md](docs/LINE.md).

## Payments: test mode or real

At setup (and later in Shop setup or the store's **Admin** tab) the owner picks:

- **Test mode on:** pretend PromptPay, card and wallet screens, so you can try ordering end to end.
- **Test mode off:** customers pay at the counter, or scan a real PromptPay QR with your number and the amount. Each
  order shows **To pay** on the store screen until staff tap **Mark paid**. A phone cannot mark its own order paid.

## Shop devices

The owner signs in with the password set during setup. Counter iPads, kitchen tablets and the pickup TV join with a
**Connect a device** QR code from the owner's screen, so staff never need the password. The owner can remove a device
at any time. Customer phones never see store screens, other people's names or pickup codes. Each staff member can join with their own code under **Shop setup > Staff**, so the owner sees who is signed in where and can remove one person in one tap.

## What is free and what is paid

| Free (this repo) | POS Craft Pro (hosted, monthly) |
| --- | --- |
| 1 shop with 1 branch, customer ordering for pickup | Many branches with one owner view |
| Orders, kitchen screen, counter POS, pickup TV screen | LINE campaigns and broadcasts to member segments |
| Menu editor, sold-out, pause store, store QR posters | Order-ready messages in LINE |
| Members, points, coupons; LINE login, rich menu picture | Member segments and coupons by segment |
| PromptPay QR or pay at the counter, staff mark paid | Payment gateway with auto-confirm and refunds |
| Install as an app, opens offline | Sales reports, export, backups, support |

Pro modules are not in this repo. See [COMMERCIAL.md](COMMERCIAL.md).

## Roadmap

- **Done in v0.3:** pickup only (delivery screens removed), the shop's own name everywhere, LINE login (LIFF) with a
  rich menu picture, PromptPay QR with the shop's number, test mode for payments.
- **Next:** menu photos in the setup screen, Thai/English switch, receipt printer.

## How it is built

- `app/` the app: plain HTML and JavaScript, no build step. `app/pos-craft-db.js` connects it to the shop server;
  `app/pos-craft-line.js` adds LINE login (LIFF). `scripts/make-app.py` builds `app/index.html` from the demo.
- `server/core.js` the shop API (sign-in, devices, shared orders). The same file runs on every cloud.
- `server/stores.js` database plugs: Cloudflare D1, Supabase; `server/store-file.js` a SQLite file for Docker.
- `worker.js` + `wrangler.jsonc` Cloudflare; `netlify/` + `netlify.toml` Netlify; `api/` + `vercel.json` Vercel;
  `server/node.js` + `Dockerfile` your own server.
- Adding another database means writing one more plug with the same eight calls (see the top of `server/stores.js`).

## Run the install test

```
npm install --no-save puppeteer-core @sparticuz/chromium jsqr
docker compose up -d                                  # or: npx wrangler dev   or: npm start
node scripts/test-install.cjs http://localhost:8080    # on a fresh, empty install
```

It clicks through setup, connects an iPad by QR, orders from a phone by scanning a branch poster, and checks the order
reaches the iPad and the TV. Results from our run are in [docs/TESTING.md](docs/TESTING.md).

## Licence

POS Craft is free software under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0).
You may use, change and share it, also for business. If you change it and let other people use your changed copy
over the internet, you must share your changed source code under the same licence.

POS Craft Pro modules are not part of this repo and are not under this licence.

Includes [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase (MIT), in `app/vendor/qrcode.js`.
QR Code is a registered trademark of DENSO WAVE INCORPORATED.
