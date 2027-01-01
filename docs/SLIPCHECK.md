# Slip check: PromptPay slips checked with the bank

With the slip check on, a customer who pays by PromptPay taps **Upload your slip** under the QR and picks the slip
picture from their bank app. A slip-check service reads the slip's QR code and asks the bank about the transfer. The
order turns **Paid** by itself, and the store screen shows **✓ Slip checked**, only when all of this is true:

- the amount is at least what the order (or the table's bill) still owes,
- the money went to your account (when you turn on **Only accept slips paid to my account**, and for SlipOK always),
- the slip was never used before, in this shop or at the service,
- the slip is not from before the order.

Anything else shows the customer a plain reason ("The amount on this slip does not match your order", "This slip was
already used") and the order stays **To pay**, so staff can still take cash or tap **Mark paid** as before. The slip
check works only with **Test mode** off.

## Pick a service

POS Craft works with three Thai services. You need an account with one of them; POS Craft does the rest.

| | EasySlip | Thunder | SlipOK |
| --- | --- | --- | --- |
| Free to try | 50 slips in 7 days | 100 slips in 15 days | see slipok.com |
| Cheapest plan | ฿99 a month, 250 slips | ฿159, 400 slips | see slipok.com |
| Where you sign up | developer.easyslip.com (website) | developer.thunder.in.th (website) | SlipOK LINE account |
| What you paste in POS Craft | API key | API key | API key and Branch ID |
| Checks the money went to you | yes, with the accounts you add in EasySlip | yes, with the accounts you add in Thunder | yes, with the account you add in SlipOK |
| Finds slips used before | yes | yes | yes |
| API documentation | document.easyslip.com (clear, English and Thai) | document.thunder.in.th (same layout as EasySlip) | slipok.com API guide (Thai) |

Prices are the services' own, as shown on their sites in December 2026. EasySlip says its prices go up about 5% from
January 1, 2027. Check the service's site before you pay.

## Turn it on

1. Make the account and the key with your service:
   - **EasySlip:** sign up at developer.easyslip.com, confirm who you are (EasySlip asks for ID once), open
     **Applications**, tap **Create**, add your bank account or PromptPay to the application, and copy the **API key**.
   - **Thunder:** sign up at developer.thunder.in.th, pick the free trial or a plan, make an application, add your bank
     account or PromptPay to it, and copy the **API key**.
   - **SlipOK:** add the SlipOK LINE account as a friend (from slipok.com), pick a plan, add your shop's bank account,
     and open the **API** part of SlipOK's menu. Copy the **Branch ID** (a number) and the **API key**.
2. Open **Shop setup** (`/setup.html`) as the owner and go to the **Shop** tab.
3. In **Slip check for PromptPay**, pick the service. The card shows the same steps.
4. Paste the key (and the Branch ID for SlipOK) and tap **Turn on**.
5. Make sure your PromptPay number is filled in and **Test mode** is off.
6. POS Craft asks the service whether the key works right after you save (this uses no slips) and shows the plan, the
   slips left and the end date. If something is wrong it says what: the key, SlipOK's Branch ID, an ended plan, no
   slips left, or no bank account added at the service. Tap **Test connection** any time to check again.

To change the key, paste a new one and tap **Save**. To stop, tap **Turn off**; the key is removed. If a check fails
because of the key or the plan (wrong key, no slips left), customers are told to show the slip at the counter and the
card shows the last error until the next good slip.

## How the key is kept

A password is stored as a one-way hash, because POS Craft only ever has to compare it. An API key is different: POS
Craft has to send it to the service on every check, so a hash would not work. Instead:

- the key is encrypted (AES-GCM) before it goes into your database,
- no screen, feed or answer ever sends it back, not even to the owner; Shop setup shows only its last 4 characters,
- only the owner can set, change or remove it.

The encryption key comes from the cloud setting `POSCRAFT_SECRET` when you add one (any long random text, in your
Cloudflare Worker's, Netlify's or Vercel's settings), and otherwise from a random key POS Craft makes and keeps in
your database's private rows. Adding `POSCRAFT_SECRET` later means pasting the API key once more.

The owner password is hashed (PBKDF2) and changed in **Shop setup → Owner account**.

## What was checked without a real account (Jan 1, 2027)

- Every address, header and field was checked against each service's own documentation (EasySlip and Thunder API v2,
  SlipOK API guide 1.13).
- Each real service was called with a made-up key: EasySlip and Thunder answered `INVALID_API_KEY` (and
  `MISSING_API_KEY` without the header), SlipOK answered code `1002`. So the addresses and the key header are right.
- What still needs a real key: a real slip going through each service end to end. The first shop to turn it on should
  tap **Test connection**, then pay itself ฿1 by PromptPay and upload that slip.

## For developers

- Server: `server/core.js` (`/api/slipcheck` and `/api/slipcheck/test` for the owner, `/api/slip` for the customer's
  upload). Test connection calls `GET /v2/info` and `GET /v2/bank-accounts` (EasySlip, Thunder) or
  `GET /api/line/apikey/<Branch ID>/quota` (SlipOK); none of them uses a slip.
- The three services are called at their documented addresses: `POST https://api.easyslip.com/v2/verify/bank` and
  `POST https://api.thunder.in.th/v2/verify/bank` (Bearer key, JSON with the picture in `base64`, `matchAmount`,
  `matchAccount`, `checkDuplicate`), and `POST https://api.slipok.com/api/line/apikey/<Branch ID>` (`x-authorization`
  key, form with `files` and `log`).
- For tests, `SLIP_EASYSLIP_URL`, `SLIP_THUNDER_URL` and `SLIP_SLIPOK_URL` point the server at
  `scripts/mock-slip.cjs`, and `scripts/test-slip.cjs` checks every case (see [TESTING.md](TESTING.md)).
