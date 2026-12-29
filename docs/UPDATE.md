# Update POS Craft

อัปเดต POS Craft: กดปุ่มเดียวบน GitHub ข้อมูลร้าน (ออเดอร์ เมนู สมาชิก การตั้งค่า) อยู่ครบ ไม่หาย

Think of it like updating an app on your phone: the app gets new features, your photos and chats stay. Your shop's
orders, menu, members and settings live in your database, not in the code, so an update never touches them.

## How you know an update is ready

Open your shop's address, then **Shop setup** (sign in as the owner). Under your shop name it says **Up to date**, or
**POS Craft 0.x.x is ready** with the steps below.

## Update with one press (a copy made by the Deploy button)

1. Open your copy of POS Craft on GitHub (github.com/*your name*/*your project name*).
2. Press the **Actions** tab. The first time, GitHub may ask you to turn Actions on: press
   **I understand my workflows, go ahead and enable them**.
3. On the left, press **Update POS Craft**.
4. Press **Run workflow** on the right, then the green **Run workflow** button.
5. Wait for the green tick (about 30 seconds). Press the run to read what it did, for example
   *Updated POS Craft 0.3.0 -> 0.3.1*.
6. Cloudflare sees the change and puts it online by itself in about a minute. Open **Shop setup** again: it says
   **Up to date**.

Want updates to come by themselves every Monday morning? In your copy, open `.github/workflows/update-pos-craft.yml`,
press the pencil, remove the `#` in front of the two `schedule` lines and press **Commit changes**.

Your copy keeps its own `wrangler.jsonc` (your Cloudflare settings). If you changed POS Craft's own files yourself,
the update replaces them with the new version, so keep your own changes in a fork instead (below).

### No "Update POS Craft" in Actions? (copies made before Dec 29, 2026)

Copies made before POS Craft 0.3.1 don't have the button yet. Add it once, then use it from then on:

1. On your copy's GitHub page press **Add file > Create new file**.
2. Name the file `.github/workflows/update-pos-craft.yml`.
3. Open [this file](https://github.com/pinkmerry/pos-craft/blob/main/.github/workflows/update-pos-craft.yml), press
   the **Copy raw file** button, and paste it into your new file.
4. Press **Commit changes** twice. Then follow the steps above.

## Update a fork (plan B in the install guide)

Open your fork on GitHub and press **Sync fork**, then **Update branch**. Cloudflare puts it online by itself.

## Update a copy on your own computer or server (Docker)

```
git pull
docker compose up -d --build
```

No git? Download the newest ZIP from GitHub (**Code > Download ZIP**), unzip it over your old folder (keep your own
changes to `docker-compose.yml`), then run `docker compose up -d --build`. The shop's data is in the Docker volume
`pc-data`, so it stays.

## What's new

### 0.4.0 (Dec 29, 2026)
- **Restaurants with tables.** In Shop setup, pick *Restaurant with tables* and type how many tables. Each table gets
  its own QR poster (Shop setup > Table and store QR posters). Orders show the table number on the store, kitchen and
  customer screens, and every order at a table goes on one bill. After the guests pay, staff tap **Close table** on the
  store's new **Tables** tab: the bill ends and the next guests start a new one.
- **Table code (on by default).** Guests type a 4-digit code that staff give when seating them, so nobody can order
  from a photo of the QR. The code changes every time a table is closed. Turn it off in Shop setup if you don't need it.

### 0.3.7 (Dec 29, 2026)
- Shop setup > **Staff**: add each person who works in the shop. They join with a code made for them, the app shows their name, and removing a person signs all their devices out.

### 0.3.6 (Dec 29, 2026)
- Store screen: the orders, kitchen and every other tab scroll with the mouse wheel or a finger anywhere on them.
- Phones: the top bar wraps onto two rows, so the shop name and every button show in full. Customers' phones show only the shop.
- The drink menu's last drinks are no longer hidden under the tab bar. Pickup fills the whole row on the home screen.
- Checked on 10 screen sizes, from a small 320 px phone to a 1920 px screen (scripts/test-layout.cjs).

### 0.3.5 (Dec 29, 2026)
- Shop setup > LINE: **Put the menu on LINE** sets your rich menu for you, and replaces an old menu that another app or chatbot made. See docs/LINE.md, Part 3.

### 0.3.4 (Dec 29, 2026)
- Join Member: the PDPA consent box starts unticked, and Join waits until the customer ticks it. The Me page shows the date they agreed.

### 0.3.3 (Dec 29, 2026)
- Phones and iPads always check for a new version when the app opens, so an update shows straight away.

### 0.3.2 (Dec 29, 2026)
- Update guide: how to add the **Update POS Craft** button to a copy made before 0.3.1.
- With test mode off, the customer now sees "Order placed" (not "Payment received") until staff tap **Mark paid**.
- The store's **Finished today** list shows only today's orders.

### 0.3.1 (Dec 29, 2026)
- **Updates:** Shop setup tells the owner when a new POS Craft is ready, and the **Update POS Craft** button on
  GitHub (Actions) brings a Deploy-button copy up to date in one press.

### 0.3.0 (Dec 28, 2026)
- The shop's own name everywhere: customer app, receipt, PromptPay screen and pickup TV. The TV's QR code opens your shop.
- Pickup only: no delivery choice, delivery tab or rider lane.
- Members shows only your real members (no sample people). Member segments and LINE campaigns are marked Pro.
- No demo switches or sample-order buttons in a real shop. Each browser tab keeps its own view.
- Payments: **test mode** (pretend payment screens) or real mode (pay at the counter, or a real PromptPay QR with
  your number). Orders show **To pay** until staff tap **Mark paid**. Set at install, in Shop setup or in Admin.
- LINE login: paste a LIFF ID in Shop setup. Customers are signed in inside LINE, their member card follows them, and
  you see your LINE customers. A ready-made rich menu picture with three buttons. See [LINE.md](LINE.md).
- A step-by-step install guide with the accounts you need, and a plan B for the Deploy button. See [SETUP.md](SETUP.md).
