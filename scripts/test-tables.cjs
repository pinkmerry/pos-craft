// Restaurant tables, on a fresh server: table QR posters, the table code, two phones ordering on one bill,
// the table number on the store and kitchen screens, Close table, and a new bill for the next guests.
//   npx wrangler dev   (fresh database)   then   node scripts/test-tables.cjs http://127.0.0.1:8787
const chromiumMod = require('@sparticuz/chromium');
const chromium = chromiumMod.default || chromiumMod;
const puppeteer = require('puppeteer-core');
const jsQR = require('jsqr');
const BASE = (process.argv[2] || 'http://localhost:8787').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, n = 0; const errors = [];
const ok = (c, m) => { n++; if (c) console.log('PASS  ' + m); else { fails++; console.log('FAIL  ' + m); } };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await fn(); if (v) return v; } catch (e) { /* not yet */ } await sleep(250); } return null; };
const text = (p, sel = 'body') => p.$eval(sel, (e) => e.innerText).catch(() => '');
const tap = async (p, sel) => { const el = await p.waitForSelector(sel, { visible: true, timeout: 6000 }); await el.tap(); await sleep(500); };
async function device(browser, name, vp, token) {
  const ctx = await browser.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport(vp); await p.emulateTimezone('Asia/Bangkok');
  if (token) await p.evaluateOnNewDocument((t) => localStorage.setItem('pc-token', t), token);
  p.on('pageerror', (e) => errors.push(name + ': ' + e.message));
  return p;
}
async function readQR(page, el) {
  const shot = await el.screenshot({ encoding: 'base64' });
  const img = await page.evaluate(async (b64) => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0); return { w: c.width, h: c.height, d: Array.from(x.getImageData(0, 0, c.width, c.height).data) }; }, shot);
  const r = jsQR(Uint8ClampedArray.from(img.d), img.w, img.h); return r && r.data;
}
async function order(p, item) {
  await p.evaluate((v) => { const b = document.querySelector('[data-a="locdeny"]'); if (b) b.click(); document.querySelector('#phone [data-a="item"][data-v="' + v + '"]').click(); }, item); await sleep(600);
  for (const s of ['[data-a="addcart"]', '[data-a="go"][data-v="checkout"]']) await tap(p, s);
  const ck = await text(p, '#phone');
  await tap(p, '[data-a="pay"][data-v="counter"]'); await tap(p, '[data-a="placepay"]'); await sleep(1500);
  return ck;
}

