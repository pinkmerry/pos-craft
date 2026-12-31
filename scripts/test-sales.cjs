// Service charge and VAT, online receipts and the sales dashboard, on a fresh server, first as a cafe, then as a restaurant.
//   npx wrangler dev   (fresh database)   then   node scripts/test-sales.cjs http://127.0.0.1:8787
const chromiumMod = require('@sparticuz/chromium');
const chromium = chromiumMod.default || chromiumMod;
const puppeteer = require('puppeteer-core');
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
async function order(p, item) {
  await p.evaluate((v) => { const b = document.querySelector('[data-a="locdeny"]'); if (b) b.click(); document.querySelector('#phone [data-a="item"][data-v="' + v + '"]').click(); }, item); await sleep(600);
  for (const s of ['[data-a="addcart"]', '[data-a="go"][data-v="checkout"]']) await tap(p, s);
  const ck = await text(p, '#phone');
  await tap(p, '[data-a="pay"][data-v="counter"]'); await tap(p, '[data-a="placepay"]'); await sleep(1500);
  return ck;
}
const frameText = async (p) => { const f = await (await p.waitForSelector('#rcf', { timeout: 6000 })).contentFrame(); await until(async () => /Total/.test(await f.$eval('body', (e) => e.innerText)), 8000); return f.$eval('body', (e) => e.innerText); };
const last = (p) => p.evaluate(() => Object.values(__poscraft.S.orders).sort((a, b) => b.createdAt - a.createdAt)[0]);
const view = (p, v) => p.evaluate((v) => document.querySelector('[data-a="view"][data-v="' + v + '"]').click(), v);
const stab = (p, v) => p.evaluate((v) => document.querySelector('[data-a="stab"][data-v="' + v + '"]').click(), v);

