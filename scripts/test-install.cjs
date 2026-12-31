// Click-by-click install test for POS Craft v0.2 (free version: one branch), in real headless Chromium.
// Run it against a FRESH install (empty database), the way a shop owner meets it after pressing a Deploy button:
//   npm install --no-save puppeteer-core @sparticuz/chromium jsqr
//   node scripts/test-install.cjs http://localhost:8080            # a server copy: Docker, wrangler dev, Netlify, Vercel...
//   node scripts/test-install.cjs http://localhost:8000 --static   # a plain web host with no server: one-device demo
// Screenshots go to ./test-shots. Exit code 0 means every check passed.
const chromiumMod = require('@sparticuz/chromium');
const chromium = chromiumMod.default || chromiumMod;
const puppeteer = require('puppeteer-core');
const jsQR = require('jsqr');
const fs = require('fs');

const BASE = (process.argv[2] || 'http://localhost:8080').replace(/\/$/, '');
const STATIC = process.argv.includes('--static');
const SHOTS = 'test-shots/' + (STATIC ? 'static' : 'server');
fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, n = 0;
const ok = (cond, what) => { n++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${what}`); if (!cond) fails++; return cond; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await fn(); if (v) return v; } catch (e) { /* not yet */ } await sleep(250); } return null; };

async function device(browser, name, vp) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport(vp);
  await p.emulateTimezone('Asia/Bangkok');
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  p.shot = (f) => p.screenshot({ path: `${SHOTS}/${f}.png` });
  return p;
}
async function readQR(page, sel) {
  const el = await page.$(sel); if (!el) return null;
  const shot = await el.screenshot({ encoding: 'base64' });
  const img = await page.evaluate(async (b64) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0);
    return { w: c.width, h: c.height, d: Array.from(x.getImageData(0, 0, c.width, c.height).data) };
  }, shot);
  const r = jsQR(Uint8ClampedArray.from(img.d), img.w, img.h);
  return r && r.data;
}
const tap = async (p, sel) => { const el = await p.waitForSelector(sel, { visible: true, timeout: 5000 }); await el.tap(); await sleep(500); };
const click = async (p, sel) => { const el = await p.waitForSelector(sel, { visible: true, timeout: 5000 }); await el.click(); await sleep(400); };
const type = async (p, sel, text) => { const el = await p.waitForSelector(sel, { visible: true, timeout: 5000 }); await el.evaluate((e) => { e.value = ''; }); await el.click(); await el.type(text, { delay: 15 }); };
const text = (p, sel = 'body') => p.$eval(sel, (e) => e.innerText).catch(() => '');

async function staticRun(browser) {
  const p = await device(browser, 'phone', { width: 390, height: 844, isMobile: true, hasTouch: true });
  await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
  ok(!p.url().includes('/setup'), 'no server: the app opens straight away (no setup screen)');
  ok(await p.$eval('#phone', (e) => e.innerText.length > 50).catch(() => false), 'no server: customer app shows');
  ok(await p.evaluate(() => window.PosCraftDB && window.PosCraftDB.shared === false), 'no server: runs as a one-device demo');
  await p.goto(BASE + '/setup.html', { waitUntil: 'networkidle0' });
  ok(/One-device demo/.test(await text(p)), 'no server: setup page explains the one-device demo and the Deploy buttons');
  await p.shot('s1-setup-demo');
  await p.goto(BASE + '/qr.html?store=asok', { waitUntil: 'networkidle0' });
  ok((await readQR(p, '#qr svg')) === BASE + '/#s=asok', 'no server: demo QR poster scans as the store link');
}

async function serverRun(browser) {
  const owner = await device(browser, 'owner laptop', { width: 1280, height: 860 });
  // 1. first visit after deploy: the setup wizard
  await owner.goto(BASE + '/', { waitUntil: 'networkidle0' });
  await owner.waitForFunction(() => /Welcome to POS Craft/.test(document.body.innerText), { timeout: 8000 }).catch(() => {});
  if (/One more step in Supabase/.test(await text(owner))) {
    // Supabase without its table yet: the page shows the SQL to paste. PC_TEST_SQL_CMD stands in for pasting it.
    ok((await owner.$eval('#sql', (e) => e.value)).includes('create table if not exists public.pc_docs'), 'Supabase: setup shows the SQL to paste, with a Copy button');
    await owner.shot('0-supabase-sql');
    if (process.env.PC_TEST_SQL_CMD) require('child_process').execSync(process.env.PC_TEST_SQL_CMD, { stdio: 'inherit' });
    await click(owner, '#again');
    await owner.waitForFunction(() => /Welcome to POS Craft/.test(document.body.innerText), { timeout: 8000 }).catch(() => {});
    ok(/Welcome to POS Craft/.test(await text(owner)), 'Supabase: after running the SQL, "Check again" opens the wizard');
  }
  ok(/\/setup(\.html)?$/.test(owner.url().split('#')[0]), 'first visit to the new address opens the setup wizard');
  const welcome = await text(owner);
  ok(/Connected: /.test(welcome), `step 1 shows the database: "${(welcome.match(/Connected: [^\n]*/) || [''])[0]}"`);
  await owner.shot('1-welcome');
  if (await owner.$('#code')) await type(owner, '#code', process.env.SETUP_CODE || '');
  await click(owner, '#next');
  // 2. shop and branches
  await type(owner, '#sname', 'Jasmine Tea Ari');
  await type(owner, '#sth', 'ชามะลิ อารีย์');
  await type(owner, '.branch[data-i="0"] [data-k="name"]', 'Ari Soi 1');
  await type(owner, '.branch[data-i="0"] [data-k="th"]', 'อารีย์ ซอย 1');
  ok(!(await owner.$('#addb')), 'free version: no "Add another branch" button');
  await owner.shot('2-shop');
  await click(owner, '#next');
  // 3. owner password
  await type(owner, '#p1', 'tea-shop-2027'); await type(owner, '#p2', 'tea-shop-2027x');
  await click(owner, '#go');
  ok(/not the same/.test(await text(owner, '#e')), 'mismatched passwords are caught');
  await type(owner, '#p2', 'tea-shop-2027');
  await owner.shot('3-password');
  await click(owner, '#go');
  ok(!!(await until(async () => /Your shop is ready/.test(await text(owner)))), 'setup finishes: "Your shop is ready"');
  await owner.shot('4-ready');
  // 4. connect a device: QR code
  await click(owner, '#dash');
  await owner.waitForSelector('#pcode', { timeout: 8000 });
  const code = await text(owner, '#pcode');
  const pairUrl = await readQR(owner, '#pairbox svg');
  ok(pairUrl === BASE + '/#pair=' + code, `connect-device QR scans as ${pairUrl}`);
  await owner.shot('5-connect-device');
  // 5. store QR posters show the shop's own branches
  await owner.goto(BASE + '/qr.html', { waitUntil: 'networkidle0' });
  await until(async () => (await owner.$$eval('#store option', (o) => o.length)) === 1);
  const opts = await owner.$$eval('#store option', (o) => o.map((x) => x.textContent));
  ok(opts.length === 1 && /Ari Soi 1/.test(opts[0]), `QR page lists the shop's branch: ${opts.join(', ')}`);
  ok((await text(owner, '.poster h1')) === 'Jasmine Tea Ari', 'poster shows the shop name');
  const second = await owner.evaluate(() => fetch('api/shop', { method: 'PUT', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + localStorage.getItem('pc-token') },
    body: JSON.stringify({ name: 'Jasmine Tea Ari', stores: [{ name: 'Ari Soi 1' }, { name: 'Siam' }] }) }).then(async (r) => [r.status, (await r.json()).error]));
  ok(second[0] === 400 && /one branch/.test(second[1] || ''), `free version: the server refuses a second branch (${second.join(' ')})`);
  const storeUrl = await readQR(owner, '#qr svg');
  ok(storeUrl === BASE + '/#s=b1', `branch poster QR scans as ${storeUrl}`);
  await owner.shot('6-poster');

  // 6. the counter iPad scans the connect-device QR
  const ipad = await device(browser, 'counter iPad', { width: 820, height: 1180, isMobile: true, hasTouch: true });
  await ipad.goto(pairUrl, { waitUntil: 'networkidle0' });
  await until(() => ipad.evaluate(() => window.PosCraftDB && window.PosCraftDB.role === 'staff'));
  ok(await ipad.evaluate(() => PosCraftDB.role === 'staff' && document.body.classList.contains('view-s')), 'iPad joins as a shop device and opens on the store screen');
  ok(/Live on all your devices/.test(await text(ipad, '#sync')), 'iPad shows "Live on all your devices"');
  ok(!(await ipad.evaluate(() => location.hash)), 'the one-time code is removed from the address bar');
  await ipad.shot('7-ipad-store');
  const reuse = await ipad.evaluate((c) => fetch('api/pair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: c }) }).then((r) => r.status), code);
  ok(reuse === 400, 'the same device code cannot be used twice');

  // 7. a customer scans the branch poster and orders, tap by tap
  const phone = await device(browser, 'customer phone', { width: 390, height: 844, isMobile: true, hasTouch: true });
  await phone.goto(storeUrl, { waitUntil: 'networkidle0' });
  await until(() => phone.evaluate(() => !!(window.__poscraft && document.querySelector('#phone [data-a]'))));
  ok(await phone.evaluate(() => document.documentElement.classList.contains('pc-guest') && PosCraftDB.role === 'guest'), 'customer phone is a guest (no store screens)');
  ok(/Ari Soi 1/.test(await text(phone, '#phone')), 'poster link opens the menu at Ari Soi 1');
  const ph = await text(phone, '#phone');
  ok(/Jasmine Tea Ari/.test(await text(phone, '.top')) && !/POS Craft/.test(ph), 'the phone shows the shop\'s own name, not "POS Craft"');
  ok(!(await phone.$('[data-a="fulfil"][data-v="delivery"]')) && !(await phone.$('[data-a="start"][data-v="delivery"]')) && !/Delivery/.test(ph), 'pickup only: no delivery choice');
  ok(!(await phone.$('.chswitch')) || !(await phone.$eval('.chswitch', (e) => e.offsetParent)), 'no demo "Open as LINE / Web" switch');
  await tap(phone, '[data-a="item"][data-v="jasmine-snow"]');
  if (await phone.$('[data-a="locdeny"]')) { await tap(phone, '[data-a="locdeny"]'); await tap(phone, '[data-a="item"][data-v="jasmine-snow"]'); }
  for (const s of ['[data-a="addcart"]', '[data-a="go"][data-v="checkout"]', '[data-a="pay"][data-v="promptpay"]', '[data-a="placepay"]']) await tap(phone, s);
  await phone.shot('8-phone-pay');
  await tap(phone, '[data-a="paid"]');
  const order = await until(() => phone.evaluate(() => Object.values(__poscraft.S.orders).find((o) => o.customer === PosCraftDB.me)));
  ok(!!order && order.store === 'b1' && order.no === 'A001', `phone places order ${order && order.no} at ${order && order.store}`);
  await phone.shot('9-phone-order');

  // 8. it reaches the counter iPad
  await ipad.bringToFront();
  const onIpad = await until(() => ipad.evaluate((id) => { const o = __poscraft.S.orders[id]; return o && o.pickupCode ? o : null; }, order.id), 12000);
  ok(!!onIpad, 'the order reaches the counter iPad within seconds, with its pickup code');
  await sleep(800);
  ok((await text(ipad, '#spane')).includes('A001'), 'the iPad store screen lists A001');
  await ipad.shot('10-ipad-order');
  // staff press the order's next-step button on the iPad
  const adv = await ipad.$(`[data-a="adv"][data-v="${order.id}"]`);
  if (adv) await adv.tap(); else await ipad.evaluate((id) => __poscraft.advance(__poscraft.S.orders[id]), order.id);
  ok(!!adv, 'the iPad shows a next-step button for the order');
  const ipadSt = await until(() => ipad.evaluate((id) => __poscraft.S.orders[id].status !== 'paid' && __poscraft.S.orders[id].status, order.id), 5000);
  ok(!!ipadSt, `the iPad moves the order on ("${ipadSt}")`);
  await phone.bringToFront();   // a phone with its screen on checks every 2.5 s; a hidden tab every 20 s
  const moved = await until(() => phone.evaluate((id) => __poscraft.S.orders[id] && __poscraft.S.orders[id].status !== 'paid' && __poscraft.S.orders[id].status, order.id), 12000);
  ok(!!moved, `the customer phone sees the shop move it on ("${moved}")`);
  await phone.shot('11-phone-status');

  // 9. privacy and locks
  const other = await device(browser, 'another customer', { width: 390, height: 844, isMobile: true, hasTouch: true });
  await other.goto(storeUrl, { waitUntil: 'networkidle0' });
  const seen = await until(() => other.evaluate((id) => __poscraft.S.orders[id] || null, order.id));
  ok(!!seen && !seen.pickupCode && !seen.customer, 'another phone sees the order in the queue but not its pickup code or customer');
  const menuW = await other.evaluate(() => fetch('api/doc/menu/x1', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-poscraft-device': localStorage.getItem('pc-device') }, body: JSON.stringify({ data: { id: 'x1', name: 'Free tea' } }) }).then((r) => r.status));
  ok(menuW === 403, 'a customer phone cannot change the menu');
  const steal = await other.evaluate((id) => fetch('api/doc/orders/' + id, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-poscraft-device': localStorage.getItem('pc-device') }, body: JSON.stringify({ data: { id, status: 'cancelled', store: 'b1' } }) }).then((r) => r.status), order.id);
  ok(steal === 403, "a customer phone cannot cancel someone else's order");
  await other.evaluate(() => window.__poscraft.act('view', { dataset: { v: 's' } }));
  await until(() => other.url().includes('/setup'), 5000);
  ok(/\/setup(\.html)?#login/.test(other.url()), 'a customer who opens the store side is sent to staff sign-in');
  await other.waitForSelector('#pw', { timeout: 5000 });
  await type(other, '#pw', 'wrong-password'); await click(other, '#login');
  ok(/not right/.test(await text(other, '#e1')), 'a wrong owner password is refused');
  await other.shot('12-signin');

  // 10. the pickup TV, opened by the owner
  await owner.goto(BASE + '/#tv=b1', { waitUntil: 'networkidle0' });
  await until(async () => (await text(owner, '#tvbig')).includes('A001'));
  ok((await text(owner, '#tvbig')).includes('A001'), 'the pickup TV screen for Ari Soi 1 shows A001');
  await owner.shot('13-tv');

  ok(/Jasmine Tea Ari/.test(await text(owner, '#tvbig')) && !/POS Craft|@poscraft|order\.poscraft/.test(await text(owner, '#tvbig')), 'the TV shows the shop name and its own address, no placeholder');
  ok(!/Delivery/.test(await text(ipad, '.stabs')) && /Members/.test(await text(ipad, '.stabs')), 'store tabs: no Delivery tab; Members tab');

  // 10b. test mode off: customers pay at the counter (or by the shop's PromptPay QR); staff mark orders paid
  const put = await owner.evaluate(async () => { const s = await (await fetch('api/shop')).json(); const r = await fetch('api/shop', { method: 'PUT', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + localStorage.getItem('pc-token') }, body: JSON.stringify({ ...s, testPay: false, promptpay: '0812345678' }) }); return [r.status, (await r.json()).shop]; });
  ok(put[0] === 200 && put[1].testPay === false && put[1].promptpay === '0812345678', 'owner turns test mode off and adds a PromptPay number');
  await other.goto(storeUrl, { waitUntil: 'networkidle0' }); await sleep(1500);
  if (await other.$('[data-a="locdeny"]')) await tap(other, '[data-a="locdeny"]');
  await tap(other, '[data-a="item"][data-v="jasmine-snow"]');
  if (await other.$('[data-a="locdeny"]')) { await tap(other, '[data-a="locdeny"]'); await tap(other, '[data-a="item"][data-v="jasmine-snow"]'); }
  for (const s of ['[data-a="addcart"]', '[data-a="go"][data-v="checkout"]']) await tap(other, s);
  const pays = await other.$$eval('[data-a="pay"]', (l) => l.map((e) => e.dataset.v));
  ok(pays.join() === 'promptpay,counter', 'test mode off: only real ways to pay show (' + pays.join(', ') + ')');
  await tap(other, '[data-a="pay"][data-v="counter"]'); await tap(other, '[data-a="placepay"]');
  const o2 = await until(() => other.evaluate(() => Object.values(__poscraft.S.orders).find((o) => o.customer === PosCraftDB.me)));
  ok(!!o2 && o2.unpaid === true && o2.pay === 'counter', `order ${o2 && o2.no} is placed straight away, marked to pay at the counter`);
  ok(/To pay ฿\d+ at the counter/.test(await text(other, '#phone')), 'the customer sees "To pay at the counter"');
  ok(!/Payment received/.test(await text(other, 'body')), 'no "Payment received" note for an order that is not paid yet');
  await other.shot('13b-pay-at-counter');
  const fake = await other.evaluate(async () => { const id = 'x' + Date.now(); await fetch('api/doc/orders/' + id, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-poscraft-device': localStorage.getItem('pc-device') }, body: JSON.stringify({ data: { id, no: 'A099', status: 'paid', store: 'b1', total: 65, subtotal: 65, items: [{ itemId: 'thai-cheese', name: 'Thai Tea Cheese Foam', qty: 1, unit: 65, tops: [] }], unpaid: false, createdAt: Date.now() } }) }); return id; });
  const fakeSeen = await until(() => ipad.evaluate((id) => __poscraft.S.orders[id] || null, fake), 8000);
  ok(!!fakeSeen && fakeSeen.unpaid === true, 'a phone cannot mark its own order as paid (the server keeps it "to pay")');
  const cheat = await other.evaluate(async () => { const id = 'y' + Date.now(); const r = await fetch('api/doc/orders/' + id, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-poscraft-device': localStorage.getItem('pc-device') }, body: JSON.stringify({ data: { id, no: 'A098', status: 'paid', store: 'b1', total: 5, subtotal: 65, items: [{ itemId: 'thai-cheese', name: 'Thai Tea Cheese Foam', qty: 1, unit: 65, tops: [] }], createdAt: Date.now() } }) }); return r.status; });
  ok(cheat === 400, 'a phone cannot send an order whose total does not add up (' + cheat + ')');
  const pts = await other.evaluate(async () => { const me = localStorage.getItem('pc-me'), h = { 'content-type': 'application/json', 'x-poscraft-device': localStorage.getItem('pc-device') };
    const cur = await fetch('api/changes?since=0', { headers: h }).then((r) => r.json()).then((j) => (j.docs.find((d) => d.p === 'members/' + me) || {}).d || { id: me, points: 0, life: 0, stamps: 0, coupons: [] });
    await fetch('api/doc/members/' + me, { method: 'PUT', headers: h, body: JSON.stringify({ data: { ...cur, id: me, points: (cur.points || 0) + 5000, life: (cur.life || 0) + 5000 } }) });
    const now = await fetch('api/changes?since=0', { headers: h }).then((r) => r.json()).then((j) => (j.docs.find((d) => d.p === 'members/' + me) || {}).d);
    return [cur.points || 0, now && now.points]; });
  ok(pts[1] <= pts[0] + 20, 'a phone cannot give itself points: +5000 asked, the card went from ' + pts[0] + ' to ' + pts[1]);
  // a cafe's stamp card uses the owner's number
  await owner.evaluate(async () => { const s = await (await fetch('api/shop')).json(); await fetch('api/shop', { method: 'PUT', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + localStorage.getItem('pc-token') }, body: JSON.stringify({ ...s, stampGoal: 12 }) }); });
  await other.goto(other.url().split('#')[0].replace(/\?.*$/, '') + '?go=rewards&r=1', { waitUntil: 'networkidle0' }); await sleep(2500);
  ok(/12 stamps give you 1 free drink/.test(await other.$eval('#phone', (e) => e.innerText)), 'a cafe\'s Rewards page shows the owner\'s stamp card rule (12 drinks, 1 free)');
  await ipad.bringToFront();
  await until(() => ipad.$(`[data-a="markpaid"][data-v="${o2.id}"]`), 12000);
  ok(/TO PAY/.test(await text(ipad, '#spane')), 'the iPad shows TO PAY on the order');
  await ipad.shot('13c-ipad-to-pay');
  await tap(ipad, `[data-a="markpaid"][data-v="${o2.id}"]`);
  const paidNow = await until(() => ipad.evaluate((id) => __poscraft.S.orders[id].unpaid === false, o2.id), 5000);
  ok(!!paidNow, 'staff tap Mark paid and the order is paid');

  // 11. the owner removes the iPad; it loses the store screens
  await owner.goto(BASE + '/setup.html#team', { waitUntil: 'networkidle0' });
  await owner.waitForSelector('[data-rm]', { timeout: 8000 });
  ok((await owner.$$('#devs .dev')).length === 2, 'owner screen lists 2 devices (owner and the iPad)');
  owner.once('dialog', (d) => d.accept());
  await click(owner, '[data-rm]');
  await ipad.bringToFront();
  const dropped = await until(() => ipad.evaluate(() => PosCraftDB.role === 'guest'), 12000);
  ok(!!dropped, 'a removed iPad drops back to customer rights');
  await owner.shot('14-devices');

  // 11b. staff: the owner adds a person, their phone joins with the code made for them, and removing them signs it out
  await owner.goto(BASE + '/setup.html#team', { waitUntil: 'networkidle0' }); await sleep(800);
  await owner.type('#stname', 'Ploy'); await tap(owner, '#staddbtn');
  await owner.waitForSelector('[data-st] .stbox .code', { timeout: 8000 });
  const stUrl = await readQR(owner, '[data-st] .stbox svg');
  ok(/#pair=[A-Z0-9]{8}$/.test(stUrl || '') && /Ploy scans this/.test(await text(owner, '#stlist')), 'owner adds staff member Ploy and gets a join QR for them');
  const dup = await owner.evaluate(() => fetch('api/staff', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + localStorage.getItem('pc-token') }, body: JSON.stringify({ name: 'ploy' }) }).then((r) => r.status));
  ok(dup === 409, 'the same name cannot be added twice');
  const ploy = await device(browser, 'Ploy phone', { width: 390, height: 844, isMobile: true, hasTouch: true });
  await ploy.goto(stUrl, { waitUntil: 'networkidle0' });
  await until(() => ploy.evaluate(() => window.PosCraftDB && PosCraftDB.role === 'staff'));
  ok(await ploy.evaluate(() => PosCraftDB.role === 'staff' && PosCraftDB.name === 'Ploy'), "Ploy's phone joins as staff under her name");
  ok(await ploy.evaluate(() => fetch('api/staff', { headers: { authorization: 'Bearer ' + localStorage.getItem('pc-token') } }).then((r) => r.status)) === 403, 'staff cannot see or change the staff list');
  await owner.goto(BASE + '/setup.html#team', { waitUntil: 'networkidle0' }); await sleep(800);
  ok(/Ploy[\s\S]*1 device\(s\) signed in/.test(await text(owner, '#stlist')), 'the staff list shows Ploy with 1 device signed in');
  await owner.shot('14b-staff');
  owner.once('dialog', (d) => d.accept());
  await tap(owner, '[data-strm]'); await sleep(1200);
  ok(/No staff yet/.test(await text(owner, '#stlist')), 'owner removes Ploy');
  const out = await until(() => ploy.evaluate(() => fetch('api/me', { headers: { authorization: 'Bearer ' + localStorage.getItem('pc-token') } }).then((r) => r.json()).then((j) => j.role === 'guest')), 8000);
  ok(!!out, "removing Ploy signs her phone out of the store screens");

  // 12. installable, and opens without internet once it has been used
  const cdp = await phone.target().createCDPSession();
  const inst = await cdp.send('Page.getInstallabilityErrors');
  ok(inst.installabilityErrors.length === 0, `installable as an app (${JSON.stringify(inst.installabilityErrors.map((e) => e.errorId))})`);
  await phone.evaluate(() => navigator.serviceWorker.ready);
  await phone.setOfflineMode(true);
  await phone.reload({ waitUntil: 'domcontentloaded' });
  await sleep(2500);
  ok(await phone.evaluate(() => document.querySelector('#phone') && document.querySelector('#phone').innerText.length > 50 && PosCraftDB.shared), 'opens with no internet, with the shop it knows');
  await phone.setOfflineMode(false);
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: [...chromium.args, '--no-sandbox'], headless: true });
  try { if (STATIC) await staticRun(browser); else await serverRun(browser); } catch (e) { ok(false, 'test crashed: ' + e.message); console.error(e); }
  ok(errors.length === 0, `no script errors${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`);
  await browser.close();
  console.log(`${n - fails}/${n} checks passed${fails ? `, ${fails} failed` : ''}. Screenshots in ${SHOTS}/`);
  process.exit(fails ? 1 : 0);
})();
