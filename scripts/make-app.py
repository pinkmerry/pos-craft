#!/usr/bin/env python3
"""Make POS Craft's app from the Mali Tea demo build (the demo keeps its old name; the app is renamed at the end).

Reads the demo build (../mali-tea-demo/out/index.html, or a path given as the first argument) and writes:
  app/index.html   the app, plus: store links (#s=<store id>), install as an app (PWA), offline start, and (v0.2)
                   shared orders through the shop server via app/mali-db.js, with store screens for signed-in devices only
  app/stores.json  store ids and names, read by app/qr.html to print each store's QR poster

The demo itself is not changed.
"""
import json, pathlib, re, sys

R = pathlib.Path(__file__).resolve().parent.parent
src = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else R.parent / 'mali-tea-demo/out/index.html'
h = src.read_text()


def rep(old, new):
    global h
    n = h.count(old)
    if n != 1:
        sys.exit(f'expected 1 match, found {n}: {old[:70]!r}')
    h = h.replace(old, new)


# 1. a plain description for search engines (the demo's text named other brands)
h, n = re.subn(r'<meta name="claude:search" content="[^"]*">',
               '<meta name="description" content="Mali Tea: free ordering and POS for Thai tea shops. Customers order ahead for pickup '
               'in LINE or a web browser; the shop runs orders, kitchen, counter POS, pickup screen and members.">', h)
if n != 1:
    sys.exit('description meta not found')

# 2. install as an app: manifest, icons, theme colour
rep('<title>Mali Tea ordering demo</title>',
    '<title>Mali Tea</title>\n'
    '<link rel="manifest" href="manifest.webmanifest">\n'
    '<meta name="theme-color" content="#2f6b4f">\n'
    '<link rel="icon" href="icons/icon.svg" type="image/svg+xml">\n'
    '<link rel="apple-touch-icon" href="icons/icon-192.png">')

# 3. store links, inside the app's own script (its names are not global), then the offline worker
rep('window.__mali = {', r'''/* Store links: https://<your site>/#s=<store id> opens the customer app at that store, locked to it,
   ready to order for pickup. Each store's QR poster (qr.html) points here. */
function openStoreLink() {
  /* ?go=menu|orders|rewards|me opens that screen (the LINE rich menu's tiles use these) */
  const go = new URLSearchParams(location.search).get('go');
  if (go && ['menu', 'orders', 'rewards', 'me'].includes(go) && !openStoreLink.went) { openStoreLink.went = true; VIEW = 'c'; C.splash = false; C.overlay = null; C.sheet = null; C.screen = go; render(); }
  const m = location.hash.match(/^#s=([a-z0-9-]+)/i);
  if (!m) return;
  const id = m[1].toLowerCase();
  if (!STORES.some((s) => s.id === id)) return;
  VIEW = 'c';
  C.splash = false; C.overlay = null; C.sheet = null; C.store = id; C.scanned = id; C.fulfil = 'pickup'; C.screen = 'menu';
  render();
}
openStoreLink();
addEventListener('hashchange', openStoreLink);
window.__mali = {''')
rep('</body>', '''<script>
/* Start without internet once opened: the page is kept on the device. */
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
</script>
</body>''')

# 4. v0.2: shared orders through the shop's own server (app/mali-db.js). With no server it stays a one-device demo.
#    The app script waits for mali-db.js, which first asks the server for the shop's branches and who this device is.
rep('<script>{\nconst $ = (s) =>', '<script src="vendor/qrcode.js"></script>\n<script src="pos-craft-line.js"></script>\n<script src="mali-db.js"></script>\n<script type="text/x-mali">{\nconst $ = (s) =>')
rep("const ME = 'demo-customer';", "const ME = (window.MaliDB && MaliDB.me) || 'demo-customer';")
rep('const STORES = [', 'const STORES = (window.MaliDB && MaliDB.stores()) || [')
rep("const KEY = 'mali-demo-v2';", "const KEY = (window.MaliDB && MaliDB.key) || 'mali-demo-v2';")
rep("const reqDb = (window.claude && typeof window.claude.use === 'function') ? window.claude.use('db') : Promise.resolve(null);",
    "const reqDb = (window.MaliDB && MaliDB.shared) ? MaliDB.db() : (window.claude && typeof window.claude.use === 'function') ? window.claude.use('db') : Promise.resolve(null);")
# store screens and the TV need a signed-in owner or a connected shop device
rep("if (/^#tv\\b/.test(location.hash)) {", "if (window.MaliDB && !MaliDB.canView(/^#tv\\b/.test(location.hash) ? 't' : VIEW)) { VIEW = 'c'; if (/^#tv\\b/.test(location.hash)) MaliDB.signIn('t'); }\nelse if (/^#tv\\b/.test(location.hash)) {")
rep("  view: (v) => { VIEW = v;", "  view: (v) => { if (window.MaliDB && !MaliDB.canView(v)) return MaliDB.signIn(v); VIEW = v;")
rep("return STORES.some((s) => s.id === v) ? v : 'samyan';", "return STORES.some((s) => s.id === v) ? v : (STORES.some((s) => s.id === 'samyan') ? 'samyan' : STORES[0].id);")
rep("  reset: () => { resetAll(); },", "  reset: () => { if (window.MaliDB && MaliDB.shared && !MaliDB.confirmReset()) return; resetAll(); },")

sys.path.insert(0, str(R / 'scripts'))
from brand import rebrand
h = rebrand(h)

# 5. a real shop (the app runs with the shop's own server): the shop's own name everywhere, pickup only (no riders),
#    LINE login when the owner turned it on, members without sample people, campaigns marked Pro, no demo switches.
#    REAL is false in the one-device demo, so the demo stays as it was.
def rep2(old, new, count=1):
    global h
    n = h.count(old)
    if n != count:
        sys.exit(f'real-shop patch: expected {count} match(es), found {n}: {old[:70]!r}')
    h = h.replace(old, new)

rep2('<script type="text/x-poscraft">{\n', '''<script type="text/x-poscraft">{
const REAL = !!(window.PosCraftDB && PosCraftDB.shared);
const LN = window.PosCraftLine || { on: false, ready: false, loggedIn: false, inClient: false, profile: null, oa: '', liffUrl: '', login() {}, logout() {} };
const LINEON = REAL && !!LN.on;
const SHOPNAME = () => (REAL && PosCraftDB.shop && PosCraftDB.shop.name) || 'POS Craft';
const SHOPLINK = () => location.origin + location.pathname.replace(/[^/]*$/, '');
const realQR = (text) => { try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 4, scalable: true }); } catch (e) { return ''; } };
''')
# shop name in place of the demo brand
rep2('<b>POS Craft Co., Ltd.</b>', '<b>${esc(SHOPNAME())}</b>')
rep2('function chromeHTML() {\n', '''function chromeHTML() {
  if (REAL) return `<div class="chrome pc-realbar"><div class="t"><span>${LN.loggedIn ? 'Hi, ' + esc(LN.profile.name) : 'Order ahead, pick up at the counter'}</span></div><button class="chatbtn" data-a="overlay" data-v="chat" aria-label="Messages">${ICON.bell}${C.unread ? `<i>${C.unread}</i>` : ''}</button></div>`;
''')
rep2("'Welcome to POS Craft'", "'Welcome to ' + esc(SHOPNAME())")
rep2('POS Craft Co., Ltd. · demo QR, not', '${esc(SHOPNAME())} · demo QR, not')
rep2('Pay to POS Craft ·', 'Pay to ${esc(SHOPNAME())} ·')
rep2("sheetBox('Allow “POS Craft” to use your location?'", "sheetBox('Allow “' + esc(SHOPNAME()) + '” to use your location?'")
rep2('<b>Join my POS Craft order</b>', '<b>Join my ${esc(SHOPNAME())} order</b>')
rep2('<div class="small">Pay to POS Craft</div>', '<div class="small">Pay to ${esc(SHOPNAME())}</div>')
rep2("if (C.ch === 'line' && !C.consent) return `<div class=\"ovl\">", "if (!REAL && C.ch === 'line' && !C.consent) return `<div class=\"ovl\">")
rep2("'POS Craft · LINE chat'", "esc(SHOPNAME()) + ' · LINE chat'")
rep2("'LINE · POS Craft' : 'order.poscraft.co.th'", "'LINE · ' + esc(SHOPNAME()) : (REAL ? esc(location.host) : 'order.poscraft.co.th')")
rep2('<div class="logo">${TV_ICON.leaf}<div>POS Craft</div></div>', '<div class="logo">${TV_ICON.leaf}<div>${esc(SHOPNAME())}</div></div>')
rep2("${qrSVG('poscraft-line-oa', 'Demo QR code for ordering on LINE')}", "${REAL ? realQR(LN.liffUrl || SHOPLINK() + '#s=' + tvStore()) : qrSVG('poscraft-line-oa', 'Demo QR code for ordering on LINE')}")
rep2('<span>Order ahead in LINE @poscraft or at order.poscraft.co.th, then pick up here.</span>',
     "<span>${REAL ? 'Scan to order ahead' + (LN.oa ? ' in LINE ' + esc(LN.oa) : '') + ' or at ' + esc(location.host) + ', then pick up here.' : 'Order ahead in LINE @poscraft or at order.poscraft.co.th, then pick up here.'}</span>")
# pickup only
rep2('<button data-a="start" data-v="delivery">${ICON.scooter}<b>Delivery</b><span class="small">From ${baht(15)} within 5 km</span></button>',
     '${REAL ? \'\' : `<button data-a="start" data-v="delivery">${ICON.scooter}<b>Delivery</b><span class="small">From ${baht(15)} within 5 km</span></button>`}')
rep2('''<div class="pf"><button class="${C.fulfil === 'pickup' ? 'on' : ''}" data-a="fulfil" data-v="pickup">Pickup</button><button class="${C.fulfil === 'delivery' ? 'on' : ''}" data-a="fulfil" data-v="delivery">Delivery</button></div>''',
     '''${REAL ? '' : `<div class="pf"><button class="${C.fulfil === 'pickup' ? 'on' : ''}" data-a="fulfil" data-v="pickup">Pickup</button><button class="${C.fulfil === 'delivery' ? 'on' : ''}" data-a="fulfil" data-v="delivery">Delivery</button></div>`}''', 2)
rep2("  fulfil: (v) => { C.fulfil = v;", "  fulfil: (v) => { C.fulfil = REAL ? 'pickup' : v;")
rep2("  start: (v) => { C.fulfil = v;", "  start: (v) => { C.fulfil = REAL ? 'pickup' : v;")
rep2("for (const k of ['fulfil', 'locker', 'slot', 'day', 'pay', 'note', 'coupon', 'usePts', 'straw', 'cutlery', 'etax']) if (v[k] !== undefined) C[k] = v[k];",
     "for (const k of ['fulfil', 'locker', 'slot', 'day', 'pay', 'note', 'coupon', 'usePts', 'straw', 'cutlery', 'etax']) if (v[k] !== undefined) C[k] = v[k];\n  if (REAL) C.fulfil = 'pickup';")
rep2("${tab('delivery', 'Delivery', nDel)}", "${REAL ? '' : tab('delivery', 'Delivery', nDel)}")
rep2('<h5>Delivery and just collected · เดลิเวอรี่และรับแล้ว</h5>', "<h5>${REAL ? 'Just collected · รับแล้ว' : 'Delivery and just collected · เดลิเวอรี่และรับแล้ว'}</h5>")
rep2("{ key: uid(), id: 'freedel', used: false }]", "...(REAL ? [] : [{ key: uid(), id: 'freedel', used: false }])]")
rep2("'You got 50 points, a ฿20 welcome coupon, 15% off 2 drinks and free delivery'", "'You got 50 points, a ฿20 welcome coupon' + (REAL ? ' and 15% off 2 drinks' : ', 15% off 2 drinks and free delivery')")
rep2("'Free delivery twice a month'", "(REAL ? 'Free topping twice a month' : 'Free delivery twice a month')")
rep2("  { id: 'freedel', name: 'Free delivery coupon', pts: 150, coupon: 'freedel' },", "  ...(REAL ? [] : [{ id: 'freedel', name: 'Free delivery coupon', pts: 150, coupon: 'freedel' }]),")
rep2('${Object.entries(COUPONS).map(', "${Object.entries(COUPONS).filter(([k]) => !(REAL && k === 'freedel')).map(")
rep2('We use it to show the nearest store and delivery fees.', "We use it to show the nearest store${REAL ? '' : ' and delivery fees'}.")
rep2('<button class="line" data-a="sheet" data-v="addr" style="width:100%"><span>Delivery addresses</span><span>${ADDR.length} ›</span></button>',
     '${REAL ? \'\' : `<button class="line" data-a="sheet" data-v="addr" style="width:100%"><span>Delivery addresses</span><span>${ADDR.length} ›</span></button>`}')
# members and CRM: only real members; segments and LINE campaigns are Pro
rep2('crmMemo = [...crmReal(), ...crmMockMembers()].map(crmRec);', 'crmMemo = [...crmReal(), ...(REAL ? [] : crmMockMembers())].map(crmRec);')
rep2("lineId: 'U' + 'demo'.padEnd(32, '0'), phone: m.phone || 'not given', home: homeO ? homeO.store : 'siam',",
     "lineId: m.lineId || (REAL ? 'not linked' : 'U' + 'demo'.padEnd(32, '0')), phone: m.phone || 'not given', home: homeO ? homeO.store : (REAL ? STORES[0].id : 'siam'),")
rep2("function crmScoped() { const all = crmAll(); return CRM.scope === 'all' ?", "function crmScoped() { const all = crmAll(); return CRM.scope === 'all' || REAL ?")
rep2("  ${sw('auto', '', S.cfg.auto, false, 'Store runs by itself (demo)', 'Moves orders along like busy staff, assigns riders')}",
     "  ${REAL ? '' : sw('auto', '', S.cfg.auto, false, 'Store runs by itself (demo)', 'Moves orders along like busy staff, assigns riders')}")
rep2('''<div class="crm-scope"><span class="smut">Showing</span>''', '''${REAL ? '' : `<div class="crm-scope"><span class="smut">Showing</span>''')
rep2('''data-v="all">All branches</button></div></div>''', '''data-v="all">All branches</button></div>`}</div>''')
rep2("const inner = { overview: crmOverviewHTML, members: crmMembersHTML,", "const inner = (REAL && ['segments', 'campaigns'].includes(CRM.sub) ? crmProHTML : REAL && CRM.sub === 'richmenu' ? crmLineHTML : { overview: crmOverviewHTML, members: crmMembersHTML,")
rep2("consent: crmConsentHTML }[CRM.sub]();", "consent: crmConsentHTML }[CRM.sub])();")
for t in ('LINE messages this month', 'Quick segments', 'Recent campaigns'):
    rep2('<div class="panel"><h4>' + t + '</h4>', '<div class="panel"${REAL ? \' style="display:none"\' : \'\'}><h4>' + t + '</h4>')
rep2('function crmHTML() {\n', '''function crmProHTML() {
  return `<div class="panel"><h4>Part of POS Craft Pro</h4><p class="smut" style="margin-top:0">Member segments and LINE campaigns (coupons and messages sent to groups of members through your LINE Official Account) come with POS Craft Pro. The free version keeps your member list, points, stamps, coupons and LINE login.</p><p class="smut">Ask about Pro: github.com/pinkmerry/pos-craft</p></div>`;
}
function crmLineHTML() {
  return `<div class="panel"><h4>LINE rich menu</h4><p class="smut" style="margin-top:0">${LN.on ? 'LINE login is on. The rich menu is set in LINE Official Account Manager; Shop setup &gt; LINE has a ready-made menu picture and the links to paste.' : 'Turn on LINE login first: Shop setup &gt; LINE. It gives you a ready-made menu picture and the links to paste in LINE Official Account Manager.'}</p><a class="sbtn go" href="setup.html#line" style="text-decoration:none;display:inline-block">Open Shop setup &gt; LINE</a></div>`;
}
function crmHTML() {
''')
rep2("${tab('crm', 'Members & CRM')}", "${tab('crm', REAL ? 'Members' : 'Members & CRM')}")
# store admin: no sample-order button in a real shop
rep2('<h4>Demo data</h4><p class="smut" style="margin-top:0">Add sample orders from other customers, or start again.</p>',
     "<h4>${REAL ? 'Shop data' : 'Demo data'}</h4><p class=\"smut\" style=\"margin-top:0\">${REAL ? 'Owner only: clear every order, member and menu change and start again.' : 'Add sample orders from other customers, or start again.'}</p>")
# payments: test mode (pretend payment screens, for trying POS Craft out) or real payments, which the owner picks at
# setup and can switch in the store's Admin tab. Real payments: pay at the counter, or a real PromptPay QR with the
# shop's PromptPay number; the order shows "To pay" on the store screen until staff tap "Mark paid".
rep2("const realQR = (text) =>", r"""const TESTPAY = !REAL || !(PosCraftDB.shop && PosCraftDB.shop.testPay === false);
const LIVEPAY = REAL && !TESTPAY;
const PPID = (REAL && PosCraftDB.shop && PosCraftDB.shop.promptpay) || '';
/* Thai QR (PromptPay) payload with the amount, so any Thai bank app fills in the shop and the price */
function promptPayPayload(id, amount) {
  const f = (k, v) => k + String(v.length).padStart(2, '0') + v;
  const n = String(id).replace(/\D/g, '');
  const acc = n.length >= 13 ? f('02', n.slice(0, 13)) : f('01', ('0066' + n.replace(/^0/, '')).padStart(13, '0'));
  let p = f('00', '01') + f('01', amount ? '12' : '11') + f('29', f('00', 'A000000677010111') + acc) + f('53', '764') + (amount ? f('54', Number(amount).toFixed(2)) : '') + f('58', 'TH') + '6304';
  let c = 0xffff; for (let i = 0; i < p.length; i++) { c ^= p.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
  return p + c.toString(16).toUpperCase().padStart(4, '0');
}
function payDueHTML(o) {
  if (!o.unpaid || o.status === 'cancelled') return '';
  if (o.pay === 'promptpay' && PPID) return `<div class="card" style="text-align:center"><h4 style="margin:0 0 6px">To pay ${baht(o.total)} · PromptPay</h4><div style="width:200px;margin:0 auto">${realQR(promptPayPayload(PPID, o.total))}</div><p class="small">Scan with any Thai bank app, pay, then show the slip ${o.table ? 'to your server' : 'at the counter when you pick up order ' + esc(o.no)}.</p></div>`;
  return `<div class="card" style="text-align:center"><h4 style="margin:0 0 6px">To pay ${baht(o.total)}${o.table ? '' : ' at the counter'}</h4><p class="small">${o.table ? 'Pay your server or at the counter when you finish. Everything at table ' + o.table + ' is on one bill.' : 'Pay with cash or a bank transfer when you pick up order ' + esc(o.no) + '.'}</p></div>`;
}
function payModePanel() {
  const own = PosCraftDB.isOwner();
  return `<div class="panel"><h4>Payments</h4><button class="tg" data-a="paymode" ${own ? '' : 'disabled'}><span><b>Test mode (pretend payments)</b><br><span class="smut">${TESTPAY ? 'Customers see pretend PromptPay, card and wallet screens. Good for trying it out. Turn it off when you open for real.' : 'Off: customers pay at the counter' + (PPID ? ' or scan your PromptPay QR' : '') + '. Orders show To pay until staff tap Mark paid.'}</span></span><span class="sw ${TESTPAY ? 'on' : ''}"></span></button>${own ? '' : '<p class="smut">Only the owner can change this.</p>'}<p class="smut">PromptPay number: ${PPID ? esc(PPID) : 'not set'} · <a href="setup.html" style="color:inherit">Shop setup</a></p></div>`;
}
const realQR = (text) =>""")
for m in ("wallet", "linepay", "card"):
    rep2("${pm('" + m + "', ", "${LIVEPAY ? '' : pm('" + m + "', ")
rep2("${pm('promptpay', 'PromptPay QR', 'Scan with any Thai bank app', '#113566', 'QR')}",
     "${LIVEPAY ? (PPID ? pm('promptpay', 'PromptPay QR', C.table ? 'Scan with any Thai bank app, then show the slip to your server' : 'Scan with any Thai bank app, then show the slip at pickup', '#113566', 'QR') : '') + pm('counter', C.table ? 'Pay when you finish' : 'Pay at the counter', C.table ? 'Cash or bank transfer, to your server or at the counter' : 'Cash or bank transfer when you pick up', '#6b4f2a', '฿') : pm('promptpay', 'PromptPay QR', 'Scan with any Thai bank app', '#113566', 'QR')}")
rep2("${m.joined && m.wallet < 300 ? '<button class=\"linkbtn\" data-a=\"go\" data-v=\"wallet\">Top up Shop Wallet ›</button>' : ''}",
     "${!LIVEPAY && m.joined && m.wallet < 300 ? '<button class=\"linkbtn\" data-a=\"go\" data-v=\"wallet\">Top up Shop Wallet ›</button>' : ''}")
