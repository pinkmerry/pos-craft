// Security checks for POS Craft, straight against the shop API (no browser). Run on a fresh, empty install:
//   npx wrangler dev        (or: npm start)
//   node scripts/test-security.cjs http://localhost:8787
// Each check is something a customer phone, a stranger or a stale tablet once could do, and must not.
const B = (process.argv[2] || 'http://localhost:8787').replace(/\/$/, '');
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (c) console.log('PASS  ' + m); else { fails++; console.log('FAIL  ' + m); } };
const rnd = () => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
const api = (path, { method = 'GET', body, tok, dev } = {}) => fetch(B + '/api/' + path, {
  method, headers: { 'content-type': 'application/json', 'x-poscraft-device': dev || 'nodev-' + rnd(), ...(tok ? { authorization: 'Bearer ' + tok } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body) }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));
const put = (p, data, o) => api('doc/' + p, { method: 'PUT', body: { data }, ...o });
const send = (o, dev) => put('orders/' + o.id, o, { dev });
const feed = async (o) => { const all = []; let since = 0; for (;;) { const r = await api('changes?since=' + since, o); all.push(...r.json.docs); since = r.json.rev; if (!r.json.more) return all; } };
const docOf = async (p, o) => { const d = (await feed(o)).filter((x) => x.p === p).pop(); return d && d.d; };
let num = 100;
const order = (st, extra) => { const unit = 129, qty = 1; num++;
  return { id: 'o' + rnd().slice(0, 10), no: 'A' + num, store: st, channel: 'web', fulfil: 'pickup', slot: 'asap', status: 'paid', createdAt: Date.now(),
    items: [{ itemId: 'pad-thai', name: 'Pad Thai', qty, unit, tops: [] }], subtotal: unit * qty, discount: 0, fee: 0, svc: 0, vat: 0, total: unit * qty, pay: 'counter', ...extra }; };

