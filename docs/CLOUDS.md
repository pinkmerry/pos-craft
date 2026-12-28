# Choosing where POS Craft runs

POS Craft has two parts. The **app** is like a printed menu board: plain files any cloud can show. The **database** is the
order book that the customer's phone, the counter iPad, the kitchen tablet and the TV all write in together.
A small **shop server** (one file, `server/core.js`) sits between them and checks who may do what.

You can keep both parts in one account (simplest), or put them in two places.

| Choice | App | Database | Accounts | Setup | Status |
| --- | --- | --- | --- | --- | --- |
| **Cloudflare** (recommended) | Cloudflare Workers | Cloudflare D1, made by the button | Cloudflare, GitHub | Deploy button | Tested locally with Cloudflare's own dev tool and a local D1 |
| Cloudflare + Supabase | Cloudflare Workers | Supabase | Cloudflare, Supabase, GitHub | Button + 2 settings | Code path tested against local Postgres |
| Netlify + Supabase | Netlify | Supabase | Netlify, Supabase, GitHub | Deploy button asks for 2 settings | Function tested locally; not on Netlify itself |
| Vercel + Supabase | Vercel | Supabase | Vercel, Supabase, GitHub | Deploy button asks for 2 settings | Function tested locally; not on Vercel itself |
| AWS Lightsail | One small server with Docker | SQLite file on that server | AWS | Guide below | Docker image tested; not on AWS itself |
| Alibaba Cloud | Simple Application Server or ECS with Docker | SQLite file, or Supabase | Alibaba Cloud | Guide below | Docker image tested; not on Alibaba itself |
| Google Cloud | Cloud Run (container) | Supabase (Cloud Run keeps no files) | Google Cloud, Supabase | Guide below | Docker image tested; not on Google itself |
| Your own computer | Docker | SQLite file | none | `docker compose up -d` | Tested |

"Tested" means the click-by-click install test passed on a clean copy (see [TESTING.md](TESTING.md)). Nothing was
deployed into a real cloud account yet, because each one needs the shop owner's own sign-up.

## How the Deploy buttons work

A Deploy button is a link on the GitHub page. When a shop owner presses it:

1. The cloud asks them to sign in (or sign up) and to connect GitHub.
2. It **copies** the POS Craft repository into their own GitHub account. Their copy is theirs; they can update it later.
3. It reads the settings file in the repository (`wrangler.jsonc`, `netlify.toml` or `vercel.json`), makes what is
   listed there (Cloudflare makes the D1 database by itself), asks for any settings it needs, and puts the app online.
4. Every later change to their GitHub copy goes online by itself.

Nobody downloads anything to a computer. For the buttons to work, the POS Craft repository must be **public** on
GitHub (Cloudflare and Netlify say so in their docs). If you fork POS Craft, change `pinkmerry/pos-craft` in the
README's button links to your own fork.

## Cloudflare

See [SETUP.md](SETUP.md). The button uses `wrangler.jsonc`: the app folder is served as static files (free and not
counted), `/api/*` runs `worker.js`, and the database is the `DB` binding (D1). The table makes itself on first use.

To try it on your computer: `npm install`, then `npx wrangler dev`, then open http://localhost:8787. It uses a
local D1 database in `.wrangler/`.

### Cloudflare with Supabase

1. Deploy with the Cloudflare button as usual.
2. In Supabase, make a free project. Copy the project URL (in the **Connect** dialog) and a secret key
   (**Settings > API Keys**, starts with `sb_secret_`).
3. In Cloudflare open your Worker > **Settings > Variables and Secrets**. Add `SUPABASE_URL` (text) and
   `SUPABASE_SECRET_KEY` (secret). Save, then deploy again (**Deployments > Retry** or push any change).
4. Open your address. The setup screen shows the SQL to paste once into Supabase's **SQL Editor**, then **Check again**.

![Supabase SQL step](img/setup-0-supabase-sql.png)

