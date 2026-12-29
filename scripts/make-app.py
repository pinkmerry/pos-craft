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
const realQR = (text) => { try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (e) { return ''; } };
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
rep2("  cancel: (v) => { const o = S.orders[v];", "  markpaid: (v) => { const o = S.orders[v]; if (o && o.unpaid) { putOrder({ ...o, unpaid: false, paidAt: Date.now() }); render(true); } },\n  paymode: () => { if (!PosCraftDB.isOwner()) return; if (!confirm(TESTPAY ? 'Turn test mode off? Customers will pay at the counter' + (PPID ? ' or by your PromptPay QR' : '') + ', and new orders show To pay until staff tap Mark paid.' : 'Turn test mode on? Customers see pretend payment screens again.')) return; PosCraftDB.call('shop', { method: 'PUT', body: { ...PosCraftDB.shop, testPay: !TESTPAY } }).then((r) => { if (r.ok) { localStorage.setItem('pc-shop-cache', JSON.stringify(r.json.shop)); location.reload(); } else alert((r.json && r.json.error) || 'Could not save'); }); },\n  cancel: (v) => { const o = S.orders[v];")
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
async function tableJoin(code) {
  if (!C.table) return false;
  const r = await PosCraftDB.call('table/join', { method: 'POST', body: { store: C.store, table: C.table, code: code || (C.tableSaved && C.tableSaved.code) || '' } }).catch(() => null);
  if (r && r.ok) {
    const changed = C.tableSess && C.tableSess !== r.json.session;
    C.tableSess = r.json.session; C.tableSaved = { store: C.store, table: C.table, sess: C.tableSess, code: code || (C.tableSaved && C.tableSaved.code) || '', at: Date.now() };
    lsSet('pc-table', C.tableSaved); C.tcode = ''; C.terr = '';
    if (C.sheet && C.sheet.type === 'tablecode') C.sheet = null;
    if (changed) pushNote('Table ' + C.table + ': new bill', 'The table was closed after the last guests paid, so your orders start a new bill.');
    renderC(); return !changed;
  }
  C.tableSess = null;
  if (r && r.json && r.json.needCode) { C.terr = code ? r.json.error : ''; C.sheet = { type: 'tablecode' }; renderC(); return false; }
  pushNote('Table ' + C.table, (r && r.json && r.json.error) || 'Could not reach the shop. Check the internet and try again.'); renderC(); return false;
}
function tableCodeSheetHTML() {
  return sheetBox('Table ' + C.table, `<p class="small">Welcome to ${esc(SHOPNAME())}. Type the 4-digit table code your server gave you, so your order comes to table ${C.table}.</p>
  <input class="inp" data-f="tcode" inputmode="numeric" maxlength="4" value="${esc(C.tcode || '')}" placeholder="0000" aria-label="Table code" style="font-size:28px;letter-spacing:10px;text-align:center">
  ${C.terr ? `<p class="small" style="color:var(--red)">${esc(C.terr)}</p>` : ''}`, `<button class="btn block" data-a="tablejoin">Start ordering</button>`);
}
const tableBill = (st, n, sess) => Object.values(S.orders).filter((o) => o.store === st && o.table === n && o.tableSess === sess && o.status !== 'cancelled');
async function loadTables(force) {
  if (!TABLES || ST.tablesBusy || (!force && ST.tablesAt && Date.now() - ST.tablesAt < 15000)) return;
  ST.tablesBusy = true; const g = ST.tablesGen = ST.tablesGen || 0; const r = await PosCraftDB.call('tables?store=' + encodeURIComponent(ST.store)).catch(() => null); ST.tablesBusy = false;
  if (r && r.ok && g === ST.tablesGen) { ST.tables = r.json; ST.tablesAt = Date.now(); if (ST.tab === 'tables') render(true); }
}
function tablesHTML() {
  loadTables();
  const list = ST.tables || [];
  if (!list.length) return '<div class="empty">Loading tables…</div>';
  return `<p class="smut" style="margin-top:0">Every order at a table goes on its bill. When the guests have paid, tap <b>Close table</b>: the bill ends and the next guests who scan start a new one${TCODE ? ' with a new code' : ''}. Print the table QR codes from Shop setup &gt; Table and store QR posters.</p>
  <div class="tgrid">${list.map((t) => { const os = tableBill(ST.store, t.table, t.session), tot = os.reduce((a, o) => a + o.total, 0), due = os.filter((o) => o.unpaid).reduce((a, o) => a + o.total, 0), cooking = os.filter((o) => ['paid', 'making', 'ready'].includes(o.status)).length;
    return `<div class="tcard ${os.length ? 'tbusy' : ''}"><div class="h"><b>Table ${t.table}</b><span class="smut">${os.length ? os.length + ' order(s)' : 'Free'}</span></div>
    ${TCODE ? `<div class="tc">Code <b>${esc(t.code)}</b></div>` : ''}
    ${os.length ? `<div class="smut">Bill ${baht(tot)}${due ? ` · <b style="color:var(--amber,#e0a63a)">to pay ${baht(due)}</b>` : ' · paid'}${cooking ? ' · ' + cooking + ' in the kitchen' : ''}</div>` : '<div class="smut">No orders yet</div>'}
    <button class="sbtn ${ST.closeArm === t.table ? 'warnb' : ''}" data-a="closetable" data-v="${t.table}">${ST.closeArm === t.table ? (due ? 'Tap again: mark paid and close' : 'Tap again to close') : 'Close table'}</button></div>`; }).join('')}</div>`;
}
async function closeTable(n) {
  n = +n; if (ST.closeArm !== n) { ST.closeArm = n; render(true); clearTimeout(ST.closeT); ST.closeT = setTimeout(() => { ST.closeArm = null; render(true); }, 5000); return; }
  ST.closeArm = null; const t = (ST.tables || []).find((x) => x.table === n); if (!t) return;
  for (const o of tableBill(ST.store, n, t.session)) if (o.unpaid) putOrder({ ...o, unpaid: false, paidAt: Date.now() });
  const r = await PosCraftDB.call('table/close', { method: 'POST', body: { store: ST.store, table: n } }).catch(() => null);
  if (r && r.ok) { ST.tablesGen = (ST.tablesGen || 0) + 1; ST.tables = ST.tables.map((x) => x.table === n ? r.json : x); ST.tablesAt = Date.now(); }
  render(true);
}""")
rep2("    case 'join': return joinSheetHTML();", "    case 'join': return joinSheetHTML();\n    case 'tablecode': return tableCodeSheetHTML();")
rep2("else if (f === 'rtext')", "else if (f === 'tcode') { C.tcode = val.replace(/\\D/g, '').slice(0, 4); }\n  else if (f === 'rtext')")
rep2("  joinverify: () => {", "  tablejoin: () => { tableJoin(C.tcode || ''); },\n  closetable: (v) => { closeTable(v); },\n  joinverify: () => {")
# the table link
rep2("C.splash = false; C.overlay = null; C.sheet = null; C.store = id; C.scanned = id; C.fulfil = 'pickup'; C.screen = 'menu';",
     """C.splash = false; C.overlay = null; C.sheet = null; C.store = id; C.scanned = id; C.fulfil = 'pickup'; C.screen = 'menu';
  const tm = location.hash.match(/[#&]t=(\\d{1,3})(?:&|$)/);
  if (TABLES && tm && +tm[1] >= 1 && +tm[1] <= TABLEN) {
    const n = +tm[1], sv = lsGet('pc-table', null);
    C.table = n; C.tableSaved = sv && sv.store === id && sv.table === n && Date.now() - (sv.at || 0) < 12 * 3600e3 ? sv : null;
    C.tableSess = C.tableSaved ? C.tableSaved.sess : null; tableJoin();
  } else C.table = null;""")
# checkout: a table order comes to the table, as soon as possible
rep2("  const sl = slotList(s.id, C.day);\n  const asapOk0", "  if (TABLES && C.table) { C.day = 0; C.slot = 'asap'; }\n  const sl = slotList(s.id, C.day);\n  const asapOk0")
rep2("const when = C.fulfil === 'pickup'\n    ?", "const when = TABLES && C.table ? `<div class=\"card\"><h4>Table ${C.table}</h4><div class=\"small\">We bring your order to your table. Order more any time: it all goes on one bill for table ${C.table}.</div></div>` : C.fulfil === 'pickup'\n    ?")
rep2("function startPay() {\n  const t = calc();\n  if (!C.cart.length) return;\n", "function startPay() {\n  const t = calc();\n  if (!C.cart.length) return;\n  if (TABLES && C.table && !C.tableOk) { tableJoin().then((ok) => { if (ok && C.tableSess) { C.tableOk = true; try { startPay(); } finally { C.tableOk = false; } } }); return; }\n")
rep2("pre: sched, unpaid: LIVEPAY && t.total > 0,", "pre: sched, unpaid: LIVEPAY && t.total > 0, table: TABLES && C.table ? C.table : null, tableSess: TABLES && C.table ? C.tableSess : null,")
# store screens show the table
rep2("  const b = [];\n  if (o.unpaid)", "  const b = [];\n  if (o.table) b.push('TABLE ' + o.table);\n  if (o.unpaid)")
rep2("ready: o.locker ? 'Ready · into locker' : d ? 'Packed' : 'Ready · call number', delivering: 'Hand to rider', done: d ? 'Delivered' : o.locker ? 'Collected' : 'Picked up' }[nx];",
     "ready: o.table ? 'Ready · take to table ' + o.table : o.locker ? 'Ready · into locker' : d ? 'Packed' : 'Ready · call number', delivering: 'Hand to rider', done: d ? 'Delivered' : o.table ? 'Served' : o.locker ? 'Collected' : 'Picked up' }[nx];")
rep2("${!d && !o.locker && o.status === 'ready' && o.pickupCode && o.channel !== 'pos' ?", "${!d && !o.locker && !o.table && o.status === 'ready' && o.pickupCode && o.channel !== 'pos' ?")
rep2("${o.fulfil === 'delivery' ? 'Delivery' : o.locker ? 'Locker' : 'Pickup'}</span></div>", "${o.table ? '<b style=\"font-size:1.25em\">Table ' + o.table + '</b>' : o.fulfil === 'delivery' ? 'Delivery' : o.locker ? 'Locker' : 'Pickup'}</span></div>")
rep2("${tab('pos', 'Counter POS')}", "${TABLES ? tab('tables', 'Tables') : ''}${tab('pos', 'Counter POS')}")
rep2("const inner = { queue: queueHTML,", "const inner = { tables: tablesHTML, queue: queueHTML,")
# the customer's order screen
rep2("${d ? 'Delivery' : o.locker ? 'Locker pickup' : 'Pickup'} · ${o.channel === 'line'", "${o.table ? 'Table ' + o.table : d ? 'Delivery' : o.locker ? 'Locker pickup' : 'Pickup'} · ${o.channel === 'line'")
rep2("<div class=\"lbl\">${d ? 'Order number' : 'Pickup number'}</div>", "<div class=\"lbl\">${o.table ? 'Table ' + o.table + ' · order number' : d ? 'Order number' : 'Pickup number'}</div>")
rep2("[o.unpaid ? 'Ordered' : 'Paid', 'Making', 'Ready', 'Picked up'];", "[o.unpaid ? 'Ordered' : 'Paid', 'Making', o.table ? 'On its way' : 'Ready', o.table ? 'Served' : 'Picked up'];")
rep2("const pickupCode = !d && !o.locker && ['paid', 'making', 'ready'].includes(o.status) ?", "const pickupCode = !d && !o.locker && !o.table && ['paid', 'making', 'ready'].includes(o.status) ?")
rep2("ready: o.locker ? 'In locker ' + (o.lockerNo || '') : 'Ready for pickup', delivering: 'On the way', done: d ? 'Delivered' : 'Picked up',", "ready: o.table ? 'On its way to table ' + o.table : o.locker ? 'In locker ' + (o.lockerNo || '') : 'Ready for pickup', delivering: 'On the way', done: d ? 'Delivered' : o.table ? 'Served' : 'Picked up',")
rep2('<div class="c">Pickup number <b style="font-size:20px">${esc(o.no)}</b>', '<div class="c">${o.table ? \'Table \' + o.table + \' · order\' : \'Pickup number\'} <b style="font-size:20px">${esc(o.no)}</b>')
rep2(".kiosk .stage{padding:0}", ".kiosk .stage{padding:0} .tgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}.tcard{background:var(--s-card);border:1px solid var(--s-line);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:6px}.tcard.tbusy{border-color:#e0a63a}.tcard .h{display:flex;justify-content:space-between;align-items:baseline}.tcard .h b{font-size:18px}.tcard .tc b{font-size:20px;letter-spacing:3px}.tcard .sbtn.warnb{background:#b4452f;color:#fff}")
rep2("<small>${C.fulfil === 'pickup' ? (C.slot === 'asap' ? 'Pickup as soon as possible'", "<small>${TABLES && C.table ? 'Served at table ' + C.table : C.fulfil === 'pickup' ? (C.slot === 'asap' ? 'Pickup as soon as possible'")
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
out = R / 'app'
(out / 'index.html').write_text(h)

m = re.search(r'const STORES = [^\n\[]*\[(.*?)\n\];', h, re.S)
stores = [{'id': i, 'name': n, 'th': t} for i, n, t in
          re.findall(r"\{ id: '([a-z0-9]+)', name: '([^']+)', th: '([^']+)'", m.group(1))]
(out / 'stores.json').write_text(json.dumps(stores, ensure_ascii=False, indent=1) + '\n')
print(f'app/index.html {len(h):,} bytes, {len(stores)} stores in app/stores.json')