(async () => {
  const PW = 'sec-test-2027';
  const set = await api('setup', { method: 'POST', body: { password: PW, device: 'Owner', shop: { name: 'Sec Test', stores: [{ name: 'Ari', h24: true }], kind: 'restaurant', tables: 4, tableCode: true, testPay: false, rewards: true } } });
  ok(set.status === 200, 'a fresh shop is set up as a restaurant with 4 tables, codes and real payments');
  const own = set.json.token, st = set.json.shop.stores[0].id;
  const code = (await api('pair/new', { method: 'POST', body: { name: 'Kitchen' }, tok: own })).json.code;
  const staff = (await api('pair', { method: 'POST', body: { code } })).json.token;
  ok(!!staff, 'a kitchen tablet is connected as staff');

  // 1. a customer order cannot carry what only the shop sets, and is printed safely
  const A = 'devA-' + rnd(), oa = order(st, { lockerNo: '<img src=x onerror=alert(1)>', lockerCode: 'x', awarded: true, doneBy: 'x', paidAt: 1 });
  const r1 = await put('orders/' + oa.id, oa, { dev: A });
  const s1 = await docOf('orders/' + oa.id, { tok: staff });
  ok(r1.status === 200 && s1 && s1.lockerNo === undefined && s1.lockerCode === undefined && !s1.awarded && !s1.paidAt, 'a customer order is saved without locker, award and paid fields it sent');
  ok(s1 && s1.unpaid === true, 'with test mode off, a new customer order waits for staff to mark it paid');
  ok((await send(order('<b>x</b>'), A)).status === 400, 'an order for a branch that is not in the shop is refused');

  // 2. no free orders: a discount needs a real coupon on the phone's own member card, points need real points
  const free = order(st); free.discount = free.subtotal; free.total = 0;
  ok((await put('orders/' + free.id, free, { dev: A })).status === 400, 'an order with a made-up discount (total ฿0) is refused');
  const pts = order(st, { memberId: 'm-guestA1', ptsUsed: 50, ptsVal: 50 }); pts.total = pts.subtotal - 50;
  ok((await put('orders/' + pts.id, pts, { dev: A })).status === 400, 'an order that spends points the phone does not have is refused');

  // 3. member cards: no extra coupons, points only once per finished order
  const mA = 'm-guestA1';
  const j = await put('members/' + mA, { id: mA, name: 'A', joined: true, points: 0, life: 0, stamps: 0, wallet: 0, coupons: [{ key: 'k1', id: 'welcome', used: false }, { key: 'k2', id: 'stamp', used: false }] }, { dev: A });
  const c1 = await docOf('members/' + mA, { dev: A });
  ok(j.status === 200 && c1 && c1.coupons.length === 0, 'a phone cannot give itself coupons (welcome or a stamp-card drink it did not earn)');
  const po = order(st, { memberId: mA, customer: mA, ptsEarn: 1 });
  await put('orders/' + po.id, po, { dev: A });
  const doneO = await docOf('orders/' + po.id, { tok: staff });
  await put('orders/' + po.id, { ...doneO, status: 'done', unpaid: false }, { tok: staff });
  let card = await docOf('members/' + mA, { dev: A });
  await put('members/' + mA, { ...card, points: 1, life: 1, got: { [po.id]: 1 } }, { dev: A });
  card = await docOf('members/' + mA, { dev: A });
  ok(card.points === 1, 'a finished order gives its point once (' + card.points + ')');
  for (let i = 0; i < 4; i++) {
    await put('members/' + mA, { ...card, got: {} }, { dev: A });
    card = await docOf('members/' + mA, { dev: A });
    await put('members/' + mA, { ...card, points: card.points + 1, got: { [po.id]: 1 } }, { dev: A });
    card = await docOf('members/' + mA, { dev: A });
  }
  ok(card.points === 1, 'clearing and re-adding the same order does not earn it again (' + card.points + ' point)');
  ok(card._got && card._got[po.id], 'the server keeps its own list of orders the card already earned from');

  // 4. a table's session is not handed to other phones, so the table code cannot be skipped
  const tables = (await api('tables', { tok: staff })).json, t2 = tables.find((t) => t.table === 2);
  const G = 'devG-' + rnd();
  const jn = await api('table/join', { method: 'POST', body: { store: st, table: 2, code: t2.code }, dev: G });
  ok(jn.status === 200 && jn.json.tag && jn.json.tag !== jn.json.session, 'joining a table with its code gives the session and a separate tag');
  const go = order(st, { table: 2, tableSess: jn.json.session });
  await put('orders/' + go.id, go, { dev: G });
  const X = 'devX-' + rnd(), seen = (await feed({ dev: X })).find((d) => d.p === 'orders/' + go.id);
  ok(seen && seen.d && !seen.d.tableSess && seen.d.tableTag === jn.json.tag, "another phone sees table 2's order with only the tag, not the session");
  ok((await api('table/join', { method: 'POST', body: { store: st, table: 2 }, dev: X })).status === 403, 'joining table 2 without its code is still refused');
  const mineSeen = (await feed({ dev: G })).find((d) => d.p === 'orders/' + go.id);
  ok(mineSeen && mineSeen.d.tableSess === jn.json.session, 'the phone that placed it still sees its own session');

  // 5. a stale copy from a slow tablet does not undo Mark paid or move an order back
  const paidCopy = await docOf('orders/' + go.id, { tok: staff });
  await put('orders/' + go.id, { ...paidCopy, unpaid: false, paidAt: Date.now(), pay: 'cash', status: 'making' }, { tok: staff });
  await put('orders/' + go.id, { ...paidCopy, items: paidCopy.items.map((l) => ({ ...l, done: true })) }, { tok: staff });
  const after = await docOf('orders/' + go.id, { tok: staff });
  ok(after.unpaid === false && after.pay === 'cash' && after.status === 'making' && after.items[0].done, 'a kitchen tick sent from an older copy keeps Mark paid and the status, and adds the tick');

  // 6. Close table closes the bill the screen showed, with how it was paid
  const late = order(st, { table: 2, tableSess: jn.json.session });
  await put('orders/' + late.id, late, { dev: G });
  const cl1 = await api('table/close', { method: 'POST', body: { store: st, table: 2, ids: [go.id], pay: 'promptpay' }, tok: staff });
  ok(cl1.status === 409, 'Close table stops when an order came in that the screen did not show');
  const shp = (await api('shop')).json;
  const shrink = await api('shop', { method: 'PUT', body: { ...shp, tables: 1 }, tok: own });
  ok(shrink.status === 409 && /Table 2/.test(shrink.json.error), 'the owner cannot remove a table that still has an open bill');
  const cl2 = await api('table/close', { method: 'POST', body: { store: st, table: 2, ids: [go.id, late.id], pay: 'promptpay' }, tok: staff });
  const lateAfter = await docOf('orders/' + late.id, { tok: staff });
  ok(cl2.status === 200 && lateAfter.tableClosed && !lateAfter.unpaid && lateAfter.pay === 'promptpay', 'Close table marks the bill paid and keeps how it was paid (PromptPay)');

  // 7. only the owner changes the home page slides; colours on the menu are colours
  ok((await put('config/slide1', { on: true, t: 'Hi', s: '', img: '' }, { tok: staff })).status === 403, 'staff cannot change the home page slides');
  ok((await put('config/slide1', { on: true, t: 'Matcha week', s: 'New', img: '' }, { tok: own })).status === 200, 'the owner can');
  const g1 = await api('doc/config/slide1');
  ok(g1.status === 200 && g1.json.d && g1.json.d.t === 'Matcha week', 'Shop setup reads one slide directly, however many orders the shop has');
  ok((await api('doc/orders/' + go.id)).status === 403, 'orders cannot be read one at a time without the changes feed rules');
  await put('menu/x-evil', { id: 'x-evil', name: 'Evil', p: 50, c: 'red"/><img src=x onerror=alert(1)>', t: '#fff' }, { tok: staff });
  const ev = await docOf('menu/x-evil', { dev: X });
  ok(ev && ev.c === undefined && ev.t === '#fff', 'a menu colour that is not a colour is dropped');

  // 8. every line is priced from the menu: built-in prices, the owner's own price edits and dishes, sizes and toppings
  const cheap = order(st); cheap.items[0].unit = 1; cheap.subtotal = 1; cheap.total = 1;
  const rc = await put('orders/' + cheap.id, cheap, { dev: A });
  ok(rc.status === 400 && /Pad Thai with Prawns costs 129 baht/.test(rc.json.error), 'an order that says Pad Thai costs ฿1 is refused with the real price');
  ok((await send(order(st), A)).status === 200, 'the same order at the menu price (฿129) goes through');
  await put('menu/pad-thai', { id: 'pad-thai', name: 'Pad Thai with Prawns', p: 139, snack: true, dish: true, cat: 'rec' }, { tok: staff });
  ok((await send(order(st), A)).status === 400, 'after the owner raises Pad Thai to ฿139, an order at the old ฿129 is refused');
  const at139 = order(st); at139.items[0].unit = 139; at139.subtotal = 139; at139.total = 139;
  ok((await put('orders/' + at139.id, at139, { dev: A })).status === 200, 'an order at the new ฿139 goes through');
  await put('menu/x-platter', { id: 'x-platter', name: 'Seafood Platter', p: 1290, snack: true, dish: true, cat: 'main', custom: true }, { tok: staff });
  const pl = order(st); pl.items = [{ itemId: 'x-platter', name: 'Seafood Platter', qty: 2, unit: 1290, tops: [] }]; pl.subtotal = 2580; pl.total = 2580;
  ok((await put('orders/' + pl.id, pl, { dev: A })).status === 200, "the owner's own dish (Seafood Platter, ฿1,290) is priced from the menu too");
  await put('menu/x-platter', { id: 'x-platter', name: 'Seafood Platter', p: 1290, snack: true, dish: true, cat: 'main', custom: true, hidden: true }, { tok: staff });
  ok((await send({ ...pl, id: 'o' + rnd().slice(0, 10) }, A)).status === 400, 'a hidden dish cannot be ordered');
  const ghost = order(st); ghost.items[0].itemId = 'x-nothing';
  ok((await put('orders/' + ghost.id, ghost, { dev: A })).status === 400, 'an item that is not on the menu cannot be ordered');
  await put('config/store', { paused: {}, busy: {}, cap: 12, soldOut: { 'pad-thai': true }, coupOff: {}, prep: {} }, { tok: staff });
  const so = order(st); so.items[0].unit = 139; so.subtotal = 139; so.total = 139;
  ok((await put('orders/' + so.id, so, { dev: A })).status === 400, 'a sold-out dish cannot be ordered');
  await put('config/store', { paused: { [st]: true }, busy: {}, cap: 12, soldOut: {}, coupOff: {}, prep: {} }, { tok: staff });
  const pa = order(st); pa.items[0].unit = 139; pa.subtotal = 139; pa.total = 139;
  ok((await put('orders/' + pa.id, pa, { dev: A })).status === 400, 'while online orders are paused, a phone cannot order');
  await put('config/store', { paused: {}, busy: {}, cap: 12, soldOut: {}, coupOff: {}, prep: {} }, { tok: staff });
  // a cafe: large size, oat milk and toppings
  await api('shop', { method: 'PUT', body: { ...(await api('shop')).json, kind: 'cafe' }, tok: own });
  const cafe = (unit, line) => { const o = order(st); o.items = [{ itemId: 'jasmine-snow', name: 'Jasmine Snow Milk Tea', qty: 1, unit, size: 'L', milk: 'oat', tops: ['boba', 'cheese'], ...line }]; o.subtotal = unit; o.total = unit; return o; };
  ok((await send(cafe(69 + 15 + 15 + 10 + 20), A)).status === 200, 'a large Jasmine Snow with oat milk, boba and cheese foam at ฿129 goes through');
  ok((await send(cafe(69), A)).status === 400, 'the same drink priced as a plain ฿69 one is refused');
  ok((await send(cafe(69 + 15 + 15 + 10, { tops: ['boba', 'gold-leaf'] }), A)).status === 400, 'a topping that is not on the menu is refused');

  // 9. sign-in: wrong passwords slow down one network address only
  for (let i = 0; i < 8; i++) await api('login', { method: 'POST', body: { password: 'wrong-' + i } });
  ok((await api('login', { method: 'POST', body: { password: PW } })).status === 429, 'after 8 wrong passwords this address waits');
  const big = await fetch(B + '/api/pair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"code":"' + 'A'.repeat(1600 * 1024) + '"}' });
  ok(big.status === 413, 'a body bigger than 1.5 MB is refused');

  console.log(`${n - fails}/${n} security checks passed`); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL  test crashed: ' + e.message); process.exit(1); });
