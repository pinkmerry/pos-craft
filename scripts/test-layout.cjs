// Layout check for every screen at many sizes: nothing wider than the screen, no cut-off words in the top bar,
// every long screen scrolls with the mouse wheel or a finger from the middle, and its bottom can be reached.
//   node scripts/test-layout.cjs http://127.0.0.1:8787        (a shop set up by test-install.cjs, owner password tea-shop-2027)
const chromiumMod = require('@sparticuz/chromium');
const chromium = chromiumMod.default || chromiumMod;
const puppeteer = require('puppeteer-core');
const BASE = (process.argv[2] || 'http://localhost:8787').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SIZES = [
  ['small phone', 320, 568, true], ['phone', 375, 667, true], ['phone', 390, 844, true], ['big phone', 430, 932, true],
  ['phone sideways', 844, 390, true], ['iPad', 820, 1180, true], ['iPad sideways', 1180, 820, true],
  ['small laptop', 1024, 768, false], ['laptop', 1440, 900, false], ['big screen', 1920, 1080, false],
];
const STORE_TABS = ['queue', 'kds', 'tv', 'pos', 'menu', 'crm', 'admin'];
const CUSTOMER = ['home', 'menu', 'orders', 'rewards', 'me'];
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL  ' + m); } };

async function check(page, label, scope) {
  const r = await page.evaluate((scope) => {
    const out = { wide: null, cut: [], scroll: null };
    const W = innerWidth;
    if (document.documentElement.scrollWidth > W + 1) {
      let worst = null; for (const e of document.querySelectorAll('body *')) { const b = e.getBoundingClientRect(); if (b.width && b.right > W + 1 && getComputedStyle(e).position !== 'fixed' && (!worst || b.right > worst[1])) worst = [e.tagName + '.' + [...e.classList].join('.'), Math.round(b.right)]; }
      out.wide = document.documentElement.scrollWidth + 'px (' + (worst ? worst.join(' to ') : '?') + ')';
    }
    for (const e of document.querySelectorAll('.top .seg button, .top .pc-shop, .top .brand, .tabbar button, .stabs button')) {
      if (!e.offsetParent) continue; if (e.scrollWidth > e.clientWidth + 1) out.cut.push((e.textContent || '').trim().slice(0, 20));
    }
    // the main scroller: the store body, or the customer's screen
    const host = document.querySelector(scope);
    if (host && host.offsetParent !== null) {
      let sc = null; for (const e of [host, ...host.querySelectorAll('*')]) { const cs = getComputedStyle(e); if (/(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 4 && e.clientHeight > 100) { sc = e; break; } }
      const b = (sc || host).getBoundingClientRect();
      out.scroll = { has: !!sc, cls: sc ? sc.className : '', x: Math.round(b.left + b.width / 2), y: Math.round(Math.max(b.top, 0) + Math.min(b.height, innerHeight - Math.max(b.top, 0)) / 2),
        docLong: document.documentElement.scrollHeight > innerHeight + 4 };
    }
    return out;
  }, scope);
  ok(!r.wide, `${label}: wider than the screen, ${r.wide}`);
  ok(!r.cut.length, `${label}: words cut off: ${r.cut.join(', ')}`);
  if (r.scroll && (r.scroll.has || r.scroll.docLong)) {
    const before = await page.evaluate(() => [scrollY, ...[...document.querySelectorAll('*')].map((e) => e.scrollTop)].join());
    await page.mouse.move(r.scroll.x, r.scroll.y); await page.mouse.wheel({ deltaY: 4000 }); await sleep(350);
    const after = await page.evaluate(() => [scrollY, ...[...document.querySelectorAll('*')].map((e) => e.scrollTop)].join());
    ok(before !== after, `${label}: the wheel in the middle of the screen does not scroll (${r.scroll.cls || 'page'})`);
    const bottom = await page.evaluate((scope) => { const h = document.querySelector(scope); let sc = h; for (const e of [h, ...h.querySelectorAll('*')]) { const cs = getComputedStyle(e); if (/(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 4) { sc = e; break; } } return Math.round(sc.getBoundingClientRect().bottom - innerHeight); }, scope);
    ok(bottom <= 2, `${label}: the bottom of the screen is ${bottom}px below the window`);
  }
}

(async () => {
  const browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true });
  const login = await (await fetch(BASE + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'tea-shop-2027', device: 'Layout check' }) })).json();
  // enough orders to fill every column
  {
    const p = await browser.newPage(); await p.evaluateOnNewDocument((t) => { localStorage.setItem('pc-token', t); }, login.token);
    await p.goto(BASE + '/#s=b1', { waitUntil: 'networkidle0' }); await sleep(1500);
    await p.evaluate(() => document.querySelector('[data-a="view"][data-v="s"]').click()); await sleep(500);
    for (let i = 0; i < 4; i++) { await p.evaluate(() => { const b = document.querySelector('[data-a="seed"]'); if (b) b.click(); }); await sleep(800); }
    await p.close();
  }
  for (const [name, w, h, mobile] of SIZES) {
    for (const who of ['owner', 'customer']) {
      const ctx = await browser.createBrowserContext(); const p = await ctx.newPage();
      await p.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile });
      if (who === 'owner') await p.evaluateOnNewDocument((t) => { localStorage.setItem('pc-token', t); }, login.token);
      const errs = []; p.on('pageerror', (e) => errs.push(e.message));
      await p.goto(BASE + '/#s=b1', { waitUntil: 'networkidle0' }); await sleep(1200);
      await p.evaluate(() => { const b = document.querySelector('[data-a="locdeny"]'); if (b) b.click(); });
      const L = `${name} ${w}x${h} ${who}`;
      if (who === 'customer') ok(await p.evaluate(() => !document.querySelector('.top .seg') || !document.querySelector('.top .seg').offsetParent), `${L}: a customer sees the staff view buttons`);
      await p.evaluate(() => { const b = document.querySelector('[data-a="view"][data-v="c"]'); if (b) b.click(); }); await sleep(300);
      for (const v of CUSTOMER) {
        await p.evaluate((v) => { const b = document.querySelector(`#phone .tabbar [data-v="${v}"]`); if (b) b.click(); }, v); await sleep(400);
        await check(p, `${L} customer ${v}`, '#phone');
      }
      if (who === 'owner') {
        await p.evaluate(() => document.querySelector('[data-a="view"][data-v="s"]').click()); await sleep(400);
        for (const t of STORE_TABS) {
          await p.evaluate((t) => { const b = document.querySelector(`[data-a="stab"][data-v="${t}"]`); if (b) b.click(); }, t); await sleep(500);
          await check(p, `${L} store ${t}`, '#spane');
        }
        await p.evaluate(() => document.querySelector('[data-a="view"][data-v="t"]').click()); await sleep(600);
        await check(p, `${L} order screen`, '#tpane');
        await p.goto(BASE + '/setup.html', { waitUntil: 'networkidle0' }); await sleep(1500);
        await check(p, `${L} shop setup`, 'body');
        await p.goto(BASE + '/qr.html', { waitUntil: 'networkidle0' }); await sleep(1000);
        await check(p, `${L} QR posters`, 'body');
      }
      ok(!errs.length, `${L}: script errors ${errs.join(' | ')}`);
      await ctx.close();
    }
  }
  await browser.close();
  console.log(`${checks - fails}/${checks} layout checks passed`);
  process.exit(fails ? 1 : 0);
})();