rep2("${needLogin ? 'Log in to pay' : 'Pay ' + baht(t.total)}", "${needLogin ? (LIVEPAY ? 'Log in to order' : 'Log in to pay') : (LIVEPAY ? 'Place order · ' + baht(t.total) : 'Pay ' + baht(t.total))}")
rep2("function startPay() {\n  const t = calc();\n  if (!C.cart.length) return;\n",
     "function startPay() {\n  const t = calc();\n  if (!C.cart.length) return;\n  if (LIVEPAY) {\n    if (C.pay !== 'promptpay' || !PPID) C.pay = 'counter';\n    if (C.cart.some((l) => !onMenu(l.itemId) || S.cfg.soldOut[l.itemId])) { renderC(true); return; }\n    C.pending = { method: C.pay, total: t.total, store: curStore().id, key: uid(), at: Date.now(), calc: t, items: C.cart.map(freezeLine), pin: '', ctx: payCtx(), live: true };\n    finishPay(); return;\n  }\n")
rep2("    pickupCode: String(1000 + Math.floor(Math.random() * 9000)), pre: sched,\n", "    pickupCode: String(1000 + Math.floor(Math.random() * 9000)), pre: sched, unpaid: LIVEPAY && t.total > 0,\n")
rep2("if (REAL) C.fulfil = 'pickup';", "if (REAL) C.fulfil = 'pickup';\n  if (LIVEPAY && !(C.pay === 'promptpay' && PPID)) C.pay = 'counter';")
rep2("${confirm}${locker}${pickupCode}${queue}${rider}${after}", "${LIVEPAY ? payDueHTML(o) : ''}${confirm}${locker}${pickupCode}${queue}${rider}${after}")
rep2("['Paid', 'Making', 'Ready', 'Picked up']", "[o.unpaid ? 'Ordered' : 'Paid', 'Making', 'Ready', 'Picked up']")
rep2("  if (o.fulfil === 'delivery') b.push('DELIVERY');", "  if (o.unpaid) b.push('TO PAY ' + baht(o.total) + (o.pay === 'promptpay' ? ' · CHECK SLIP' : ''));\n  if (o.fulfil === 'delivery') b.push('DELIVERY');")
rep2("""<button class="sbtn" data-a="label" data-v="${esc(o.id)}">Labels</button>""", """${o.unpaid ? `<button class="sbtn gold" data-a="markpaid" data-v="${esc(o.id)}">Mark paid</button>` : ''}<button class="sbtn" data-a="label" data-v="${esc(o.id)}">Labels</button>""")
rep2("  cancel: (v) => { const o = S.orders[v];", "  markpaid: (v) => { const o = S.orders[v]; if (o && o.unpaid) { putOrder({ ...o, unpaid: false, paidAt: Date.now() }); render(true); } },\n  paymode: () => { if (!PosCraftDB.isOwner()) return; if (!confirm(TESTPAY ? 'Turn test mode off? Customers will pay at the counter' + (PPID ? ' or by your PromptPay QR' : '') + ', and new orders show To pay until staff tap Mark paid.' : 'Turn test mode on? Customers see pretend payment screens again.')) return; PosCraftDB.call('shop').then((g) => PosCraftDB.call('shop', { method: 'PUT', body: { ...((g && g.ok && g.json && g.json.name) ? g.json : PosCraftDB.shop), testPay: !TESTPAY } })).then((r) => { if (r.ok) { localStorage.setItem('pc-shop-cache', JSON.stringify(r.json.shop)); location.reload(); } else alert((r.json && r.json.error) || 'Could not save'); }); },\n  cancel: (v) => { const o = S.orders[v];")
rep2('<button class="card wallet" data-a="go" data-v="wallet">', '${LIVEPAY ? \'\' : `<button class="card wallet" data-a="go" data-v="wallet">')
rep2('<span class="linkbtn">Top up ›</span></button>', '<span class="linkbtn">Top up ›</span></button>`}')
rep2("col(['paid'], 'New · paid')", "col(['paid'], LIVEPAY ? 'New' : 'New · paid')")
# the store screen is a fixed-height panel that scrolls inside, so the mouse wheel and a finger scroll the orders
# wherever they are (before, the panel grew and the page only scrolled from the edges)
# heights follow the real height of the top bar (--toph, kept up to date below), so nothing hides under it when it wraps
rep2("min-height:min(820px,calc(100dvh - 90px));display:flex;flex-direction:column;overflow:hidden}", "height:calc(100dvh - var(--toph,58px) - 32px);min-height:480px;display:flex;flex-direction:column;overflow:hidden}")
rep2("@media(max-width:999px){.spane{border-radius:0;min-height:calc(100dvh - 53px)}}", "@media(max-width:999px){.spane{border-radius:0;height:calc(100dvh - var(--toph,53px));min-height:0}}")
rep2(".phone{width:390px;height:min(820px,calc(100dvh - 90px));min-height:600px;", ".phone{width:390px;height:min(820px,calc(100dvh - var(--toph,58px) - 32px));min-height:min(600px,calc(100dvh - var(--toph,58px) - 32px));")
rep2("@media(max-width:999px){.phone{width:100vw;height:calc(100dvh - 53px);", "@media(max-width:999px){.phone{width:100vw;height:calc(100dvh - var(--toph,53px));")
rep2("</body>", "<script>(function(){var t=document.querySelector('.top');if(!t||!window.ResizeObserver)return;var set=function(){document.documentElement.style.setProperty('--toph',t.offsetHeight+'px')};new ResizeObserver(set).observe(t);set()})();</script>\n</body>")
rep2(".sbody{flex:1;overflow:auto;padding:12px}", ".sbody{flex:1;min-height:0;overflow:auto;padding:12px}")
rep2(".kiosk .stage{padding:0}", ".kiosk .stage{padding:0}\n.kiosk .spane{height:100dvh;border-radius:0}")
rep2("<span class=\"small\">${d != null ? esc(fmtKm(d)) : ''}</span>", "<span class=\"small\">${d != null && !C.scanned ? esc(fmtKm(d)) : ''}</span>")
# the drink menu fills the space under its header, so the last drinks are not hidden under the tab bar
rep2(".menuwrap{display:grid;grid-template-columns:84px 1fr;height:100%}", ".menuwrap{display:grid;grid-template-columns:84px minmax(0,1fr);height:100%}\n.screen:has(.menuwrap){display:flex;flex-direction:column;overflow:hidden}.screen:has(.menuwrap)>*{flex:none}.screen:has(.menuwrap)>.menuwrap{flex:1 1 0;min-height:0;height:auto}")
# ---------- restaurant tables (shop.kind === 'restaurant') ----------
# A table QR opens #s=<branch>&t=<n>. The phone joins the table's open session (with the 4-digit code staff give, if
# the shop uses one), every order carries the table and session, and staff close the table after the bill is paid.
rep2("const LIVEPAY = REAL && !TESTPAY;", """const LIVEPAY = REAL && !TESTPAY;
const TABLES = REAL && !!(PosCraftDB.shop && PosCraftDB.shop.kind === 'restaurant');
const TABLEN = TABLES ? Math.max(1, +PosCraftDB.shop.tables || 0) : 0;
const TCODE = TABLES && PosCraftDB.shop.tableCode !== false;
const tName = (n) => (TABLES && PosCraftDB.shop.tableNames && PosCraftDB.shop.tableNames[n - 1] && PosCraftDB.shop.tableNames[n - 1].name) || String(n);
const tZone = (n) => (TABLES && PosCraftDB.shop.tableNames && PosCraftDB.shop.tableNames[n - 1] && PosCraftDB.shop.tableNames[n - 1].zone) || '';
const TL = (n) => 'Table ' + tName(n);
async function tableJoin(code) {
  if (!C.table) return false;
  const r = await PosCraftDB.call('table/join', { method: 'POST', body: { store: C.store, table: C.table, code: code || (C.tableSaved && C.tableSaved.code) || '' } }).catch(() => null);
  if (r && r.ok) {
    const changed = C.tableSess && C.tableSess !== r.json.session;
    C.tableSess = r.json.session; C.tableSaved = { store: C.store, table: C.table, sess: C.tableSess, code: code || (C.tableSaved && C.tableSaved.code) || '', at: Date.now() };
    lsSet('pc-table', C.tableSaved); C.tcode = ''; C.terr = '';
    if (C.sheet && C.sheet.type === 'tablecode') C.sheet = null;
    if (changed) pushNote(TL(C.table) + ': new bill', 'The table was closed after the last guests paid, so your orders start a new bill.');
    renderC(); return !changed;
  }
  C.tableSess = null;
  if (r && r.json && r.json.needCode) { C.terr = code ? r.json.error : ''; C.sheet = { type: 'tablecode' }; renderC(); return false; }
  pushNote(TL(C.table), (r && r.json && r.json.error) || 'Could not reach the shop. Check the internet and try again.'); renderC(); return false;
}
function tableCodeSheetHTML() {
  return sheetBox(TL(C.table), `<p class="small">Welcome to ${esc(SHOPNAME())}. Type the 4-digit table code your server gave you, so your order comes to ${TL(C.table).toLowerCase()}.</p>
  <input class="inp" data-f="tcode" inputmode="numeric" maxlength="4" value="${esc(C.tcode || '')}" placeholder="0000" aria-label="Table code" style="font-size:28px;letter-spacing:10px;text-align:center">
  ${C.terr ? `<p class="small" style="color:var(--red)">${esc(C.terr)}</p>` : ''}`, `<button class="btn block" data-a="tablejoin">Start ordering</button>`);
}
const tableBill = (st, n, sess) => Object.values(S.orders).filter((o) => o.store === st && o.table === n && o.tableSess === sess && o.status !== 'cancelled');
async function loadTables(force) {
  if (!TABLES || ST.tablesBusy || (!force && ST.tablesAt && Date.now() - ST.tablesAt < 15000)) return;
  ST.tablesBusy = true; const g = ST.tablesGen = ST.tablesGen || 0; const r = await PosCraftDB.call('tables?store=' + encodeURIComponent(ST.store)).catch(() => null); ST.tablesBusy = false;
  if (r && r.ok && g === ST.tablesGen) { const key = JSON.stringify(r.json.map((t) => [t.session, t.call && t.call.at])); ST.tables = r.json; ST.tablesAt = Date.now(); if (key !== ST.tkey || (ST.tab === 'tables' && Date.now() - (ST.tablesDrawn || 0) > 60000)) { ST.tablesDrawn = Date.now(); render(true); } ST.tkey = key; }
}
function tablesHTML() {
  loadTables();
  const list = ST.tables || [];
  if (!list.length) return '<div class="empty">Loading tables…</div>';
  const now = Date.now(), zones = [...new Set(list.map((t) => tZone(t.table)))];
  const card = (t) => { const os = tableBill(ST.store, t.table, t.session), tot = os.reduce((a, o) => a + o.total, 0), due = os.filter((o) => o.unpaid).reduce((a, o) => a + o.total, 0);
    const cooking = os.filter((o) => ['paid', 'making'].includes(o.status)).length, ready = os.filter((o) => o.status === 'ready').length;
    const since = os.length ? Math.round((now - Math.min(...os.map((o) => o.createdAt))) / 60000) : 0;
    const st = t.call ? (t.call.kind === 'bill' ? ['bill', 'Wants the bill'] : ['call', 'Calling a server']) : !os.length ? ['free', 'Free'] : ready ? ['ready', ready + ' ready to serve'] : cooking ? ['cook', cooking + ' in the kitchen'] : due ? ['eat', 'Eating · not paid'] : ['eat', 'Eating · paid'];
    const open = ST.openT === t.table;
    return `<div class="tcard t-${st[0]}"><div class="h"><b>${esc(TL(t.table))}</b><span class="tst">${esc(st[1])}</span></div>
    ${TCODE ? `<div class="tc">Code <b>${esc(t.code)}</b></div>` : ''}
    ${os.length ? `<div class="smut">${os.length} order(s) · ${since} min · bill ${baht(tot)}${due ? ` · <b class="due">to pay ${baht(due)}</b>` : ' · paid'}</div>` : '<div class="smut">No orders yet</div>'}
    ${t.call ? `<button class="sbtn go" data-a="tack" data-v="${t.table}">Done: ${t.call.kind === 'bill' ? 'bill brought' : 'went to the table'}</button>` : ''}
    ${os.filter((o) => o.status === 'ready').map((o) => `<button class="sbtn gold" data-a="adv" data-v="${esc(o.id)}">Served ${esc(o.no)} to the table</button>`).join('')}
    ${open && os.length ? `<div class="tlist">${os.map((o) => `<div><b>${esc(o.no)}</b> <span class="smut">${esc(statusName(o))}${o.unpaid ? ' · to pay' : ''}</span><br>${o.items.map((l) => `<span class="${l.done ? 'idone' : ''}">${l.qty}× ${esc(l.name)}</span>`).join('<br>')}</div>`).join('')}</div>` : ''}
    <div class="tacts">${os.length ? `<button class="sbtn" data-a="topen" data-v="${t.table}">${open ? 'Hide orders' : 'Orders'}</button>` : ''}<button class="sbtn" data-a="tpos" data-v="${t.table}">Add order</button>
    <button class="sbtn ${ST.closeArm === t.table ? 'warnb' : ''}" data-a="closetable" data-v="${t.table}">${ST.closeArm === t.table ? (due ? 'Tap again: paid, close' : 'Tap again to close') : 'Close table'}</button></div></div>`; };
  return `<p class="smut" style="margin-top:0">Your floor. Tap <b>Orders</b> to see what a table ordered, <b>Add order</b> to order for guests without a phone, and <b>Close table</b> when they have paid: the bill ends and the next guests start a new one${TCODE ? ' with a new code' : ''}.</p>
  <div class="tlegend"><span class="t-free">Free</span><span class="t-cook">Cooking</span><span class="t-ready">Ready to serve</span><span class="t-eat">Eating</span><span class="t-call">Calling</span><span class="t-bill">Wants the bill</span></div>
  ${zones.map((z) => `${zones.length > 1 || z ? `<h4 class="sh4">${esc(z || 'Other tables')}</h4>` : ''}<div class="tgrid">${list.filter((t) => tZone(t.table) === z).map(card).join('')}</div>`).join('')}`;
}
async function closeTable(n) {
  n = +n; if (ST.closeArm !== n) { ST.closeArm = n; render(true); clearTimeout(ST.closeT); ST.closeT = setTimeout(() => { ST.closeArm = null; render(true); }, 8000); return; }
  ST.closeArm = null; const t = (ST.tables || []).find((x) => x.table === n); if (!t) return;
  for (const o of tableBill(ST.store, n, t.session)) if (o.unpaid || o.status !== 'done') putOrder({ ...o, unpaid: false, paidAt: o.unpaid ? Date.now() : o.paidAt, status: o.status === 'cancelled' ? o.status : 'done', times: { ...(o.times || {}), done: (o.times && o.times.done) || Date.now() } });
  const r = await PosCraftDB.call('table/close', { method: 'POST', body: { store: ST.store, table: n } }).catch(() => null);
  if (r && r.ok) { ST.tablesGen = (ST.tablesGen || 0) + 1; ST.tables = ST.tables.map((x) => x.table === n ? r.json : x); ST.tablesAt = Date.now(); }
  render(true);
}""")
rep2("    case 'join': return joinSheetHTML();", "    case 'join': return joinSheetHTML();\n    case 'tablecode': return tableCodeSheetHTML();")
rep2("else if (f === 'rtext')", "else if (f === 'tcode') { C.tcode = val.replace(/\\D/g, '').slice(0, 4); }\n  else if (f === 'rtext')")
rep2("  joinverify: () => {", "  tablejoin: () => { tableJoin(C.tcode || ''); },\n  closetable: (v) => { closeTable(v); },\n  joinverify: () => {")
# the table link
rep2("C.splash = false; C.overlay = null; C.sheet = null; C.store = id; C.scanned = id; C.fulfil = 'pickup'; C.screen = 'menu';",
     """C.splash = false; C.overlay = null; C.sheet = null; C.store = id; C.scanned = id; C.fulfil = 'pickup'; C.screen = 'menu'; if (TABLES) C.cat = 'rec';
  const tm = location.hash.match(/[#&]t=(\\d{1,3})(?:&|$)/);
  if (TABLES && tm && +tm[1] >= 1 && +tm[1] <= TABLEN) {
    const n = +tm[1], sv = lsGet('pc-table', null);
    C.table = n; C.tableSaved = sv && sv.store === id && sv.table === n && Date.now() - (sv.at || 0) < 12 * 3600e3 ? sv : null;
    C.tableSess = C.tableSaved ? C.tableSaved.sess : null; tableJoin();
  } else C.table = null;""")
# checkout: a table order comes to the table, as soon as possible
rep2("  const sl = slotList(s.id, C.day);\n  const asapOk0", "  if (TABLES && C.table) { C.day = 0; C.slot = 'asap'; }\n  const sl = slotList(s.id, C.day);\n  const asapOk0")
rep2("const when = C.fulfil === 'pickup'\n    ?", "const when = TABLES && C.table ? `<div class=\"card\"><h4>${TL(C.table)}</h4><div class=\"small\">We bring your order to your table. Order more any time: it all goes on one bill for ${TL(C.table).toLowerCase()}.</div></div>` : C.fulfil === 'pickup'\n    ?")
rep2("function startPay() {\n  const t = calc();\n  if (!C.cart.length) return;\n", "function startPay() {\n  const t = calc();\n  if (!C.cart.length) return;\n  if (TABLES && C.table && !C.tableOk) { tableJoin().then((ok) => { if (ok && C.tableSess) { C.tableOk = true; try { startPay(); } finally { C.tableOk = false; } } }); return; }\n")
rep2("pre: sched, unpaid: LIVEPAY && t.total > 0,", "pre: sched, unpaid: LIVEPAY && t.total > 0, table: TABLES && C.table ? C.table : null, tableSess: TABLES && C.table ? C.tableSess : null,")
# store screens show the table
rep2("  const b = [];\n  if (o.unpaid)", "  const b = [];\n  if (o.table) b.push('TABLE ' + tName(o.table).toUpperCase());\n  if (o.unpaid)")
rep2("ready: o.locker ? 'Ready · into locker' : d ? 'Packed' : 'Ready · call number', delivering: 'Hand to rider', done: d ? 'Delivered' : o.locker ? 'Collected' : 'Picked up' }[nx];",
     "ready: o.table ? 'Ready · take to ' + TL(o.table).toLowerCase() : o.locker ? 'Ready · into locker' : d ? 'Packed' : 'Ready · call number', delivering: 'Hand to rider', done: d ? 'Delivered' : o.table ? 'Served' : o.locker ? 'Collected' : 'Picked up' }[nx];")
