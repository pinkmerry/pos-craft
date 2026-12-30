# Connect POS Craft to LINE: login, mini app and rich menu

เชื่อม POS Craft กับ LINE: ลูกค้าเปิดร้านในแอป LINE ล็อกอินด้วย LINE อัตโนมัติ เก็บบัตรสมาชิกและรายชื่อลูกค้า และมีปุ่มสั่งที่ริชเมนูของ LINE OA

Think of LINE as the shopping mall your customers already walk around in. The LIFF ID is the key to your own shop
front inside it: paste it into POS Craft once, and your order page opens inside LINE with the customer already
signed in. The rich menu is the sign above your door that people tap to come in.

What it gives you:

- Customers open your shop **inside LINE** (from the rich menu, a chat link or a QR code) and are signed in with their
  LINE account straight away. No password, no SMS code.
- Outside LINE (in Safari or Chrome) they tap **Log in with LINE** once.
- Their **member card, points and orders follow them** to any phone where they use the same LINE account. Orders they
  placed as a guest in a web browser move to their LINE account when they sign in.
- **Restaurants too:** a guest who scans a table poster with the LINE camera orders at that table inside LINE, signed in.
- You get a **customer list**: Shop setup > *Customers who signed in with LINE* (name, picture, first and last visit).
- A **ready-made rich menu picture** with three buttons (Order now, My orders, Member card) and the links to paste.

With LINE login on, customers sign in with LINE before they order. With no LIFF ID, POS Craft stays a plain website
where anyone can order as a guest.

## What you need

