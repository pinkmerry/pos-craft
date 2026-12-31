// LINE login test for POS Craft, in headless Chromium, with a stand-in for LINE (no LINE account needed).
// Run after scripts/test-install.cjs on the same install (it signs in with that test's owner password):
//   node scripts/mock-line-verify.cjs &                        # answers like LINE's ID token check, on port 9911
//   npx wrangler dev --var LINE_VERIFY_URL:http://127.0.0.1:9911/verify     (or LINE_VERIFY_URL=... npm start)
//   node scripts/test-line.cjs http://localhost:8787
// The LIFF SDK is replaced in the browser by a small fake that acts like LINE (inside LINE, or a web browser).
const cm = require('@sparticuz/chromium'); const chromium = cm.default || cm; const puppeteer = require('puppeteer-core');
const B = process.argv[2]; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, w) => { console.log((c ? 'PASS  ' : 'FAIL  ') + w); if (!c) fails++; };
const FAKE = (inClient, logged) => `window.liff = { _li: ${logged}, init: async (o) => { window.__liffId = o.liffId; }, isInClient: () => ${inClient}, isLoggedIn() { return this._li || localStorage.getItem('fake-li') === '1'; },
  login() { localStorage.setItem('fake-li', '1'); location.reload(); }, logout() { localStorage.removeItem('fake-li'); this._li = false; },
  getIDToken: () => 'good-ploy', getDecodedIDToken: () => ({ sub: 'Uploy0000000000000000000000000000' }), getProfile: async () => ({ displayName: 'Ploy Test', pictureUrl: 'https://profile.line-scdn.net/x' }) };`;
