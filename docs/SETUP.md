# Set up POS Craft for your shop

ตั้งค่า POS Craft ให้ร้านของคุณ: กดปุ่มเดียวบนหน้า GitHub แล้วทำตามหน้าตั้งค่า ไม่ต้องดาวน์โหลดไฟล์ ไม่ต้องใช้คอมพิวเตอร์ในร้าน

Think of it like setting up a new phone: you press one button to get your own copy online, then a setup screen asks a
few questions, step by step. About 10 minutes in all. A phone or tablet with a web browser is enough.

## What you need

| For | What | Cost |
| --- | --- | --- |
| Putting the app online | A free **GitHub** account and a free **Cloudflare** account (the easiest choice) | Free |
| Your own address, like order.yourshop.co.th | A domain from any registrar (optional, best before printing QR codes) | About 300 to 1,000 THB a year |
| Shop devices | Any phone, iPad, Android tablet or computer with Safari or Chrome; a TV with a browser for the pickup screen | |

Other clouds (Netlify, Vercel, AWS, Alibaba Cloud, Google Cloud, your own server) are in [CLOUDS.md](CLOUDS.md).

## 1. Press "Deploy to Cloudflare"

1. On the POS Craft GitHub page, press **Deploy to Cloudflare**.
2. Sign in to Cloudflare, or make a free account.
3. Connect your GitHub account when asked. Cloudflare makes your own copy of POS Craft there, so you can update it later.
4. Cloudflare shows the settings it found:
   - **Project name:** keep `pos-craft` or type your shop's name. It becomes part of your address.
   - **Database (DB):** Cloudflare makes a D1 database for you. Keep the suggested name.
   - **SETUP_CODE:** optional. Type a code here if you want the setup screen to ask for it, so nobody else can set up
     your shop before you do. Leave it empty to skip.
5. Press **Create and deploy**. After a minute or two you get an address like `https://pos-craft.yourname.workers.dev`.

## 2. Open your address: the setup screen

The first time you open your new address, you see **Welcome to POS Craft** instead of the menu.

![Setup, step 1](img/setup-1-welcome.png)

1. **Database:** it shows *Connected: Cloudflare D1*. Nothing to do. Press **Next**.
2. **Your shop:** type the shop name customers see, and your branch: name, Thai name, area, opening hours.
   **Use this device's location** saves where the branch is. The free version runs one branch; many branches come with
   POS Craft Pro. Press **Next**.

   ![Setup, step 2](img/setup-2-shop.png)

3. **Owner password:** at least 8 characters, typed twice. Only the owner uses it. Write it down somewhere safe.
4. Press **Finish setup**. You see **Your shop is ready**.

## 3. Connect the counter iPad, kitchen tablet and pickup TV

1. On the owner's screen press **Connect shop devices**, then **Make a code**. A QR code and an 8-letter code appear.
   Each code works once, for 15 minutes.

   ![Connect a device](img/setup-5-connect-device.png)

2. On the iPad, open the camera and point it at the QR code, then tap the link. The iPad opens on the store screen with
   **Live on all your devices** at the top.
   No camera? Open `https://<your address>/setup.html` on the device and type the code under **Connect this device**.
3. Make one code for each device. In Safari use **Share > Add to Home Screen** (Chrome: **Install app**) so it opens like an app.
4. For the pickup TV, connect it the same way, then press **TV · branch name** on the device's setup page
   (or open `https://<your address>/#tv=b1`; b1 is the first branch, b2 the second, and so on).

Lost a tablet? On the owner's screen, under **Connected devices**, press **Remove**. It can no longer open store screens.

## 4. Print the store QR posters

On the owner's screen press **Store QR posters**, pick a branch, press **Print poster (A6)**. Customers scan it with the
phone camera or LINE and land on that branch's menu, ready to order for pickup. If you will use your own domain,
add it first (Cloudflare: your Worker > **Settings > Domains & Routes**), then print, because the QR holds the address.

## 5. Try an order

Scan a poster with your own phone, order a drink and pay with the pretend PromptPay screen. Within a few seconds it
appears on the counter iPad and the kitchen screen. Move it on (Start, Done) and watch the phone and the TV follow.

![The order on the counter iPad](img/setup-10-ipad-order.png)

## Good to know

- **Payments are pretend in v0.2.** Staff confirm a PromptPay transfer by eye; nothing checks the bank yet.
- **Points and wallet** are worked out on the customer's phone in this version, so don't sell wallet top-ups yet.
- **Free limits.** Cloudflare's free plan allows 100,000 server requests a day. Each open shop screen checks for new
  orders about every 2.5 seconds (every 20 seconds when hidden). Three shop screens open for 12 hours use about
  50,000 a day, so a busy shop with many screens may want Cloudflare's paid Workers plan. Menu pages and pictures don't count.
- **Updates.** Your copy lives in your GitHub account. When a new POS Craft comes out, update your copy there and
  Cloudflare puts it online by itself.
- **Forgot the owner password?** Someone with access to your cloud account can reset it; see
  [CLOUDS.md](CLOUDS.md#reset-the-owner-password).