rep2("${!d && !o.locker && o.status === 'ready' && o.pickupCode && o.channel !== 'pos' ?", "${!d && !o.locker && !o.table && o.status === 'ready' && o.pickupCode && o.channel !== 'pos' ?")
rep2("${o.fulfil === 'delivery' ? 'Delivery' : o.locker ? 'Locker' : 'Pickup'}</span></div>", "${o.table ? '<b style=\"font-size:1.25em\">Table ' + o.table + '</b>' : o.fulfil === 'delivery' ? 'Delivery' : o.locker ? 'Locker' : 'Pickup'}</span></div>")
rep2("${tab('pos', 'Counter POS')}", "${TABLES ? tab('tables', 'Tables') : ''}${tab('pos', 'Counter POS')}")
rep2("const inner = { queue: queueHTML,", "const inner = { tables: tablesHTML, queue: queueHTML,")
# the customer's order screen
rep2("${d ? 'Delivery' : o.locker ? 'Locker pickup' : 'Pickup'} · ${o.channel === 'line'", "${o.table ? TL(o.table) : d ? 'Delivery' : o.locker ? 'Locker pickup' : 'Pickup'} · ${o.channel === 'line'")
rep2("<div class=\"lbl\">${d ? 'Order number' : 'Pickup number'}</div>", "<div class=\"lbl\">${o.table ? TL(o.table) + ' · order number' : d ? 'Order number' : 'Pickup number'}</div>")
rep2("[o.unpaid ? 'Ordered' : 'Paid', 'Making', 'Ready', 'Picked up'];", "[o.unpaid ? 'Ordered' : 'Paid', 'Making', o.table ? 'On its way' : 'Ready', o.table ? 'Served' : 'Picked up'];")
rep2("const pickupCode = !d && !o.locker && ['paid', 'making', 'ready'].includes(o.status) ?", "const pickupCode = !d && !o.locker && !o.table && ['paid', 'making', 'ready'].includes(o.status) ?")
rep2("ready: o.locker ? 'In locker ' + (o.lockerNo || '') : 'Ready for pickup', delivering: 'On the way', done: d ? 'Delivered' : 'Picked up',", "ready: o.table ? 'On its way to ' + TL(o.table).toLowerCase() : o.locker ? 'In locker ' + (o.lockerNo || '') : 'Ready for pickup', delivering: 'On the way', done: d ? 'Delivered' : o.table ? 'Served' : 'Picked up',")
rep2('<div class="c">Pickup number <b style="font-size:20px">${esc(o.no)}</b>', '<div class="c">${o.table ? \'Table \' + o.table + \' · order\' : \'Pickup number\'} <b style="font-size:20px">${esc(o.no)}</b>')
rep2(".kiosk .stage{padding:0}", ".kiosk .stage{padding:0} .tgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}.tcard{background:var(--s-card);border:1px solid var(--s-line);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:6px}.tcard.tbusy{border-color:#e0a63a}.tcard .h{display:flex;justify-content:space-between;align-items:baseline}.tcard .h b{font-size:18px}.tcard .tc b{font-size:20px;letter-spacing:3px}.tcard .sbtn.warnb{background:#b4452f;color:#fff}")
rep2("<small>${C.fulfil === 'pickup' ? (C.slot === 'asap' ? 'Pickup as soon as possible'", "<small>${TABLES && C.table ? 'Served at ' + TL(C.table).toLowerCase() : C.fulfil === 'pickup' ? (C.slot === 'asap' ? 'Pickup as soon as possible'")
# ---------- the restaurant experience (shop.kind === 'restaurant') ----------
# A restaurant gets its own sample menu (dishes, not drinks with sugar and ice), a guest page built around the table
# (table bar, menu, My table bill, Call staff), a floor view of tables for staff, orders for a table at the counter,
# and a kitchen display (also on the Order screen, renamed Kitchen screen) where cooks tap each dish when it's done.
rep2("const LIVEPAY = REAL && !TESTPAY;", r"""const LIVEPAY = REAL && !TESTPAY;
const R_CATS = [
  { id: 'rec', name: 'Popular', th: 'เมนูแนะนำ' }, { id: 'starter', name: 'Starters', th: 'ของทานเล่น' }, { id: 'main', name: 'Mains', th: 'จานหลัก' },
  { id: 'noodle', name: 'Noodles & rice', th: 'ก๋วยเตี๋ยวและข้าว' }, { id: 'dessert', name: 'Desserts', th: 'ของหวาน' }, { id: 'drink', name: 'Drinks', th: 'เครื่องดื่ม' },
];
const R_DISH = (id, cat, name, th, ds, p, c, t, kcal, rate, nrev, tag, extra) => ({ id, cat, name, th, ds, p, c, t, kcal, rate, nrev, tag, snack: true, dish: true, sugar: 0, caf: 0, ...(extra || {}) });
const R_MENU = [
  R_DISH('pad-thai', 'rec', 'Pad Thai with Prawns', 'ผัดไทยกุ้งสด', 'Rice noodles, prawns, tamarind sauce, peanuts and lime.', 129, '#e8b04a', '#f6e7c1', 620, 4.8, 2140, 'Best seller'),
  R_DISH('green-curry', 'rec', 'Green Curry Chicken', 'แกงเขียวหวานไก่', 'Coconut green curry with Thai eggplant and basil. Comes with rice.', 159, '#8fb35a', '#eef3dc', 540, 4.7, 1320, 'Spicy'),
  R_DISH('mango-sticky', 'rec', 'Mango Sticky Rice', 'ข้าวเหนียวมะม่วง', 'Ripe mango, sweet sticky rice and coconut cream.', 99, '#f2c14e', '#fff3d1', 420, 4.9, 1870, 'Best seller'),
  R_DISH('spring-rolls', 'starter', 'Fried Spring Rolls', 'ปอเปี๊ยะทอด', 'Six crispy rolls with sweet chili sauce.', 89, '#d9a35b', '#f6e4c6', 380, 4.6, 640),
  R_DISH('satay', 'starter', 'Chicken Satay', 'สะเต๊ะไก่', 'Grilled chicken skewers with peanut sauce and cucumber relish.', 119, '#b9783a', '#f1dcc2', 410, 4.7, 820),
  R_DISH('som-tam', 'starter', 'Papaya Salad', 'ส้มตำไทย', 'Green papaya, tomato, long beans, peanuts and lime.', 99, '#9cc36a', '#eaf3da', 210, 4.6, 990, 'Spicy'),
  R_DISH('tom-yum', 'main', 'Tom Yum Goong', 'ต้มยำกุ้งน้ำข้น', 'Hot and sour prawn soup with lemongrass, galangal and mushrooms.', 189, '#e0703a', '#f8dcc8', 320, 4.8, 1510, 'Spicy'),
  R_DISH('massaman', 'main', 'Massaman Beef', 'มัสมั่นเนื้อ', 'Slow-cooked beef in a mild peanut curry with potato. Comes with rice.', 179, '#b5703c', '#f0dcc5', 690, 4.7, 760),
  R_DISH('basil-pork', 'main', 'Basil Pork with Fried Egg', 'กะเพราหมูสับไข่ดาว', 'Minced pork stir-fried with holy basil and chili, over rice.', 119, '#8c5a32', '#efe0cf', 650, 4.8, 2010, 'Spicy'),
  R_DISH('khao-soi', 'noodle', 'Khao Soi Chicken', 'ข้าวซอยไก่', 'Northern curry noodle soup with crispy noodles on top.', 139, '#e6a23c', '#f7e3c0', 580, 4.7, 870),
  R_DISH('fried-rice', 'noodle', 'Crab Fried Rice', 'ข้าวผัดปู', 'Jasmine rice fried with crab meat and egg, with lime.', 149, '#e8c35a', '#f8eccb', 560, 4.6, 610),
  R_DISH('boat-noodle', 'noodle', 'Boat Noodles', 'ก๋วยเตี๋ยวเรือ', 'Rich dark broth with beef, rice noodles and morning glory.', 89, '#8a3b24', '#ead4c9', 430, 4.5, 540),
  R_DISH('coconut-ice', 'dessert', 'Coconut Ice Cream', 'ไอศกรีมกะทิ', 'Coconut ice cream with peanuts and sticky rice.', 79, '#f4efe2', '#fbf8f0', 290, 4.6, 410),
  R_DISH('bua-loy', 'dessert', 'Bua Loy', 'บัวลอย', 'Rice flour balls in warm coconut milk.', 69, '#f6d9c9', '#fdf1ea', 310, 4.5, 260),
  R_DISH('thai-tea', 'drink', 'Thai Iced Tea', 'ชาไทยเย็น', 'Strong Thai tea with milk over ice.', 59, '#e5823a', '#f7d9bf', 230, 4.8, 1700, '', { dish: false, glass: true }),
  R_DISH('lime-soda', 'drink', 'Lime Soda', 'โซดามะนาว', 'Fresh lime, a little syrup and soda.', 49, '#c9e27a', '#f1f8dc', 90, 4.6, 520, '', { dish: false, glass: true }),
  R_DISH('water', 'drink', 'Drinking Water', 'น้ำเปล่า', 'A cold bottle of drinking water.', 20, '#d6ecf5', '#f2f9fc', 0, 4.9, 300, '', { dish: false, glass: true }),
];
const R_REVIEWS = [
  ['Nok', 5, 'Tastes like the street stalls in Bangkok, and it came fast.'],
  ['Arm', 5, 'Ordered from the table and it arrived hot. Big portion.'],
  ['Mint', 4, 'Good. Ask for less chili if you like it mild.'],
  ['Fern', 5, 'We added more dishes from our phones and it all went on one bill.'],
];
const R_BANNERS = [
  { t: 'Dine in, order from your phone', s: 'Scan the QR on your table and we bring it to you', a: 'item', v: 'pad-thai', bg: 'linear-gradient(150deg,#7a3e1d,#e0a24a)' },
  { t: 'Green curry, made fresh', s: 'Our curry paste is ground every morning', a: 'item', v: 'green-curry', bg: 'linear-gradient(150deg,#3f5f24,#8fb35a)' },
  { t: 'Save room for mango', s: 'Mango sticky rice, the season’s best', a: 'item', v: 'mango-sticky', bg: 'linear-gradient(150deg,#9a6a12,#f2c14e)' },
];
function plateSVG(m) {
  return `<svg viewBox="0 0 80 80" aria-hidden="true"><ellipse cx="40" cy="44" rx="34" ry="30" fill="#fff" stroke="#e2dccf"/><ellipse cx="40" cy="44" rx="25" ry="21" fill="${m.t || '#f3efe6'}"/><path d="M22 46 Q28 30 40 32 Q54 30 58 46 Q50 58 40 57 Q28 58 22 46Z" fill="${m.c}"/><circle cx="33" cy="41" r="2.6" fill="#fff" opacity=".55"/><circle cx="46" cy="38" r="2" fill="#fff" opacity=".45"/><path d="M47 47 q4 -3 7 0" stroke="#3f7d3a" stroke-width="2" fill="none"/></svg>`;
}
function glassSVG(m) {
  return `<svg viewBox="0 0 80 80" aria-hidden="true"><path d="M22 14 H58 L53 72 Q40 75 27 72Z" fill="#fff" stroke="#d9d3c6"/><path d="M24.6 30 H55.4 L52.5 71 Q40 74 27.5 71Z" fill="${m.c}"/><rect x="31" y="34" width="7" height="7" rx="1.5" fill="#fff" opacity=".5"/><rect x="42" y="40" width="7" height="7" rx="1.5" fill="#fff" opacity=".4"/></svg>`;
}
""")
rep2("const MENU = BASE_MENU.slice();", "if (TABLES) { CATS.splice(0, CATS.length, ...R_CATS); BASE_MENU.splice(0, BASE_MENU.length, ...R_MENU); }\nconst MENU = BASE_MENU.slice();")
rep2("const BANNERS = [", "const BANNERS = TABLES ? R_BANNERS : [")
rep2("screen: 'home', store: null, fulfil: 'pickup', locker: false, cat: 'new',", "screen: 'home', store: null, fulfil: 'pickup', locker: false, cat: TABLES ? 'rec' : 'new',")
rep2("  if (m.snack) {\n    return `<svg viewBox=\"0 0 80 80\"", "  if (m.dish) return plateSVG(m);\n  if (m.glass) return glassSVG(m);\n  if (m.snack) {\n    return `<svg viewBox=\"0 0 80 80\"")
rep2("const snack = e.cat === 'snack';", "const snack = TABLES || e.cat === 'snack';", 2)
# the guest at a table
rep2("function tabbar() {\n", "function tabbar() {\n  if (TABLES && C.table) return tableTabbar();\n")
rep2("const body = { home: homeHTML,", "const body = { table: myTableHTML, home: homeHTML,")
rep2("function homeHTML() {\n", "function homeHTML() {\n  if (TABLES && C.table) { C.screen = 'menu'; return menuHTML(); }\n")
rep2("const banner = C.scanned && (sc === 'menu' || sc === 'checkout') ?", "const banner = TABLES && C.table ? tableBarHTML(sc) : C.scanned && (sc === 'menu' || sc === 'checkout') ?")
rep2("    case 'tablecode': return tableCodeSheetHTML();", "    case 'tablecode': return tableCodeSheetHTML();\n    case 'callstaff': return callSheetHTML();")
rep2("  tablejoin: () => {", "  callstaff: () => { C.sheet = { type: 'callstaff' }; renderC(); },\n  tcall: (v) => { tableCall(v); },\n  tack: (v) => { tableAck(v); },\n  topen: (v) => { ST.openT = ST.openT === +v ? null : +v; render(true); },\n  tpos: (v) => { ST.posTable = +v; ST.tab = 'pos'; render(true); },\n  kitem: (v) => { kitchenItem(v); },\n  tablejoin: () => {")
rep2("else if (f === 'tcode') {", "else if (f === 'postable') { ST.posTable = +val || null; renderS(); }\n  else if (f === 'tcode') {")
# store: calls on every tab, the counter can order for a table, the kitchen
rep2("const bodyHTML = `<div class=\"stabs\">", "const bodyHTML = `${TABLES ? callStripHTML() : ''}<div class=\"stabs\">")
rep2("${tab('tv', 'Pickup screen')}", "${tab('tv', TABLES ? 'Takeaway screen' : 'Pickup screen')}")
rep2("<div class=\"ticket\"><h4 style=\"margin:0 0 8px\">Counter sale · ${esc(store(ST.store).name)}</h4>",
     "<div class=\"ticket\"><h4 style=\"margin:0 0 8px\">${TABLES ? (ST.posTable ? esc(TL(ST.posTable)) : 'Takeaway') : 'Counter sale'} · ${esc(store(ST.store).name)}</h4>${TABLES ? posTableHTML() : ''}")
rep2("channel: 'pos', fulfil: 'pickup', slot: 'asap', items, subtotal: total, discount: 0, fee: 0, total, pay: v,",
     "channel: 'pos', fulfil: 'pickup', slot: 'asap', items, subtotal: total, discount: 0, fee: 0, total, pay: v === 'later' ? 'counter' : v, unpaid: v === 'later', table: TABLES && ST.posTable ? ST.posTable : null, tableSess: TABLES && ST.posTable ? posSess(ST.posTable) : null,")
rep2("function kdsHTML() {\n", "function kdsHTML() {\n  if (TABLES) return kitchenRHTML(false);\n")
rep2("    const host = $('#tvbig');\n    if (host) {", "    const host = $('#tvbig');\n    if (host && TABLES) { const h = kitchenRHTML(true); if (host.dataset.h !== h) { host.innerHTML = h; host.dataset.h = h; } }\n    else if (host) {")
rep2("function tvBarHTML() {\n", "function tvBarHTML() {\n  if (TABLES) return `<b>Kitchen screen</b><span class=\"hint\">For the kitchen tablet or a TV. New orders appear by themselves. Tap a dish when it's cooked, then Ready when the order can go to the table.</span><button data-a=\"tvfull\">Full screen</button>`;\n")
rep2(".kiosk .stage{padding:0}", ".kiosk .stage{padding:0} html.pc-rest .view-t .tpane{height:calc(100dvh - var(--toph,58px) - 24px)} html.pc-rest.kiosk .view-t .tpane{height:100dvh} html.pc-rest .tvhost.big{overflow:auto;background:#10151b;padding:14px;flex:1;min-height:0;height:auto} html.pc-rest .tvhost.big::before{display:none} html.pc-rest.kiosk .tvhost.big{height:auto} .ticket .tsel{background:#1f2630;color:#fff;border:1px solid #3a4452;border-radius:8px;padding:6px 8px;margin-left:6px;font:inherit} .kwall{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px;align-items:start} .kord{background:#fff;color:#111;border-radius:14px;overflow:hidden} .kord .kh{display:flex;justify-content:space-between;align-items:baseline;padding:10px 12px;background:#2a3340;color:#fff} .kord.making .kh{background:#a8651b} .kord.late .kh{background:#b4452f} .kord .kh b{font-size:24px} .kord .kh span{font-size:13px;opacity:.9} .kord .kit{display:block;width:100%;text-align:left;padding:10px 12px;border-bottom:1px solid #eee;font-size:17px;font-weight:600;background:#fff} .kord .kit small{display:block;font-weight:400;color:#666;font-size:13px} .kord .kit.done{text-decoration:line-through;color:#999;background:#f4f4f4} .kord .kf{display:flex;gap:6px;padding:10px 12px} .kord .kf .sbtn{flex:1} .kempty{color:#cfd6de;padding:30px;text-align:center;font-size:18px} .tablebar{display:flex;align-items:center;gap:8px;background:#1f5a43;color:#fff;padding:8px 12px;font-size:14px} .tablebar b{font-size:16px;white-space:nowrap} .tablebar>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0} .tablebar .callb{white-space:nowrap;flex:none} .tablebar .callb{margin-left:auto;background:#fff;color:#1f5a43;border-radius:999px;padding:6px 12px;font-weight:700;font-size:13px} .callstrip{display:flex;flex-wrap:wrap;gap:8px;padding:8px 12px;background:#3a1f1a;border-bottom:1px solid #b4452f} .callstrip .cs{display:flex;align-items:center;gap:8px;background:#b4452f;color:#fff;border-radius:10px;padding:6px 10px;font-weight:600} .callstrip .cs.bill{background:#2f62b4} .tlegend{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px} .tlegend span{font-size:12px;padding:3px 8px;border-radius:999px;border:1px solid var(--s-line)} .tcard.t-cook,.tlegend .t-cook{border-color:#e0a63a} .tcard.t-ready,.tlegend .t-ready{border-color:#4caf7a} .tcard.t-eat,.tlegend .t-eat{border-color:#5b7fa8} .tcard.t-call,.tlegend .t-call{border-color:#e0533a;box-shadow:0 0 0 2px #e0533a inset} .tcard.t-bill,.tlegend .t-bill{border-color:#3a7be0;box-shadow:0 0 0 2px #3a7be0 inset} .tcard .tst{font-size:12px;color:var(--s-mut)} .tcard .due{color:#e0a63a} .tcard .tacts{display:flex;flex-wrap:wrap;gap:6px} .tcard .tacts .sbtn{flex:1 1 auto} .tcard .tlist{font-size:13px;display:grid;gap:6px;background:rgba(255,255,255,.04);border-radius:8px;padding:8px} .tcard .idone{text-decoration:line-through;opacity:.6} .mytab .ord{border-bottom:1px solid var(--line);padding:8px 0} .mytab .ord:last-child{border:0}")
rep2("const TABLES = REAL && !!(PosCraftDB.shop && PosCraftDB.shop.kind === 'restaurant');", "const TABLES = REAL && !!(PosCraftDB.shop && PosCraftDB.shop.kind === 'restaurant');\nif (TABLES) document.documentElement.classList.add('pc-rest');")
rep2("async function closeTable(n) {", r"""function tableTabbar() {
  const on = { menu: 'menu', checkout: 'menu', table: 'table', order: 'table', orders: 'table', me: 'me', rewards: 'me', wallet: 'me' }[C.screen] || 'menu';
  const t = (id, label, ic) => `<button class="${on === id ? 'on' : ''}" data-a="go" data-v="${id}">${ICON[ic]}<span>${label}</span></button>`;
  return `<nav class="tabbar" style="grid-template-columns:repeat(4,1fr)">${t('menu', 'Menu', 'menu')}${t('table', 'My table', 'orders')}<button data-a="callstaff">${ICON.group}<span>Call staff</span></button>${t('me', 'Me', 'me')}</nav>`;
}
function tableBarHTML(sc) {
  return `<div class="tablebar"><b>${esc(TL(C.table))}</b><span>${tZone(C.table) ? esc(tZone(C.table)) + ' · ' : ''}Dine in</span><button class="callb" data-a="callstaff">Call staff</button></div>`;
}
const myTableOrders = () => C.table && C.tableSess ? tableBill(C.store, C.table, C.tableSess).sort((a, b) => a.createdAt - b.createdAt) : [];
function myTableHTML() {
  const os = myTableOrders(), tot = os.reduce((a, o) => a + o.total, 0), due = os.filter((o) => o.unpaid).reduce((a, o) => a + o.total, 0);
  return `<div class="menuhead"><div class="st"><b>${esc(TL(C.table))} · your bill</b><span class="small">${esc(SHOPNAME())}${tZone(C.table) ? ' · ' + esc(tZone(C.table)) : ''}</span></div></div>
  <div class="ck mytab">
    ${!C.tableSess ? `<div class="warn">Type your table code to see this table's bill.</div><button class="btn block" data-a="sheet" data-v="tablecode">Type the table code</button>` : !os.length ? `<div class="card"><b>Nothing ordered yet</b><div class="small">Everyone at ${esc(TL(C.table).toLowerCase())} can order from their own phone. It all goes on one bill.</div></div><button class="btn block" data-a="go" data-v="menu">See the menu</button>` : `
    <div class="card">${os.map((o) => `<div class="ord" data-a="open" data-v="${esc(o.id)}"><div style="display:flex;justify-content:space-between"><b>${esc(o.no)}${o.customer === ME ? ' · you' : ''}</b><span class="small">${esc(statusName(o))}</span></div>${o.items.map((l) => `<div style="display:flex;justify-content:space-between" class="small"><span>${l.qty}× ${esc(l.name)}${l.done ? ' ✓' : ''}</span><span>${baht(l.unit * l.qty)}</span></div>`).join('')}</div>`).join('')}
      <div style="display:flex;justify-content:space-between;margin-top:8px"><b>Total</b><b>${baht(tot)}</b></div>${due && due !== tot ? `<div style="display:flex;justify-content:space-between" class="small"><span>Still to pay</span><span>${baht(due)}</span></div>` : ''}</div>
    ${due ? (LIVEPAY && PPID ? `<div class="card" style="text-align:center"><h4 style="margin:0 0 6px">Pay ${baht(due)} by PromptPay</h4><div style="width:200px;margin:0 auto">${realQR(promptPayPayload(PPID, due))}</div><p class="small">Scan with any Thai bank app, then show the slip to your server. Or pay your server in cash.</p></div>` : '') + `<button class="btn block" data-a="tcall" data-v="bill">Ask for the bill</button>` : '<div class="card"><b>All paid</b><div class="small">Thank you for coming. Your receipt is below.</div></div>'}
    <button class="btn ghost block" data-a="go" data-v="menu" style="margin-top:8px">Order more</button>`}
  </div>`;
}
function callSheetHTML() {
  return sheetBox('Call staff', `<p class="small">We let the staff know at ${esc(TL(C.table).toLowerCase())}.</p>`, `<button class="btn block" data-a="tcall" data-v="waiter">Call a server</button><button class="btn ghost block" style="margin-top:8px" data-a="tcall" data-v="bill">Ask for the bill</button>`);
}
async function tableCall(kind) {
  if (!C.tableSess) { await tableJoin(); if (!C.tableSess) return; }
  const r = await PosCraftDB.call('table/call', { method: 'POST', body: { store: C.store, table: C.table, session: C.tableSess, kind } }).catch(() => null);
  C.sheet = null;
  if (r && r.ok) pushNote(kind === 'bill' ? 'The bill is on its way' : 'A server is on the way', kind === 'bill' ? 'A server brings the bill to ' + TL(C.table).toLowerCase() + '.' : 'Someone comes to ' + TL(C.table).toLowerCase() + ' in a moment.');
  else if (r && r.json && r.json.tableClosed) { C.tableSess = null; await tableJoin(); }
  else pushNote('Call staff', (r && r.json && r.json.error) || 'Could not reach the shop. Wave to a server, or try again.');
  renderC();
}
async function tableAck(n) {
  const r = await PosCraftDB.call('table/ack', { method: 'POST', body: { store: ST.store, table: +n } }).catch(() => null);
  if (r && r.ok) { ST.tablesGen = (ST.tablesGen || 0) + 1; ST.tables = (ST.tables || []).map((x) => x.table === +n ? r.json : x); }
  render(true);
}
function callStripHTML() {
  if (!ST.tables) loadTables();
  const calls = (ST.tables || []).filter((t) => t.call);
  if (!calls.length) return '';
  return `<div class="callstrip">${calls.map((t) => `<span class="cs ${t.call.kind === 'bill' ? 'bill' : ''}">${esc(TL(t.table))} ${t.call.kind === 'bill' ? 'wants the bill' : 'is calling'} · ${Math.max(0, Math.round((Date.now() - t.call.at) / 60000))} min <button class="sbtn" data-a="tack" data-v="${t.table}">Done</button></span>`).join('')}</div>`;
}
const posSess = (n) => { const t = (ST.tables || []).find((x) => x.table === n); return t ? t.session : null; };
function posTableHTML() {
  if (!ST.tables) loadTables();
  return `${ST.posNote ? `<div class="smut" style="color:#7fd3a2;margin-bottom:8px">${esc(ST.posNote)}</div>` : ''}<label class="smut" style="display:block;margin-bottom:8px">Order for <select class="tsel" data-f="postable" aria-label="Order for"><option value="">Takeaway</option>${Array.from({ length: TABLEN }, (_, i) => `<option value="${i + 1}" ${ST.posTable === i + 1 ? 'selected' : ''}>${esc(TL(i + 1))}</option>`).join('')}</select></label>${ST.posTable && ST.cart.length ? `<button class="sbtn go" style="width:100%;margin-bottom:8px" data-a="spay" data-v="later">Add to ${esc(TL(ST.posTable).toLowerCase())}'s bill · pay later</button>` : ''}`;
}
function kitchenRHTML(wall) {
  const sid = wall ? tvStore() : ST.store, now = Date.now();
  const today = new Date().toDateString(), os = Object.values(S.orders).filter((o) => o.store === sid && (o.status === 'paid' || o.status === 'making') && new Date(o.createdAt).toDateString() === today).sort((a, b) => a.createdAt - b.createdAt);
  if (!os.length) return `<div class="${wall ? 'kempty' : 'empty'}">No dishes to cook. New orders appear here by themselves.</div>`;
  return `<div class="kwall">${os.map((o) => { const age = Math.round((now - o.createdAt) / 60000), allDone = o.items.every((l) => l.done);
    return `<div class="kord ${o.status} ${age >= 20 ? 'late' : ''}"><div class="kh"><b>${o.table ? esc(TL(o.table)) : 'Takeaway'}</b><span>${esc(o.no)} · ${age} min</span></div>
    ${o.items.map((l, i) => `<button class="kit ${l.done ? 'done' : ''}" data-a="kitem" data-v="${esc(o.id)}|${i}">${l.qty}× ${esc(l.name)}${l.who && o.group ? ` <em class="who">${esc(l.who)}</em>` : ''}${optText(l) ? `<small>${esc(optText(l))}</small>` : ''}</button>`).join('')}${o.note ? `<div class="kit"><small>Note: ${esc(o.note)}</small></div>` : ''}
    <div class="kf">${o.status === 'paid' ? `<button class="sbtn go" data-a="adv" data-v="${esc(o.id)}">Start cooking</button>` : `<button class="sbtn ${allDone ? 'gold' : ''}" data-a="adv" data-v="${esc(o.id)}">${o.table ? 'Ready · serve to ' + esc(TL(o.table).toLowerCase()) : 'Ready · call number'}</button>`}</div></div>`; }).join('')}</div>`;
}
function kitchenItem(v) {
  const [id, i] = String(v).split('|'); const o = S.orders[id]; if (!o || !o.items[+i]) return;
  const items = o.items.map((l, k) => k === +i ? { ...l, done: !l.done } : l);
  putOrder({ ...o, items, status: o.status === 'paid' ? 'making' : o.status }); render(true);
}
if (TABLES) {
  setInterval(() => { if (VIEW !== 'c') loadTables(true); }, 8000);
  const vt = document.getElementById('vb-t'); if (vt) vt.textContent = 'Kitchen screen';
}
async function closeTable(n) {""")

