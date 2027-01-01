# Install POS Craft for your shop, step by step

ติดตั้ง POS Craft ให้ร้านของคุณ ทีละขั้น: ไม่ต้องเขียนโค้ด ไม่ต้องดาวน์โหลดไฟล์ ไม่ต้องมีคอมพิวเตอร์ในร้าน ใช้มือถือหรือ iPad ก็ทำได้

Think of it like opening a shop in a rented building. GitHub is the place that keeps your copy of the app, Cloudflare
is the building that keeps it open to customers all day, and the setup screen is you putting up your shop sign.
About 20 minutes the first time. Everything here is free.

## Before you start: the accounts you need

| Account | Why | Cost | Sign up |
| --- | --- | --- | --- |
| **GitHub** | Keeps your own copy of POS Craft. Updates come here. | Free | [github.com/signup](https://github.com/signup) |
| **Cloudflare** | Puts the app online and keeps your shop's data (orders, menu, members). | Free (100,000 requests a day) | [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up) |
| **LINE Official Account** (optional) | Your shop's LINE chat, with a rich menu that opens the order app. | Free plan | [manager.line.biz](https://manager.line.biz/) |
| **LINE Developers** (optional) | Gives the LIFF ID that turns on LINE login. Use the same LINE account. | Free | [developers.line.biz/console](https://developers.line.biz/console/) |
| **Your own web address** (optional) | `order.yourshop.co.th` instead of `yourshop.yourname.workers.dev`. Best before you print QR posters. | About 300 to 1,000 THB a year | any domain seller |

Use one email you check often for all of them, and turn on two-step sign-in where it is offered.
When a site asks you to agree to its terms, read and agree yourself: that is your shop's agreement with them.

What the shop needs: any phone, iPad, Android tablet or computer with Safari or Chrome. A TV with a web browser (or a
cheap TV stick) for the pickup screen. No till computer, no printer needed (a receipt printer is optional).

## Optional: make it faster in Thailand (database in Asia-Pacific)

ไม่บังคับ: สร้างฐานข้อมูลไว้ในเอเชียก่อน หน้าจอจะตอบเร็วขึ้น

The Deploy button makes the database for you, but Cloudflare may put it far away, for example in Europe. Every
order then takes the long way round, about a third of a second each time. To keep it close, make the database
yourself first. It takes one minute, and you only do it once:

1. In Cloudflare, open **Storage & databases > D1 SQLite Database** and press **Create Database**.
2. **Name:** `pos-craft-db`, exactly like that. **Location:** **Asia-Pacific**. Press **Create**.
3. Go on with Step 1. When the deploy finds a database called `pos-craft-db` in your account, it uses that one instead
   of making a new one.

After Step 1, open **D1 SQLite Database** again: there should be one `pos-craft-db`, and its **Region** should say Asia-Pacific.
If there are two, the deploy made its own: tell the person who helps you, or start again with a new project name.

## Step 1. Put your copy online with the Deploy button

ขั้นที่ 1 กดปุ่ม Deploy to Cloudflare บนหน้า GitHub ของ POS Craft

1. Sign in to GitHub and Cloudflare in the same browser first. It saves a lot of back and forth.
2. Open [github.com/pinkmerry/pos-craft](https://github.com/pinkmerry/pos-craft) and press **Deploy to Cloudflare**.
3. Cloudflare opens a page called **Deploy to Workers** with the settings it found:
   - **Git account:** press **Connect GitHub** if asked, and allow Cloudflare on your GitHub account. Then pick your
     GitHub name. Tick **Create private Git repository** if you don't want your copy to be public.
   - **Project name:** your shop's name in small letters with dashes, like `matcha-house`. It becomes part of your
     address: `https://matcha-house.yourname.workers.dev`.
   - **D1 database:** keep the name `pos-craft-db`. Cloudflare makes it for you (or uses the one you made above).
4. Press **Create and deploy**. Wait one or two minutes until it says the deploy finished, then press the address.

### If the button stops with an error (plan B)

Sometimes the button says *"Your GitHub authorization has expired"* or *"Repository not found"*, for example when your
Cloudflare account was linked to GitHub long ago. You don't need to remove anything. Use Cloudflare's import page:

1. On GitHub, open [pinkmerry/pos-craft](https://github.com/pinkmerry/pos-craft) and press **Fork**, then
   **Create fork**. You now have your own copy, `yourname/pos-craft`.
2. In Cloudflare, open **Workers & Pages** > **Create** > **Import a repository** (Workers, not Pages).
3. Pick your GitHub account and `pos-craft`. If it is not listed, press **Manage** (or **Add account**) and give
   Cloudflare's GitHub app access to that repository. Choose *add*, not uninstall.
4. **Project name:** `matcha-house` (small letters and dashes). **Deploy command:** `npx wrangler deploy`.
   Leave the rest as it is and press **Create and deploy**. Cloudflare makes the D1 database by itself.

Either way, from now on every change to your GitHub copy goes online by itself in about a minute.

## Step 2. Open your address: the setup screen

ขั้นที่ 2 เปิดที่อยู่เว็บของร้าน แล้วทำตามหน้าตั้งค่า

The first time you open your new address you see **Welcome to POS Craft** instead of a menu.

![Setup, step 1](img/setup-1-welcome.png)

1. **Database:** it says *Connected: Cloudflare D1*. Press **Next**.
2. **Your shop:** the shop name customers see (and a Thai name if you like), then **What kind of shop?**:
   - **Cafe or drinks shop:** customers order ahead and pick up at the counter.
   - **Restaurant with tables:** type how many tables. Each table gets its own QR code and one bill.

   Then your branch: name, area and opening hours. Press **Use this device's location** while you are at the shop, so
   customers see the right distance. The free version runs one branch; more branches come with POS Craft Pro.
   Under **Payments**, type your PromptPay number if you have one, and leave **Test mode** on while you try things out.
   Press **Next**.

   ![Setup, step 2](img/setup-2-shop.png)

3. **Owner password:** at least 8 characters, typed twice. Only the owner uses it, so keep it somewhere safe.
4. Press **Finish setup**. You see **Your shop is ready**.

Anyone who opens the address before you finish could do this step instead of you, so do it straight after Step 1.

## Step 3. Connect the counter iPad, kitchen tablet and pickup TV

ขั้นที่ 3 เชื่อมต่อ iPad หน้าร้าน แท็บเล็ตในครัว และจอทีวีเรียกคิว (พนักงานไม่ต้องรู้รหัสผ่านเจ้าของร้าน)

Shop setup has five tabs: **Get started** (a checklist), **Shop** (or **Shop and tables**), **Staff and devices**,
**LINE** and **Owner account**. At the top are four buttons: **Store screen**, **Order screen** (a restaurant:
**Kitchen screen**), **Customer view** and **QR posters**.

1. Open **Staff and devices**. Under **Shared shop devices**, press **Make a device code**. A QR code and an 8-letter
   code appear. Each code works once, for 15 minutes.

   ![Connect a device](img/setup-5-connect-device.png)

2. On the iPad, open the camera, point it at the QR code and tap the link. The iPad opens on the store screen with
   **Live on all your devices** at the top. No camera? Open `https://<your address>/setup.html` on it and type the code.
3. Make one code for each device. In Safari use **Share > Add to Home Screen** (Chrome: **Install app**), so it opens
   like an app.
4. For the TV, connect it the same way, then press **TV** on its setup page (or open `https://<your address>/#tv=b1`).

   ![The pickup TV](img/setup-13-tv.png)

Lost a tablet? Under **Connected devices**, press **Remove**.

### A restaurant with tables

ร้านอาหารที่มีโต๊ะ: แต่ละโต๊ะมี QR ของตัวเอง ออเดอร์จะแสดงเลขโต๊ะ

1. If you picked a cafe at setup, open **Shop setup > Shop**, pick **Restaurant with tables**, type how many tables
   you have and press **Save changes**. Keep **Ask guests for a 4-digit table code** on unless every guest is seated by
   staff anyway.
2. Press **QR posters** at the top of Shop setup, pick **One per page (A6)** or **4 per A4 sheet**, and press
   **Print**. You get one poster for every table and one for takeaway. Put each poster (or a small stand) on its
   table. The QR never changes: it stays on the table for every guest.
   Open **Table names and zones** in Shop setup first if you want names like *VIP* or zones like *Garden*; posters use them.
3. When you seat guests, open the store screen's **Tables** tab and tell them the table's 4-digit code.
4. Guests scan, type the code and order from the restaurant menu. They can order more any time, from any phone: it all
   goes on one bill, which they see under **My table**. **Call staff** calls a server or asks for the bill; the call shows
   at the top of every store tab until someone taps **Done**.
5. In the kitchen, open **Kitchen screen** (top bar) on a tablet or TV. Each order is a ticket with the table name. Tap
   a dish when it is cooked, then **Ready · serve to table**. Staff can also add an order for a table from the counter
   (pick the table at the top of the ticket) or with **Add order** on the Tables tab.
6. When they have paid, tap **Close table** on the Tables tab. If the bill is not marked paid yet, tap
   **Tap again: paid cash** or **Tap again: paid PromptPay**; otherwise tap **Tap again to close**. The bill's orders
   are marked paid that way, the bill ends and the table gets a new code for the next guests. If a new order came in
   while you were closing, POS Craft says so and leaves the table open, so you can check the bill first. Every guest phone at the table
   clears straight away and shows a thank-you card with the receipt. Guests find the visit later on their **Me** page.

The restaurant starts with a sample Thai menu. Change dishes and prices in the store's **Menu** tab.

### Service charge, VAT and receipts

ค่าบริการ ภาษีมูลค่าเพิ่ม และใบเสร็จ

1. In **Shop setup > Shop** (a restaurant: **Shop and tables**), under **Service charge and VAT**, turn on **Add a service charge**
   and type the % (for example 10). Pick how VAT works: prices already include VAT (the usual Thai way, 7%), VAT added on
   top, or no VAT. Type your Tax ID if you have one. The line under it shows an example, then press **Save changes**.
2. Every receipt is online. Customers tap **Receipt** on their order, or **See the bill** under *My table*. Staff tap
   **Receipt** or **Bill** on an order, or **Bill** on a table. Print it, or send the link in LINE.
3. See your sales on the store screen's **Sales** tab: a calendar for the month, a week chart, or one day with every
   order, with top items, payment methods and a CSV file. Every order stays in your database for your tax records.

### Slip check for PromptPay (optional)

So staff don't have to look at each customer's bank app: in **Shop setup → Shop**, open **Slip check for PromptPay**,
pick EasySlip, Thunder or SlipOK, follow the steps on the card to get an API key from that service, paste it, and tap
**Turn on**. Test mode must be off. Customers then see **Upload your slip** under the PromptPay QR, and a checked slip
marks the order paid by itself. Prices and details: [SLIPCHECK.md](SLIPCHECK.md).

### Rewards and home page slides

รางวัลสมาชิก และสไลด์หน้าแรกของแอปลูกค้า

1. In **Shop setup > Shop**, under **Customer app**, turn **Rewards** on or off. Off hides the Rewards tab, points,
   stamps and coupons in the customer app.
   - **A cafe** gives a stamp for every drink. Type how many drinks give one free drink (**Drinks for 1 free drink**, 10 by default).
   - **A restaurant** gives points on what the guest pays, after service charge, VAT and discounts. Type **Baht paid for
     1 point** (100 by default) and **Baht off for each point used** (1 by default). The line under them shows an example.

   Press **Save changes**. Points come when the order is done (a restaurant: when staff close the table). POS Craft
   gives no other coupons or welcome points on its own; the stamp card's free drink and the points are the rewards.
2. Further down, under **Home page slides**, turn on a slide and give it a title (up to 40 letters), a line of text (up
   to 80) and a picture. Best picture size: **1200 × 600 px** (JPG, PNG or WebP). A bigger picture is made smaller for
   you. The preview shows how it looks. Press **Save slides**. A slide you leave off keeps the built-in one.

### Add your staff

เพิ่มพนักงาน: แต่ละคนเข้าระบบด้วยโทรศัพท์ของตัวเอง ไม่ต้องรู้รหัสผ่านเจ้าของร้าน

1. In **Shop setup > Staff and devices**, under **Staff**, type the person's name and press **Add staff**.
2. They scan the QR with their own phone's camera (or the shop tablet they use) and tap the link. The store screen opens
   with their name at the top.
3. A new phone later? Press **Join code** next to their name. Someone leaves? Press **Remove**: all their devices are
   signed out straight away.

Staff can use the store screens (orders, kitchen, counter, menu). Only the owner can change shop settings, LINE,
payments and staff.

## Step 4. Print the store QR poster

ขั้นที่ 4 พิมพ์โปสเตอร์ QR หน้าร้าน

In Shop setup press **QR posters**, pick **One per page (A6)** or **4 per A4 sheet**, and press **Print**. Customers scan
it with the phone camera or LINE and land on your menu, ready to order (a restaurant: at that table). If you will use your own address, add it first (Cloudflare:
your Worker > **Settings > Domains & Routes**), because the QR holds the address.

## Step 5 (optional). LINE: login, mini app and rich menu

ขั้นที่ 5 (ไม่บังคับ) เชื่อม LINE: ลูกค้าเปิดร้านในแอป LINE ล็อกอินด้วย LINE อัตโนมัติ และมีปุ่มสั่งที่ริชเมนู

With one **LIFF ID** pasted in **Shop setup > LINE**, customers open your shop inside LINE and are signed in with their
LINE account, so their member card follows them and you keep a customer list. A ready-made rich menu picture with
three buttons comes with it. About 10 minutes: [LINE.md](LINE.md).

## Step 6. Try an order

ขั้นที่ 6 ลองสั่งจริง

Scan the poster with your own phone, order a drink and pay on the pretend PromptPay screen. Within a few seconds it
shows on the counter iPad and in the kitchen. Press **Start making**, then **Done**, and watch the phone and the TV follow.

![The order on a phone](img/setup-9-phone-order.png)

![The order on the counter iPad](img/setup-10-ipad-order.png)

## Good to know

- **Checking PromptPay slips.** In test mode the payment screens are pretend. With test mode off, staff check each
  PromptPay transfer by eye and tap **Mark paid**, unless you turn on the **Slip check** in Shop setup: then the
  customer uploads the slip and EasySlip, Thunder or SlipOK confirms it with the bank
  ([SLIPCHECK.md](SLIPCHECK.md)). The server checks every order total and every stamp and point, but there is no real
  wallet top-up yet, so don't sell wallet credit.
- **Pickup only.** POS Craft is for order-ahead and pickup at the counter. There is no delivery or rider screen.
- **Free limits.** Cloudflare's free plan allows 100,000 requests a day. Each open shop screen checks for new orders
  about every 2.5 seconds (every 20 seconds when hidden). Three shop screens open for 12 hours use about 50,000 a day.
- **Updates.** Shop setup tells you when a new POS Craft is ready. On your copy's GitHub page press **Actions** >
  **Update POS Craft** > **Run workflow** (a fork: **Sync fork**). Cloudflare puts it online by itself, and your
  orders, menu and members stay as they are. Step by step: [UPDATE.md](UPDATE.md).
- **Forgot the owner password?** Someone with access to your Cloudflare account can reset it; see
  [CLOUDS.md](CLOUDS.md#reset-the-owner-password).
- **Other clouds** (Netlify, Vercel, AWS, Alibaba Cloud, Google Cloud, your own server): [CLOUDS.md](CLOUDS.md).
