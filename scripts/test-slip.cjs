// Slip check test for POS Craft, against stand-ins for EasySlip, Thunder and SlipOK (no accounts needed). On a fresh install:
//   node scripts/mock-slip.cjs &
//   npx wrangler dev --var SLIP_EASYSLIP_URL:http://127.0.0.1:9922/easyslip --var SLIP_THUNDER_URL:http://127.0.0.1:9922/thunder --var SLIP_SLIPOK_URL:http://127.0.0.1:9922/slipok/
//   node scripts/test-slip.cjs http://localhost:8787
const B = (process.argv[2] || 'http://localhost:8787').replace(/\/$/, '');
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (c) console.log('PASS  ' + m); else { fails++; console.log('FAIL  ' + m); } };
const rnd = () => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
const api = (path, { method = 'GET', body, tok, dev } = {}) => fetch(B + '/api/' + path, {
  method, headers: { 'content-type': 'application/json', 'x-poscraft-device': dev || 'nodev-' + rnd(), ...(tok ? { authorization: 'Bearer ' + tok } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body) }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));
const RUN = rnd().slice(0, 6);
const pic = (ref, amount, recv = 1, pending = 0) => 'data:image/png;base64,' + Buffer.from(`SLIP|${RUN}${ref}|${amount}|${recv}|${pending}`).toString('base64');
const feedDoc = async (p, o) => { let since = 0, last; for (;;) { const r = await api('changes?since=' + since, o); for (const d of r.json.docs) if (d.p === p) last = d.d; since = r.json.rev; if (!r.json.more) return last; } };
let num = 300;
const place = async (dev, st, extra) => { num++; const o = { id: 'o' + rnd().slice(0, 10), no: 'A' + num, store: st, channel: 'web', fulfil: 'pickup', slot: 'asap', status: 'paid', createdAt: Date.now(),
  items: [{ itemId: 'thai-cheese', name: 'Thai Tea Cheese Foam', qty: 1, unit: 65, tops: [] }], subtotal: 65, discount: 0, fee: 0, svc: 0, vat: 0, total: 65, pay: 'promptpay', ...extra };
  const r = await api('doc/orders/' + o.id, { method: 'PUT', body: { data: o }, dev }); return r.status === 200 ? o : null; };
const slip = (dev, body) => api('slip', { method: 'POST', body, dev });