# restaurant guests at a table: no branch picker, no pickup words, no straw, food reviews
rep2('<div class="menuhead"><button class="st" data-a="go" data-v="stores" style="text-align:left">', '<div class="menuhead" ${TABLES && C.table ? \'style="display:none"\' : \'\'}><button class="st" data-a="go" data-v="stores" style="text-align:left">')
rep2('placeholder="Search drinks" aria-label="Search drinks"', '${TABLES ? \'placeholder="Search the menu" aria-label="Search the menu"\' : \'placeholder="Search drinks" aria-label="Search drinks"\'}')
rep2("'pickup at ' + esc(s.name)}</small></div><button class=\"btn gold\" data-a=\"go\" data-v=\"checkout\">", "(TABLES && C.table ? 'to ' + esc(TL(C.table).toLowerCase()) : 'pickup at ' + esc(s.name))}</small></div><button class=\"btn gold\" data-a=\"go\" data-v=\"checkout\">")
rep2("const r = REVIEWS[(m.id.length + i) % REVIEWS.length];", "const RV = TABLES ? R_REVIEWS : REVIEWS, r = RV[(m.id.length + i) % RV.length];")
rep2("<button class=\"radio ${!C.straw ? 'on' : ''}\" data-a=\"straw\"><span class=\"r\"></span><span style=\"flex:1\"><b>No straw, please</b><div class=\"small\">Sip lid instead · +5 green points</div></span></button>", "${TABLES ? '' : `<button class=\"radio ${!C.straw ? 'on' : ''}\" data-a=\"straw\"><span class=\"r\"></span><span style=\"flex:1\"><b>No straw, please</b><div class=\"small\">Sip lid instead · +5 green points</div></span></button>`}")
rep2("${C.cart.some(isSnack) ? `<button class=\"radio ${C.cutlery ? 'on' : ''}\" data-a=\"cutlery\">", "${C.cart.some(isSnack) && !(TABLES && C.table) ? `<button class=\"radio ${C.cutlery ? 'on' : ''}\" data-a=\"cutlery\">")
rep2('<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><button style="text-align:left" data-a="go" data-v="stores">', '<div class="card" ${TABLES && C.table ? \'hidden\' : \'\'}><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><button style="text-align:left" data-a="go" data-v="stores">')
rep2('<span class="small">orders ahead · ${ahead} cups</span>', '<span class="small">orders ahead${TABLES ? \'\' : \' · \' + ahead + \' cups\'}</span>')
rep2("ST.cart = []; ST.member = null; render(true); receiptModal(o);", "ST.cart = []; ST.member = null; ST.posNote = v === 'later' ? o.no + ' is on ' + TL(o.table).toLowerCase() + '\\'s bill and goes to the kitchen now.' : null; render(true); if (v !== 'later') receiptModal(o);")
rep2("'<div class=\"empty\">Tap drinks to add them</div>'", "'<div class=\"empty\">' + (TABLES ? 'Tap dishes to add them' : 'Tap drinks to add them') + '</div>'")

# keep the table from a scan even if LINE (LIFF) or a LINE login redirect drops the #s=..&t=.. part of the address
rep2('<meta charset="utf-8">', '<meta charset="utf-8">\n<script>try{if(/^#s=[a-z0-9-]+/i.test(location.hash))localStorage.setItem("pc-entry",JSON.stringify({h:location.hash,at:Date.now()}));}catch(e){}</script>')
rep2("  const m = location.hash.match(/^#s=([a-z0-9-]+)/i);\n  if (!m) return;", """  let hh = location.hash;
  if (!/^#s=/i.test(hh)) { const e = lsGet('pc-entry', null); if (e && e.h && Date.now() - (e.at || 0) < 10 * 60e3) { hh = e.h; try { history.replaceState(null, '', location.pathname + location.search + hh); } catch (x) { /* keep */ } } }
  try { LS.removeItem('pc-entry'); } catch (x) { /* private mode */ }
  const m = hh.match(/^#s=([a-z0-9-]+)/i);
  if (!m) return;""")
rep2("  const tm = location.hash.match(/[#&]t=(\\d{1,3})(?:&|$)/);", "  const tm = hh.match(/[#&]t=(\\d{1,3})(?:&|$)/);")
rep2("    ${when}\n", "    ${TABLES && !C.table ? `<div class=\"warn\"><b>Takeaway order</b>: you pick it up at the counter. Eating here? Scan the QR code on your table, so the order comes to the table.</div>` : ''}${when}\n")

# restaurant fixes from the many-tables test (Dec 29)
rep2("  const os = Object.values(S.orders).filter((o) => o.store === storeId && !(isLive(o) && staleOpen(o, now)));", "  const os = Object.values(S.orders).filter((o) => o.store === storeId && !(TABLES && o.table) && !(isLive(o) && staleOpen(o, now)));")
rep2('<b>Brewing</b><span>กำลังชง</span></div><i data-t="nb">0</i></div><div class="note">Your cup fills as we make it</div>', '${TABLES ? \'<b>Cooking</b><span>กำลังทำ</span>\' : \'<b>Brewing</b><span>กำลังชง</span>\'}</div><i data-t="nb">0</i></div><div class="note">${TABLES ? \'We are cooking your order\' : \'Your cup fills as we make it\'}</div>')
rep2("${n} cups ahead", "${n} ${TABLES ? 'dishes' : 'cups'} ahead", 3)
rep2("As soon as possible<small>${queueCups(s.id)} cups ahead", "As soon as possible<small>${queueCups(s.id)} ${TABLES ? 'dishes' : 'cups'} ahead")
rep2("x.left + ' cups left'", "x.left + (TABLES ? ' dishes left' : ' cups left')")
rep2("${fmtMin(p.min)} min per cup", "${fmtMin(p.min)} min per ${TABLES ? 'dish' : 'cup'}")
rep2("(d ? 'Delivered · enjoy!' : 'Enjoy your drinks')", "(d ? 'Delivered · enjoy!' : o.table ? 'Served · enjoy your meal' : TABLES ? 'Enjoy your meal' : 'Enjoy your drinks')")
rep2("'Thanks for picking up!'", "(o.table ? 'Served. Enjoy your meal!' : 'Thanks for picking up!')")
rep2(" We email it after pickup.'", " ' + (TABLES && C.table ? 'We email it after you pay.' : 'We email it after pickup.')")
rep2("${loc ? esc(fmtKm(km(loc, s))) + ' · ' : ''}", "${loc && !C.scanned ? esc(fmtKm(km(loc, s))) + ' · ' : ''}")
rep2(".paybar{position:absolute;left:0;right:0;bottom:0;", ".paybar{position:sticky;left:0;right:0;bottom:0;")
rep2("<span class=\"smut\">${o.status === 'cancelled' ? 'Cancelled' : baht(o.total) + (", "<span class=\"smut\">${o.table ? esc(TL(o.table)) + ' · ' : ''}${o.unpaid ? '<b class=\"due\">to pay</b> · ' : ''}${o.status === 'cancelled' ? 'Cancelled' : baht(o.total) + (")
# ---------- service charge and VAT, online receipts, sales dashboard (Dec 29) ----------
rep2("if (TABLES) document.documentElement.classList.add('pc-rest');", r"""if (TABLES) document.documentElement.classList.add('pc-rest');
/* the shop's service charge (%, on top) and VAT (% included in prices, or added on top), worked out on every order */
const SHOPX = (REAL && PosCraftDB.shop) || {};
const SVC = REAL ? Math.max(0, +SHOPX.serviceCharge || 0) : 0;
const VATP = REAL && SHOPX.vatRate != null ? +SHOPX.vatRate : 7;
const VATADD = REAL && !!SHOPX.vatAdded && VATP > 0;
function charges(base) {
  const svc = SVC ? Math.round(base * SVC / 100) : 0, pre = base + svc;
  const vat = VATADD ? Math.round(pre * VATP / 100) : Math.round(pre * VATP / (100 + VATP) * 100) / 100;
  return { svc, vat, total: VATADD ? pre + vat : pre };
}
const chargeLinesHTML = (svc, vat, cls) => `${svc ? `<div class="${cls}"><span>Service charge ${SVC}%</span><span>${baht(svc)}</span></div>` : ''}${VATADD && vat ? `<div class="${cls}"><span>VAT ${VATP}%</span><span>${baht(vat)}</span></div>` : ''}`;
const rkey = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');""")
rep2("  const total = Math.max(0, sub + fee - coupVal - ptsVal);", "  const ch = charges(Math.max(0, sub + fee - coupVal - ptsVal)), total = ch.total;")
rep2("return { sub, fee, dist, inRange, coupKey, coupId: cp ? cp.id : null, coupVal, ptsVal, ptsUse: ptsVal * 10, total, earn };", "return { sub, fee, dist, inRange, coupKey, coupId: cp ? cp.id : null, coupVal, ptsVal, ptsUse: ptsVal * 10, total, earn, svc: ch.svc, vat: ch.vat };")
rep2('<div class="line tot"><span>Total, VAT included</span><span>${baht(t.total)}</span></div>', '${chargeLinesHTML(t.svc, t.vat, \'line\')}<div class="line tot"><span>${VATADD ? \'Total\' : VATP ? \'Total, VAT included\' : \'Total\'}</span><span>${baht(t.total)}</span></div>')
rep2("pickupCode: String(1000 + Math.floor(Math.random() * 9000)), pre: sched,", "pickupCode: String(1000 + Math.floor(Math.random() * 9000)), pre: sched, svc: t.svc || 0, vat: t.vat || 0, svcPct: SVC, vatPct: VATP, vatAdded: VATADD, rk: rkey(),")
rep2("    const total = items.reduce((a, l) => a + l.unit * l.qty, 0);\n", "    const sub0 = items.reduce((a, l) => a + l.unit * l.qty, 0), ch = charges(sub0), total = ch.total;\n")
rep2("subtotal: total, discount: 0, fee: 0, total, pay:", "subtotal: sub0, discount: 0, fee: 0, total, svc: ch.svc, vat: ch.vat, svcPct: SVC, vatPct: VATP, vatAdded: VATADD, rk: rkey(), pay:")
rep2('  <div class="line tot"><span>Total</span><span>${baht(t)}</span></div>\n', '  ${(() => { const c = charges(t); return chargeLinesHTML(c.svc, c.vat, \'line\') + `<div class="line tot"><span>Total</span><span>${baht(c.total)}</span></div>`; })()}\n')
# receipts: online, the same page for the customer and the shop
rep2("function receiptModal(o) {\n", r"""function receiptFrame(hash, title) {
  const url = new URL('receipt.html' + hash, location.href).href;
  $('#modal').innerHTML = `<div class="modal" data-a="closemodal"><div class="mbox rcbox" data-stop="1"><button class="close" data-a="closemodal" aria-label="Close">✕</button><h3 style="margin:0 0 6px">${esc(title)}</h3><iframe id="rcf" title="${esc(title)}" src="receipt.html?embed=1${hash}"></iframe>
    <div class="rcacts"><button class="btn" data-a="rcprint">Print</button><button class="btn ghost" data-a="rcshare" data-v="${esc(url)}">Share link</button><a class="btn ghost" href="${esc(url)}" target="_blank" rel="noopener">Open</a></div><p class="small" id="rcmsg" style="text-align:center"></p></div></div>`;
}
const billHash = (st, n, sess) => '#bill=' + st + '.' + n + '.' + sess;
function billModal(st, n, sess) { if (sess) receiptFrame(billHash(st, n, sess), TL(n) + ' · bill'); }
function receiptModal(o) {
  if (REAL) return receiptFrame('#o=' + o.id + '~' + (o.rk || ''), (o.unpaid ? 'Bill · ' : 'Receipt · ') + o.no);
""")
rep2("  callstaff: () => { C.sheet = { type: 'callstaff' }; renderC(); },", r"""  callstaff: () => { C.sheet = { type: 'callstaff' }; renderC(); },
  rcprint: () => { const f = $('#rcf'); try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { window.open(f.src.replace('embed=1', 'print=1'), '_blank'); } },
  rcshare: async (v) => { const m = $('#rcmsg'); try { if (navigator.share) { await navigator.share({ title: 'Receipt', url: v }); return; } } catch (e) { /* closed */ } try { await navigator.clipboard.writeText(v); if (m) m.textContent = 'Link copied. Send it in LINE or any chat.'; } catch (e) { if (m) m.textContent = v; } },
  tbill: (v) => { const t = (ST.tables || []).find((x) => x.table === +v); if (t) billModal(ST.store, t.table, t.session); },
  mybill: () => { if (C.table && C.tableSess) billModal(C.store, C.table, C.tableSess); },
  salesview: (v) => { ST.sales.view = v; render(true); },
  salesnav: (v) => { const s = ST.sales; s.at = salesShift(s.view, s.at, +v); render(true); },
  salesday: (v) => { ST.sales.view = 'day'; ST.sales.at = +v; render(true); },
  salescsv: () => { salesCSV(); },""")