| Account | Cost | Sign up |
| --- | --- | --- |
| **LINE Official Account** for your shop (the free plan is enough) | Free | [manager.line.biz](https://manager.line.biz/) |
| **LINE Developers** (log in with the same LINE account) | Free | [developers.line.biz/console](https://developers.line.biz/console/) |
| POS Craft already set up (see [SETUP.md](SETUP.md)) | | |

LINE asks you to agree to its terms the first time you use LINE Developers and when you turn on the Messaging API.
Read and agree yourself: it is your shop's agreement with LINE.

## Part 1. Get a LIFF ID (about 10 minutes)

1. **Put your LINE Official Account under a provider.** In [LINE Official Account Manager](https://manager.line.biz/),
   open your shop's account > **Settings** (ตั้งค่า) > **Messaging API** > **Enable Messaging API**. Make a new
   provider with your shop's name (or pick one you have). This lets the login channel link to your LINE account, so
   customers can add your shop as a friend while they sign in.
2. Open [LINE Developers Console](https://developers.line.biz/console/) and press that provider.
3. Press **Create a new channel** > **LINE Login**. Fill in:
   - **Region:** Thailand. **Channel name:** your shop's name (it cannot contain the word "LINE").
   - **Channel description:** for example *Order ahead for pickup*. **App types:** tick **Web app**.
   - **Email address:** yours.
   Agree to the terms and press **Create**.
4. In the new channel, **Basic settings** > **Linked LINE Official Account** > **Edit**: pick your shop's account.
5. Open the **LIFF** tab and press **Add**:
   - **LIFF app name:** your shop's name. **Size:** **Full**.
   - **Endpoint URL:** your POS Craft address, for example `https://matcha-house.yourname.workers.dev/`.
     Shop setup > LINE shows it with a **Copy** button.
   - **Scopes:** tick **openid** and **profile**.
   - **Add friend option:** **On (normal)**.
   - Press **Add**. Copy the **LIFF ID** it shows (numbers, a dash, then letters, like `2001234567-AbCdEfGh`).
6. At the top of the channel, change **Developing** to **Published**. While it says Developing, only you (and testers
   you add under **Roles**) can sign in.

LINE's console says LIFF will become part of **LINE MINI App**. For now LINE MINI App channels can only be made by
shops in Japan (and approved ones in Taiwan), so in Thailand use the LINE Login channel above. LINE says existing and
new LIFF apps keep working. If you ever move to a LINE MINI App channel, paste its LIFF ID the same way.

## Part 2. Paste it into POS Craft

1. Open your POS Craft address, sign in as the owner and open the **LINE** tab in **Shop setup**.
2. Paste the **LIFF ID**. Optionally add your LINE Official Account ID (like `@123abcde`): it shows on the pickup TV.
3. Press **Save LINE settings**. You now see your shop's LINE link (`https://liff.line.me/<your LIFF ID>`), its QR
   code, a rich menu picture and three button links.
4. Open the LINE link in LINE on your phone (send it to yourself in a chat and tap it). The shop opens inside LINE and
   says **Hi, your name** at the top.

The pickup TV's QR code now opens the shop in LINE too. A link can also open one table inside LINE:
`https://liff.line.me/<your LIFF ID>?s=<branch>&t=<table>` (the table posters already do the same in LINE's camera).

## Part 3. Set the rich menu

### Easiest: let POS Craft do it (about 3 minutes)

This also replaces a menu that an older app or chatbot put on your LINE account. LINE Official Account Manager can't
change or even show those, which is why your phone may still show an old menu after you set a new one there.

1. In [LINE Official Account Manager](https://manager.line.biz/), open your shop's account > **Settings** >
   **Messaging API**. If it is off, press **Enable Messaging API** and pick the **same provider** as your LIFF app.
2. In [LINE Developers Console](https://developers.line.biz/console/), open that provider, then the channel with your
   shop's name (type **Messaging API**).
3. Open the **Messaging API** tab. At the bottom, under **Channel access token (long-lived)**, press **Issue**, then **Copy**.
4. In Shop setup > LINE, paste it under **Put this menu on your LINE account** and press **Put the menu on LINE**.
   Tick **Also remove the old menus that other apps made** if your account had a menu from another app before.
   POS Craft uses the token once and does not keep it.
5. On your phone, close the chat with your shop and open it again. The new menu shows at the bottom.

Keep the token private, like a password. If someone else sees it, press **Reissue** in the same place.

### By hand in LINE Official Account Manager (about 5 minutes)

A menu that POS Craft or another app put on LINE shows in place of a menu you make here.

1. In Shop setup > LINE, press **Download the picture** (2500 × 843 px, three buttons, your shop name).
   You can also design your own picture at that size.
2. In [LINE Official Account Manager](https://manager.line.biz/), open your shop's account >
   **Home** > **Rich menus** (ริชเมนู) > **Create**.
3. Type a **title** (only you see it) and set the **display period**, for example from today to next year.
4. **Template:** pick the compact size (the shorter one) with **3 buttons in one row**.
5. **Image:** upload the picture you downloaded.
6. **Actions:** for buttons **A**, **B** and **C** pick **Link** and paste the three links from Shop setup:
   - A, Order now: `https://liff.line.me/<your LIFF ID>`
   - B, My orders: `https://liff.line.me/<your LIFF ID>?go=orders`
   - C, Member card: `https://liff.line.me/<your LIFF ID>?go=me`
7. Under **Menu bar** you can type the bar text, for example *Order here · สั่งที่นี่*. Press **Save**.

Open your shop's chat in LINE: the menu shows under the chat. Tap **Order now**.

## Good to know

- **What POS Craft keeps.** When a customer signs in, LINE tells POS Craft their LINE name, picture and a LINE user
  ID for your channel. POS Craft keeps these with their member card and orders in your own database. It does not get
  their phone number or email. The join screen asks them to agree before they become a member.
- **What is secret.** A LIFF ID is public (it is in every LIFF link). The channel access token in Part 3 is secret:
  POS Craft only uses it once to put the menu on LINE and never stores it. POS Craft never asks for your channel
  secret, and the server checks each sign-in with LINE itself.
- **New LIFF ID, new keys.** Customers' member cards are tied to the LINE login channel. If you make a new channel
  later, members start a new card. Keep the same channel.
- **Turning it off.** Shop setup > LINE > **Turn LINE login off**. Customers can order as guests again; member cards stay.
- **Order messages in LINE** (your drink is ready) and LINE campaigns to groups of members come with POS Craft Pro.