(async () => {
  const set = await api('setup', { method: 'POST', body: { password: 'slip-test-2027', device: 'Owner', shop: { name: 'Slip Cafe', stores: [{ name: 'Ari', h24: true }], testPay: false, promptpay: '0812345678' } } });
  const own = set.json.token, st = set.json.shop.stores[0].id;
  const code = (await api('pair/new', { method: 'POST', body: { name: 'Counter' }, tok: own })).json.code;
  const staff = (await api('pair', { method: 'POST', body: { code } })).json.token;
  ok((await api('slipcheck', { tok: own })).json.provider === '', 'a new shop has no slip check yet');
  ok((await api('slipcheck', { method: 'PUT', body: { provider: 'easyslip', key: 'good-key-1234' }, tok: staff })).status === 403, 'staff cannot set the slip check');
  ok((await api('slipcheck', { tok: staff })).status === 403, 'staff cannot read the slip check settings');
  const A = 'devA-' + rnd();
  const o0 = await place(A, st);
  ok((await slip(A, { order: o0.id, image: pic('R0', 65) })).status === 400, 'with no service picked, a slip is not checked online');

  // EasySlip
  ok((await api('slipcheck', { method: 'PUT', body: { provider: 'easyslip', key: 'bad key with spaces' }, tok: own })).status === 400, 'a key with spaces is refused');
  ok((await api('slipcheck', { method: 'PUT', body: { provider: 'easyslip' }, tok: own })).status === 400, 'EasySlip needs its API key');
  const e1 = await api('slipcheck', { method: 'PUT', body: { provider: 'easyslip', key: 'good-key-1234', checkAccount: true }, tok: own });
  const g1 = await api('slipcheck', { tok: own });
  ok(e1.status === 200 && g1.json.provider === 'easyslip' && g1.json.hint === '1234' && !JSON.stringify(g1.json).includes('good-key'), 'the owner saves EasySlip; Shop setup shows only the last 4 characters of the key');
  const ts = await api('slipcheck/test', { method: 'POST', tok: own });
  ok(ts.json.ok && ts.json.remaining === 247 && ts.json.plan === 'Start', 'Test connection: EasySlip accepts the key and shows the slips left and the plan');
  ok((await api('slipcheck/test', { method: 'POST', tok: staff })).status === 403, 'staff cannot run the test');
  await fetch('http://127.0.0.1:9922/admin/accounts?n=0');
  const tn = await api('slipcheck/test', { method: 'POST', tok: own });
  ok(!tn.json.ok && /no bank account/.test(tn.json.msg), 'Test connection warns when no bank account is added at the service but "only my account" is on');
  await fetch('http://127.0.0.1:9922/admin/accounts?n=1');
  const shopPub = await api('shop'), feed = JSON.stringify((await api('changes?since=0', { tok: staff })).json);
  ok(shopPub.json.slipCheck && shopPub.json.slipCheck.provider === 'easyslip' && !JSON.stringify(shopPub.json).includes('good-key') && !feed.includes('good-key') && !feed.includes('slipkey'), 'the key is in no answer: not the shop settings, not the live feed');
  ok((await slip(A, { order: o0.id, image: pic('R1', 50) })).json.slip === 'amount', 'EasySlip: a slip for ฿50 on a ฿65 order is refused');
  ok((await slip(A, { order: o0.id, image: pic('R2', 65, 0) })).json.slip === 'receiver', "EasySlip: a slip paid to someone else's account is refused");
  ok((await slip(A, { order: o0.id, image: pic('R3', 65, 1, 1) })).json.slip === 'later', 'EasySlip: a bank slip that is not ready yet says to try again in a few minutes');
  ok((await slip(A, { order: o0.id, image: 'data:image/png;base64,' + Buffer.from('not a slip').toString('base64') })).json.slip === 'slip', 'EasySlip: a picture with no transfer is refused');
  ok((await slip('devB-' + rnd(), { order: o0.id, image: pic('R4', 65) })).status === 403, "a phone cannot send a slip for someone else's order");
  const good = await slip(A, { order: o0.id, image: pic('R5', 65) });
  const paid0 = await feedDoc('orders/' + o0.id, { tok: staff });
  ok(good.status === 200 && paid0 && paid0.unpaid === false && paid0.pay === 'promptpay' && paid0.slip && paid0.slip.by === 'EasySlip', 'EasySlip: the right slip marks the order paid by PromptPay, slip checked');
  const o1 = await place(A, st);
  ok((await slip(A, { order: o1.id, image: pic('R5', 65) })).json.slip === 'dup', 'the same slip cannot pay a second order');
  ok((await slip(A, { order: o0.id, image: pic('R6', 65) })).status === 400, 'a paid order takes no more slips');

  // Thunder, and a wrong key
  await api('slipcheck', { method: 'PUT', body: { provider: 'thunder', key: 'wrong-key-9999' }, tok: own });
  const bad = await slip(A, { order: o1.id, image: pic('T1', 65) });
  const g2 = await api('slipcheck', { tok: own });
  ok(bad.status === 502 && bad.json.slip === 'shop' && g2.json.lastError && /UNAUTHORIZED|401/.test(g2.json.lastError.code + g2.json.lastError.status), 'a wrong key tells the customer to show the slip at the counter, and Shop setup shows what went wrong');
  const tw = await api('slipcheck/test', { method: 'POST', tok: own });
  ok(!tw.json.ok && /key is not right/.test(tw.json.msg) && /key is not right/.test((await api('slipcheck', { tok: own })).json.lastError.msg), 'Test connection: Thunder with a wrong key says the key is not right');
  await api('slipcheck', { method: 'PUT', body: { provider: 'thunder', key: 'good-key-1234' }, tok: own });
  ok((await api('slipcheck/test', { method: 'POST', tok: own })).json.ok, 'Test connection: Thunder with the right key passes');
  const t2 = await slip(A, { order: o1.id, image: pic('T2', 65) });
  ok(t2.status === 200 && !(await api('slipcheck', { tok: own })).json.lastError, 'Thunder: after the owner pastes the right key, the slip goes through and the error clears');
  const keep = await api('slipcheck', { method: 'PUT', body: { provider: 'thunder', checkAccount: false }, tok: own });
  ok(keep.status === 200 && keep.json.hint === '1234', 'changing a setting without a new key keeps the saved key');

  // SlipOK
  ok((await api('slipcheck', { method: 'PUT', body: { provider: 'slipok', key: 'good-key-1234' }, tok: own })).status === 400, 'SlipOK needs its Branch ID');
  ok((await api('slipcheck', { method: 'PUT', body: { provider: 'slipok', key: 'good-key-1234', branch: '12345' }, tok: own })).status === 200, 'the owner saves SlipOK with a Branch ID');
  const tk = await api('slipcheck/test', { method: 'POST', tok: own });
  ok(tk.json.ok && tk.json.remaining === 380, 'Test connection: SlipOK accepts the key and Branch ID and shows the slips left');
  await api('slipcheck', { method: 'PUT', body: { provider: 'slipok', branch: '99999' }, tok: own });
  ok(/Branch ID/.test((await api('slipcheck/test', { method: 'POST', tok: own })).json.msg), 'Test connection: a wrong SlipOK Branch ID is named as the problem');
  await api('slipcheck', { method: 'PUT', body: { provider: 'slipok', branch: '12345' }, tok: own });
  const o2 = await place(A, st);
  ok((await slip(A, { order: o2.id, image: pic('K1', 60) })).json.slip === 'amount', 'SlipOK: a wrong amount is refused');
  ok((await slip(A, { order: o2.id, image: pic('K2', 65, 0) })).json.slip === 'receiver', "SlipOK: a slip to another account is refused");
  ok((await slip(A, { order: o2.id, image: pic('K3', 65) })).status === 200, 'SlipOK: the right slip marks the order paid');
  const o3 = await place(A, st);
  ok((await slip(A, { order: o3.id, image: pic('K3', 65) })).json.slip === 'dup', 'SlipOK: a used slip is refused');

  // a restaurant table's bill, paid with one slip
  await api('shop', { method: 'PUT', body: { ...(await api('shop')).json, kind: 'restaurant', tables: 4, tableCode: false }, tok: own });
  const G = 'devG-' + rnd(), jn = await api('table/join', { method: 'POST', body: { store: st, table: 2 }, dev: G });
  const dish = { items: [{ itemId: 'som-tam', name: 'Papaya Salad', qty: 1, unit: 99, tops: [] }], subtotal: 99, total: 99, table: 2, tableSess: jn.json.session };
  const b1 = await place(G, st, dish), b2 = await place('devH-' + rnd(), st, dish);
  ok((await slip(G, { store: st, table: 2, session: 'ffffffffffffffff', image: pic('B0', 198) })).status === 409, 'a slip for a table needs that table\'s open bill');
  const tb = await slip(G, { store: st, table: 2, session: jn.json.session, image: pic('B1', 198) });
  const p1 = await feedDoc('orders/' + b1.id, { tok: staff }), p2 = await feedDoc('orders/' + b2.id, { tok: staff });
  ok(tb.status === 200 && p1.unpaid === false && p2.unpaid === false, "one ฿198 slip pays the whole table's bill (two phones' orders)");

  // turning it off
  ok((await api('slipcheck', { method: 'PUT', body: { provider: '' }, tok: own })).status === 200 && !(await api('shop')).json.slipCheck, 'the owner can turn the slip check off');
  console.log(`${n - fails}/${n} slip checks passed`); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL  test crashed: ' + e.message); process.exit(1); });