rep2('<button class="sbtn" data-a="label" data-v="${esc(o.id)}">Labels</button>', '${TABLES ? \'\' : `<button class="sbtn" data-a="label" data-v="${esc(o.id)}">Labels</button>`}${REAL ? `<button class="sbtn" data-a="receipt" data-v="${esc(o.id)}">${o.unpaid ? \'Bill\' : \'Receipt\'}</button>` : \'\'}')
rep2('${done.map((o) => `<div class="tg" style="cursor:default">', '${done.map((o) => `<div class="tg" style="cursor:pointer" data-a="receipt" data-v="${esc(o.id)}" title="Receipt">')
rep2("""<button class="sbtn" data-a="tpos" data-v="${t.table}">Add order</button>""", """<button class="sbtn" data-a="tpos" data-v="${t.table}">Add order</button>${os.length ? `<button class="sbtn" data-a="tbill" data-v="${t.table}">${due ? 'Bill' : 'Receipt'}</button>` : ''}""")
rep2("""<button class="btn ghost block" data-a="go" data-v="menu" style="margin-top:8px">Order more</button>`}""", """<button class="btn ghost block" data-a="mybill" style="margin-top:8px">${due ? 'See the bill' : 'Receipt for the table'}</button><button class="btn ghost block" data-a="go" data-v="menu" style="margin-top:8px">Order more</button>`}""")
rep2("${due && due !== tot ? `<div style=\"display:flex;justify-content:space-between\" class=\"small\"><span>Still to pay</span>", "${(() => { const sv = os.reduce((a, o) => a + (o.svc || 0), 0), va = os.reduce((a, o) => a + (o.vatAdded ? o.vat || 0 : 0), 0); return (sv ? `<div style=\"display:flex;justify-content:space-between\" class=\"small\"><span>Incl. service charge</span><span>${baht(sv)}</span></div>` : '') + (va ? `<div style=\"display:flex;justify-content:space-between\" class=\"small\"><span>Incl. VAT ${VATP}%</span><span>${baht(va)}</span></div>` : ''); })()}${due && due !== tot ? `<div style=\"display:flex;justify-content:space-between\" class=\"small\"><span>Still to pay</span>")
# the sales dashboard: today, a calendar month, a week, a day; top items, payments, table or takeaway
rep2("const inner = { tables: tablesHTML,", "const inner = { sales: salesHTML, tables: tablesHTML,")
rep2("${tab('crm', REAL ? 'Members' : 'Members & CRM')}", "${tab('sales', 'Sales')}${tab('crm', REAL ? 'Members' : 'Members & CRM')}")
rep2("async function closeTable(n) {", r"""const BKK = 7 * 3600e3, DAY = 864e5;
const dayStart = (t) => Math.floor((t + BKK) / DAY) * DAY - BKK;
const bkd = (t) => new Date(t + BKK);
function salesRange(v) {
  const d = dayStart(v.at);
  if (v.view === 'day') return { from: d, to: d + DAY };
  if (v.view === 'week') { const mon = d - ((bkd(d).getUTCDay() + 6) % 7) * DAY; return { from: mon, to: mon + 7 * DAY }; }
  const x = bkd(d); return { from: Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), 1) - BKK, to: Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 1) - BKK };
}
function salesShift(view, at, n) {
  if (view === 'day') return at + n * DAY;
  if (view === 'week') return at + n * 7 * DAY;
  const x = bkd(at); return Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + n, 15) - BKK;
}
async function loadSales(rng, key) {
  const s = ST.sales;
  if (!REAL) { s.data = Object.values(S.orders).filter((o) => o.store === ST.store && o.createdAt >= rng.from && o.createdAt < rng.to); return; }
  const r = await PosCraftDB.call('sales?store=' + encodeURIComponent(ST.store) + '&from=' + rng.from + '&to=' + rng.to).catch(() => null);
  if (s.key !== key) return;
  s.data = r && r.ok ? r.json : []; s.err = r && r.ok ? '' : ((r && r.json && r.json.error) || 'Could not load sales. Check the internet.');
  s.at0 = Date.now(); render(true);
}
const PAYN = { cash: 'Cash', promptpay: 'PromptPay', counter: 'At the counter', card: 'Card', linepay: 'LINE Pay', wallet: 'Shop Wallet' };
function salesSum(os) {
  const ok = os.filter((o) => o.status !== 'cancelled'), paid = ok.filter((o) => !o.unpaid);
  const sum = (a, f) => a.reduce((x, o) => x + (+f(o) || 0), 0);
  return { n: ok.length, sales: sum(paid, (o) => o.total), due: sum(ok.filter((o) => o.unpaid), (o) => o.total), svc: sum(paid, (o) => o.svc), vat: sum(paid, (o) => o.vat != null ? o.vat : o.total * 7 / 107), cancelled: os.length - ok.length, ok, paid };
}
function salesHTML() {
  ST.sales = ST.sales || { view: 'month', at: Date.now() };
  const v = ST.sales, rng = salesRange(v), key = ST.store + '|' + rng.from + '|' + rng.to;
  if (v.key !== key || (REAL && v.data && Date.now() - (v.at0 || 0) > 60000)) { v.key = key; if (!v.data || v.keyData !== key) v.data = null; v.keyData = key; loadSales(rng, key); if (!REAL) v.at0 = Date.now(); }
  const os = v.data || [], T = salesSum(os);
  const dfmt = (t, o) => bkd(t).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
  const title = v.view === 'day' ? dfmt(rng.from, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : v.view === 'week' ? dfmt(rng.from, { day: 'numeric', month: 'short' }) + ' – ' + dfmt(rng.to - DAY, { day: 'numeric', month: 'short', year: 'numeric' }) : dfmt(rng.from, { month: 'long', year: 'numeric' });
  const byDay = new Map(); T.paid.forEach((o) => { const k = dayStart(o.createdAt); byDay.set(k, (byDay.get(k) || 0) + o.total); });
  const nDay = new Map(); T.ok.forEach((o) => { const k = dayStart(o.createdAt); nDay.set(k, (nDay.get(k) || 0) + 1); });
  const mxD = Math.max(1, ...byDay.values());
  const today = dayStart(Date.now());
  let chart = '';
  if (v.view === 'month') {
    const lead = (bkd(rng.from).getUTCDay() + 6) % 7, days = Math.round((rng.to - rng.from) / DAY);
    chart = `<div class="cal">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<b>${d}</b>`).join('')}${'<i></i>'.repeat(lead)}${Array.from({ length: days }, (_, i) => { const d = rng.from + i * DAY, s = byDay.get(d) || 0, n = nDay.get(d) || 0;
      return `<button class="cday ${d === today ? 'now' : ''} ${d > today ? 'fut' : ''}" data-a="salesday" data-v="${d}" style="--h:${s ? (0.15 + 0.85 * s / mxD).toFixed(2) : 0}"><span>${i + 1}</span>${n ? `<b>${baht(s)}</b><small>${n} order${n > 1 ? 's' : ''}</small>` : ''}</button>`; }).join('')}</div>`;
  } else if (v.view === 'week') {
    chart = `<div class="wk">${Array.from({ length: 7 }, (_, i) => { const d = rng.from + i * DAY, s = byDay.get(d) || 0; return `<button data-a="salesday" data-v="${d}" class="${d === today ? 'now' : ''}"><i style="height:${Math.round(s / mxD * 100)}%"></i><b>${s ? baht(s) : '–'}</b><span>${dfmt(d, { weekday: 'short', day: 'numeric' })}</span></button>`; }).join('')}</div>`;
  } else {
    const hr = Array(24).fill(0); T.paid.forEach((o) => { hr[bkd(o.createdAt).getUTCHours()] += o.total; });
    const lo = Math.min(10, ...hr.map((x, i) => (x ? i : 99))), hi = Math.max(21, ...hr.map((x, i) => (x ? i : -1))), mh = Math.max(1, ...hr);
    chart = `<div class="wk hrs">${hr.slice(lo, hi + 1).map((s, i) => `<div><i style="height:${Math.round(s / mh * 100)}%"></i><b>${s ? baht(s) : ''}</b><span>${String(lo + i).padStart(2, '0')}</span></div>`).join('')}</div>`;
  }
  const items = new Map(); T.ok.forEach((o) => (o.items || []).forEach((l) => { const x = items.get(l.name) || { q: 0, s: 0 }; x.q += l.qty; x.s += l.unit * l.qty; items.set(l.name, x); }));
  const top = [...items.entries()].sort((a, b) => b[1].s - a[1].s).slice(0, 6), mxI = Math.max(1, ...top.map((x) => x[1].s));
  const pays = new Map(); T.paid.forEach((o) => { const k = PAYN[o.pay] || o.pay || 'Other'; pays.set(k, (pays.get(k) || 0) + o.total); });
  const split = TABLES ? [['At tables', T.paid.filter((o) => o.table).reduce((a, o) => a + o.total, 0)], ['Takeaway', T.paid.filter((o) => !o.table).reduce((a, o) => a + o.total, 0)]]
    : [['LINE', T.paid.filter((o) => o.channel === 'line').reduce((a, o) => a + o.total, 0)], ['Web', T.paid.filter((o) => o.channel === 'web').reduce((a, o) => a + o.total, 0)], ['Counter', T.paid.filter((o) => o.channel === 'pos').reduce((a, o) => a + o.total, 0)]];
  const bars = (rows, mx) => rows.length ? rows.map(([k, s, sub]) => `<div class="sbar"><span>${esc(k)}${sub ? ` <small>${esc(sub)}</small>` : ''}</span><i style="width:${Math.round(s / Math.max(1, mx) * 100)}%"></i><b>${baht(s)}</b></div>`).join('') : '<p class="smut">Nothing yet.</p>';
  const list = v.view === 'day' ? `<div class="panel"><h4>Orders (${os.length})</h4>${os.length ? os.slice().sort((a, b) => b.createdAt - a.createdAt).map((o) => `<div class="tg" style="cursor:pointer" data-a="receipt" data-v="${esc(o.id)}"><span><b>${esc(o.no)}</b> <span class="smut">${hm(o.createdAt)} · ${o.table ? esc(TL(o.table)) : TABLES ? 'Takeaway' : (o.channel === 'pos' ? 'Counter' : 'Pickup')} · ${esc((o.items || []).map((l) => l.qty + '× ' + l.name).join(', '))}</span></span><span class="smut">${o.status === 'cancelled' ? 'Cancelled' : (o.unpaid ? '<b class="due">to pay</b> · ' : '') + baht(o.total)} ›</span></div>`).join('') : '<p class="smut">No orders on this day.</p>'}</div>` : '';
  const vb = (id, t) => `<button class="${v.view === id ? 'on' : ''}" data-a="salesview" data-v="${id}">${t}</button>`;
  return `<div class="sales">
    <div class="shd"><div class="seg">${vb('day', 'Day')}${vb('week', 'Week')}${vb('month', 'Month')}</div>
      <div class="snav"><button class="sbtn" data-a="salesnav" data-v="-1" aria-label="Earlier">‹</button><b>${esc(title)}</b><button class="sbtn" data-a="salesnav" data-v="1" aria-label="Later">›</button></div>
      <button class="sbtn" data-a="salesday" data-v="${today}">Today</button><button class="sbtn" data-a="salescsv">Download CSV</button></div>
    ${v.err ? `<div class="snote">${esc(v.err)}</div>` : ''}${!v.data ? '<div class="empty">Loading sales…</div>' : ''}
    <div class="kpi skpi"><div><b>${baht(T.sales)}</b><span>sales (paid)</span></div><div><b>${T.n}</b><span>orders</span></div><div><b>${T.paid.length ? baht(T.sales / T.paid.length) : '–'}</b><span>average order</span></div><div><b class="${T.due ? 'due' : ''}">${baht(T.due)}</b><span>still to pay</span></div></div>
    <div class="smut" style="margin:6px 0 10px">${SVC ? `Service charge ${baht(T.svc)} · ` : ''}VAT ${VATP}%${VATADD ? ' added' : ' included'} ${baht(T.vat)}${T.cancelled ? ` · ${T.cancelled} cancelled` : ''}</div>
    <div class="panel">${chart}</div>
    <div class="sgrid"><div class="panel"><h4>Top items</h4>${bars(top.map(([k, x]) => [k, x.s, x.q + ' sold']), mxI)}</div>
      <div class="panel"><h4>${TABLES ? 'Tables and takeaway' : 'Where orders came from'}</h4>${bars(split.filter((x) => x[1]), Math.max(...split.map((x) => x[1])))}<h4 style="margin-top:14px">How customers paid</h4>${bars([...pays.entries()], Math.max(0, ...pays.values()))}</div></div>
    ${list}</div>`;
}
function salesCSV() {
  const os = (ST.sales && ST.sales.data) || [];
  const q = (x) => '"' + String(x ?? '').replace(/"/g, '""') + '"';
  const rows = [['Date', 'Time', 'Order', TABLES ? 'Table' : 'Channel', 'Items', 'Subtotal', 'Service charge', 'VAT', 'Total', 'Paid', 'Paid with', 'Status']].concat(os.slice().sort((a, b) => a.createdAt - b.createdAt).map((o) => [
    bkd(o.createdAt).toISOString().slice(0, 10), hm(o.createdAt), o.no, TABLES ? (o.table ? TL(o.table) : 'Takeaway') : o.channel, (o.items || []).map((l) => l.qty + 'x ' + l.name).join('; '),
    o.subtotal ?? '', o.svc || 0, o.vat != null ? o.vat : '', o.total, o.unpaid ? 'no' : 'yes', PAYN[o.pay] || o.pay || '', o.status]));
  const blob = new Blob(['\ufeff' + rows.map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'sales-' + ST.store + '-' + bkd(salesRange(ST.sales).from).toISOString().slice(0, 10) + '-' + ST.sales.view + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function closeTable(n) {""")
rep2(".kiosk .stage{padding:0}", ".kiosk .stage{padding:0} .rcbox{max-width:440px;width:calc(100% - 24px)} .rcbox iframe{width:100%;height:min(66vh,600px);border:0;border-radius:12px;background:#fff} .rcacts{display:flex;gap:8px;margin-top:8px} .rcacts .btn{flex:1;text-align:center;text-decoration:none;font-size:14px;padding:11px 6px;white-space:nowrap} .sales .shd{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px} .sales .seg{display:flex;background:rgba(255,255,255,.06);border-radius:10px;padding:3px} .sales .seg button{padding:7px 14px;border-radius:8px;color:var(--s-mut);font-weight:600} .sales .seg button.on{background:var(--s-ink,#fff);color:#111} .sales .snav{display:flex;align-items:center;gap:8px;flex:1;min-width:220px} .sales .snav b{flex:1;text-align:center;font-size:16px} .skpi{grid-template-columns:repeat(4,1fr)} @media(max-width:640px){.skpi{grid-template-columns:repeat(2,1fr)}} .skpi .due,.sales .due{color:#e0a63a} .cal{display:grid;grid-template-columns:repeat(7,1fr);gap:6px} .cal>b{font-size:11px;color:var(--s-mut);text-align:center} .cday{min-height:64px;border-radius:10px;border:1px solid var(--s-line);padding:6px;text-align:left;display:flex;flex-direction:column;gap:2px;background:rgba(46,140,92,calc(var(--h) * .7));color:#fff} .cday span{font-size:12px;color:rgba(255,255,255,.8)} .cday b{font-size:13px} .cday small{font-size:10.5px;color:rgba(255,255,255,.8)} .cday.now{outline:2px solid #4caf7a} .cday.fut{opacity:.45} .wk{display:flex;gap:6px;align-items:flex-end;height:200px} .wk>*{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px;height:100%;color:inherit;background:none;min-width:0} .wk i{display:block;width:100%;background:#4caf7a;border-radius:6px 6px 0 0;min-height:2px} .wk b{font-size:11px;white-space:nowrap} .wk span{font-size:11px;color:var(--s-mut);white-space:nowrap} .wk button.now span{color:#4caf7a;font-weight:700} .wk.hrs b{font-size:9.5px} .sgrid{display:grid;grid-template-columns:1fr 1fr;gap:12px} @media(max-width:760px){.sgrid{grid-template-columns:1fr}} .sbar{display:grid;grid-template-columns:minmax(0,1.2fr) 1fr 76px;gap:8px;align-items:center;font-size:13px;margin:6px 0} .sbar span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap} .sbar small{color:var(--s-mut)} .sbar b{text-align:right} .sbar i{display:block;height:10px;border-radius:6px;background:#4caf7a;min-width:2px}")
# 0.6.0: the customer's order view says To pay or Paid, shows service charge and VAT, and offers Cancel (not refund) when unpaid
rep2("<div class=\"line tot\"><span>Paid · ${esc({ ", "${o.svc ? `<div class=\"line\"><span>Service charge ${o.svcPct || SVC}%</span><span>${baht(o.svc)}</span></div>` : ''}${o.vatAdded && o.vat ? `<div class=\"line\"><span>VAT ${o.vatPct || VATP}%</span><span>${baht(o.vat)}</span></div>` : ''}<div class=\"line tot\"><span>${o.unpaid ? 'To pay' : 'Paid'} · ${esc({ counter: o.table ? 'when you finish' : 'at the counter', ")
rep2("data-a=\"custcancel\" data-v=\"${esc(o.id)}\">Cancel and refund</button>", "data-a=\"custcancel\" data-v=\"${esc(o.id)}\">${o.unpaid ? 'Cancel order' : 'Cancel and refund'}</button>")
# 0.6.0 live test fixes: receipt title, last closed table's receipt, no Close on free tables, aligned bars
rep2("function billModal(st, n, sess) { if (sess) receiptFrame(billHash(st, n, sess), TL(n) + ' · bill'); }", "function billModal(st, n, sess) { if (!sess) return; const os = tableBill(st, n, sess).filter((o) => o.status !== 'cancelled'); receiptFrame(billHash(st, n, sess), TL(n) + (os.length && !os.some((o) => o.unpaid) ? ' · receipt' : ' · bill')); }")
rep2("  if (r && r.ok) { ST.tablesGen = (ST.tablesGen || 0) + 1; ST.tables = ST.tables.map((x) => x.table === n ? r.json : x); ST.tablesAt = Date.now(); }", "  ST.lastClosed = { table: n, session: t.session };\n  if (r && r.ok) { ST.tablesGen = (ST.tablesGen || 0) + 1; ST.tables = ST.tables.map((x) => x.table === n ? r.json : x); ST.tablesAt = Date.now(); }")
rep2("<button class=\"sbtn ${ST.closeArm === t.table ? 'warnb' : ''}\" data-a=\"closetable\"", "${os.length || t.call || TCODE ? '' : '<!--'}<button class=\"sbtn ${ST.closeArm === t.table ? 'warnb' : ''}\" data-a=\"closetable\"")
rep2("'Tap again to close') : 'Close table'}</button></div></div>`; };", "'Tap again to close') : 'Close table'}</button>${os.length || t.call || TCODE ? '' : '-->'}</div></div>`; };")
rep2("  return `<p class=\"smut\" style=\"margin-top:0\">Your floor. Tap <b>Orders</b>", "  const lc = ST.lastClosed;\n  return `${lc ? `<div class=\"panel\" style=\"display:flex;align-items:center;gap:10px;padding:10px 12px;margin-bottom:10px\"><span style=\"flex:1\"><b>${esc(TL(lc.table))} closed and paid.</b> <span class=\"smut\">The receipt stays online for the guests.</span></span><button class=\"sbtn\" data-a=\"lcbill\">Receipt</button><button class=\"sbtn\" data-a=\"lcx\">OK</button></div>` : ''}<p class=\"smut\" style=\"margin-top:0\">Your floor. Tap <b>Orders</b>")
rep2("  tbill: (v) => {", "  lcbill: () => { const lc = ST.lastClosed; if (lc) billModal(ST.store, lc.table, lc.session); },\n  lcx: () => { ST.lastClosed = null; render(true); },\n  tbill: (v) => {")
# 0.6.1 full click-by-click test fixes
# pickup QR: the old one was only a picture. Live shops show the number and code (no fake QR); the store card no longer says to scan it
rep2("<div class=\"card pcode\"><div class=\"qrmini\">${qrSVG(o.id + 'p', 'Pickup code')}</div>", "<div class=\"card pcode\">${REAL ? '' : `<div class=\"qrmini\">${qrSVG(o.id + 'p', 'Pickup code')}</div>`}")
rep2("Show the number or scan this code at the counter. Someone else can collect it with the code.", "${REAL ? 'Show this number and code at the counter. Someone else can collect it with the code.' : 'Show the number or scan this code at the counter. Someone else can collect it with the code.'}")
rep2("Check pickup code ${esc(o.pickupCode)} or scan the customer's QR", "Check pickup code ${esc(o.pickupCode)}${REAL ? '' : ' or scan the customer\\'s QR'}")
# cup labels: a Print button
rep2("<p style=\"font-size:12.5px;color:#666\">On a real counter these print automatically on a 50×30 mm label printer when the order is paid.</p></div></div>`;", "${n ? `<button class=\"btn block\" data-a=\"lblprint\" data-v=\"${esc(o.id)}\" style=\"margin-top:6px\">Print labels</button>` : ''}<p style=\"font-size:12.5px;color:#666\">Prints one 50×30 mm label for each cup. Pick your label printer and the 50×30 mm paper size in the print window.</p></div></div>`;")
rep2("function receiptFrame(hash, title) {", """function printLabels(o) {
  const L = o.items.flatMap((l) => Array.from({ length: l.qty }, () => l)).filter((l) => !isSnack(l)), n = L.length; if (!n) return;
  const w = window.open('', '_blank', 'width=420,height=600'); if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Labels ${esc(o.no)}</title><style>@page{size:50mm 30mm;margin:0}body{margin:0;font-family:system-ui,sans-serif}.l{width:50mm;height:30mm;box-sizing:border-box;padding:2mm 3mm;page-break-after:always;overflow:hidden}.t{display:flex;justify-content:space-between;font-weight:800;font-size:13pt}.n{font-weight:700;font-size:9.5pt;margin-top:1mm}.o{font-size:8pt}.f{font-size:7pt;color:#444;margin-top:1mm}</style></head><body>${L.map((l, i) => `<div class="l"><div class="t"><span>${esc(o.no)}</span><span>${i + 1}/${n}</span></div><div class="n">${esc(l.name)}</div><div class="o">${esc(optText(l))}</div><div class="f">${o.slot && o.slot !== 'asap' ? hm(o.slot) : 'ASAP'} · ${esc({ line: 'LINE', web: 'WEB', pos: 'COUNTER' }[o.channel] || '')}${o.straw === false ? ' · NO STRAW' : ''}</div></div>`).join('')}</body></html>`);
  w.document.close(); setTimeout(() => { w.focus(); w.print(); }, 300);
}
function ppCounterHTML() {
  const p = ST.ppDue; if (!p) return '';
  return `<div class="modal" data-a="ppcancel"><div class="mbox" data-stop="1" style="max-width:360px;text-align:center"><button class="close" data-a="ppcancel" aria-label="Close">✕</button><h3 style="margin:0 0 4px">PromptPay ${baht(p.total)}</h3><p class="smut" style="margin:0 0 10px">The customer scans this with any Thai bank app. Tap Paid once you have checked their slip.</p><div style="width:230px;margin:0 auto;background:#fff;border-radius:10px;padding:6px">${realQR(promptPayPayload(PPID, p.total))}</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px"><button class="sbtn" data-a="ppcancel">Cancel</button><button class="sbtn go" data-a="ppok">Paid · slip checked</button></div></div></div>`;
}
function receiptFrame(hash, title) {""")
rep2("  adv: (v) => {", """  lblprint: (v) => { const o = S.orders[v]; if (o) printLabels(o); },
  ppcancel: () => { ST.ppDue = null; render(true); },
  ppok: () => { ST.ppDue = null; ST.ppOk = true; STORE_ACTIONS.spay('promptpay'); ST.ppOk = false; },
  adv: (v) => {""")