(async () => {
  const browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true });
  const api = (path, method, body, tok) => fetch(BASE + '/api/' + path, { method: method || 'GET', headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));
  // 1. set up a restaurant with 6 tables and table codes, real payments (pay at the counter)
  const set = await api('setup', 'POST', { password: 'tea-shop-2027', device: 'Owner', shop: { name: 'Baan Noodle', stores: [{ name: 'Ari', h24: true }], kind: 'restaurant', tables: 6, tableCode: true, testPay: false } });
  ok(set.status === 200 && set.json.shop.kind === 'restaurant' && set.json.shop.tables === 6 && set.json.shop.tableCode === true, 'setup: a restaurant with 6 tables and table codes');
  const tok = set.json.token, st = set.json.shop.stores[0].id;
  // 2. the owner screen shows the shop type; QR posters: one per table, each opening its table
  const owner = await device(browser, 'owner', { width: 1280, height: 900 }, tok);
  await owner.goto(BASE + '/setup.html', { waitUntil: 'networkidle0' }); await sleep(800);
  ok(await owner.evaluate(() => document.querySelector('[name=skind][value=restaurant]').checked && document.querySelector('#stables').value === '6'), 'Shop setup shows Restaurant with 6 tables');
  await owner.goto(BASE + '/qr.html', { waitUntil: 'networkidle0' }); await sleep(800);
  const posters = await owner.$$('#many .tcard:not(.take)');
  ok(posters.length === 6, 'QR posters: the page shows a card for each of the 6 tables (' + posters.length + ')');
  ok(await owner.evaluate(() => !!document.querySelector('#back') && !!document.querySelector('.tcard.take') && /Print all 6 tables/.test(document.querySelector('#print').textContent)), 'QR posters: Back button, a takeaway card and Print all 6 tables');
  const pa = await owner.evaluate(() => { window.print = () => {}; document.querySelector('[data-print="3"]').click(); return new Promise((r) => setTimeout(() => r([document.querySelectorAll('#printarea .poster').length, document.querySelector('#printarea').innerText]), 200)); });
  ok(pa[0] === 1 && /Table 3/.test(pa[1]), 'QR posters: Print on table 3 prints just that poster');
  const q3 = await readQR(owner, (await owner.$$('#many .tcard:not(.take) .tq'))[2]);
  ok(q3 === BASE + '/#s=' + st + '&t=3', 'the table 3 poster QR scans as ' + q3);
  ok(/Table 3/.test(await text(owner, '#many')) && /table code/i.test(await text(owner, '#note')) && /table code/i.test(pa[1]), 'the table 3 card and its printed poster say Table 3 and ask guests for the table code');
  // 3. staff see each table's code
  const tabs = (await api('tables?store=' + st, 'GET', null, tok)).json;
  ok(Array.isArray(tabs) && tabs.length === 6 && /^\d{4}$/.test(tabs[2].code), 'staff get the 6 tables with a 4-digit code each');
  ok((await api('tables?store=' + st)).status === 403, 'a customer phone cannot read the table codes');
  const code3 = tabs[2].code;
  // 4. guest A scans table 3: the code sheet, a wrong code, then the right one
  const A = await device(browser, 'guest A', { width: 390, height: 844, isMobile: true, hasTouch: true });
  await A.goto(q3, { waitUntil: 'networkidle0' }); await sleep(1500);
  ok(/Table 3/.test(await text(A, '#phone')) && !!(await A.$('[data-f="tcode"]')), 'scanning table 3 asks for the table code');
  await A.type('[data-f="tcode"]', code3 === '0000' ? '1111' : '0000'); await tap(A, '[data-a="tablejoin"]'); await sleep(800);
  ok(/not right/.test(await text(A, '#phone')), 'a wrong code is refused');
  await A.$eval('[data-f="tcode"]', (e) => { e.value = ''; }); await A.type('[data-f="tcode"]', code3); await tap(A, '[data-a="tablejoin"]'); await sleep(800);
  ok(!(await A.$('[data-f="tcode"]')) && await A.evaluate(() => !!__poscraft.C.tableSess), 'the right code opens the menu for table 3');
  ok(/Pad Thai/.test(await text(A, '#phone')) && /Popular/.test(await text(A, '#phone')) && !/km/.test(await text(A, '#phone')) && !/Milk tea/.test(await text(A, '#phone')), 'the guest sees the restaurant menu (Popular, Pad Thai), not the tea menu or the branch distance');
  ok(/Table 3[\s\S]*Dine in[\s\S]*Call staff/.test(await text(A, '#phone')), 'a table bar shows Table 3 · Dine in with Call staff');
  await A.screenshot({ path: '/tmp/guest-menu.png' });
  const ck = await order(A, 'pad-thai');
  ok(/We bring your order to your table/.test(ck) && !/Pickup time/.test(ck), 'checkout says the order comes to table 3 (no pickup time)');
  const oA = await until(() => A.evaluate(() => Object.values(__poscraft.S.orders).find((o) => o.customer === PosCraftDB.me)));
  ok(oA && oA.table === 3 && !!oA.tableSess, 'order ' + (oA && oA.no) + ' carries table 3');
  ok(/Table 3/.test(await text(A, '#phone')), "guest A's order screen shows Table 3");
  // 5. guest B at the same table orders too: one bill
  const B = await device(browser, 'guest B', { width: 390, height: 844, isMobile: true, hasTouch: true });
  await B.goto(q3, { waitUntil: 'networkidle0' }); await sleep(1500);
  await B.type('[data-f="tcode"]', code3); await tap(B, '[data-a="tablejoin"]'); await sleep(800);
  await order(B, 'green-curry');
  const oB = await until(() => B.evaluate(() => Object.values(__poscraft.S.orders).find((o) => o.customer === PosCraftDB.me)));
  ok(oB && oB.table === 3 && oB.tableSess === oA.tableSess, 'guest B on another phone joins the same table bill');
  // 5b. My table: both orders on one bill; Call staff
  await A.evaluate(() => document.querySelector('#phone .tabbar [data-v="table"]').click()); await sleep(1200);
  const mt = await text(A, '#phone');
  ok(/your bill/.test(mt) && new RegExp(oA.no).test(mt) && new RegExp(oB.no).test(mt) && /Pad Thai/.test(mt) && /Green Curry/.test(mt), 'My table shows both orders on one bill (' + oA.no + ', ' + oB.no + ')');
  await A.screenshot({ path: '/tmp/guest-mytable.png' });
  await A.evaluate(() => document.querySelector('#phone [data-a="callstaff"]').click()); await sleep(500);
  await tap(A, '[data-a="tcall"][data-v="waiter"]'); await sleep(800);
  ok(/A server is on the way/.test(await text(A, '#phone')), 'Call staff: the guest sees "A server is on the way"');
  // 6. the store: TABLE 3 on the orders, the kitchen, and the Tables tab with the bill
  await owner.goto(BASE + '/#s=' + st, { waitUntil: 'networkidle0' }); await sleep(1500);
  await owner.evaluate(() => document.querySelector('[data-a="view"][data-v="s"]').click()); await sleep(800);
  ok(/TABLE 3/.test(await text(owner, '#spane')), 'the store orders show TABLE 3');
  ok(await until(async () => /Table 3 is calling/.test(await text(owner, '#spane')), 12000), 'every store tab shows "Table 3 is calling"');
  await owner.evaluate(() => document.querySelector('.callstrip [data-a="tack"]').click()); await sleep(1200);
  ok(!/is calling/.test(await text(owner, '#spane')), 'staff tap Done and the call clears');
  await owner.evaluate(() => document.querySelector('[data-a="stab"][data-v="kds"]').click()); await sleep(600);
  ok(/Table 3/.test(await text(owner, '#spane')) && /Pad Thai/.test(await text(owner, '#spane')), 'the kitchen screen shows Table 3 and its dishes');
  await owner.evaluate(() => document.querySelector('#spane [data-a="kitem"]').click()); await sleep(800);
  ok(await owner.evaluate(() => !!document.querySelector('#spane .kit.done')), 'a cook taps a dish and it is crossed out as done');
  await owner.evaluate(() => document.querySelector('[data-a="view"][data-v="t"]').click()); await sleep(1500);
  ok(/Kitchen screen/.test(await text(owner, '.top')) && /Table 3/.test(await text(owner, '#tvbig')), 'the Order screen becomes the Kitchen screen with the table orders');
  await owner.screenshot({ path: '/tmp/kitchen-wall.png' });
  await owner.evaluate(() => document.querySelector('[data-a="view"][data-v="s"]').click()); await sleep(600);
  // the counter orders for table 2, on its bill
  await owner.evaluate(() => document.querySelector('[data-a="stab"][data-v="pos"]').click()); await sleep(1200);
  await owner.select('[data-f="postable"]', '2'); await sleep(600);
  await owner.evaluate(() => document.querySelector('[data-a="sitem"][data-v="som-tam"]').click()); await sleep(600);
  await owner.evaluate(() => { const b = document.querySelector('[data-a="saddcart"],[data-a="addcart"]'); if (b) b.click(); }); await sleep(600);
  await owner.evaluate(() => document.querySelector('[data-a="spay"][data-v="later"]').click()); await sleep(1500);
  await owner.evaluate(() => { const m = document.querySelector('#modal [data-a="closemodal"]'); if (m) m.click(); });
  const t2 = await owner.evaluate(() => Object.values(__poscraft.S.orders).find((o) => o.channel === 'pos' && o.table === 2));
  ok(t2 && t2.unpaid && !!t2.tableSess, 'the counter puts an order on table 2\'s bill, to pay later');
  await owner.evaluate(() => document.querySelector('[data-a="stab"][data-v="tables"]').click()); await sleep(1500);
  const tt = await text(owner, '#spane');
  ok(/3[\s\S]*2 order\(s\)[\s\S]*to pay/.test(tt) && new RegExp('Code\\s*' + code3).test(tt), 'Tables tab: table 3 has 2 orders to pay and shows its code');
  // 7. Close table: two taps, the bill is marked paid, a new code
  await owner.evaluate(() => document.querySelector('[data-a="closetable"][data-v="3"]').click()); await sleep(400);
  ok(/Tap again/.test(await text(owner, '#spane')), 'Close table asks for a second tap');
  await owner.evaluate(() => document.querySelector('[data-a="closetable"][data-v="3|cash"],[data-a="closetable"][data-v="3"]').click()); await sleep(2000);
  const after = (await api('tables?store=' + st, 'GET', null, tok)).json[2];
  ok(after.session !== oA.tableSess && after.code !== code3, 'after Close table, table 3 has a new bill and a new code (' + after.code + ')');
  ok(await until(() => owner.evaluate((id) => __poscraft.S.orders[id] && __poscraft.S.orders[id].unpaid === false, oA.id)), 'closing marked the table\'s orders paid');
  ok(await until(() => A.evaluate(() => !__poscraft.C.tableSess && /closed and paid/.test(document.querySelector('#phone').innerText))), 'without a reload, guest A\'s table screen clears to a thank-you card');
  ok(await A.evaluate(() => !/A0\d\d · you/.test(document.querySelector('#phone').innerText)), 'the closed bill\'s orders are gone from guest A\'s table screen');
  await tap(A, '.tabbar [data-a="go"][data-v="me"]'); await sleep(600);
  const meA = await text(A, '#phone');
  ok(/Order history/.test(meA) && /Table 3 · \d order/.test(meA) && /paid/.test(meA), 'guest A\'s Me page lists the closed table 3 bill under Order history');
  // 8. the old session can no longer order; guest A must ask for the new code
  const stale = await A.evaluate(async (o) => { const id = 'x' + Date.now(); const r = await fetch('api/doc/orders/' + id, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-poscraft-device': localStorage.getItem('pc-device') }, body: JSON.stringify({ data: { ...o, id, no: 'A099', createdAt: Date.now() } }) }); return r.status; }, oA);
  ok(stale === 409, 'an order on the closed bill is refused (' + stale + ')');
  await A.goto('about:blank'); await A.goto(q3, { waitUntil: 'networkidle0' }); await sleep(1500);
  ok(!!(await A.$('[data-f="tcode"]')), 'scanning table 3 again asks for the new code');
  await A.type('[data-f="tcode"]', after.code); await tap(A, '[data-a="tablejoin"]'); await sleep(800);
  ok(await A.evaluate((s) => __poscraft.C.tableSess === s, after.session), 'with the new code, the next guests start a new bill');
  // 9. a cafe has no tables
  // a takeaway guest in the same restaurant scans the store QR (no table): a pickup order, on the pickup TV; table orders are not
  const E = await device(browser, 'takeaway guest', { width: 390, height: 844, isMobile: true, hasTouch: true });
  await E.goto(BASE + '/#s=' + st, { waitUntil: 'networkidle0' }); await sleep(1500);
  const eck = await order(E, 'mango-sticky');
  ok(/Takeaway order/.test(eck) && /dishes ahead/.test(eck) && !/cups/.test(eck), 'a guest without a table sees "Takeaway order" and dish wording at checkout');
  const eo = await E.evaluate(() => Object.values(__poscraft.S.orders).sort((a, b) => b.createdAt - a.createdAt)[0]);
  ok(eo && !eo.table && eo.fulfil === 'pickup', 'the takeaway order ' + (eo && eo.no) + ' has no table');
  await sleep(1500);
  const tvm = await owner.evaluate((st) => { const m = __poscraft.tvModel(st); return { recv: m.recv.map((o) => o.no), tables: m.recv.concat(m.ready).some((o) => o.table) }; }, st);
  ok(tvm.recv.includes(eo.no) && !tvm.tables, 'the pickup TV shows the takeaway order and no table orders (' + tvm.recv.join(', ') + ')');
  // a phone where LINE (or a LINE login) drops the #s=..&t=.. part of the address right after the scan still keeps the table
  const D = await device(browser, 'guest D (LINE drops the link)', { width: 390, height: 844, isMobile: true, hasTouch: true });
  await D.evaluateOnNewDocument(() => { addEventListener('DOMContentLoaded', () => { if (location.hash) history.replaceState(null, '', location.pathname + location.search); }); });
  await D.goto(BASE + '/#s=' + st + '&t=1', { waitUntil: 'networkidle0' }); await sleep(1500);
  ok(/Table 1/.test(await text(D, '#phone')) && !!(await D.$('[data-f="tcode"]')), 'even if the app\'s address loses #s=..&t=1 after the scan, the guest is still at Table 1');
  // a LINE (LIFF) table link: https://liff.line.me/<id>?s=<store>&t=<n> reaches the app as ?liff.state=%3Fs%3D..%26t%3D..
  const F = await device(browser, 'guest F (LIFF link)', { width: 390, height: 844, isMobile: true, hasTouch: true });
  await F.goto(BASE + '/?liff.state=' + encodeURIComponent('?s=' + st + '&t=5'), { waitUntil: 'networkidle0' }); await sleep(1500);
  ok(/Table 5/.test(await text(F, '#phone')) && !!(await F.$('[data-f="tcode"]')), 'a LIFF table link (liff.state ?s=..&t=5) opens Table 5 and asks for its code');
  await F.goto(BASE + '/?again=2&s=' + st + '&t=4', { waitUntil: 'networkidle0' }); await sleep(1500);
  ok(/Table 4/.test(await text(F, '#phone')), 'after LIFF hands over, the plain ?s=..&t=4 address keeps the guest at Table 4');
  ok((await api('table/join', 'POST', { store: st, table: 99 })).status === 404, 'a table number that does not exist is refused');
  ok(!errors.length, 'no script errors ' + errors.join(' | '));
  await browser.close();
  console.log(`${n - fails}/${n} table checks passed`); process.exit(fails ? 1 : 0);
})();