When both Supabase settings are there, POS Craft uses Supabase and ignores D1.

## Netlify

1. Make the Supabase project first (step 2 above).
2. Press **Deploy to Netlify** on the GitHub page. Sign in, connect GitHub.
3. Netlify asks for `SUPABASE_URL` and `SUPABASE_SECRET_KEY`. Paste them and press **Deploy**.
4. Open the new `https://<name>.netlify.app` address and follow the setup screen (it starts with the SQL step).

The button reads `netlify.toml`: the `app` folder is published as files and `netlify/functions/api.mjs` answers `/api/*`.

## Vercel

1. Make the Supabase project first.
2. Press **Deploy with Vercel**. Sign in, connect GitHub, paste `SUPABASE_URL` and `SUPABASE_SECRET_KEY`, press **Deploy**.
3. Open the new `https://<name>.vercel.app` address and follow the setup screen.

`vercel.json` publishes the `app` folder and sends `/api/*` to `api/index.js`. Vercel's free Hobby plan is meant for
personal use, so check its terms before running a business on it.

## AWS Lightsail (one AWS account, app and data on one server)

Amazon does not offer a one-click button for this kind of app, so it takes about 15 minutes by hand:

1. In the AWS console open **Lightsail**, **Create instance**, choose **Linux > Ubuntu**, the smallest plan, a region
   near you (Singapore for Thailand).
2. When it is running, press **Connect using SSH** and paste:
   ```
   sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 git
   git clone https://github.com/pinkmerry/pos-craft && cd pos-craft
   sudo docker compose up -d
   ```
3. In **Networking**, open port 8080 (or put it behind HTTPS, see below), attach a static IP, and open
   `http://<static IP>:8080`.
4. Phones need **HTTPS** to install the app. The easiest way is a free Cloudflare Tunnel, or Caddy on the same server.

The data is in the Docker volume `pc-data`. Lightsail snapshots back it up.

## Alibaba Cloud

Same as Lightsail: make a **Simple Application Server** (or ECS) with Ubuntu in a region near you, install Docker,
then `git clone` and `docker compose up -d`. For data in Supabase instead, fill the two Supabase lines in
`docker-compose.yml` first.

## Google Cloud

Cloud Run runs the container but keeps no files, so use Supabase for the data:

```
gcloud run deploy pos-craft --source . --region asia-southeast1 --allow-unauthenticated \
  --set-env-vars SUPABASE_URL=https://xxxx.supabase.co --set-secrets SUPABASE_SECRET_KEY=pc-supabase-key:latest
```

(Make the secret first in **Secret Manager**.) Or use a small Compute Engine VM with Docker like the Lightsail guide.

## Your own server or a mini PC in the shop

```
docker compose up -d        # app and data, on port 8080
```

or without Docker, with Node.js 22.13 or newer: `npm start`. Data is kept in `data/poscraft.db`. Put HTTPS in front
(Cloudflare Tunnel or Caddy) so phones can install the app.

## Reset the owner password

The password is stored hashed, so nobody can read it. To set a new one, remove the owner record and every signed-in
device, then open `setup.html` again: it asks for the shop details and a new owner password, and devices connect again.

```
DELETE FROM pc_docs WHERE path = '_auth/owner' OR coll = '_sess';
```

Run it in Cloudflare (your D1 database > **Console**), Supabase (**SQL Editor**, with `public.pc_docs`), or Docker
(`sudo docker compose exec web node -e` is awkward, so copy `data/poscraft.db` out and use any SQLite tool). Orders, menu
and members stay. If the address is public, set a `SETUP_CODE` first so nobody else can claim the shop in the meantime.

## Adding another database

Write one more plug in `server/stores.js` with the same calls as the others (`ready`, `get`, `put`, `del`, `changes`,
`list`, `countRecent`, `purge`) and pick it in `pickStore()`. The app and the shop server stay the same.