rep2("    if (v === 'wallet' && (!joined || m.wallet < total)) return;\n", "    if (v === 'wallet' && (!joined || m.wallet < total)) return;\n    if (v === 'promptpay' && REAL && PPID && !ST.ppOk) { ST.ppDue = { total }; render(true); return; }\n")
rep2("'menu' ? menuEditHTML() : '')", "'menu' ? menuEditHTML() : '') + (ST.tab === 'pos' ? ppCounterHTML() : '')")
# an unpaid order handed over takes the payment in the same tap
rep2("const dis = nx === 'delivering' && !o.rider;", "const dis = nx === 'delivering' && !o.rider;\n  const lab2 = nx === 'done' && o.unpaid && !o.table ? 'Paid ' + baht(o.total) + ' · picked up' : label;")
rep2("data-a=\"adv\" data-v=\"${esc(o.id)}\" ${dis ? 'disabled' : ''}>${label}</button>", "data-a=\"adv\" data-v=\"${esc(o.id)}\" ${dis ? 'disabled' : ''}>${lab2}</button>")
rep2("  adv: (v) => { const o = S.orders[v]; if (o && nextOf(o) && tapOnce('adv' + v)) { advance(o); render(true); } },", "  adv: (v) => { let o = S.orders[v]; if (o && nextOf(o) && tapOnce('adv' + v)) { if (nextOf(o) === 'done' && o.unpaid && !o.table) o = { ...o, unpaid: false, paidAt: Date.now() }; advance(o); render(true); } },")
# Finished today: an order that is still unpaid gets a Mark paid button
rep2("${o.unpaid ? '<b class=\"due\">to pay</b> · ' : ''}${o.status === 'cancelled' ? 'Cancelled'", "${o.unpaid && o.status !== 'cancelled' ? `<button class=\"sbtn gold\" data-a=\"markpaid\" data-v=\"${esc(o.id)}\" style=\"padding:4px 10px;margin-right:6px\" data-stop=\"1\">Mark paid</button>` : ''}${o.status === 'cancelled' ? 'Cancelled'")
# the customer's order view shows VAT that is included in the prices
rep2("<div class=\"small\">Order ${esc(o.id.slice(-8).toUpperCase())}", "${o.vat && !o.vatAdded ? `<div class=\"small\" style=\"display:flex;justify-content:space-between\"><span>VAT ${o.vatPct || VATP}% included</span><span>฿${(+o.vat).toFixed(2)}</span></div>` : ''}<div class=\"small\">Order ${esc(o.id.slice(-8).toUpperCase())}")
# restaurant menu editor: dish wording and a drawn plate for new dishes
rep2("${snack ? '<p class=\"smut\">Bakery items have no drink options.</p>'", "${snack ? (TABLES ? '<p class=\"smut\">Dishes have no drink options. Add choices like spice level in the description.</p>' : '<p class=\"smut\">Bakery items have no drink options.</p>')")
rep2("${e.img ? 'Photo set' : 'No photo: a drawn cup is used'}", "${e.img ? 'Photo set' : TABLES ? 'No photo: a drawn plate is used' : 'No photo: a drawn cup is used'}")
rep2("    if (!m.milk) m.oat = false;\n", "    if (!m.milk) m.oat = false;\n    if (TABLES) { m.glass = m.cat === 'drink'; m.dish = !m.glass; if (!e.img && (!e.c || e.c === '#e8d5b0')) { m.c = m.glass ? '#e5823a' : '#d98b3a'; m.t = m.glass ? '#f7d9bf' : '#f6e3c8'; } }\n")
# table cards: the status no longer runs into the table name
rep2(".tcard .h{display:flex;justify-content:space-between;align-items:baseline}", ".tcard .h{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap}.tcard .tst{text-align:right}")
# picking a category clears the search
rep2("  cat: (v) => {\n    C.cat = v;", "  cat: (v) => {\n    if (C.q) { C.q = ''; const qi = document.querySelector('[data-f=\"q\"]'); if (qi) qi.value = ''; const it = $('#items'); if (it) it.innerHTML = menuListHTML(); }\n    C.cat = v;")
# counter POS: Scan member QR is a demo; live shops find members by LINE login
rep2("<button class=\"sbtn\" data-a=\"scanmember\"", "${REAL ? '<!--' : ''}<button class=\"sbtn\" data-a=\"scanmember\"")
rep2(">Scan member QR</button>`}", ">Scan member QR</button>${REAL ? '-->' : ''}`}")
# sales: VAT line no longer assumes today's setting for every order
rep2("VAT ${VATP}%${VATADD ? ' added' : ' included'} ${baht(T.vat)}", "VAT ${baht(T.vat)}")
rep2("el.dataset.a === 'cancelpay' || el.dataset.a === 'me-cancel';", "el.dataset.a === 'cancelpay' || el.dataset.a === 'me-cancel' || el.dataset.a === 'ppcancel';")
# menu items added or edited as a cafe stay out of the restaurant menu, and the other way round
rep2("  for (const m of Object.values(over)) if (m && m.id && !BASE_MENU.some((b) => b.id === m.id)) merged.push(m);", "  const kindOf = (m) => m.kind || (m.dish || m.glass || R_CATS.some((c) => c.id === m.cat) ? 'restaurant' : 'cafe');\n  for (const m of Object.values(over)) if (m && m.id && /^x-/.test(m.id) && kindOf(m) === (TABLES ? 'restaurant' : 'cafe') && !BASE_MENU.some((b) => b.id === m.id)) merged.push(m);")
rep2("    if (TABLES) { m.glass = m.cat === 'drink';", "    m.kind = TABLES ? 'restaurant' : 'cafe';\n    if (TABLES) { m.glass = m.cat === 'drink';")
rep2("  if (m.dish) return plateSVG(m);", "  if (m.dish) return plateSVG(m);\n  if (TABLES && !m.glass && m.cat !== 'drink') return plateSVG({ ...m, c: m.c && m.c !== '#e8d5b0' ? m.c : '#d98b3a', t: m.t && m.t !== '#fffaf0' ? m.t : '#f6e3c8' });")
# ---------- 0.6.2: a closed table clears from the guest's phone; Order history on Me ----------
rep2("if (o.unpaid || o.status !== 'done') putOrder({ ...o,", "if (o.unpaid || o.status !== 'done' || !o.tableClosed) putOrder({ ...o, tableClosed: o.tableClosed || Date.now(),")
rep2("const myTableOrders = () =>", r"""/* staff closed the table: the bill's orders come back marked closed. The guest's table screen clears, a thank-you card
   points to the receipt, and the orders stay on Me under Order history. */
function tableEndCheck() {
  if (!TABLES || !C.table || !C.tableSess) return;
  const os = tableBill(C.store, C.table, C.tableSess);
  if (!os.length || !os.some((o) => o.tableClosed)) return;
  C.lastBill = { store: C.store, table: C.table, sess: C.tableSess, n: os.length, total: os.reduce((a, o) => a + o.total, 0), at: Date.now() };
  lsSet('pc-lastbill', C.lastBill);
  C.tableSess = null; C.tableSaved = null; lsSet('pc-table', null);
  if (['order', 'orders', 'table'].includes(C.screen)) C.screen = 'table';
  const t = C.table; setTimeout(() => { pushNote(TL(t) + ': thank you', 'The table is closed and paid. Your receipt and orders are on Me, under Order history.'); if (!TCODE) tableJoin(); }, 0);
}
const lastBillOf = () => { const b = C.lastBill || (C.lastBill = lsGet('pc-lastbill', null)); return b && b.store === C.store && b.table === C.table && Date.now() - b.at < 3 * 3600e3 ? b : null; };
function lastBillCardHTML() {
  const b = lastBillOf(); if (!b) return '';
  return `<div class="card"><b>Thank you! Your visit is closed and paid</b><div class="small">${esc(TL(b.table))} · ${b.n} order${b.n > 1 ? 's' : ''} · ${baht(b.total)} · ${hm(b.at)}. The receipt and all your orders stay on Me, under Order history.</div><div class="actsrow" style="margin-top:8px"><button class="btn ghost" data-a="lastbill">Receipt</button><button class="btn ghost" data-a="go" data-v="me">Order history</button></div></div>`;
}
/* the customer's own finished orders: pickups, cancelled orders and closed table bills (one row per bill) */
function orderHistHTML() {
  const openBill = (o) => TABLES && C.tableSess && o.table === C.table && o.store === C.store && o.tableSess === C.tableSess && !o.tableClosed;
  const mine = Object.values(S.orders).filter((o) => o.customer === ME && !isLive(o) && !openBill(o)).sort((a, b) => b.createdAt - a.createdAt);
  const rows = [], seen = {};
  for (const o of mine) {
    if (o.table && o.tableSess && o.status !== 'cancelled') {
      const k = o.store + '|' + o.table + '|' + o.tableSess; if (seen[k]) continue; seen[k] = 1;
      const all = Object.values(S.orders).filter((x) => x.store === o.store && x.table === o.table && x.tableSess === o.tableSess && x.status !== 'cancelled');
      const due = all.some((x) => x.unpaid);
      rows.push(`<div class="line" style="align-items:center;gap:8px"><button class="linkbtn" style="flex:1;text-align:left;color:inherit" data-a="histbill" data-v="${esc(k)}"><b style="font-size:14px">${esc(TL(o.table))} · ${all.length} order${all.length > 1 ? 's' : ''}</b><div class="small">${dayLabel(o.createdAt)} ${hm(o.createdAt)} · ${baht(all.reduce((a, x) => a + x.total, 0))} · ${due ? 'not paid' : 'paid'}</div></button><button class="linkbtn" data-a="histbill" data-v="${esc(k)}">Receipt</button></div>`);
    } else {
      rows.push(`<div class="line" style="align-items:center;gap:8px"><button class="linkbtn" style="flex:1;text-align:left;color:inherit" data-a="open" data-v="${esc(o.id)}"><b style="font-size:14px">${esc(o.no)} · ${esc(o.items.map((l) => l.name).join(', '))}</b><div class="small">${dayLabel(o.createdAt)} ${hm(o.createdAt)} · ${baht(o.total)} · ${o.status === 'cancelled' ? 'cancelled' : o.unpaid ? 'not paid' : o.table ? 'paid' : 'picked up'}</div></button>${o.status === 'cancelled' ? '' : `<button class="linkbtn" data-a="receipt" data-v="${esc(o.id)}">Receipt</button>`}</div>`);
    }
  }
  const n = C.histAll ? rows.length : 6;
  return `<div class="card list"><h4 style="margin:0 0 4px">Order history</h4>${rows.length ? rows.slice(0, n).join('') + (rows.length > n ? `<button class="line" data-a="histall" style="width:100%"><span>Show all ${rows.length}</span><span>›</span></button>` : '') : `<p class="small" style="margin:4px 0">Your finished orders show here, with their receipts.</p>`}</div>`;
}
const myTableOrders = () =>""")
rep2("const sc = C.screen, wy = winY();", "tableEndCheck(); const sc = C.screen, wy = winY();")
rep2("""  <div class="ck mytab">""", """  <div class="ck mytab">${os.length ? '' : lastBillCardHTML()}""")
rep2("""${!C.tableSess ? `<div class="warn">Type your table code to see this table's bill.</div><button class="btn block" data-a="sheet" data-v="tablecode">Type the table code</button>` : !os.length ?""",
     """${!C.tableSess ? (TCODE ? `<div class="warn">${lastBillOf() ? 'To order again, type the new table code from your server.' : "Type your table code to see this table's bill."}</div><button class="btn block" data-a="sheet" data-v="tablecode">Type the table code</button>` : `<button class="btn block" data-a="go" data-v="menu">${lastBillOf() ? 'Order again' : 'See the menu'}</button>`) : !os.length ?""")
rep2("""<button class="btn" data-a="sheet" data-v="login">Log in</button></div></div>`;""", """<button class="btn" data-a="sheet" data-v="login">Log in</button></div>${orderHistHTML()}</div>`;""")
rep2("""${LIVEPAY ? '' : `<button class="card wallet\"""", """${orderHistHTML()}${LIVEPAY ? '' : `<button class="card wallet\"""")
rep2("mybill: () => { if (C.table && C.tableSess) billModal(C.store, C.table, C.tableSess); },", """mybill: () => { if (C.table && C.tableSess) billModal(C.store, C.table, C.tableSess); },
  lastbill: () => { const b = lastBillOf(); if (b) billModal(b.store, b.table, b.sess); },
  histbill: (v) => { const [st, n, sess] = String(v).split('|'); billModal(st, +n, sess); },
  histall: () => { C.histAll = true; renderC(); },""")

# ---------- 0.6.2: store and table links that work through LIFF (https://liff.line.me/<id>?s=<store>&t=<table>) ----------
rep2("""  const go = new URLSearchParams(location.search).get('go');""", """  /* LIFF passes the link's own query in liff.state on the first load, so read both */
  const lq = location.search + '&' + (new URLSearchParams(location.search).get('liff.state') || '').replace(/^[^?#&]*[?#]?/, '&');
  const go = new URLSearchParams(lq.replace(/^\\?/, '')).get('go');""")
rep2("""  let hh = location.hash;
  if (!/^#s=/i.test(hh)) {""", """  let hh = location.hash;
  const qs = !/^#s=/i.test(hh) && lq.match(/[?&]s=([a-z0-9-]{1,24})(?:&|$)/i);
  if (qs && !openStoreLink.q) { openStoreLink.q = true; const qt = lq.match(/[?&]t=(\\d{1,3})(?:&|$)/); hh = '#s=' + qs[1] + (qt ? '&t=' + qt[1] : ''); }
  if (!/^#s=/i.test(hh)) {""")

# ---------- 0.6.3: Rewards can be turned off in Shop setup; the shop sets its own home page slides ----------
rep2("const VATADD = REAL && !!SHOPX.vatAdded && VATP > 0;", """const VATADD = REAL && !!SHOPX.vatAdded && VATP > 0;
/* Shop setup > Rewards: off hides the Rewards tab, points, stamps and coupons for customers */
const REWARDS = !REAL || SHOPX.rewards !== false;
if (!REWARDS) document.documentElement.classList.add('pc-norew');""")
rep2("""${t('orders', 'Orders', 'orders')}${t('rewards', 'Rewards', 'gift')}${t('me', 'Me', 'me')}</nav>`;""", """${t('orders', 'Orders', 'orders')}${REWARDS ? t('rewards', 'Rewards', 'gift') : ''}${t('me', 'Me', 'me')}</nav>`;""")
rep2(".tabbar{grid-template-columns:repeat(5,1fr)}", ".tabbar{grid-template-columns:repeat(5,1fr)}\nhtml.pc-norew .tabbar{grid-template-columns:repeat(4,1fr)}\n.banslide.pic{position:relative}.banslide.pic::before{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.6),rgba(0,0,0,.05) 70%)}.banslide.pic>*{position:relative}")
rep2("""<button data-a="go" data-v="wallet"><b>${baht(m.wallet)}</b><span>Wallet</span></button><button data-a="go" data-v="rewards"><b>${coupons}</b><span>Coupons</span></button></div>""",
     """${LIVEPAY ? '' : `<button data-a="go" data-v="wallet"><b>${baht(m.wallet)}</b><span>Wallet</span></button>`}${REWARDS ? `<button data-a="go" data-v="rewards"><b>${coupons}</b><span>Coupons</span></button>` : ''}</div>""")
rep2("""    ${m.joined ? `<button class="member" data-a="go" data-v="rewards">""", """    ${m.joined && REWARDS ? `<button class="member" data-a="go" data-v="rewards">""")
rep2("""    ${myCoupons().slice(0, 2).map((c) =>""", """    ${!REWARDS ? '' : myCoupons().slice(0, 2).map((c) =>""")
rep2("""    <div class="card"><button class="rowbtn" data-a="${m.joined ? 'sheet' : 'join'}" data-v="coupon">""", """    ${REWARDS ? '' : '<!--'}<div class="card"><button class="rowbtn" data-a="${m.joined ? 'sheet' : 'join'}" data-v="coupon">""")
rep2("""<span class="price" style="font-size:14px;color:var(--red)">${t.ptsVal ? '−' + baht(t.ptsVal) : ''}</span></button>` : ''}</div>""", """<span class="price" style="font-size:14px;color:var(--red)">${t.ptsVal ? '−' + baht(t.ptsVal) : ''}</span></button>` : ''}</div>${REWARDS ? '' : '-->'}""")
rep2("""  const after = o.status === 'done' ? `<div class="card"><div class="line"><span>${o.memberId ? 'Points earned' : 'Points'}</span><span>${o.memberId ? '+' + o.ptsEarn : 'Join to earn'}</span></div>""", """  const after = o.status === 'done' ? `<div class="card">${REWARDS ? `<div class="line"><span>${o.memberId ? 'Points earned' : 'Points'}</span><span>${o.memberId ? '+' + o.ptsEarn : 'Join to earn'}</span></div>` : ''}""")
rep2("""  if (m.joined) {
    if (C.coupon === 'auto') coupKey = bestCoupon(cart, sub, fee);""", """  if (m.joined && REWARDS) {
    if (C.coupon === 'auto') coupKey = bestCoupon(cart, sub, fee);""")
rep2("""  if (m.joined && C.usePts) ptsVal =""", """  if (m.joined && REWARDS && C.usePts) ptsVal =""")
rep2("""  const earn = m.joined ? Math.floor(total / 10) * levelOf(m.life).mult : 0;""", """  const earn = m.joined && REWARDS ? Math.floor(total / 10) * levelOf(m.life).mult : 0;""")
rep2("""<div class="small">${m.joined ? esc(levelOf(m.life).name) + ' member' : 'Not a member yet'}</div></div>${m.joined ? '' : '<button class="btn gold" data-a="join">Join</button>'}</div>""", """<div class="small">${m.joined ? (REWARDS && !REAL ? esc(levelOf(m.life).name) + ' member' : 'Member') : REWARDS ? 'Not a member yet' : esc(SHOPNAME())}</div></div>${m.joined || !REWARDS ? '' : '<button class="btn gold" data-a="join">Join</button>'}</div>""")
rep2("""  const body = { table: myTableHTML,""", """  if (!REWARDS && C.screen === 'rewards') C.screen = 'home';
  const body = { table: myTableHTML,""")
# the shop's own slides (Shop setup > Home page slides), else the built-in ones
rep2("""  db.doc('config/store').onSnapshot((snap) => {""", """  [1, 2, 3].forEach((n) => db.doc('config/slide' + n).onSnapshot((snap) => { S.slides = { ...(S.slides || {}), [n]: snap.exists ? snap.data() : null }; render(true); }, () => {}));
  db.doc('config/store').onSnapshot((snap) => {""")
rep2("""function homeHTML() {
  if (TABLES && C.table)""", """const SLIDE_IMG = /^data:image\\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
function banners() {
  const own = REAL ? [1, 2, 3].map((n) => S.slides && S.slides[n]).filter((x) => x && x.on && x.t) : [];
  return own.length ? own.map((x) => ({ t: String(x.t).slice(0, 40), s: String(x.s || '').slice(0, 80), a: 'go', v: 'menu', img: SLIDE_IMG.test(x.img || '') ? x.img : '', bg: 'linear-gradient(150deg,#1f5a43,#2f7a5c)' })) : BANNERS;
}
function homeHTML() {
  if (TABLES && C.table)""")
rep2("""  return `<div class="bancar"><div class="bantrack" style="transform:translateX(-${C.ban * 100}%)">${BANNERS.map((b) => `<button class="banslide" style="background:${b.bg}" data-a="${b.a}" data-v="${b.v}">""", """  const BN = banners(); if (C.ban >= BN.length) C.ban = 0;
  return `<div class="bancar"><div class="bantrack" style="transform:translateX(-${C.ban * 100}%)">${BN.map((b) => `<button class="banslide${b.img ? ' pic' : ''}" style="background:${b.img ? `#222 url('${b.img}') center/cover` : b.bg}" data-a="${b.a}" data-v="${b.v}">""")
rep2("""</button>`).join('')}</div><div class="dots">${BANNERS.map((_, i) =>""", """</button>`).join('')}</div><div class="dots">${BN.map((_, i) =>""")
rep2("""C.ban = (C.ban + 1) % BANNERS.length;""", """C.ban = (C.ban + 1) % banners().length;""")

# ---------- 0.6.3: reward rules the owner sets. Cafe: a stamp card (N drinks, 1 free). Restaurant: 1 point per ฿N paid ----------
rep2("if (!REWARDS) document.documentElement.classList.add('pc-norew');", """if (!REWARDS) document.documentElement.classList.add('pc-norew');
const STAMPN = REAL ? Math.max(2, Math.min(100, Math.floor(+SHOPX.stampGoal || 10))) : 10;          // cafe: drinks for one free drink
const BPP = REAL ? Math.max(1, +SHOPX.bahtPerPoint || 100) : 10;                                      // restaurant: baht paid for 1 point
const PTV = REAL ? Math.max(0.1, +SHOPX.pointValue || 1) : 0.1;                                        // restaurant: baht off for 1 point used
const STAMPS = !REAL || !TABLES, POINTS = !REAL || TABLES;
/* points from the final amount paid (after service charge, VAT, coupons and points used) */
const earnFor = (total, life) => !REWARDS ? 0 : REAL ? (TABLES ? Math.floor(total / BPP) : 0) : Math.floor(total / 10) * levelOf(life).mult;""")
rep2("  const earn = m.joined && REWARDS ? Math.floor(total / 10) * levelOf(m.life).mult : 0;", "  const earn = m.joined ? earnFor(total, m.life) : 0;")
rep2("ptsEarn: joined ? Math.floor(total / 10) * levelOf(m.life).mult : 0, note: ''", "ptsEarn: joined ? earnFor(total, m.life) : 0, note: ''")
rep2("  if (m.joined && REWARDS && C.usePts) ptsVal =", "  if (REAL && m.joined && REWARDS && POINTS && C.usePts) ptsVal = Math.max(0, Math.min(Math.floor(m.points * PTV), Math.floor((sub + fee - coupVal) * 0.3)));\n  else if (!REAL && m.joined && REWARDS && C.usePts) ptsVal =")
rep2("ptsUse: ptsVal * 10, total, earn,", "ptsUse: REAL ? Math.ceil(ptsVal / PTV) : ptsVal * 10, total, earn,")
rep2("""${m.joined ? `<button class="radio ${C.usePts ? 'on' : ''}" data-a="usepts" ${m.points < 100 ? 'disabled' : ''}><span class="r"></span><span style="flex:1"><b>Use points</b><div class="small">${m.points} points · 100 points = ฿10, up to 30% of the order</div>""",
     """${m.joined && POINTS ? `<button class="radio ${C.usePts ? 'on' : ''}" data-a="usepts" ${m.points < (REAL ? 1 : 100) ? 'disabled' : ''}><span class="r"></span><span style="flex:1"><b>Use points</b><div class="small">${m.points} points · ${REAL ? '1 point = ' + baht(PTV) : '100 points = ฿10'}, up to 30% of the order</div>""")
