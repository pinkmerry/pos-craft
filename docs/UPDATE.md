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

### 0.7.1 (Jan 1, 2027)

- **Test connection for the slip check.** After you save a key, Shop setup asks the service whether it works, without
  using a slip: it shows the plan, the slips left and the end date, and says plainly when the key, the SlipOK Branch ID
  or the plan is the problem. It also warns when **Only accept slips paid to my account** is on but no bank account is
  added at EasySlip or Thunder yet (every slip would be refused). Tap **Test connection** any time to check again.
- Checked again against each service's own documentation: an empty note is no longer sent to EasySlip and Thunder
  (they take 1 to 255 characters), SlipOK no longer refuses a slip that pays a little more than the bill, and more of
  the services' error codes get a plain message.
- `scripts/test-slip.cjs` now has 35 checks.

### 0.7.0 (Jan 1, 2027)

- **Slip check for PromptPay.** The customer uploads the slip picture under the PromptPay QR (for a pickup order or a
  table's bill), and EasySlip, Thunder or SlipOK checks it with the bank. The order turns **Paid** by itself when the
  amount is right, the money went to your account and the slip was never used before; the store screen shows
  **✓ Slip checked**. The owner picks the service and pastes its API key in **Shop setup → Shop**, with the steps for
  getting a key shown for each service. The key is kept encrypted and never shown again. Guide and price comparison:
  [SLIPCHECK.md](SLIPCHECK.md).
- New test `scripts/test-slip.cjs` (28 checks) with stand-ins for the three services in `scripts/mock-slip.cjs`.

### 0.6.5 (Dec 31, 2026)

- **The server checks every price.** Each line of a customer's order is priced again on the server, the same way the
  app prices it: the item's price from the menu (the built-in menu with your own price changes and your own dishes),
  plus ฿15 for a large size, ฿15 for oat milk and each topping, where the item offers them. An order whose prices
  don't match is refused, and the customer sees the right price and can order again. Hidden and deleted items,
  sold-out items and a shop with online orders paused are refused on the server too, not only on the phone.
- The built-in menus the server prices from are made from the app itself (`server/menu-base.js`, written by
  `scripts/make-app.py`), so the two can't drift apart.

### 0.6.4 (Dec 30, 2026)

A second full review before the free release, by four reviewers at once (security, server and database, customer side,
store side). Everything they could prove is fixed and has a test (`scripts/test-security.cjs`, 26 checks).

- **Safer orders:** a customer phone can no longer send fields only the shop sets (locker, paid time, award), so nothing
  it sends can run on the store screens. With test mode off, every new order waits for **Mark paid**, also a ฿0 one.
  A discount must be a real stamp-card coupon on that phone's own member card, and points must really be there; both
  are used up on the card at once. A branch, a menu colour or a sweetness that is not what it should be is refused or dropped.
- **Table codes hold:** other phones no longer get a table's session in the live feed, only a tag, so nobody can order
  onto another table's bill, call a server for it or open its bill without the code.
- **Points and stamps:** a finished order earns once, kept on the server, so clearing the card and adding it again
  earns nothing. Points from a cancelled order come back once. A real shop gives no extra check-in or welcome points,
  and no coupons the owner never set up (the ฿20 welcome and 15% coupons are gone from real shops).
- **No lost updates:** a kitchen tick or any write sent from an older copy on a slow tablet keeps Mark paid, Close table
  and the newest status.
- **Close table** asks *paid cash* or *paid PromptPay* when the bill is not paid yet, so Sales shows how tables paid.
  It closes exactly the orders the screen showed: if a new order just came in, it says so and waits.
- **You can't lose a bill by removing tables:** Shop setup refuses fewer tables while a table above the new number still has an open bill.
- **The customer sees when an order did not go through,** with the reason, and keeps their cart, coupon and points.
- **Opening hours past midnight** (for example 17:00 to 02:00) work.
- **Real shops show no demo leftovers:** no group order, demo slides, wallet top-up slide, made-up ratings and reviews,
  scan simulator, demo map or demo places. Join and checkout talk about the shop's own stamp card or points.
- **Store screens:** today's sales on Admin are paid orders only; a restaurant's Admin tab has no drink-making
  settings; members show the shop's own stamp goal; menu prices up to ฿100,000; every order card shows its total and any
  discount; the kitchen keeps an order still cooking after midnight; the Sales file has a Discount column and says
  whether VAT is included or added.
- **Shop setup:** the slides editor reads each slide directly, so it works however many orders the shop has. Only the
  owner can change slides. The QR poster page adds `https://` to a site address typed without it.
- **Faster and lighter:** each poll reads only what changed (it used to read every order ever kept), and Supabase lists
  are read page by page past 1000 rows. Deleted menu items stay marked as deleted, so a tablet that was off hears about them.
- **Sign-in limits per address only:** wrong passwords make that one address wait 10 minutes; nobody can lock the owner
  out for everyone any more. Each cloud now passes its own trusted address, so a made-up header cannot get round the limit.
  Table codes allow more tries per Wi-Fi (a busy restaurant shares one address). Bodies over 1.5 MB are refused.

### 0.6.3

- **Rewards you set up:** Shop setup > Shop > Customer app has a **Rewards** switch. A cafe gives a stamp for every drink and a free drink when the card is full (10 drinks by default; you pick the number). A restaurant gives 1 point for every ฿100 of the final bill, after service charge, VAT and discounts (you pick the baht, and how much a point takes off when used). Off hides the Rewards tab, points, stamps and coupons.
- **Your own home page slides:** Shop setup > Shop > Home page slides. Each of the 3 slides has a title, a line of text and a picture (1200 × 600 px, JPG, PNG or WebP; a bigger picture is made smaller for you).
- **LINE and the website work as one:** orders placed as a guest move to the customer's LINE account when they sign in with LINE, and the plain shop link opened inside LINE signs in with LINE by itself.
- **Faster start:** the app asks the server once at start instead of four times in a row, and loads LINE at the same time. Sales, receipts and Close table ask the database for just the orders they need (new database indexes, added for you).
- **Safer:** the server checks every order a customer phone sends adds up (lines, service charge, VAT, total, points); a customer phone can change only what a customer may change on its order; member points, stamps and coupons can only grow from finished orders; password, table code, pairing and LINE sign-in tries are limited per network; security headers on every page.
- **Orders are kept:** finished orders are no longer removed after 60 days, so Sales and your tax records keep every order. Old sign-ins and codes are still cleared.
- **Supabase users:** paste `app/supabase-schema.sql` into the SQL editor again once, to add the two new indexes. Running it twice is safe.

### 0.6.2

- **Restaurant:** when staff tap Close table, every guest phone at that table clears its bill straight away, without a reload. The table screen shows a thank-you card with the receipt, and the next order starts a new bill (with the new code, if the shop uses codes).
- **Order history on Me** (cafe and restaurant): each customer sees their finished orders on the Me page, with a Receipt button. Pickup orders show one row each; a table visit shows as one row for the whole bill. Nothing is deleted: the orders stay in the database for the shop's Sales tab.
- The server marks a closed table's orders with the time it was closed.
- **Fix:** an order placed from a phone that is also signed in as the owner or staff now belongs to that phone's customer, so it shows in their orders on their other devices too (for example the same LINE account on another phone). Before, it was saved as a staff order with no customer device.
- **Fix:** *Paid ฿… · picked up* now finishes the order in one tap on a slow connection too.
- **LINE links:** a LIFF link can carry the branch and table, for example `https://liff.line.me/<your LIFF ID>?s=<branch>&t=4`. It opens that table inside LINE with LINE login, the same as scanning the table poster.

### 0.6.1 (Dec 29, 2026)
Fixes from a full click-by-click test as a cafe and as a restaurant:
- **Counter PromptPay** now shows the customer a QR for the total, and only counts as paid when staff tap *Paid · slip
  checked*.
- **Handing over an unpaid order** takes the payment in the same tap (*Paid ฿… · picked up*), and *Finished today* has
  a *Mark paid* button for any order still to pay.
- **QR codes** are easier to scan: every QR has a full quiet zone and sharp edges, the receipt and pickup-screen QRs are
  bigger, and the fake pickup QR picture is gone from live shops (show the number and code instead).
  `scripts/test-qr.cjs` reads every kind of QR back at small sizes.
- **Cup labels** have a *Print labels* button (50×30 mm).
- Receipts list each drink's options; the customer's order shows VAT included; a service charge of 0 stays 0.
- Restaurant: new dishes get a drawn plate, the menu editor talks about dishes, table cards keep the status apart from
  the table name, and picking a menu category clears the search.
- The counter's *Scan member QR* demo button is hidden in live shops.
- QR posters page: Back button, every table on one screen, print one table, a zone, or all (A6 or 4 per A4).

### 0.6.0 (Dec 29, 2026)
- **Service charge and VAT.** Shop setup > Shop > *Service charge and VAT*: turn on a service charge (%), and say whether
  your prices already include VAT, VAT is added on top, or the shop has no VAT. Add your Tax ID for receipts. Every order,
  counter sale and table bill shows the lines, rounded to the baht.
- **Online receipts.** Each order and each table bill has its own receipt page, with Print, Share link and a QR to keep it
  on a phone. Customers open it from their order or *My table*; staff from the order card (Receipt or Bill), *Finished
  today*, the Tables tab and the sales list. It says *Not paid yet* until the order is paid or the table is closed.
- **Sales dashboard.** A new **Sales** tab on the store screen: Day, Week and Month (a calendar of days), sales, orders,
  average order, still to pay, service charge and VAT, top items, how customers paid, and tables or takeaway
  (restaurants) or LINE, web and counter (cafes). Tap a day to see its orders and their receipts. **Download CSV** for
  your accountant.

### 0.5.2 (Dec 29, 2026)
Fixes from a full restaurant test (three tables, two orders on one table, two takeaway orders):
- The pickup TV (Takeaway screen) shows only takeaway orders. Table orders are served at the table, so they no longer appear there.
- Restaurants say dishes, not cups: *Cooking* on the TV, *dishes ahead*, *dishes left*, *min per dish*, and *Enjoy your meal* when a table order is served.
- Checkout: the Place order bar stays at the bottom of the screen while you scroll (cafes too).
- Store: *Finished today* shows the table and *to pay* for served orders that are not paid yet.
- The Tables tab no longer redraws every few seconds, so a tap is not lost, and *Close table* waits 8 seconds for the second tap.
- Switching test mode in the store's Admin, or saving LINE settings, no longer overwrites newer shop settings (like table names) from an older open tab.
- A scanned store QR no longer shows the distance to the branch.

### 0.5.1 (Dec 29, 2026)
- **Table orders from LINE:** a guest who scans a table QR inside LINE (or signs in with LINE first) stays at that table.
  Before, LINE could drop the table from the link and the order came in as takeaway. Checkout now says
  *Takeaway order* when the phone is not at a table, so a guest can scan the table QR first.
- **A friendlier Shop setup:** your shop at a glance with buttons for the store, kitchen and customer screens, a
  *Get your shop ready* checklist, and tabs for Shop and tables, Staff and devices, LINE, and Owner account.
  Picture tiles for Cafe or Restaurant, and on/off switches.

### 0.5.0 (Dec 29, 2026)
- **A restaurant now looks and works like a restaurant, on every side.** A cafe stays exactly as it was.
- **Guests at a table:** after scanning the table QR they see a green bar with the table name, a restaurant menu
  (Recommended, Starters, Mains, Noodles & rice, Desserts, Drinks), and a tab bar with **Menu, My table, Call staff, Me**.
  **My table** shows every order at the table on one bill with its status, the total and what is still to pay.
  **Call staff** has *Call a server* and *Ask for the bill*.
- **Shop setup:** name each table and put it in a zone (Inside, Garden, Upstairs...). Posters use the names.
- **Store screen, Tables tab:** a floor view grouped by zone. Each table shows Free, Cooking, Ready to serve, Eating,
  Calling or Wants the bill, the minutes since it opened, its bill and its orders. Calls show at the top of every tab
  until someone taps **Done**. **Add order** opens the counter for that table.
- **Counter:** pick a table (or Takeaway) and tap **Add to the table's bill · pay later**.
- **Kitchen:** the Kitchen tab and the Order screen (now called **Kitchen screen**, for a kitchen tablet or TV) show
  each order as a ticket with the table name big, its age, and one line per dish. Cooks tap a dish when it is done, then
  **Ready · serve to table**. Tickets turn red after 20 minutes.
- A new restaurant starts with a sample Thai menu. Change it in the store's **Menu** tab.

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