(async () => {
  const browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true });
  const api = (path, method, body, tok) => fetch(BASE + '/api/' + path, { method: method || 'GET', headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));
  // 1. a cafe with a 10% service charge and 7% VAT added on top, real payments
  const set = await api('setup', 'POST', { password: 'tea-shop-2027', device: 'Owner', shop: { name: 'Tea Ari', stores: [{ name: 'Ari', h24: true }], testPay: false, promptpay: '0812345678' } });
  const tok = set.json.token, st = set.json.shop.stores[0].id;
  const owner = await device(browser, 'owner', { width: 1280, height: 900 }, tok);
  await owner.goto(BASE + '/setup.html#shop', { waitUntil: 'networkidle0' }); await sleep(800);
  await owner.evaluate(() => { const c = document.querySelector('#ssvcon'); c.checked = true; c.dispatchEvent(new Event('change')); });
  await owner.$eval('#ssvc', (e) => { e.value = ''; }); await owner.type('#ssvc', '10');
  await owner.select('#svatmode', 'add'); await owner.type('#staxid', '0105556012345');
  await sleep(300);
  ok(/฿100 order \+ service charge ฿10 \+ VAT ฿8 = ฿118/.test(await text(owner, '#chex')), 'Shop setup shows the example: ฿100 + service ฿10 + VAT ฿8 = ฿118');
  await owner.evaluate(() => document.querySelector('#saveshop').click()); await sleep(1200);
  const shop = (await api('shop')).json;
  ok(shop.serviceCharge === 10 && shop.vatRate === 7 && shop.vatAdded === true && shop.taxId === '0105556012345', 'the shop saves service charge 10%, VAT 7% added, and the Tax ID');

  // 2. a customer orders: checkout shows both lines and the order carries them
  const cust = await device(browser, 'customer', { width: 390, height: 844, isMobile: true, hasTouch: true });
  await cust.goto(BASE + '/#s=' + st, { waitUntil: 'networkidle0' }); await sleep(1500);
  const ck = await order(cust, 'jasmine-snow');
  ok(/Service charge 10%/.test(ck) && /VAT 7%/.test(ck), 'checkout shows "Service charge 10%" and "VAT 7%"');
  const o1 = await last(cust);
  const want = (s) => { const sv = Math.round(s * 0.1), v = Math.round((s + sv) * 0.07); return { sv, v, t: s + sv + v }; };
  const w1 = want(o1.subtotal);
  ok(o1.svc === w1.sv && o1.vat === w1.v && o1.total === w1.t && o1.vatAdded && o1.rk, `order ${o1.no}: ฿${o1.subtotal} + service ฿${o1.svc} + VAT ฿${o1.vat} = ฿${o1.total}`);
  // 3. the customer's receipt (a bill until paid), online, with a link that works on another phone
  await cust.evaluate(() => document.querySelector('#phone [data-a="receipt"]').click()); await sleep(500);
  let rt = await frameText(cust);
  ok(/Bill/.test(rt) && /Not paid yet/.test(rt) && /Service charge 10%/.test(rt) && /VAT 7%/.test(rt) && new RegExp('Total\\s*฿' + o1.total.toFixed(2).replace('.', '\\.')).test(rt.replace(/,/g, '')), 'customer sees the bill online: Not paid yet, service charge, VAT, total');
  ok(/Tax ID 0105556012345/.test(rt), 'the receipt shows the shop\'s Tax ID');
  const pub = await api('receipt?o=' + encodeURIComponent(o1.id) + '&k=' + o1.rk);
  ok(pub.status === 200 && pub.json.orders[0].total === o1.total && !pub.json.orders[0].customer && !pub.json.orders[0].rk, 'the receipt link opens on any phone, without the customer\'s details');
  ok((await api('receipt?o=' + encodeURIComponent(o1.id) + '&k=wrongkey12')).status === 403, 'a wrong receipt link is refused');
  // 4. staff take the payment: the receipt says Paid
  await owner.goto(BASE + '/', { waitUntil: 'networkidle0' }); await sleep(1500); await view(owner, 's'); await sleep(800);
  await until(() => owner.evaluate((id) => !!document.querySelector('[data-a="markpaid"][data-v="' + id + '"]'), o1.id));
  await owner.evaluate((id) => document.querySelector('[data-a="markpaid"][data-v="' + id + '"]').click(), o1.id); await sleep(1200);
  ok(await owner.evaluate((id) => !!document.querySelector('[data-a="receipt"][data-v="' + id + '"]'), o1.id), 'the store order card has a Receipt button');
  await owner.evaluate((id) => document.querySelector('[data-a="receipt"][data-v="' + id + '"]').click(), o1.id); await sleep(500);
  rt = await frameText(owner);
  ok(/Paid/.test(rt) && !/Not paid yet/.test(rt) && /At the counter|Cash|PromptPay/.test(rt), 'after Mark paid, the store\'s receipt says Paid');
  await owner.evaluate(() => document.querySelector('#modal [data-a="closemodal"]').click());
  // 5. a counter sale: the total has the charges and the receipt is online
  await stab(owner, 'pos'); await sleep(800);
  await owner.evaluate(() => document.querySelector('[data-a="sitem"][data-v="jasmine-snow"]').click()); await sleep(600);
  await owner.evaluate(() => { const b = document.querySelector('[data-a="saddcart"],[data-a="addcart"]'); if (b) b.click(); }); await sleep(600);
  ok(/Service charge 10%/.test(await text(owner, '.ticket')) && /VAT 7%/.test(await text(owner, '.ticket')), 'the counter ticket shows service charge and VAT');
  await owner.evaluate(() => document.querySelector('[data-a="spay"][data-v="cash"]').click()); await sleep(800);
  const b1 = await last(owner); const wb = want(b1.subtotal);
  ok(b1.channel === 'pos' && b1.total === wb.t && b1.svc === wb.sv, `counter order ${b1.no}: total ฿${b1.total} with the charges`);
  rt = await frameText(owner);
  ok(/Paid/.test(rt) && /Cash/.test(rt) && new RegExp(b1.no).test(rt), 'the counter receipt is online and says Paid with Cash');
  await owner.evaluate(() => document.querySelector('#modal [data-a="closemodal"]').click());
  // 5b. a counter sale by PromptPay shows the customer the QR for the total before it counts as paid
  await owner.evaluate(() => document.querySelector('[data-a="sitem"][data-v="jasmine-snow"]').click()); await sleep(600);
  await owner.evaluate(() => { const b = document.querySelector('[data-a="saddcart"],[data-a="addcart"]'); if (b) b.click(); }); await sleep(600);
  const before = Object.keys(await owner.evaluate(() => window.__poscraft.S.orders)).length;
  await owner.evaluate(() => document.querySelector('[data-a="spay"][data-v="promptpay"]').click()); await sleep(600);
  const ppm = await owner.evaluate(() => { const m = document.querySelector('[data-a="ppok"]'); return m ? [m.closest('.mbox').innerText, !!m.closest('.mbox').querySelector('svg')] : null; });
  const after1 = Object.keys(await owner.evaluate(() => window.__poscraft.S.orders)).length;
  ok(ppm && /PromptPay ฿/.test(ppm[0]) && ppm[1] && after1 === before, 'counter PromptPay shows the QR for the total and waits for staff to check the slip');
  await owner.evaluate(() => document.querySelector('[data-a="ppok"]').click()); await sleep(800);
  const b2 = await last(owner);
  ok(b2.channel === 'pos' && b2.pay === 'promptpay' && !b2.unpaid, `after Paid · slip checked, ${b2.no} is paid by PromptPay`);
  await owner.evaluate(() => document.querySelector('#modal [data-a="closemodal"]').click());
  // 5c. handing over an unpaid pickup order takes the payment in the same tap
  await cust.goto(BASE + '/?again=1#s=' + st, { waitUntil: 'networkidle0' }); await sleep(1500);
  await cust.evaluate(() => { const b = document.querySelector('[data-a="tab"][data-v="menu"],[data-a="go"][data-v="menu"]'); if (b && !document.querySelector('#phone [data-a="item"]')) b.click(); }); await sleep(500);
  await order(cust, 'jasmine-snow'); const due = await last(cust);
  await stab(owner, 'queue'); await until(() => owner.evaluate((id) => !!document.querySelector('[data-a="adv"][data-v="' + id + '"]'), due.id), 12000);
  {
    for (let i = 0; i < 4; i++) { const lab = await owner.evaluate((id) => { const b = document.querySelector('[data-a="adv"][data-v="' + id + '"]'); return b ? b.textContent : null; }, due.id); if (!lab) break; const last1 = /picked up/i.test(lab); if (last1) { ok(/^Paid ฿/.test(lab), 'an unpaid order\'s last button says Paid ฿… · picked up (' + lab + ')'); } await owner.evaluate((id) => document.querySelector('[data-a="adv"][data-v="' + id + '"]').click(), due.id); await sleep(900); if (last1) { await sleep(1500); const srv = (await api('sales?store=' + st + '&from=0', 'GET', null, tok)).json.find((x) => x.id === due.id); ok(srv && srv.status === 'done' && !srv.unpaid, 'one tap on Paid · picked up saves it on the server as picked up and paid (' + (srv && srv.status) + ')'); break; } }
    const d2 = await owner.evaluate((id) => window.__poscraft.S.orders[id], due.id);
    ok(d2.status === 'done' && !d2.unpaid, 'handing it over marks it paid too');
    // after pickup the customer's live order clears from Home and In progress, and it stays on Me under Order history
    await until(() => cust.evaluate((id) => { const o = window.__poscraft.S.orders[id]; return o && o.status === 'done'; }, due.id));
    await cust.evaluate(() => { const b = document.querySelector('.tabbar [data-a="go"][data-v="home"],.tabbar [data-a="tab"][data-v="home"]'); if (b) b.click(); }); await sleep(600);
    ok(await cust.evaluate((no) => !Array.from(document.querySelectorAll('#phone .livecard')).some((e) => e.innerText.includes(no)), due.no), 'after pickup, ' + due.no + ' is gone from the customer\'s Home live card');
    await cust.evaluate(() => document.querySelector('.tabbar [data-a="go"][data-v="me"]').click()); await sleep(600);
    const meC = await text(cust, '#phone');
    ok(/Order history/.test(meC) && new RegExp(due.no + ' · [\\s\\S]*picked up').test(meC) && /Receipt/.test(meC), 'the customer\'s Me page lists ' + due.no + ' as picked up, with a Receipt button');
  }
  // 5d. an owner ordering from their own phone (signed in as staff): the order still belongs to that phone, so the same
  //     customer sees it on another device with the same key (a LINE account on two phones)
  {
    const dev = 'Ltestdevice' + Date.now() + 'abcdefghijklmnop', id = 'own' + Date.now();
    const src = await last(cust);
    const put = await fetch(BASE + '/api/doc/orders/' + id, { method: 'PUT', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok, 'x-poscraft-device': dev }, body: JSON.stringify({ data: { ...src, id, no: 'A090', customer: 'm-Ltestowner', createdAt: Date.now(), status: 'paid' } }) });
    const feed = await fetch(BASE + '/api/changes?since=0', { headers: { 'x-poscraft-device': dev } }).then((r) => r.json());
    const got = feed.docs.find((d) => d.p === 'orders/' + id);
    ok(put.ok && got && got.d && got.d.customer === 'm-Ltestowner', 'an order placed from a phone signed in as staff shows as the customer\'s own on their other phone');
    await fetch(BASE + '/api/doc/orders/' + id, { method: 'DELETE', headers: { authorization: 'Bearer ' + tok } });
  }
  // 6. the sales dashboard
  await stab(owner, 'sales'); await sleep(2000);
  const paidSum = o1.total + b1.total + b2.total + due.total;
  let sv = await text(owner, '.sales');
  ok(new RegExp('฿' + paidSum.toLocaleString('en-US') + '\\s*sales \\(paid\\)').test(sv) && /4\s*orders/.test(sv), `Sales, Month: ฿${paidSum} paid from 4 orders`);
  ok(await owner.evaluate(() => document.querySelectorAll('.cal .cday').length >= 28), 'the month shows a calendar of days');
  ok(/Jasmine Snow Milk Tea/.test(sv) && /Cash/.test(sv) && /Counter/.test(sv), 'top items, how customers paid and where orders came from');
  await owner.evaluate(() => document.querySelector('[data-a="salesview"][data-v="week"]').click()); await sleep(1500);
  ok(await owner.evaluate(() => document.querySelectorAll('.wk button').length === 7), 'Week shows 7 days');
  await owner.evaluate(() => document.querySelector('.shd [data-a="salesday"]').click()); await sleep(1500);
  sv = await text(owner, '.sales');
  ok(new RegExp(o1.no).test(sv) && new RegExp(b1.no).test(sv), 'Today lists both orders');
  await owner.evaluate((id) => document.querySelector('.sales [data-a="receipt"][data-v="' + id + '"]').click(), b1.id); await sleep(500);
  ok(new RegExp(b1.no).test(await frameText(owner)), 'an order in the day list opens its receipt');
  await owner.evaluate(() => document.querySelector('#modal [data-a="closemodal"]').click());
  await owner.evaluate(() => document.querySelector('[data-a="salesnav"][data-v="-1"]').click()); await sleep(1500);
  ok(/0\s*orders/.test(await text(owner, '.sales')), 'the day before shows no orders');
  await owner.screenshot({ path: '/tmp/sales-cafe.png' });

  // 7. the same shop as a restaurant: VAT included, 10% service charge, two orders on table 1, the bill
  const sh = (await api('shop')).json;
  await api('shop', 'PUT', { ...sh, kind: 'restaurant', tables: 4, tableCode: false, vatAdded: false }, tok);
  const g = await device(browser, 'guest', { width: 390, height: 844, isMobile: true, hasTouch: true });
  await g.goto(BASE + '/#s=' + st + '&t=1', { waitUntil: 'networkidle0' }); await sleep(1800);
  await order(g, 'pad-thai'); const t1 = await last(g);
  await g.evaluate(() => { location.hash = ''; }); await sleep(300); await g.evaluate((st) => { location.hash = '#s=' + st + '&t=1'; }, st); await sleep(1200);
  await order(g, 'green-curry'); const t2 = await last(g);
  ok(t1.table === 1 && t2.table === 1 && t1.tableSess === t2.tableSess, `two orders on table 1 (${t1.no}, ${t2.no})`);
  const inc = (s) => { const svc = Math.round(s * 0.1); return { svc, t: s + svc, vat: Math.round((s + svc) * 7 / 107 * 100) / 100 }; };
  ok(t1.total === inc(t1.subtotal).t && t1.svc === inc(t1.subtotal).svc && !t1.vatAdded && Math.abs(t1.vat - inc(t1.subtotal).vat) < 0.01, `VAT included: ${t1.no} = ฿${t1.subtotal} + service ฿${t1.svc} = ฿${t1.total} (VAT ฿${t1.vat} inside)`);
  await g.evaluate(() => document.querySelector('#phone .tabbar [data-v="table"]').click()); await sleep(1200);
  ok(/Incl\. service charge/.test(await text(g, '#phone')), 'My table shows the service charge in the bill');
  await g.evaluate(() => document.querySelector('#phone [data-a="mybill"]').click()); await sleep(500);
  rt = await frameText(g);
  const billTot = t1.total + t2.total;
  ok(/Bill/.test(rt) && new RegExp(t1.no + ', ' + t2.no).test(rt) && /VAT 7% included/.test(rt) && new RegExp('Total\\s*฿' + billTot.toFixed(2).replace('.', '\\.')).test(rt.replace(/,/g, '')), `the guest sees the table bill online: both orders, total ฿${billTot}, VAT included`);
  await g.screenshot({ path: '/tmp/bill-guest.png' });
  // the store: Bill on the table, Close table, then the receipt says Paid
  await owner.reload({ waitUntil: 'networkidle0' }); await sleep(1500); await view(owner, 's'); await sleep(600); await stab(owner, 'tables'); await sleep(2500);
  await owner.evaluate(() => document.querySelector('[data-a="tbill"][data-v="1"]').click()); await sleep(500);
  ok(/Not paid yet/.test(await frameText(owner)), 'the Tables tab opens table 1\'s bill: not paid yet');
  await owner.evaluate(() => document.querySelector('#modal [data-a="closemodal"]').click());
  await owner.evaluate(() => document.querySelector('[data-a="closetable"][data-v="1"]').click()); await sleep(300);
  await owner.evaluate(() => document.querySelector('[data-a="closetable"][data-v="1|cash"],[data-a="closetable"][data-v="1"]').click()); await sleep(2000);
  const paidBill = await api('receipt?bill=' + st + '.1.' + t1.tableSess);
  ok(paidBill.status === 200 && paidBill.json.orders.length === 2 && paidBill.json.orders.every((o) => !o.unpaid), 'after Close table the table\'s receipt link shows both orders paid');
  await g.goto(BASE + '/receipt.html#bill=' + st + '.1.' + t1.tableSess, { waitUntil: 'networkidle0' }); await sleep(1500);
  ok(/Receipt/.test(await text(g)) && /Paid/.test(await text(g)) && !/Not paid yet/.test(await text(g)), 'the guest\'s receipt page says Paid');
  await g.screenshot({ path: '/tmp/receipt-guest.png' });
  await stab(owner, 'sales'); await sleep(2000);
  sv = await text(owner, '.sales');
  ok(/At tables/.test(sv) && /Service charge ฿/.test(sv), 'the restaurant dashboard splits tables and takeaway and shows the service charge');
  await owner.screenshot({ path: '/tmp/sales-rest.png' });

  // 8. a service charge of 0 saves as 0 and stays 0 (it used to come back as 10), and VAT 0 means no VAT
  await owner.goto(BASE + '/setup.html#shop', { waitUntil: 'networkidle0' }); await sleep(800);
  await owner.$eval('#ssvc', (e) => { e.value = ''; }); await owner.type('#ssvc', '0'); await sleep(200);
  await owner.evaluate(() => document.querySelector('#saveshop').click()); await sleep(1200);
  let s0 = (await api('shop')).json;
  const box0 = await owner.evaluate(() => [document.querySelector('#ssvcon').checked, document.querySelector('#svcbox').style.display]);
  ok(s0.serviceCharge === 0 && box0[0] === false, 'service charge 0 saves as 0 and the switch shows off (' + s0.serviceCharge + ', ' + box0.join(' ') + ')');
  await owner.evaluate(() => document.querySelector('#saveshop').click()); await sleep(1200);
  await owner.reload({ waitUntil: 'networkidle0' }); await sleep(800);
  await owner.evaluate(() => document.querySelector('#saveshop').click()); await sleep(1200);
  s0 = (await api('shop')).json;
  ok(s0.serviceCharge === 0 && s0.vatRate === 7 && s0.taxId === '0105556012345', 'saving again and after a reload keeps service charge 0, VAT 7% and the Tax ID (' + s0.serviceCharge + ')');
  await owner.$eval('#svat', (e) => { e.value = ''; }); await owner.type('#svat', '0');
  await owner.evaluate(() => document.querySelector('#saveshop').click()); await sleep(1200);
  s0 = (await api('shop')).json;
  ok(s0.vatRate === 0 && await owner.evaluate(() => document.querySelector('#svatmode').value === 'none'), 'VAT 0% saves as no VAT');
  await owner.goto(BASE + '/qr.html', { waitUntil: 'networkidle0' }); await sleep(800);
  const qrp = await owner.evaluate(() => [!!document.querySelector('#back'), document.querySelectorAll('#many .tcard:not(.take)').length, document.documentElement.scrollHeight]);
  ok(qrp[0] && qrp[1] === 4, 'the QR page has a Back button and one card per table (' + qrp.join(', ') + ')');
  await owner.evaluate(() => document.querySelector('#back').click()); await sleep(1200);
  ok(/\/setup/.test(owner.url()), 'Back on the QR page returns to Shop setup (' + owner.url() + ')');

  // Rewards off, and the shop's own home page slide with a picture
  await owner.goto(BASE + '/setup.html#shop', { waitUntil: 'networkidle0' }); await sleep(1500);
  ok(/1200 × 600 px/.test(await text(owner, '#slideform')), 'Shop setup shows the slide picture size (1200 × 600 px)');
  await owner.evaluate(() => { document.querySelector('#srew').checked = false; document.querySelector('#saveshop').click(); }); await sleep(1200);
  ok((await api('shop')).json.rewards === false, 'Rewards can be turned off in Shop setup');
  await owner.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 900; const x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 1600, 900); x.fillStyle = '#fff'; x.fillRect(600, 300, 400, 300);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png')); const dt = new DataTransfer(); dt.items.add(new File([blob], 'slide.png', { type: 'image/png' }));
    const inp = document.querySelector('.slideed[data-n="1"] [data-k=file]'); inp.files = dt.files; inp.onchange();
  }); await sleep(1500);
  await owner.evaluate(() => { const el = document.querySelector('.slideed[data-n="1"]'); el.querySelector('[data-k=t]').value = 'Mango month'; el.querySelector('[data-k=s]').value = 'Every dessert ฿20 off'; document.querySelector('#saveslides').click(); }); await sleep(2500);
  const sl = (await fetch(BASE + '/api/changes?since=0', { headers: { authorization: 'Bearer ' + tok } }).then((r) => r.json())).docs.find((d) => d.p === 'config/slide1');
  ok(sl && sl.d.on && sl.d.t === 'Mango month' && /^data:image\/jpeg;base64,/.test(sl.d.img) && sl.d.img.length < 270000, 'slide 1 is saved with its title and a smaller JPG (' + (sl ? Math.round(sl.d.img.length / 1024) + ' KB' : 'none') + ')');
  const bad = await api('doc/config/slide2', 'PUT', { data: { id: 'slide2', on: true, t: 'x', img: "javascript:alert(1)')" } }, tok);
  ok(bad.status === 400, 'a slide picture that is not an image is refused (' + bad.status + ')');
  await cust.goto(BASE + '/?again=4', { waitUntil: 'networkidle0' }); await sleep(2500);
  await cust.evaluate(() => { const b = document.querySelector('.tabbar [data-a="go"][data-v="home"]'); if (b) b.click(); }); await sleep(800);
  const home = await cust.evaluate(() => [document.querySelector('#phone .bancar') && document.querySelector('#phone .bancar').innerText, !!document.querySelector('#phone .banslide.pic'), !!document.querySelector('.tabbar [data-v="rewards"]'), !!document.querySelector('#phone .quick [data-v="rewards"]')]);
  ok(/Mango month/.test(home[0] || '') && home[1], 'the customer home page shows the shop\'s own slide with its picture');
  ok(!home[2] && !home[3], 'with Rewards off, the customer app has no Rewards tab and no Coupons button');
  await api('shop', 'PUT', { ...(await api('shop')).json, rewards: true }, tok);
  // reward rules the owner sets: a restaurant gives 1 point per ฿200 here; a phone cannot claim more
  await api('shop', 'PUT', { ...(await api('shop')).json, rewards: true, bahtPerPoint: 200, pointValue: 2 }, tok);
  await cust.goto(BASE + '/?again=5&go=rewards', { waitUntil: 'networkidle0' }); await sleep(2500);
  ok(/1 point for every ฿200/.test(await text(cust, '#phone')) && !/Points shop|Daily check-in/.test(await text(cust, '#phone')), 'a restaurant\'s Rewards page shows the shop\'s own rule (1 point for every ฿200)');
  const greedy = await cust.evaluate(async () => { const id = 'p' + Date.now(), sh = await fetch('api/shop').then((r) => r.json()); const sub = 297, svc = Math.round(sub * (sh.serviceCharge || 0) / 100), pre = sub + svc, tot = sh.vatAdded && sh.vatRate ? pre + Math.round(pre * sh.vatRate / 100) : pre;
    const put = (pts) => fetch('api/doc/orders/' + id + pts, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-poscraft-device': localStorage.getItem('pc-device') }, body: JSON.stringify({ data: { id: id + pts, no: 'A0' + (60 + pts), status: 'paid', store: sh.stores[0].id, items: [{ itemId: 'som-tam', name: 'Papaya Salad', qty: 3, unit: 99, tops: [] }], subtotal: sub, svc, total: tot, ptsEarn: pts, createdAt: Date.now() } }) }).then((r) => r.status);
    return [tot, await put(Math.floor(tot / 200)), await put(Math.floor(tot / 200) + 5)]; });
  ok(greedy[1] === 200 && greedy[2] === 400, 'an order may carry the points its final total earns (' + Math.floor(greedy[0] / 200) + ' for ฿' + greedy[0] + '), not more (' + greedy.slice(1).join(', ') + ')');
  ok(!errors.length, 'no script errors ' + errors.join(' | '));
  console.log(`${n - fails}/${n} sales checks passed`);
  await browser.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL  test crashed: ' + e.message); process.exit(1); });