rep2("  while (x.stamps >= 10) { x.stamps -= 10; x.coupons.push({ key: uid(), id: 'stamp', used: false }); }", "  while (x.stamps >= STAMPN) { x.stamps -= STAMPN; x.coupons.push({ key: uid(), id: 'stamp', used: false }); }")
rep2("  const extra = o.straw === false ? 5 : 0;", "  const extra = !REAL && o.straw === false ? 5 : 0;")
rep2("  x.stamps += cups(o);", "  x.stamps += STAMPS && REWARDS ? cups(o) : 0;")
rep2("if (mem().joined) editMe((m) => { m.points += 10; m.life += 10; }); }", "if (mem().joined && !REAL) editMe((m) => { m.points += 10; m.life += 10; }); }")
rep2("mem().joined ? '+10 points' : 'It helps other customers choose'", "mem().joined && !REAL ? '+10 points' : 'It helps other customers choose'")
rep2("m.points += 50; m.life += 50;", "if (!REAL) { m.points += 50; m.life += 50; }")
rep2("""<div class="small" style="color:#cdbf9f">${m.stamps}/10 stamps · ${nextLevel(m.life) ? (nextLevel(m.life).min - m.life) + ' pts to ' + nextLevel(m.life).name : 'top level'}</div></div><div><div class="pts">${m.points}</div><div class="small" style="color:#cdbf9f;text-align:right">points</div></div></button>`""",
     """<div class="small" style="color:#cdbf9f">${REAL ? (STAMPS ? `${m.stamps}/${STAMPN} stamps · ${STAMPN - m.stamps} more for a free drink` : `1 point for every ${baht(BPP)}`) : `${m.stamps}/10 stamps · ${nextLevel(m.life) ? (nextLevel(m.life).min - m.life) + ' pts to ' + nextLevel(m.life).name : 'top level'}`}</div></div><div><div class="pts">${REAL && STAMPS ? m.stamps : m.points}</div><div class="small" style="color:#cdbf9f;text-align:right">${REAL && STAMPS ? 'stamps' : 'points'}</div></div></button>`""")
rep2("""function rewardsHTML() {
  const m = mem();""", """/* a real shop's Rewards page: the stamp card (cafe) or the points (restaurant), with the shop's own numbers */
function realRewardsHTML() {
  const m = mem(), cps = myCoupons();
  const rule = STAMPS ? `Get a stamp for every drink. ${STAMPN} stamps give you 1 free drink.` : `Get 1 point for every ${baht(BPP)} you pay. Use them on your next bill: 1 point = ${baht(PTV)} off.`;
  if (!m.joined) return `<div class="menuhead"><div class="st"><b>Rewards</b></div></div><div class="sec" style="padding-top:14px"><div class="card"><b>Join Member to collect ${STAMPS ? 'stamps' : 'points'}</b><p class="small">${esc(rule)} Free to join.</p><button class="btn gold" data-a="join">Join now</button></div></div>`;
  return `<div class="menuhead"><div class="st"><b>Rewards</b></div></div><div class="sec" style="padding-top:12px">
  <div class="member" style="display:block"><div class="small" style="color:#cdbf9f">${esc(m.name)} · member</div><div style="display:flex;justify-content:space-between;align-items:end"><div class="lv">${STAMPS ? 'Stamp card' : 'Points'}</div><div><span class="pts">${STAMPS ? m.stamps + '/' + STAMPN : m.points}</span> <span class="small" style="color:#cdbf9f">${STAMPS ? 'stamps' : 'points'}</span></div></div><div class="small" style="color:#cdbf9f">${esc(rule)}</div></div>
  ${STAMPS ? `<div class="card"><b>Stamp card</b> <span class="small">${STAMPN - m.stamps} more for a free drink</span><div class="stamps" style="grid-template-columns:repeat(5,1fr)">${Array.from({ length: STAMPN }, (_, i) => `<i class="${i < m.stamps ? 'on' : ''}">${i === STAMPN - 1 ? 'FREE' : i < m.stamps ? '✓' : i + 1}</i>`).join('')}</div></div>` : ''}
  <h3>My coupons (${cps.length})</h3>${cps.map((c) => `<div class="coupon"><b>${esc(COUPONS[c.id].title)}</b><span class="small">Used for you at checkout when it saves you the most</span></div>`).join('') || `<p class="small">${STAMPS ? 'Your free drink coupon shows here when your card is full.' : 'No coupons right now.'}</p>`}
  <div style="height:20px"></div></div>`;
}
function rewardsHTML() {
  if (REAL) return realRewardsHTML();
  const m = mem();""")
# an order line from another device may lack its toppings list (a counter or hand-made order): treat it as none
rep2("""    const before = snapshotStatuses();
    const next = docsOf(snap);""", """    const before = snapshotStatuses();
    const next = docsOf(snap);
    for (const o of Object.values(next)) if (o && Array.isArray(o.items)) for (const l of o.items) if (l && !Array.isArray(l.tops)) l.tops = [];""")

rep2("""<div class="small" style="color:#cdbf9f">${esc(m.name)}</div><div class="lv">${esc(lv.name)}</div><div class="small" style="color:#cdbf9f">${REAL ?""", """<div class="small" style="color:#cdbf9f">${esc(m.name)}</div><div class="lv">${REAL ? (STAMPS ? 'Stamp card' : 'Points') : esc(lv.name)}</div><div class="small" style="color:#cdbf9f">${REAL ?""")

# Close table finishes the bill's orders: give their points too (once), in the same write
rep2("""putOrder({ ...o, tableClosed: o.tableClosed || Date.now(), unpaid: false, paidAt: o.unpaid ? Date.now() : o.paidAt, status: o.status === 'cancelled' ? o.status : 'done', times: { ...(o.times || {}), done: (o.times && o.times.done) || Date.now() } });""",
     """{ const n = { ...o, tableClosed: o.tableClosed || Date.now(), unpaid: false, paidAt: o.unpaid ? Date.now() : o.paidAt, status: o.status === 'cancelled' ? o.status : 'done', times: { ...(o.times || {}), done: (o.times && o.times.done) || Date.now() } }; if (awardIfDone(n) === n) putOrder(n); }""")
# a restaurant guest sees their points on Me (the table screen has no Rewards tab)
rep2("""  ${orderHistHTML()}${LIVEPAY ? '' : `<button class="card wallet\"""", """  ${REAL && REWARDS && m.joined ? `<button class="card wallet" data-a="go" data-v="rewards"><span style="flex:1"><span class="small">${STAMPS ? 'Stamp card' : 'Points'}</span><b class="price" style="display:block;font-size:22px">${STAMPS ? m.stamps + '/' + STAMPN : m.points}</b><span class="small">${STAMPS ? (STAMPN - m.stamps) + ' more for a free drink' : '1 point for every ' + baht(BPP) + ' · 1 point = ' + baht(PTV) + ' off'}</span></span><span class="linkbtn">Rewards ›</span></button>` : ''}${orderHistHTML()}${LIVEPAY ? '' : `<button class="card wallet\"""")

rep2("pushNote('Payment received · ' + o.no,", "pushNote((o.unpaid ? 'Order placed · ' : 'Payment received · ') + o.no,")
rep2("const done = os.filter((o) => o.status === 'done' || o.status === 'cancelled')", "const done = os.filter((o) => (o.status === 'done' || o.status === 'cancelled') && new Date(o.createdAt).toDateString() === new Date().toDateString())")
rep2('<div class="panel"><h4>Coupon campaigns</h4>', '${REAL ? payModePanel() : \'\'}<div class="panel"><h4>Coupon campaigns</h4>')

# the view (customer, store, both, screen) is kept per browser tab, so two tabs on one device can show different views
rep2("let VIEW = lsGet('pc-view', innerWidth < 1000 ? 'c' : 'b');",
     "let VIEW = (() => { try { const v = sessionStorage.getItem('pc-view-tab'); if (v) return JSON.parse(v); } catch (e) { /* none */ } return lsGet('pc-view', innerWidth < 1000 ? 'c' : 'b'); })();")
rep2("VIEW = v; lsSet('pc-view', v); render(); },", "VIEW = v; lsSet('pc-view', v); try { sessionStorage.setItem('pc-view-tab', JSON.stringify(v)); } catch (e) { /* private mode */ } render(); },")
# who the customer is: LINE login when the shop turned it on, otherwise a guest who can still order
rep2("  ch: lsGet('pc-ch', 'line'),", "  ch: REAL ? (LN.inClient ? 'line' : 'web') : lsGet('pc-ch', 'line'),")
rep2("const loggedIn = () => C.ch === 'line' ? C.consent : C.webLogged;", "const loggedIn = () => REAL ? (LINEON ? LN.loggedIn : true) : C.ch === 'line' ? C.consent : C.webLogged;")
rep2("const newMember = () => ({ id: ME, name: 'Khun Ploy',", "const newMember = () => ({ id: ME, name: REAL ? ((LN.profile && LN.profile.name) || 'Guest') : 'Khun Ploy',")
rep2("  needlogin: () => {", "  needlogin: () => { if (REAL) { if (LINEON) LN.login(); return; }")
rep2("  weblogin: () => {", "  weblogin: () => { if (REAL) { LN.login(); return; }")
rep2("  logout: () => {", "  logout: () => { if (REAL) { LN.logout(); return; }")
rep2('''<p class="small" style="margin-top:10px">Demo: on a real site this opens LINE Login, then comes back here signed in.</p>''',
     '''<p class="small" style="margin-top:10px">${REAL ? (LN.ready ? 'LINE asks you once, then brings you back here.' : 'LINE login could not start right now. Check the internet and reload the page.') : 'Demo: on a real site this opens LINE Login, then comes back here signed in.'}</p>''')
rep2("function joinSheetHTML() {\n", '''function joinSheetHTML() {
  if (REAL) {
    const j = C.join || { phone: '', name: '' };
    return sheetBox('Join Member', `<p class="small">Free. Get a ฿20 welcome coupon and 50 points now.</p>
  ${LN.loggedIn ? `<p class="small">Signed in with LINE as <b>${esc(LN.profile.name)}</b>.</p>` : `<label class="small">Your name</label><input class="inp" data-f="jname" value="${esc(j.name || '')}" placeholder="Name for your orders" aria-label="Your name">`}
  <label class="small" style="display:block;margin-top:8px">Mobile number (optional)</label><input class="inp" data-f="jphone" inputmode="tel" value="${esc(j.phone)}" placeholder="08x-xxx-xxxx" aria-label="Mobile number">
  <label style="display:flex;gap:8px;align-items:flex-start;margin-top:10px"><input type="checkbox" id="jagree" style="margin-top:3px" onchange="var b=document.querySelector('[data-a=joinverify]');if(b)b.disabled=!this.checked"><span class="small">I agree that ${esc(SHOPNAME())} keeps my ${LN.loggedIn ? 'LINE name, ' : 'name, '}phone number and orders for my member card (PDPA). I can ask the shop to delete them.</span></label>`,
    `<button class="btn block" data-a="joinverify" disabled>Join</button>`);
  }
''')
rep2("else if (f === 'jphone') {", "else if (f === 'jname') { C.join.name = val.slice(0, 40); }\n  else if (f === 'jphone') {")
rep2("editMe((m) => { m.joined = true; m.phone = ph;", "editMe((m) => { m.joined = true; m.phone = ph; if (REAL) { m.pdpaAt = Date.now(); if (LN.profile) { m.name = LN.profile.name; m.lineId = LN.profile.userId; m.linePic = LN.profile.pictureUrl; } else if (C.join.name && C.join.name.trim()) m.name = C.join.name.trim().slice(0, 40); }")
rep2('''<div class="line"><span>LINE account</span><span class="pill p-ready">${C.ch === 'line' || C.webLogged ? 'Linked' : 'Not linked'}</span></div>''',
     '''${REAL && !LINEON ? '' : `<div class="line"><span>LINE account</span><span class="pill p-ready">${(REAL ? LN.loggedIn : C.ch === 'line' || C.webLogged) ? 'Linked' : 'Not linked'}</span></div>`}''')
rep2(''' + ' <span class="pill p-ready">Verified</span>' : ''', ''' + (REAL ? '' : ' <span class="pill p-ready">Verified</span>') : ''')
rep2("<div class=\"card\"><b>Privacy (PDPA)</b><div class=\"small\">You allowed order notices and member offers on ${bkDate()}. You can withdraw any time, and ask us to delete your data.</div></div>",
     "<div class=\"card\"><b>Privacy (PDPA)</b><div class=\"small\">${REAL ? (m.joined ? 'You agreed that ' + esc(SHOPNAME()) + ' keeps your member details' + (m.pdpaAt ? ' on ' + new Date(m.pdpaAt).toLocaleDateString('en-GB') : '') + '. You can ask the shop to delete them any time.' : esc(SHOPNAME()) + ' keeps only your name and your orders, so you can see them here. Join Member to collect points. You can ask the shop to delete your data any time.') : 'You allowed order notices and member offers on ' + bkDate() + '. You can withdraw any time, and ask us to delete your data.'}</div></div>")
rep2("${C.ch === 'web' ? '<button class=\"btn ghost block\" data-a=\"logout\">Log out</button>' : ''}",
     "${(REAL ? LINEON && LN.loggedIn && !LN.inClient : C.ch === 'web') ? '<button class=\"btn ghost block\" data-a=\"logout\">Log out</button>' : ''}")
# ---------- 0.6.4: second full review before the free release ----------
# security: what a customer phone sends is printed safely on the store screens
rep2("${o.lockerNo && o.status === 'ready' ? `<div class=\"snote\">Locker ${o.lockerNo} · code ${esc(o.lockerCode)}</div>` : ''}",
     "${o.lockerNo && o.status === 'ready' ? `<div class=\"snote\">Locker ${esc(o.lockerNo)} · code ${esc(o.lockerCode)}</div>` : ''}")
rep2("fill=\"${m.c}\"", "fill=\"${esc(m.c)}\"", 4)
rep2("fill=\"${m.t || '#f3efe6'}\"", "fill=\"${esc(m.t || '#f3efe6')}\"")
rep2("fill=\"${m.t || '#fff'}\"", "fill=\"${esc(m.t || '#fff')}\"")
rep2("<em>${l.sugar}%</em> sugar", "<em>${esc(l.sugar)}%</em> sugar")
# a table's bill: other guests' orders carry a tag of the table session, never the session itself
rep2("const tableBill = (st, n, sess) => Object.values(S.orders).filter((o) => o.store === st && o.table === n && o.tableSess === sess && o.status !== 'cancelled');",
     """const TAGS = {};
const tagOf = (sess) => TAGS[sess] || (TAGS[sess] = (Object.values(S.orders).find((x) => x.tableSess === sess && x.tableTag) || {}).tableTag);
const sameBill = (o, sess) => !!sess && (o.tableSess === sess || (!!o.tableTag && o.tableTag === tagOf(sess)));
const tableBill = (st, n, sess) => Object.values(S.orders).filter((o) => o.store === st && o.table === n && sameBill(o, sess) && o.status !== 'cancelled');""")
rep2("    C.tableSess = r.json.session; C.tableSaved =", "    C.tableSess = r.json.session; if (r.json.tag) TAGS[r.json.session] = r.json.tag; C.tableSaved =")
rep2("o.table === C.table && o.store === C.store && o.tableSess === C.tableSess && !o.tableClosed;", "o.table === C.table && o.store === C.store && sameBill(o, C.tableSess) && !o.tableClosed;")
rep2("x.store === o.store && x.table === o.table && x.tableSess === o.tableSess && x.status !== 'cancelled');", "x.store === o.store && x.table === o.table && sameBill(x, o.tableSess) && x.status !== 'cancelled');")
# only staff devices ask for the tables
rep2("  if (!TABLES || ST.tablesBusy ||", "  if (!TABLES || !PosCraftDB.isStaff() || ST.tablesBusy ||")
# Close table: the server closes exactly the bill the screen shows, with how it was paid; points go to members
rep2("""  ST.closeArm = null; const t = (ST.tables || []).find((x) => x.table === n); if (!t) return;
  for (const o of tableBill(ST.store, n, t.session)) if (o.unpaid || o.status !== 'done' || !o.tableClosed) { const n = { ...o, tableClosed: o.tableClosed || Date.now(), unpaid: false, paidAt: o.unpaid ? Date.now() : o.paidAt, status: o.status === 'cancelled' ? o.status : 'done', times: { ...(o.times || {}), done: (o.times && o.times.done) || Date.now() } }; if (awardIfDone(n) === n) putOrder(n); }
  const r = await PosCraftDB.call('table/close', { method: 'POST', body: { store: ST.store, table: n } }).catch(() => null);
  ST.lastClosed = { table: n, session: t.session };
  if (r && r.ok) {""", """  ST.closeArm = null; const t = (ST.tables || []).find((x) => x.table === n); if (!t) return;
  const bill = tableBill(ST.store, n, t.session);
  const r = await PosCraftDB.call('table/close', { method: 'POST', body: { store: ST.store, table: n, ids: bill.map((o) => o.id), pay: how || null } }).catch(() => null);
  if (!r || !r.ok) { pushNote(TL(n) + ' is still open', (r && r.json && r.json.error) || 'Could not reach the shop. Check the internet and try again.'); ST.tablesAt = 0; loadTables(true); render(true); return; }
  const now = Date.now();
  for (const o of bill) if (o.status !== 'cancelled' && o.memberId && !o.awarded) awardIfDone({ ...o, status: 'done', unpaid: false, tableClosed: now, pay: o.unpaid && how ? how : o.pay });
  ST.lastClosed = { table: n, session: t.session };
  if (r && r.ok) {""")
rep2("async function closeTable(n) {", "async function closeTable(n, how) {")
rep2("closetable: (v) => { closeTable(v); },", "closetable: (v) => { const [n, how] = String(v).split('|'); closeTable(n, how); },")
rep2("""<button class="sbtn ${ST.closeArm === t.table ? 'warnb' : ''}" data-a="closetable" data-v="${t.table}">${ST.closeArm === t.table ? (due ? 'Tap again: paid, close' : 'Tap again to close') : 'Close table'}</button>""",
     """${ST.closeArm === t.table && due ? `<button class="sbtn warnb" data-a="closetable" data-v="${t.table}|cash">Tap again: paid cash</button><button class="sbtn warnb" data-a="closetable" data-v="${t.table}|promptpay">Tap again: paid PromptPay</button>` : `<button class="sbtn ${ST.closeArm === t.table ? 'warnb' : ''}" data-a="closetable" data-v="${t.table}">${ST.closeArm === t.table ? 'Tap again to close' : 'Close table'}</button>`}""")
# placing an order: wait for the shop to accept it, and say so when it does not
rep2("function write(path, doc, quiet) { crmMemo = null; if (live && db) db.doc(path).set(doc).then(syncOk, () => { if (!quiet) flashSync('Could not save · check the connection'); }); else saveLocal(path, doc); }",
     "function write(path, doc, quiet) { crmMemo = null; if (live && db) { const p = db.doc(path).set(doc); p.then(syncOk, () => { if (!quiet) flashSync('Could not save · check the connection'); }); return p; } saveLocal(path, doc); return null; }")
rep2("function putOrder(o) { S.orders[o.id] = o; write('orders/' + o.id, o); }", "let LASTPUT = null;\nfunction putOrder(o) { S.orders[o.id] = o; return (LASTPUT = write('orders/' + o.id, o)); }")
rep2("function finishPay() {\n  const p = C.pending; if (!p) return;", "function finishPay() {\n  const p = C.pending; if (!p || C.placing) return;\n  try { const ae = document.activeElement; if (ae && ae.blur) ae.blur(); } catch (e) {}")
rep2("""  if (m.joined) editMe((y) => {
    if (t.coupKey) y.coupons""", """  const placed = LASTPUT; LASTPUT = null;
  const fin = () => {
  if (m.joined) editMe((y) => {
    if (t.coupKey) y.coupons""")