(async () => {
  const tok = (await (await fetch(B + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'tea-shop-2027', device: 'Owner' }) })).json()).token;
  const shop = await (await fetch(B + '/api/shop')).json();
  const put = await fetch(B + '/api/shop', { method: 'PUT', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ ...shop, line: { liffId: 'https://liff.line.me/2001234567-AbCdEfGh', oa: 'cgcgrading' } }) });
  ok(put.ok && (await put.json()).shop.line.liffId === '2001234567-AbCdEfGh', 'owner saves a LIFF ID (a pasted LIFF link is trimmed to the ID)');
  const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
  const errs = [];
  const mk = async (vp, inClient, logged) => { const ctx = await browser.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport(vp); p.on('pageerror', (e) => errs.push(e.message));
    await p.setRequestInterception(true); p.on('request', (r) => r.url().startsWith('https://static.line-scdn.net/liff/') ? r.respond({ status: 200, contentType: 'text/javascript', body: FAKE(inClient, logged) }) : r.continue()); return p; };
  // 1. a phone inside LINE: signed in at once
  const c = await mk({ width: 390, height: 844, isMobile: true, hasTouch: true }, true, true);
  await c.goto(B + '/?go=me', { waitUntil: 'networkidle0' }); await sleep(4000);
  ok(await c.evaluate(() => PosCraftLine.on && PosCraftLine.loggedIn && PosCraftLine.inClient), 'inside LINE: LIFF starts and the customer is signed in');
  ok(await c.evaluate(() => window.__liffId) === '2001234567-AbCdEfGh', 'LIFF starts with the shop\'s LIFF ID');
  ok(await c.evaluate(() => localStorage.getItem('pc-device').startsWith('L') && localStorage.getItem('pc-me').startsWith('m-L')), 'the phone now uses the LINE account\'s own key');
  ok(/Hi, Ploy Test/.test(await c.$eval('#phone', (e) => e.innerText)), 'the app greets the customer by their LINE name');
  ok(/LINE account\s*Linked/.test(await c.$eval('#phone', (e) => e.innerText)), 'Me shows the LINE account as linked');
  await c.screenshot({ path: '/tmp/l-me.png' });
  await c.evaluate(() => document.querySelector('#phone [data-a="join"]').click()); await sleep(600);
  ok(/Signed in with LINE as Ploy Test/.test(await c.$eval('#phone', (e) => e.innerText)), 'Join Member uses the LINE name, no SMS code');
  await c.screenshot({ path: '/tmp/l-join.png' });
  ok(await c.evaluate(() => document.querySelector('[data-a="joinverify"]').disabled && !document.getElementById('jagree').checked), 'the PDPA box starts unticked and Join waits for it');
  await c.evaluate(() => document.getElementById('jagree').click()); await sleep(200);
  ok(await c.evaluate(() => !document.querySelector('[data-a="joinverify"]').disabled), 'ticking the PDPA box turns Join on');
  await c.evaluate(() => document.querySelector('[data-a="joinverify"]').click()); await sleep(2500);
  ok(/You agreed that/.test(await c.$eval('#phone', (e) => e.innerText)), 'Me shows the date the customer agreed (PDPA)');
  // 2. the same LINE account on a second phone, in a web browser, logs in with the button and gets the same member card
  const d = await mk({ width: 390, height: 844, isMobile: true, hasTouch: true }, false, false);
  await d.goto(B + '/?go=me', { waitUntil: 'networkidle0' }); await sleep(4000);
  ok(await d.evaluate(() => PosCraftLine.on && !PosCraftLine.loggedIn), 'web browser: LINE is on but not signed in yet');
  await d.screenshot({ path: '/tmp/l-web-guest.png' });
  const btn = await d.evaluate(() => { const b = [...document.querySelectorAll('#phone [data-a]')].find((e) => /log in/i.test(e.innerText)); if (b) { b.click(); return b.dataset.a; } return null; });
  await sleep(800); await d.evaluate(() => { const b = document.querySelector('[data-a="weblogin"]'); if (b) b.click(); }); await sleep(5000);
  ok(await d.evaluate(() => PosCraftLine.loggedIn), 'web browser: Log in with LINE signs in (' + btn + ')');
  const t = await d.$eval('#phone', (e) => e.innerText);
  ok(/Member|Jasmine Green|member/i.test(t) && /Ploy Test/.test(t), 'second phone shows the same member card (' + t.slice(0, 120).replace(/\n/g, ' ') + ')');
  await d.screenshot({ path: '/tmp/l-web-in.png' });
  // 2a. LINE's web sign-in runs out (no LINE token): the phone keeps the LINE member it already had
  await d.evaluate(() => localStorage.removeItem('fake-li')); await d.reload({ waitUntil: 'networkidle0' }); await sleep(3000);
  ok(await d.evaluate(() => PosCraftLine.loggedIn && localStorage.getItem('pc-me').startsWith('m-L')), 'when LINE\'s web sign-in runs out, the phone stays signed in as the same LINE member');
  // 2b. a guest orders on the plain website first, then signs in with LINE: the order follows the LINE account
  const e = await mk({ width: 390, height: 844, isMobile: true, hasTouch: true }, false, false);
  await e.goto(B + '/?go=me', { waitUntil: 'networkidle0' }); await sleep(3000);
  const gid = await e.evaluate(async () => { const id = 'g' + Date.now(), me = localStorage.getItem('pc-me'), sh = await fetch('api/shop').then((r) => r.json());
    const sub = 65, svc = sh.serviceCharge ? Math.round(sub * sh.serviceCharge / 100) : 0, pre = sub + svc, tot = sh.vatAdded && sh.vatRate ? pre + Math.round(pre * sh.vatRate / 100) : pre;
    const r = await fetch('api/doc/orders/' + id, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-poscraft-device': localStorage.getItem('pc-device') }, body: JSON.stringify({ data: { id, no: 'A077', status: 'paid', store: sh.stores[0].id, customer: me, items: [{ itemId: 'thai-cheese', name: 'Thai Tea Cheese Foam', qty: 1, unit: 65, tops: [] }], subtotal: sub, svc, total: tot, createdAt: Date.now() } }) });
    return r.ok ? id : null; });
  await e.evaluate(() => { const b = [...document.querySelectorAll('#phone [data-a]')].find((x) => /log in/i.test(x.innerText)); if (b) b.click(); }); await sleep(800);
  await e.evaluate(() => { const b = document.querySelector('[data-a="weblogin"]'); if (b) b.click(); }); await sleep(5000);
  await c.reload({ waitUntil: 'networkidle0' }); await sleep(4000);
  const moved = await c.evaluate((id) => { const o = __poscraft.S.orders[id]; return o ? o.customer : null; }, gid);
  ok(!!gid && moved === (await c.evaluate(() => localStorage.getItem('pc-me'))), 'a guest order placed before LINE sign-in now shows on the LINE account\'s other phone (' + moved + ')');
  // 2c. the plain shop link opened in LINE's own browser (not the mini app) signs in with LINE by itself
  const f = await mk({ width: 390, height: 844, isMobile: true, hasTouch: true }, false, false);
  await f.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.20.0');
  await f.goto(B + '/', { waitUntil: 'networkidle0' }); await sleep(5000);
  ok(await f.evaluate(() => PosCraftLine.loggedIn), 'the plain link opened inside LINE signs in with LINE by itself');
  // 3. owner sees the LINE customer
  const s = await mk({ width: 1100, height: 900 }, false, false);
  await s.goto(B + '/setup.html', { waitUntil: 'networkidle0' }); await s.evaluate((x) => localStorage.setItem('pc-token', x), tok);
  await s.goto(B + '/setup.html#line', { waitUntil: 'networkidle0' }); await sleep(1500);
  const st = await s.evaluate(() => document.body.innerText);
  ok(/LINE login is on/.test(st) && /https:\/\/liff\.line\.me\/2001234567-AbCdEfGh\?go=orders/.test(st), 'Shop setup shows LINE on, the LIFF link and rich menu links');
  ok(/Ploy Test/.test(st), 'Shop setup lists the LINE customer');
  const png = await s.evaluate(() => document.querySelector('#rmdl').href.startsWith('blob:'));
  ok(png, 'rich menu picture is ready to download');
  await s.type('#rmtoken', 'bad-token-0123456789abcdef'); await s.click('#rmset'); await sleep(2500);
  ok(/did not accept this token/.test(await s.$eval('#erm', (e) => e.innerText)), 'a wrong channel access token gets a plain message');
  await s.type('#rmtoken', 'good-token-0123456789abcdef'); await s.click('#rmset'); await sleep(3000);
  ok(/The menu is on your LINE account/.test(await s.$eval('#erm', (e) => e.innerText)), 'Put the menu on LINE: done message (' + (await s.$eval('#erm', (e) => e.innerText)) + ')');
  const lst = await (await fetch("http://127.0.0.1:9911/_state")).json();
  const mine = lst.menus.find((m) => m.richMenuId === lst.default);
  ok(mine && /^POS Craft/.test(mine.name) && mine.areas.length === 3 && mine.areas[1].action.uri === 'https://liff.line.me/2001234567-AbCdEfGh?go=orders', 'LINE now shows the POS Craft menu for everyone, with the 3 shop links');
  ok(/image\/png/.test(lst.images[lst.default] || ''), 'the menu picture was sent to LINE');
  ok(!lst.menus.some((m) => m.richMenuId === 'richmenu-pos-old') && lst.menus.some((m) => m.richMenuId === 'richmenu-old-chatbot'), 'the old POS Craft menu is removed; other apps\' menus stay unless the box is ticked');
  ok(lst.unlinked.length >= 1, 'a menu linked to one customer by an older app is unlinked for the shop\'s LINE customers');
  ok(await s.$eval('#rmtoken', (e) => e.value) === '', 'the token box is cleared after use');
  await s.screenshot({ path: '/tmp/l-setup.png', fullPage: true });
  const cv = await s.$('#rmcanvas'); await cv.screenshot({ path: '/tmp/l-richmenu.png' });
  console.log('errors', errs); await browser.close(); console.log(fails ? fails + ' FAILED' : 'all passed');
})();