rep2("""  render(true);
}
/* what the customer chose when they tapped Pay */""", """  render(true);
  };
  if (!REAL || !placed) return fin();
  C.placing = true;
  placed.then(() => { C.placing = false; fin(); }, (e) => {
    C.placing = false; delete S.orders[o.id];
    let why = String((e && e.message) || '');
    if (e && e.name === 'AbortError') why = 'The shop did not answer in time. Check Orders before you order again.';
    if (TABLES && /table was closed/i.test(why)) { C.tableSess = null; tableJoin(); }
    stop('Order not placed', (why || 'Could not reach the shop. Check the internet and try again.') + (/[.!?]$/.test(why) ? '' : '.') + NO);
  });
}
/* what the customer chose when they tapped Pay */""")
# opening hours that end after midnight (17:00 to 02:00)
rep2("function isOpen(s, t = Date.now()) { if (s.h24) return true; const d0 = bkMid(t); return t >= d0 + hhmmMs(s.open) && t < d0 + hhmmMs(s.close) - 15 * 60000; }",
     "function isOpen(s, t = Date.now()) { if (s.h24) return true; const d0 = bkMid(t), op = hhmmMs(s.open), cl = hhmmMs(s.close); return cl > op ? t >= d0 + op && t < d0 + cl - 15 * 60000 : t >= d0 + op || t < d0 + cl - 15 * 60000; }")
rep2("const open = atTime(s.open, day), close = atTime(s.close, day) - 15 * 60000;", "const open = atTime(s.open, day), close = atTime(s.close, day) + (hhmmMs(s.close) <= hhmmMs(s.open) ? 864e5 : 0) - 15 * 60000;")
# a real shop: no demo group order, slides, reviews, scan simulator, demo map or demo coupons
rep2("const BANNERS = TABLES ? R_BANNERS : [", """const REAL_BANNERS = () => [
  { t: 'Welcome to ' + SHOPNAME(), s: TABLES ? 'Order from your phone, and we bring it to your table' : 'Order ahead and pick up at the counter', a: 'go', v: 'menu', bg: 'linear-gradient(150deg,#1f5a43,#2f7a5c)' },
  { t: TABLES ? 'Order more any time' : 'Skip the line', s: TABLES ? 'Everything goes on one bill for your table' : 'We start making it when you order', a: 'go', v: 'menu', bg: 'linear-gradient(150deg,#6b4a1f,#d8b27a)' },
];
const BANNERS = REAL ? REAL_BANNERS() : TABLES ? R_BANNERS : [""")
rep2("""<div class="quick"><button data-a="group">${ICON.group}<span>Group order</span></button><button data-a="scan">${ICON.scan}<span>Scan store QR</span></button>""",
     """<div class="quick">${REAL ? '' : `<button data-a="group">${ICON.group}<span>Group order</span></button><button data-a="scan">${ICON.scan}<span>Scan store QR</span></button>`}""")
rep2("""    ${!loc ? `<button class="card locask" data-a="sheet" data-v="loc"><b>Find the nearest store</b>""", """    ${!loc && !REAL ? `<button class="card locask" data-a="sheet" data-v="loc"><b>Find the nearest store</b>""")
rep2("""${!S.cfg.auto && inQueue(o) ? `<div class="card" style="text-align:center"><div class="small">Demo: move the order""", """${!REAL && !S.cfg.auto && inQueue(o) ? `<div class="card" style="text-align:center"><div class="small">Demo: move the order""")
rep2("<div class=\"meta\"><span>${m.rate ? '★ ' + m.rate : 'New'}</span>", "<div class=\"meta\">${REAL ? '' : `<span>${m.rate ? '★ ' + m.rate : 'New'}</span>`}")
rep2("${esc(m.th)} · ${m.rate ? `★ ${m.rate} (${(m.nrev / 1000).toFixed(1)}k reviews)` : 'New, no reviews yet'}", "${esc(m.th)}${REAL ? '' : ' · ' + (m.rate ? `★ ${m.rate} (${(m.nrev / 1000).toFixed(1)}k reviews)` : 'New, no reviews yet')}")
rep2("${where === 'c' && m.rate ? `<div class=\"optg\"><div class=\"lb\">Reviews", "${!REAL && where === 'c' && m.rate ? `<div class=\"optg\"><div class=\"lb\">Reviews")
rep2("Sip lid instead · +5 green points", "Sip lid instead${REAL ? '' : ' · +5 green points'}")
rep2("data-a=\"ratesend\">Send review · +10 points</button>", "data-a=\"ratesend\">${REAL ? 'Send review' : 'Send review · +10 points'}</button>")
rep2("<h4 style=\"margin:14px 0 6px\">Or pick a demo spot</h4>${DEMO_LOCS.map(", "${REAL ? '' : '<h4 style=\"margin:14px 0 6px\">Or pick a demo spot</h4>'}${(REAL ? [] : DEMO_LOCS).map(")
rep2(">Bangkok · demo map</text>", ">${REAL ? '' : 'Bangkok · demo map'}</text>")
rep2("Demo only. A real stored-value wallet in Thailand needs a Bank of Thailand e-money licence or a partner. See the notes in the architecture page.", "${REAL ? 'Test mode: this wallet is pretend, so you can try paying in the app. It is not shown when the shop takes real payments.' : 'Demo only. A real stored-value wallet in Thailand needs a Bank of Thailand e-money licence or a partner. See the notes in the architecture page.'}")
rep2("is issued by e-Tax Invoice & e-Receipt. Demo only.</p>'", "is issued by e-Tax Invoice & e-Receipt.' + (REAL ? ' The shop sends it to your email.' : ' Demo only.') + '</p>'")
rep2("'The PDF goes to ' + t.email + ' (demo, nothing is sent)'", "REAL ? 'The shop sends the PDF to ' + t.email + '.' : 'The PDF goes to ' + t.email + ' (demo, nothing is sent)'")
# joining: in a real shop the rewards are the owner's own stamp card or points, and no coupons the owner never set up
rep2("m.coupons = [...(m.coupons || []), { key: uid(), id: 'welcome', used: false }, { key: uid(), id: 'two15', used: false }, ...(REAL ? [] : [{ key: uid(), id: 'freedel', used: false }])];", "if (!REAL) m.coupons = [...(m.coupons || []), { key: uid(), id: 'welcome', used: false }, { key: uid(), id: 'two15', used: false }, { key: uid(), id: 'freedel', used: false }];")
rep2("pushNote('Welcome to Member', 'You got 50 points, a ฿20 welcome coupon' + (REAL ? ' and 15% off 2 drinks' : ', 15% off 2 drinks and free delivery'));", "pushNote('Welcome to Member', REAL ? (!REWARDS ? 'Your member card is ready. Your orders and receipts are on Me.' : STAMPS ? `Your stamp card is ready: ${STAMPN} drinks give you 1 free drink.` : `Your member card is ready: 1 point for every ${baht(BPP)} you pay.`) : 'You got 50 points, a ฿20 welcome coupon, 15% off 2 drinks and free delivery');")
rep2("<p class=\"small\">Free. Get a ฿20 welcome coupon and 50 points now.</p>", "<p class=\"small\">${REAL ? JOINLINE() : 'Free. Get a ฿20 welcome coupon and 50 points now.'}</p>", 2)
rep2("const SLIDE_IMG =", "const JOINLINE = () => !REWARDS ? 'Free. Keep your orders and receipts in one place.' : STAMPS ? `Free. Get a stamp for every drink: ${STAMPN} stamps give you 1 free drink.` : `Free. Get 1 point for every ${baht(BPP)} you pay, and use points on your next bill.`;\nconst SLIDE_IMG =")
rep2("<div class=\"small\">Get ฿20 off your first app order, points on every cup and a birthday drink.</div>", "<div class=\"small\">${REAL ? JOINLINE().replace(/^Free\\. /, '') : 'Get ฿20 off your first app order, points on every cup and a birthday drink.'}</div>")
rep2("`<div class=\"banner\"><div style=\"flex:1\"><b>Join to unlock coupons</b><div class=\"small\">Members get a ฿20 welcome coupon</div></div></div>`", "(REAL ? '' : `<div class=\"banner\"><div style=\"flex:1\"><b>Join to unlock coupons</b><div class=\"small\">Members get a ฿20 welcome coupon</div></div></div>`)")
rep2("${m.joined ? `<div class=\"small\">You'll earn ${t.earn} points${levelOf(m.life).mult > 1 ? ' (double points)' : ''} and ${cartCups(C.cart)} stamp(s)</div>` : '<div class=\"small\">Members earn points on this order</div>'}",
     "${REAL && !REWARDS ? '' : REAL ? (m.joined ? `<div class=\"small\">${STAMPS ? `You'll get ${cartCups(C.cart)} stamp${cartCups(C.cart) === 1 ? '' : 's'} when it is done` : `You'll earn ${t.earn} point${t.earn === 1 ? '' : 's'} when you have paid`}</div>` : `<div class=\"small\">Members ${STAMPS ? 'collect stamps' : 'earn points'} on this order</div>`) : m.joined ? `<div class=\"small\">You'll earn ${t.earn} points${levelOf(m.life).mult > 1 ? ' (double points)' : ''} and ${cartCups(C.cart)} stamp(s)</div>` : '<div class=\"small\">Members earn points on this order</div>'}")
rep2("<span>${o.memberId ? 'Points earned' : 'Points'}</span><span>${o.memberId ? '+' + o.ptsEarn : 'Join to earn'}</span>", "<span>${REAL && STAMPS ? (o.memberId ? 'Stamps' : 'Stamp card') : o.memberId ? 'Points earned' : 'Points'}</span><span>${o.memberId ? '+' + (REAL && STAMPS ? cups(o) : o.ptsEarn) : 'Join to earn'}</span>")
# store side: today's sales are what was paid; a restaurant's Admin tab talks about dishes; owner-set rewards only
rep2("  const sales = os.reduce((a, o) => a + o.total, 0);\n  const by =", "  const sales = os.filter((o) => !o.unpaid).reduce((a, o) => a + o.total, 0);\n  const by =")
rep2("<div><b>${baht(sales)}</b><span>sales</span></div>", "<div><b>${baht(sales)}</b><span>${REAL ? 'sales (paid)' : 'sales'}</span></div>")
rep2("  ${prepPanelHTML()}\n", "  ${TABLES ? '' : prepPanelHTML()}\n")
rep2("  ${sw('busy', '', busy, true, 'Too busy for drinks', 'Drinks off, bakery still on. Customers who tapped “Notify me” get a message when you turn it off')}", "  ${TABLES ? '' : sw('busy', '', busy, true, 'Too busy for drinks', 'Drinks off, bakery still on. Customers who tapped “Notify me” get a message when you turn it off')}")
rep2("  <div style=\"margin-top:12px\"><label for=\"cap\"><b>Cups per 10-minute slot:", "  <div style=\"margin-top:12px;${TABLES ? 'display:none' : ''}\"><label for=\"cap\"><b>Cups per 10-minute slot:")
rep2("${REAL ? payModePanel() : ''}<div class=\"panel\"><h4>Coupon campaigns</h4>${Object.entries(COUPONS).filter(([k]) => !(REAL && k === 'freedel')).map(([k, c]) => sw('coupoff', k, !S.cfg.coupOff[k], false, esc(c.title))).join('')}</div>",
     "${REAL ? payModePanel() : `<div class=\"panel\"><h4>Coupon campaigns</h4>${Object.entries(COUPONS).map(([k, c]) => sw('coupoff', k, !S.cfg.coupOff[k], false, esc(c.title))).join('')}</div>`}")
rep2("${esc(levelOf(m.life).name)} · ${m.points} pts · ${m.stamps}/10 stamps", "${REAL ? (STAMPS ? `${m.stamps}/${STAMPN} stamps` : `${m.points} points`) : `${esc(levelOf(m.life).name)} · ${m.points} pts · ${m.stamps}/10 stamps`}")
rep2("<div><b>${r.stamps}/10</b><span>stamps</span></div>", "<div><b>${r.stamps}/${STAMPN}</b><span>stamps</span></div>")
rep2("if (!(p >= 1 && p <= 999)) { msg('Price must be between ฿1 and ฿999.'); return; }", "if (!(p >= 1 && p <= 100000)) { msg('Price must be between ฿1 and ฿100,000.'); return; }")
# the kitchen keeps an order still cooking after midnight
rep2("(o.status === 'paid' || o.status === 'making') && new Date(o.createdAt).toDateString() === today).sort(", "(o.status === 'paid' || o.status === 'making') && Date.now() - o.createdAt < 18 * 3600e3).sort(")
# sales file: discount, VAT included or added, readable channel names
rep2("const rows = [['Date', 'Time', 'Order', TABLES ? 'Table' : 'Channel', 'Items', 'Subtotal', 'Service charge', 'VAT', 'Total', 'Paid', 'Paid with', 'Status']]", "const rows = [['Date', 'Time', 'Order', TABLES ? 'Table' : 'Channel', 'Items', 'Subtotal', 'Discount', 'Service charge', VATADD ? 'VAT (added)' : 'VAT (included)', 'Total', 'Paid', 'Paid with', 'Status']]")
rep2("TABLES ? (o.table ? TL(o.table) : 'Takeaway') : o.channel, (o.items || []).map((l) => l.qty + 'x ' + l.name).join('; '),\n    o.subtotal ?? '', o.svc || 0,", "TABLES ? (o.table ? TL(o.table) : 'Takeaway') : ({ pos: 'Counter', web: 'Web', line: 'LINE' }[o.channel] || o.channel), (o.items || []).map((l) => l.qty + 'x ' + l.name).join('; '),\n    o.subtotal ?? '', o.discount || 0, o.svc || 0,")
# every order card shows what it comes to, and any coupon or points discount, so staff see a free or cut-price order
rep2("""<div class="bdg">${badges(o)}</div>""", """<div class="bdg">${badges(o)}</div>${REAL ? `<div class="smut" style="margin:2px 0 4px"><b>${baht(o.total)}</b>${(o.discount || 0) + (o.ptsVal || 0) ? ` · ${o.couponId === 'stamp' ? 'free drink' : 'points'} −${baht((o.discount || 0) + (o.ptsVal || 0))}` : ''}${o.unpaid ? ' · <b class="due">to pay</b>' : ''}</div>` : ''}""")

# ---------- 0.7.0: the customer uploads the PromptPay slip and a slip-check service confirms it ----------
rep2("const PPID = (REAL && PosCraftDB.shop && PosCraftDB.shop.promptpay) || '';", r"""const PPID = (REAL && PosCraftDB.shop && PosCraftDB.shop.promptpay) || '';
const SLIPON = () => LIVEPAY && !!PPID && !!(PosCraftDB.shop && PosCraftDB.shop.slipCheck);
const SLIPMSG = {};
/* the upload button under a PromptPay QR; key is "o:<order id>" or "t:<table>" */
function slipBox(key) {
  if (!SLIPON()) return '';
  const m = SLIPMSG[key];
  return `<label class="btn block" style="margin-top:10px;${m && m.busy ? 'opacity:.6;pointer-events:none' : ''}">${m && m.busy ? 'Checking your slip…' : 'Upload your slip'}<input type="file" accept="image/*" data-slip="${esc(key)}" hidden></label>${m && m.text ? `<p class="small" style="margin:8px 0 0;color:${m.ok ? 'var(--tea,#2f6b4f)' : '#b3261e'}">${esc(m.text)}</p>` : '<p class="small" style="margin:8px 0 0">After you pay, upload the slip picture from your bank app. We check it with the bank, so nobody needs to look at your phone.</p>'}`;
}
/* make the slip picture small enough to send (about 1280 px, JPEG) */
function slipShrink(file) {
  return new Promise((ok, bad) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const k = Math.min(1, 1280 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); let q = 0.85, d = c.toDataURL('image/jpeg', q); while (d.length > 1300 * 1024 && q > 0.4) { q -= 0.15; d = c.toDataURL('image/jpeg', q); } ok(d); };
    im.onerror = () => { URL.revokeObjectURL(u); bad(new Error('not a picture')); }; im.src = u;
  });
}
document.addEventListener('change', async (e) => {
  const inp = e.target; if (!inp || !inp.dataset || !inp.dataset.slip || !inp.files || !inp.files[0]) return;
  const key = inp.dataset.slip, f = inp.files[0]; inp.value = '';
  SLIPMSG[key] = { busy: true }; renderC(true);
  let image; try { image = await slipShrink(f); } catch (x) { SLIPMSG[key] = { text: 'That file is not a picture. Upload the slip picture from your bank app.' }; renderC(true); return; }
  const body = key.startsWith('o:') ? { order: key.slice(2), image } : { store: C.store, table: C.table, session: C.tableSess, image };
  const r = await PosCraftDB.call('slip', { method: 'POST', body, timeout: 45000 }).catch(() => null);
  if (r && r.ok) {
    (r.json.orders || []).forEach((id) => { const o = S.orders[id]; if (o) S.orders[id] = { ...o, unpaid: false, paidAt: Date.now(), pay: 'promptpay', slip: { at: Date.now(), amount: r.json.amount } }; });
    SLIPMSG[key] = { ok: true, text: 'Paid. The bank confirmed ' + baht(r.json.amount) + '. Thank you!' };
    pushNote('Payment received', 'The bank confirmed your PromptPay payment of ' + baht(r.json.amount) + '.');
  } else SLIPMSG[key] = { text: (r && r.json && r.json.error) || 'We could not check the slip just now. Check your internet and try again, or show the slip at the counter.' };
  renderC(true);
});""")
rep2("""<p class="small">Scan with any Thai bank app, pay, then show the slip ${o.table ? 'to your server' : 'at the counter when you pick up order ' + esc(o.no)}.</p></div>`;""",
     """${SLIPON() ? slipBox('o:' + o.id) : `<p class="small">Scan with any Thai bank app, pay, then show the slip ${o.table ? 'to your server' : 'at the counter when you pick up order ' + esc(o.no)}.</p>`}</div>`;""")
rep2("""<p class="small">Scan with any Thai bank app, then show the slip to your server. Or pay your server in cash.</p></div>`""",
     """${SLIPON() ? slipBox('t:' + C.table) + '<p class="small">Or pay your server in cash.</p>' : '<p class="small">Scan with any Thai bank app, then show the slip to your server. Or pay your server in cash.</p>'}</div>`""")
rep2("""${o.unpaid ? `<button class="sbtn gold" data-a="markpaid" data-v="${esc(o.id)}">Mark paid</button>` : ''}""",
     """${o.unpaid ? `<button class="sbtn gold" data-a="markpaid" data-v="${esc(o.id)}">Mark paid</button>` : o.slip ? `<span class="smut" style="align-self:center" title="Checked with the bank by ${esc(o.slip.by || 'the slip check')}">✓ Slip checked</span>` : ''}""")

out = R / 'app'
(out / 'index.html').write_text(h)

# the server prices every order line the same way the app does (item, size, oat milk, toppings), so it needs the
# built-in menus: write them to server/menu-base.js, with only what pricing needs
def js_block(start):
    i = h.index(start); j = h.index('\n];', i); return h[i:j + 3]
menu_src = '\n'.join([js_block('const R_CATS = ['), h[h.index('const R_DISH = '):h.index('\n', h.index('const R_DISH = '))], js_block('const R_MENU = ['),
                      js_block('const BASE_MENU = ['), js_block('const TOPS = [')])
gen = r"""const REAL = true, TABLES = false;
%s
const keep = (m) => { const o = { id: m.id, name: m.name, p: m.p, cat: m.cat }; for (const k of ['snack', 'milk', 'oat', 'opt', 'dish', 'glass']) if (m[k] !== undefined) o[k] = m[k]; return o; };
process.stdout.write(JSON.stringify({ cafe: BASE_MENU.map(keep), restaurant: R_MENU.map(keep), tops: TOPS.map((t) => ({ id: t.id, p: t.p })), rcats: R_CATS.map((c) => c.id) }));
""" % menu_src
import shutil as _sh, subprocess as _sp
if _sh.which('node'):
    r = _sp.run(['node', '-e', gen], capture_output=True, text=True)
    if r.returncode: sys.exit('menu export failed:\n' + r.stderr[:800])
    mb = json.loads(r.stdout)
    (R / 'server' / 'menu-base.js').write_text('/* Made by scripts/make-app.py from the app: the built-in menus and toppings, with only what pricing needs.\n   The server prices every customer order line from these and the shop\'s own menu edits. Do not edit by hand. */\n'
        + 'export const BASE_MENUS = ' + json.dumps({'cafe': mb['cafe'], 'restaurant': mb['restaurant']}, ensure_ascii=False) + ';\n'
        + 'export const TOPS = ' + json.dumps(mb['tops']) + ';\n'
        + 'export const RESTAURANT_CATS = ' + json.dumps(mb['rcats']) + ';\n')
    print(f"server/menu-base.js: {len(mb['cafe'])} cafe items, {len(mb['restaurant'])} restaurant items, {len(mb['tops'])} toppings")

m = re.search(r'const STORES = [^\n\[]*\[(.*?)\n\];', h, re.S)
stores = [{'id': i, 'name': n, 'th': t} for i, n, t in
          re.findall(r"\{ id: '([a-z0-9]+)', name: '([^']+)', th: '([^']+)'", m.group(1))]
(out / 'stores.json').write_text(json.dumps(stores, ensure_ascii=False, indent=1) + '\n')
print(f'app/index.html {len(h):,} bytes, {len(stores)} stores in app/stores.json')

# check that the app's script still parses (a quote slip in a patch above would break every screen)
import shutil, subprocess, tempfile
if shutil.which('node'):
    for i, body in enumerate(re.findall(r'<script[^>]*>([\s\S]*?)</script>', h)):
        if len(body) < 300: continue
        with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False) as f: f.write(body)
        r = subprocess.run(['node', '--check', f.name], capture_output=True, text=True)
        if r.returncode: sys.exit('app script ' + str(i) + ' does not parse:\n' + r.stderr[:800])
