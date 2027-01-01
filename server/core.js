/* POS Craft shop API. One file, the same on every cloud.
   It runs on Cloudflare Workers, Netlify Functions, Vercel Functions and plain Node (Docker), because it only uses
   web-standard Request, Response and crypto.subtle. Where the data lives is a "store" (see stores.js):
   Cloudflare D1, SQLite on disk, or Supabase.

   Who can do what
   - Anyone (a customer phone): read the menu, shop settings and store status; place an order; see and cancel their own
     orders; keep their own member card. Other people's orders come back with names, notes and pickup codes removed,
     so the phone can still work out the queue and wait time.
   - Staff (a shop device joined with a "Connect device" code): everything on the store screens.
   - Owner (signed in with the shop password): staff rights plus shop settings, devices and password.

   Endpoints (all JSON, under /api):
     GET  status            what database is connected, whether the shop is set up
     POST setup             first run: shop name, branches, owner password
     POST login | logout    owner password
     GET  me                who this device is
     GET  shop | PUT shop   shop name and branches
     POST pair/new          owner: make a one-time code to connect a device
     POST pair              a device swaps that code for its own key
     GET  devices | DELETE devices/<id>
     GET  staff | POST staff | DELETE staff/<id>   owner: the shop's staff; each joins with a code made for them
     POST table/join        a customer at a restaurant table (with the table code, if the shop uses one)
     GET  tables | POST table/close   staff: the tables, their codes and open sessions; close one after it paid
     POST table/call        a guest calls a server or asks for the bill · POST table/ack (staff) clears it
     POST password          owner: change password
     GET  receipt?o=&k= | receipt?bill=<store>.<table>.<session>   an online receipt (one order, or a table's bill)
     GET  sales?store=&from=&to=   staff: orders between two times, for the sales dashboard
     POST line/login        a customer signed in with LINE (LIFF): the server checks the ID token with LINE and gives
                            the phone a key that is the same on every phone this LINE account uses
     GET  line/customers    owner: customers who signed in with LINE
     POST line/richmenu     owner: put the shop's rich menu on its LINE account (Messaging API token, used once)
     GET  changes?since=N   everything that changed after revision N
     PUT  doc/<coll>/<id> | DELETE doc/<coll>/<id>
*/

import { BASE_MENUS, TOPS, RESTAURANT_CATS } from './menu-base.js';

export const VERSION = '0.7.1';
const PUBLIC = ['orders', 'members', 'menu', 'config', 'shop'];
const MAX_DOC = 300 * 1024;
/* the rich menu picture is the biggest thing a phone sends (about 1 MB as text) */
const MAX_BODY = 1500 * 1024;
async function readCapped(req, max) {
  if (!req.body || !req.body.getReader) { const t = await req.text().catch(() => ''); return t.length > max ? false : t; }
  const rd = req.body.getReader(), parts = []; let n = 0;
  for (;;) {
    const { done, value } = await rd.read().catch(() => ({ done: true }));
    if (done) break;
    n += value.length; if (n > max) { rd.cancel().catch(() => {}); return false; }
    parts.push(value);
  }
  const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  return new TextDecoder().decode(all);
}
const SESSION_DAYS = 180;
const PAIR_MIN = 15;
const enc = new TextEncoder();

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' },
});
const fail = (status, error, extra) => json({ error, ...(extra || {}) }, status);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const rand = (n = 32) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = (n = 8) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map((b) => CODE_ABC[b % CODE_ABC.length]).join(''); };
const sameText = (a, b) => { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

/* Workers allow at most 100,000 PBKDF2 rounds, so every cloud uses that */
async function hashPw(pw, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100000 }, key, 256);
  return hex(bits);
}

/* what a customer phone may see of someone else's order: enough for the queue and wait time, nothing personal */
const PRIVATE_ORDER = ['customer', 'memberId', 'note', 'addr', 'addrId', 'etax', 'group', 'pickupCode', 'phone', 'name', 'level',
  'couponKey', 'couponId', 'ptsEarn', 'ptsUsed', 'ptsVal', 'pay', 'cancelWhy', 'refund', 'tel', 'email', 'lineName', 'rider', 'rk',
  /* the table's session is the key to its bill: other phones get only a tag that matches it (see tableTag) */
  'tableSess', 'lockerCode', 'doneBy', 'awarded'];
/* a tag for a table's session: phones at the same table see the same tag, but the tag cannot be used to order or open the bill */
const tagCache = new Map();
async function tableTag(sess) {
  if (!sess) return undefined;
  let t = tagCache.get(sess);
  if (!t) { t = (await sha('t:' + sess)).slice(0, 16); if (tagCache.size > 5000) tagCache.clear(); tagCache.set(sess, t); }
  return t;
}
function redactOrder(o) {
  if (!o || typeof o !== 'object') return o;
  const r = { ...o };
  for (const k of PRIVATE_ORDER) delete r[k];
  r.customer = null;
  if (Array.isArray(r.items)) r.items = r.items.map((l) => { const x = { ...l }; delete x.who; delete x.note; return x; });
  return r;
}

/* A customer phone writes its own order, so the server checks that the money adds up the same way the app works it out:
   lines, subtotal, service charge, VAT and total (one baht of rounding is fine). The shop's screens also mark a line
   whose price does not match the menu. */
const num = (v) => (Number.isFinite(+v) ? +v : NaN);
function checkGuestOrder(d, shop) {
  if (!Array.isArray(d.items) || !d.items.length || d.items.length > 60) return 'An order needs 1 to 60 items.';
  if (!shop.stores.some((x) => x.id === d.store)) return 'That branch is not in this shop. Reload the page.';
  /* numbers are numbers and the few choices are one of their values, because the shop's screens print them */
  for (const k of ['total', 'subtotal', 'fee', 'discount', 'ptsVal', 'ptsUsed', 'ptsEarn', 'svc', 'vat', 'svcPct', 'vatPct', 'createdAt', 'slot']) if (d[k] != null && d[k] !== 'asap') d[k] = Number.isFinite(+d[k]) ? +d[k] : 0;
  if (d.table != null) d.table = Number.isFinite(+d.table) ? +d.table : -1;
  if (!['line', 'web'].includes(d.channel)) d.channel = 'web';
  d.fulfil = 'pickup';
  for (const l of d.items) if (l && typeof l === 'object') { l.qty = num(l.qty); l.unit = num(l.unit); if (l.sugar != null) l.sugar = Number.isFinite(+l.sugar) ? +l.sugar : 100; }
  let sub = 0;
  for (const l of d.items) {
    if (!l || typeof l !== 'object' || typeof l.name !== 'string' || l.name.length > 80) return 'An item has no name.';
    const q = num(l.qty), u = num(l.unit);
    if (!Number.isInteger(q) || q < 1 || q > 99 || !(u >= 0 && u <= 100000)) return 'An item has a wrong amount or price.';
    sub += q * u;
  }
  if (typeof d.no !== 'string' || !/^[A-Z]\d{3,5}$/.test(d.no)) return 'The order number is not right.';
  if (d.note != null && (typeof d.note !== 'string' || d.note.length > 300)) return 'The note is too long.';
  const fee = num(d.fee || 0), disc = num(d.discount || 0), pts = num(d.ptsVal || 0), total = num(d.total), subtotal = num(d.subtotal);
  if (!(fee >= 0 && fee <= 500 && disc >= 0 && pts >= 0 && total >= 0) || Math.abs(subtotal - sub) > 0.01) return 'The order total does not add up.';
  if (disc + pts > sub + fee + 0.01) return 'The discount is more than the order.';
  const svcP = +shop.serviceCharge || 0, vatP = +shop.vatRate || 0, add = !!shop.vatAdded && vatP > 0;
  const base = Math.max(0, sub + fee - disc - pts), svc = svcP ? Math.round(base * svcP / 100) : 0, pre = base + svc;
  const want = add ? pre + Math.round(pre * vatP / 100) : pre;
  if (Math.abs(want - total) > 1 || Math.abs((num(d.svc) || 0) - svc) > 1) return 'The order total does not add up. Reload the page and try again.';
  const most = shop.rewards === false ? 0 : shop.kind === 'restaurant' ? Math.floor(total / (+shop.bahtPerPoint || 100)) : 0;
  if (num(d.ptsEarn || 0) > most) return 'Too many points for this order.';
  return null;
}
/* what a customer phone may change on its own order after placing it */
const GUEST_ORDER_KEYS = ['rating', 'etax', 'status', 'cancelWhy', 'no', 'renumbered'];
/* what the shop's own screens set on an order: a customer phone cannot send these on a new order */
const SHOP_ORDER_KEYS = ['lockerNo', 'lockerCode', 'lockerFull', 'rider', 'doneBy', 'awarded', 'tableClosed', 'paidAt', 'renumbered', 'tableTag', 'refund', 'slip'];
const HEX = /^#[0-9a-fA-F]{3,8}$/;
/* the order statuses in the order they happen; a stale copy on a slow tablet must not move an order back */
const STEP = { paid: 1, making: 2, ready: 3, delivering: 4, done: 5, cancelled: 6 };
/* a shop screen writes the whole order. Keep what another screen already settled, so a kitchen tick sent from an older
   copy does not undo Mark paid, Close table or a later status. */
function mergeStaffOrder(cur, d) {
  if (!cur) return d;
  if (!cur.unpaid) { d.unpaid = false; if (cur.paidAt) d.paidAt = cur.paidAt; if (cur.pay && cur.pay !== 'counter') d.pay = cur.pay; }
  if (cur.tableClosed) d.tableClosed = cur.tableClosed;
  if ((STEP[cur.status] || 0) > (STEP[d.status] || 0) && d.status !== 'cancelled') d.status = cur.status;
  if (cur.status === 'cancelled') d.status = 'cancelled';
  d.times = { ...(cur.times || {}), ...(d.times || {}) };
  if (Array.isArray(cur.items) && Array.isArray(d.items) && cur.items.length === d.items.length)
    d.items = d.items.map((l, i) => (l && cur.items[i] && cur.items[i].done && l.name === cur.items[i].name ? { ...l, done: true } : l));
  if (cur.awarded) d.awarded = true;
  if (cur.slip) d.slip = cur.slip;
  return d;
}
/* points, stamps, coupons and the wallet on a member card: a phone may spend them, and add only what its own finished
   orders earned (and points its cancelled orders gave back). The shop's screens can set anything. */
async function guardMember(store, id, data, cur, devOwner, shop) {
  const c = (cur && !cur.deleted && cur.data) || {};
  const day = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  /* _got is the server's own list of orders this card already earned from; the phone cannot clear it to earn twice */
  const claimed = { ...(c.got || {}), ...(c._got || {}) };
  data.got = data.got && typeof data.got === 'object' ? data.got : {};
  const gotNew = Object.keys(data.got).filter((k) => !claimed[k]).slice(0, 30);
  let earn = 0, cupsNew = 0;
  for (const oid of gotNew) {
    const r = await store.get('orders/' + oid.replace(/[^A-Za-z0-9_.:-]/g, ''));
    const o = r && !r.deleted && r.data;
    if (o && r.owner === devOwner && o.status === 'done' && o.memberId === id) { claimed[oid] = 1; earn += Math.max(0, +o.ptsEarn || 0); cupsNew += (o.items || []).reduce((a, l) => a + (+l.qty || 0), 0); }
    else delete data.got[oid];
  }
  const ids = Object.keys(claimed); data._got = Object.fromEntries(ids.slice(-3000).map((k) => [k, 1]));
  /* points that came back from the card's own cancelled orders (refund), once each */
  const refd = { ...(c._ref || {}) }; let back = 0;
  if ((+data.points || 0) > (+c.points || 0) + earn) {
    for (const r of await store.findOrders({ owner: devOwner })) {
      const o = r.data;
      if (o && o.status === 'cancelled' && o.memberId === id && +o.ptsUsed > 0 && !refd[r.id]) { refd[r.id] = 1; back += +o.ptsUsed; }
    }
  }
  data._ref = refd; earn += back;
  /* a real shop gives points and stamps only for finished orders (no check-in or rating points), so there is no daily extra */
  const used = c._bonus && c._bonus.day === day ? +c._bonus.used || 0 : 0, slack = 0;
  const p0 = +c.points || 0, l0 = +c.life || 0, p1 = Math.max(0, +data.points || 0);
  const extra = Math.max(0, p1 - p0 - earn);
  data.points = Math.min(p1, p0 + earn + slack);
  data.life = Math.min(Math.max(0, +data.life || 0), l0 + earn + slack);
  data._bonus = { day, used: used + Math.min(extra, slack) };
  data.stamps = Math.min(Math.max(0, +data.stamps || 0), (+c.stamps || 0) + cupsNew);
  /* coupons: a phone keeps the ones it had (it may mark them used) and adds only stamp-card free drinks it earned */
  const cc = Array.isArray(c.coupons) ? c.coupons.filter((x) => x && typeof x === 'object') : [], had = new Map(cc.map((x) => [x.key, x]));
  const nc = (Array.isArray(data.coupons) ? data.coupons : []).filter((x) => x && typeof x === 'object' && typeof x.key === 'string');
  let more = Math.floor(((+c.stamps || 0) + cupsNew) / Math.max(2, (shop && +shop.stampGoal) || 10));
  data.coupons = nc.filter((x) => { const o = had.get(x.key); if (o) { if (o.used) x.used = true; x.id = o.id; return true; } if (x.id === 'stamp' && more > 0) { more--; x.used = false; return true; } return false; }).slice(0, 200);
  if (shop && shop.testPay === false) data.wallet = Math.min(Math.max(0, +data.wallet || 0), +c.wallet || 0);
  return data;
}

/* Every line of a customer's order is priced again here, the same way the app prices it: the item's price from the menu
   (the built-in menu with the shop's own edits and dishes), plus a large size, oat milk and toppings where the item
   offers them. A line that does not match is refused with the right price, so the phone can reload and show it.
   Hidden, deleted and sold-out items, and a paused shop, are refused too. */
async function checkPrices(store, d, shop) {
  const kind = shop.kind === 'restaurant' ? 'restaurant' : 'cafe';
  const menu = new Map((BASE_MENUS[kind] || []).map((m) => [m.id, m]));
  const kindOf = (m) => m.kind || (m.dish || m.glass || RESTAURANT_CATS.includes(m.cat) ? 'restaurant' : 'cafe');
  for (const r of await store.list('menu')) {
    const m = r.data; if (!m || typeof m !== 'object' || !m.id) continue;
    const b = menu.get(m.id);
    if (b) menu.set(m.id, { ...b, ...m }); else if (/^x-/.test(m.id) && kindOf(m) === kind) menu.set(m.id, m);
  }
  const cfg = (await store.get('config/store'))?.data || {};
  if (cfg.paused && cfg.paused[d.store]) return 'The shop paused online orders just now. Your order was not placed.';
  const opt = (m, k) => !m.opt || m.opt[k] !== false;
  for (const l of d.items) {
    const m = menu.get(String(l.itemId || ''));
    if (!m || m.hidden || m.deleted) return String(l.name || 'An item').slice(0, 60) + ' is not on the menu any more. Reload the page and try again.';
    if (cfg.soldOut && cfg.soldOut[m.id]) return m.name + ' just sold out. Take it out of your order and try again.';
    let want = +m.p;
    if (m.snack) { l.size = 'R'; l.tops = []; l.milk = ''; }
    else {
      if (l.size !== 'L' || !opt(m, 'size')) l.size = 'R'; else want += 15;
      if (l.milk === 'oat' && m.milk) { if (!m.oat) want += 15; } else if (l.milk && !m.milk) l.milk = '';
      if (!opt(m, 'tops')) l.tops = [];
      for (const t of l.tops || []) { const x = TOPS.find((y) => y.id === t); if (!x) return 'A topping on ' + m.name + ' is not on the menu any more. Reload the page and try again.'; want += x.p; }
    }
    if (!(Math.abs(want - l.unit) <= 0.01)) return m.name + ' costs ' + want + ' baht now (your order said ' + l.unit + '). Reload the page and try again.';
    l.name = m.name;
  }
  return null;
}

/* A new order that uses a coupon or points: the coupon must be an unused one on the member card of the phone that
   orders (in a real shop that is the stamp card's free drink, worth at most one item), and the points must be there.
   Both are used up on the card at once, so the same coupon or points cannot pay for two orders. */
async function useRewards(store, d, devOwner, shop) {
  const disc = +d.discount || 0, pv = +d.ptsVal || 0, used = Math.floor(+d.ptsUsed || 0);
  if (!(disc > 0 || pv > 0 || used > 0 || d.couponKey)) { d.discount = 0; d.ptsVal = 0; d.ptsUsed = 0; d.couponKey = null; d.couponId = null; return null; }
  if (shop.rewards === false) return 'Rewards are off in this shop. Reload the page and try again.';
  const mid = String(d.memberId || ''), row = /^m-[A-Za-z0-9]{6,20}$/.test(mid) ? await store.get('members/' + mid) : null;
  const mem = row && !row.deleted && row.owner === devOwner && row.data;
  if (!mem) return 'Join as a member to use coupons and points.';
  const card = { ...mem, coupons: Array.isArray(mem.coupons) ? mem.coupons.map((c) => ({ ...c })) : [] };
  if (disc > 0 || d.couponKey) {
    const c = card.coupons.find((x) => x && x.key === d.couponKey && !x.used);
    if (!c || c.id !== 'stamp' || d.couponId !== 'stamp') return 'That coupon is not on your member card. Reload the page and try again.';
    if (disc > Math.max(0, ...d.items.map((l) => +l.unit || 0)) + 0.01) return 'The coupon is worth one free item.';
    c.used = true;
  }
  if (pv > 0 || used > 0) {
    if (shop.kind !== 'restaurant') return 'Points are not used for money off in this shop.';
    if (used > (+card.points || 0)) return 'You no longer have enough points. Reload the page and try again.';
    if (Math.abs(used * (+shop.pointValue || 1) - pv) > 0.01) return 'The points discount does not add up. Reload the page and try again.';
    card.points = (+card.points || 0) - used;
  }
  await store.put({ path: 'members/' + mid, coll: 'members', id: mid, data: card, owner: row.owner });
  return null;
}

/* ---------- slip check: a customer uploads the PromptPay slip, and one of three Thai slip-check services confirms the
   transfer with the bank. The owner picks the service and pastes its API key in Shop setup. ---------- */
export const SLIP_PROVIDERS = {
  easyslip: { name: 'EasySlip', url: 'https://api.easyslip.com/v2/verify/bank', env: 'SLIP_EASYSLIP_URL' },
  thunder: { name: 'Thunder', url: 'https://api.thunder.in.th/v2/verify/bank', env: 'SLIP_THUNDER_URL' },
  slipok: { name: 'SlipOK', url: 'https://api.slipok.com/api/line/apikey/', env: 'SLIP_SLIPOK_URL', branch: true },
};
/* An API key has to be sent to the service, so it cannot be hashed like a password. It is kept encrypted (AES-GCM),
   never sent back to any screen, and the owner replaces it by pasting a new one. The encryption key comes from the
   cloud setting POSCRAFT_SECRET when there is one, otherwise from a random key kept in the database's private rows. */
async function secretKey(store, env) {
  let seed = env.POSCRAFT_SECRET && String(env.POSCRAFT_SECRET);
  if (!seed) {
    let k = (await store.get('_auth/slipkey'))?.data;
    if (!k) { k = { v: rand(32) }; await store.put({ path: '_auth/slipkey', coll: '_auth', id: 'slipkey', data: k }); }
    seed = k.v;
  }
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode('poscraft-secret:' + seed)), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const b64 = (u8) => { let t = ''; for (let i = 0; i < u8.length; i += 8192) t += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(t); };
const unb64 = (x) => Uint8Array.from(atob(x), (c) => c.charCodeAt(0));
async function seal(store, env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: b64(iv), ct: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await secretKey(store, env), enc.encode(text)))) };
}
async function unseal(store, env, box) {
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, await secretKey(store, env), unb64(box.ct))); } catch (e) { return null; }
}
/* ask the service about one slip picture; the answer is the same shape for all three */
async function verifySlip(env, cfg, key, image, due, remark) {
  const p = SLIP_PROVIDERS[cfg.provider];
  const m = image.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  try {
    if (cfg.provider === 'slipok') {
      const fd = new FormData();
      fd.append('files', new Blob([unb64(m[2])], { type: m[1] }), 'slip.' + m[1].split('/')[1].replace('jpeg', 'jpg'));
      fd.append('log', 'true');
      const r = await fetch((env[p.env] || p.url) + encodeURIComponent(cfg.branch || ''), { method: 'POST', headers: { 'x-authorization': key }, body: fd });
      const j = await r.json().catch(() => null);
      if (!j || !j.success || !j.data) return { ok: false, status: r.status, code: String(j && j.code || r.status), msg: j && j.message, data: j && j.data };
      const d = j.data, dt = Date.parse(d.transTimestamp || '') || (/^\d{8}$/.test(d.transDate || '') ? Date.parse(d.transDate.replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3') + 'T' + (d.transTime || '00:00:00') + '+07:00') : NaN);
      return { ok: true, amount: +d.amount, ref: String(d.transRef || ''), date: dt, dup: false, receiver: null };
    }
    const r = await fetch(env[p.env] || p.url, { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({ base64: image, ...(remark ? { remark: String(remark).slice(0, 200) } : {}), matchAmount: due, checkDuplicate: true, matchAccount: !!cfg.checkAccount }) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || !j.success || !j.data) return { ok: false, status: r.status, code: String((j && ((j.error && j.error.code) || j.code)) || r.status), msg: j && ((j.error && j.error.message) || j.message) };
    const d = j.data, s = d.rawSlip || {}, a = s.amount || {};
    return { ok: true, amount: +(a.amount != null ? a.amount : d.amountInSlip != null ? d.amountInSlip : a.local && a.local.amount), ref: String(s.transRef || ''), date: Date.parse(s.date || ''), dup: !!d.isDuplicate, receiver: cfg.checkAccount ? !!d.matchedAccount : null };
  } catch (e) { return { ok: false, status: 0, code: 'NETWORK', msg: String(e && e.message || e) }; }
}
/* Test connection: ask the service about the saved key without using a slip (EasySlip and Thunder: GET /v2/info and
   /v2/bank-accounts; SlipOK: GET .../<branch>/quota). None of these uses up the shop's slips. */
async function testSlipKey(env, cfg, key) {
  const p = SLIP_PROVIDERS[cfg.provider], get = async (u, h) => { const r = await fetch(u, { headers: h }); return { status: r.status, j: await r.json().catch(() => null) }; };
  const why = (code, status) => {
    const c = String(code || status);
    if (['INVALID_API_KEY', 'MISSING_API_KEY', '1002', '401'].includes(c)) return 'The API key is not right. Copy it again from ' + p.name + ', with nothing before or after it.';
    if (c === '1001') return 'SlipOK does not know this Branch ID. Copy the Branch ID again from SlipOK.';
    if (['QUOTA_EXCEEDED', '1004'].includes(c)) return 'Your ' + p.name + ' plan has no slips left. Top up or renew it with ' + p.name + '.';
    if (['1003', '1015', 'BRANCH_INACTIVE', 'SERVICE_DELETED'].includes(c)) return 'Your ' + p.name + ' plan has ended or is turned off. Renew it with ' + p.name + '.';
    if (c === 'IP_NOT_ALLOWED') return p.name + ' only takes calls from certain addresses. In ' + p.name + ', allow any address (or remove the address limit) for this key.';
    return p.name + ' answered with an error (' + c + ').';
  };
  try {
    if (cfg.provider === 'slipok') {
      const r = await get((env[p.env] || p.url) + encodeURIComponent(cfg.branch || '') + '/quota', { 'x-authorization': key });
      if (!r.j || r.status !== 200 || r.j.success === false || r.j.code) return { ok: false, code: String(r.j && r.j.code || r.status), msg: why(r.j && r.j.code, r.status) };
      const d = r.j.data || {};
      return { ok: true, msg: p.name + ' accepted the key and Branch ID.', remaining: d.quota != null ? +d.quota : null, expires: d.endDate || null };
    }
    const base = (env[p.env] || p.url).replace(/\/verify\/bank$/, ''), h = { authorization: 'Bearer ' + key };
    const r = await get(base + '/info', h);
    if (!r.j || r.status !== 200 || !r.j.success) { const c = r.j && r.j.error && r.j.error.code; return { ok: false, code: String(c || r.status), msg: why(c, r.status) }; }
    const a = (r.j.data && r.j.data.application) || {}, q = a.quota || {}, ar = a.autoRenew || {};
    const out = { ok: true, msg: p.name + ' accepted the key.', plan: (r.j.data.product && r.j.data.product.name) || null, remaining: q.max === null ? 'unlimited' : q.remaining != null ? +q.remaining : null, expires: ar.expiresAt || null };
    if (ar.expired) { out.ok = false; out.msg = why('1003'); }
    else if (q.max !== null && q.remaining === 0) { out.ok = false; out.msg = why('QUOTA_EXCEEDED'); }
    if (out.ok && cfg.checkAccount) {
      const b = await get(base + '/bank-accounts?limit=1', h);
      const n = b.status === 200 && b.j && b.j.data ? +b.j.data.total : null;
      out.accounts = Number.isFinite(n) ? n : null;
      if (n === 0) { out.ok = false; out.msg = 'The key works, but no bank account or PromptPay is added in ' + p.name + ' yet, so every slip would be refused. Add your account in ' + p.name + ', or turn off "Only accept slips paid to my account".'; }
    }
    return out;
  } catch (e) { return { ok: false, code: 'NETWORK', msg: 'Could not reach ' + p.name + ' (' + String(e && e.message || e).slice(0, 80) + '). Try again in a minute.' }; }
}
/* what the customer reads when a slip is not accepted */
function slipProblem(v) {
  const c = String(v.code || '');
  if (c === '1012') return ['dup', 'This slip was already used for another payment.'];
  if (c === '1013') return ['amount', 'The amount on this slip does not match your order.'];
  if (c === '1014') return ['receiver', "The money on this slip did not go to this shop's account. Please ask at the counter."];
  if (c === 'SLIP_PENDING' || c === 'RATE_LIMIT_EXCEEDED' || c === '1010' || c === '1009') return ['later', 'Your bank has not sent this slip yet. Try again in a few minutes.'];
  if (['SLIP_NOT_FOUND', 'VALIDATION_ERROR', 'IMAGE_SIZE_TOO_LARGE', 'INVALID_IMAGE_FORMAT', 'INVALID_IMAGE_TYPE', '1000', '1005', '1006', '1007', '1008', '1011'].includes(c)) return ['slip', 'We could not find a real transfer in this picture. Upload the slip picture from your bank app.'];
  return ['shop', "The shop's slip check is not working right now. Please show the slip at the counter."];
}

/* The free version runs one shop with one branch. Many branches are part of POS Craft Pro. */
export const MAX_BRANCHES = 1;
const ONE_BRANCH = 'The free version of POS Craft runs one branch. Many branches come with POS Craft Pro.';

function cleanStores(list) {
  if (!Array.isArray(list) || !list.length || list.length > 50) return null;
  const seen = new Set(); const out = [];
  for (const s of list) {
    const name = String(s && s.name || '').trim().slice(0, 60);
    if (!name) return null;
    let id = String(s.id || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24);
    if (!id || seen.has(id)) { let i = out.length + 1; while (seen.has('b' + i)) i++; id = 'b' + i; }
    seen.add(id);
    const hhmm = (v, d) => (/^([01]\d|2[0-4]):[0-5]\d$/.test(String(v || '')) ? String(v) : d);
    const num = (v, d) => (Number.isFinite(+v) && v !== '' && v != null ? +v : d);
    out.push({
      id, name, th: String(s.th || '').trim().slice(0, 60), area: String(s.area || '').trim().slice(0, 80),
      open: hhmm(s.open, '10:00'), close: hhmm(s.close, '22:00'), h24: !!s.h24, locker: !!s.locker,
      lat: num(s.lat, 13.7563), lng: num(s.lng, 100.5018), q: 0,
    });
  }
  return out;
}
function cleanShop(x) {
  const name = String(x && x.name || '').trim().slice(0, 60);
  const stores = cleanStores(x && x.stores);
  if (!name || !stores) return null;
  return { id: 'info', name, th: String(x.th || '').trim().slice(0, 60), stores, promptpay: String(x.promptpay || '').replace(/[^0-9]/g, '').slice(0, 13), line: cleanLine(x.line),
    /* test mode shows pretend payment screens; off means customers pay at the counter or by the shop's PromptPay QR */
    testPay: x.testPay !== false,
    /* a cafe takes pickup orders; a restaurant also has tables, each with its own QR. tableCode: customers type a
       4-digit code that staff give when seating, so a photo of the QR cannot be used to order from outside */
    /* service charge (%, 0 = none) is added on top of the food; VAT is either included in menu prices (Thai default,
       7%) or added on top. Both are worked out on each order and shown on the bill and receipt. taxId prints on receipts. */
    serviceCharge: Math.max(0, Math.min(30, Math.round((+x.serviceCharge || 0) * 10) / 10)),
    vatRate: x.vatRate === 0 || x.vatRate === '0' ? 0 : Math.max(0, Math.min(30, Math.round((Number.isFinite(+x.vatRate) && x.vatRate !== '' && x.vatRate != null ? +x.vatRate : 7) * 10) / 10)),
    vatAdded: !!x.vatAdded,
    taxId: String(x.taxId || '').replace(/[^0-9-]/g, '').slice(0, 20),
    /* Rewards (points, stamps, coupons) for customers; off hides them in the customer app */
    rewards: x.rewards !== false,
    /* cafe: a stamp for every drink, this many stamps give one free drink. restaurant: 1 point for every this many baht of
       the final bill, and each point used takes this many baht off */
    stampGoal: Math.max(2, Math.min(100, Math.floor(+x.stampGoal) || 10)),
    bahtPerPoint: Math.max(1, Math.min(100000, Math.round(+x.bahtPerPoint) || 100)),
    pointValue: Math.max(0.1, Math.min(1000, Math.round((+x.pointValue || 1) * 10) / 10)),
    kind: x.kind === 'restaurant' ? 'restaurant' : 'cafe',
    tables: x.kind === 'restaurant' ? Math.max(1, Math.min(MAX_TABLES, Math.floor(+x.tables) || 10)) : 0,
    tableCode: x.kind === 'restaurant' ? x.tableCode !== false : false,
    /* each table's name (what guests and staff see, like 5 or A1 or Patio 2) and its zone (Inside, Terrace…) */
    tableNames: x.kind === 'restaurant' ? Array.from({ length: Math.max(1, Math.min(MAX_TABLES, Math.floor(+x.tables) || 10)) }, (_, i) => {
      const t = Array.isArray(x.tableNames) ? x.tableNames[i] || {} : {};
      return { name: String(t.name || '').replace(/\s+/g, ' ').trim().slice(0, 12) || String(i + 1), zone: String(t.zone || '').replace(/\s+/g, ' ').trim().slice(0, 24) };
    }) : [] };
}
export const MAX_TABLES = 100;
const tableKey = (st, n) => '_tables/' + String(st).replace(/[^a-z0-9-]/g, '') + '-' + n;
const pin4 = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, '0');
const newTable = (n) => ({ table: n, session: [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join(''), code: pin4(), openedAt: Date.now() });
async function tableDoc(store, st, n) {
  const k = tableKey(st, n); let t = (await store.get(k))?.data;
  if (!t) { t = newTable(n); await store.put({ path: k, coll: '_tables', id: k.slice(8), data: t }); }
  return t;
}
/* LINE: the owner pastes a LIFF ID (from a LINE Login or LINE MINI App channel) and, if they like, the LINE
   Official Account ID (@abc1234). Nothing secret: a LIFF ID is public, it is in every LIFF link. */
export const LIFF_ID = /^(\d{8,12})-[A-Za-z0-9]{8,10}$/;
function cleanLine(l) {
  if (!l || typeof l !== 'object') return null;
  const liffId = String(l.liffId || '').trim().replace(/^https:\/\/(liff|miniapp)\.line\.me\//, '').replace(/[/?#].*$/, '');
  let oa = String(l.oa || '').trim().replace(/^https:\/\/(page\.)?line\.me\/(R\/ti\/p\/)?/, '').replace(/^%40/, '@');
  if (oa && !oa.startsWith('@')) oa = '@' + oa;
  const out = { liffId: LIFF_ID.test(liffId) ? liffId : '', oa: /^@[A-Za-z0-9._-]{3,30}$/.test(oa) ? oa : '' };
  return out.liffId || out.oa ? out : null;
}

export async function handle(req, env, store, opts = {}) {
  const url = new URL(req.url);
  const path = (opts.path != null ? opts.path : url.pathname.replace(/^\/api\/?/, '')).replace(/^\/+|\/+$/g, '');
  const method = req.method.toUpperCase();
  if (method === 'OPTIONS') return new Response(null, { status: 204 });

  let ready;
  try { ready = await store.ready(); } catch (e) { ready = { ok: false, error: String(e && e.message || e) }; }
  if (path === 'status') {
    const owner = ready.ok ? await store.get('_auth/owner').catch(() => null) : null;
    return json({
      ok: !!ready.ok, version: VERSION, backend: store.kind, backendName: store.label,
      dbReady: !!ready.ok, needSql: !!ready.needSql, dbError: ready.ok ? undefined : ready.error,
      setup: !!owner, needCode: !owner && !!(env.SETUP_CODE && String(env.SETUP_CODE).trim()),
    });
  }
  if (!ready.ok) return fail(503, ready.needSql ? 'The database has no POS Craft table yet. Open setup.html to finish.' : 'Database not reachable', { needSql: !!ready.needSql });

  if ((method === 'POST' || method === 'PUT') && (req.headers.get('content-length') | 0) > MAX_BODY) return fail(413, 'Too big');
  let body = null;
  if (method === 'POST' || method === 'PUT') {
    const text = await readCapped(req, MAX_BODY);
    if (text === false) return fail(413, 'Too big');
    try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
  }

  /* who is asking */
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  let sess = null, sessKey = null;
  if (token) {
    sessKey = '_sess/' + (await sha('s:' + token)).slice(0, 40);
    const s = await store.get(sessKey);
    if (s && s.data && s.data.exp > Date.now()) sess = s.data;
  }
  const role = sess ? sess.role : 'guest';
  const isStaff = role === 'owner' || role === 'staff';
  const isOwner = role === 'owner';
  const dev = String(req.headers.get('x-poscraft-device') || '').slice(0, 80);
  const devOwner = dev.length >= 16 ? (await sha('d:' + dev)).slice(0, 32) : null;
  /* tries per network address, for password, table code, pairing and LINE sign-in (the device id is the phone's own say) */
  /* each cloud's entry file passes the address it trusts (Cloudflare's cf-connecting-ip, Netlify's context.ip, Vercel's
     x-real-ip, the socket on Node); a header a phone can make up is never used */
  const ip = String(opts.ip != null ? opts.ip : req.headers.get('cf-connecting-ip') || '').trim().slice(0, 64);
  const ipKey = (await sha('ip:' + (ip || 'none'))).slice(0, 24);
  const tries = async (kind, max, mins) => {
    const k = '_rl/' + kind + '-' + ipKey, r = (await store.get(k))?.data, now = Date.now();
    const n = r && now - r.at < mins * 60000 ? r.n : 0;
    return { over: n >= max, add: () => store.put({ path: k, coll: '_rl', id: k.slice(4), data: { n: n + 1, at: n ? r.at : now, exp: now + mins * 60000 } }), clear: () => (n ? store.del(k) : null) };
  };

  /* orders that match, filtered by the database where it can (the same answer either way) */
  const findOrders = async (f) => {
    const rows = store.findOrders ? await store.findOrders(f) : await store.list('orders');
    return rows.filter((r) => r.data && (!f.owner || r.owner === f.owner) && (!f.sess || r.data.tableSess === f.sess) && (!f.store || r.data.store === f.store)
      && (f.from == null || r.data.createdAt >= f.from) && (f.to == null || r.data.createdAt < f.to));
  };
  const newSession = async (r, name, staff) => {
    const t = rand(32);
    const key = '_sess/' + (await sha('s:' + t)).slice(0, 40);
    const now = Date.now();
    await store.put({ path: key, coll: '_sess', id: key.slice(6), data: { role: r, name: String(name || '').slice(0, 40) || (r === 'owner' ? 'Owner' : 'Shop device'), staff: staff || undefined, created: now, exp: now + SESSION_DAYS * 864e5 } });
    return t;
  };

  if (path === 'setup' && method === 'POST') {
    if (await store.get('_auth/owner')) return fail(409, 'This shop is already set up. Sign in instead.');
    const need = env.SETUP_CODE && String(env.SETUP_CODE).trim();
    if (need && !sameText(String(body && body.code || '').trim(), need)) return fail(403, 'The setup code is not right.');
    const pw = String(body && body.password || '');
    if (pw.length < 8) return fail(400, 'Use a password of at least 8 characters.');
    if (body && body.shop && Array.isArray(body.shop.stores) && body.shop.stores.length > MAX_BRANCHES) return fail(400, ONE_BRANCH);
    const shop = cleanShop(body && body.shop);
    if (!shop) return fail(400, 'Add the shop name and at least one branch.');
    const salt = rand(16);
    await store.put({ path: '_auth/owner', coll: '_auth', id: 'owner', data: { salt, hash: await hashPw(pw, salt), at: Date.now() } });
    await store.put({ path: 'shop/info', coll: 'shop', id: 'info', data: shop });
    return json({ ok: true, token: await newSession('owner', body && body.device), role: 'owner', shop });
  }

  if (path === 'login' && method === 'POST') {
    const owner = await store.get('_auth/owner');
    if (!owner) return fail(409, 'This shop is not set up yet.');
    const mine = await tries('login', 8, 10);
    if (mine.over) return fail(429, 'Too many wrong passwords. Try again in a few minutes.');
    const ok = sameText(await hashPw(String(body && body.password || ''), owner.data.salt), owner.data.hash);
    /* 8 wrong tries from one network address wait 10 minutes (only that address, so nobody can lock the owner out) */
    if (!ok) { await mine.add(); return fail(401, 'That password is not right.'); }
    await mine.clear();
    return json({ ok: true, token: await newSession('owner', body && body.device), role: 'owner' });
  }
  if (path === 'logout' && method === 'POST') { if (sessKey && sess) await store.del(sessKey); return json({ ok: true }); }
  if (path === 'me') return json({ role, name: sess ? sess.name : null });
  /* the app's first call: what /status, /shop and /me answer, in one round trip */
  if (path === 'boot') {
    const [owner, shopRow] = await Promise.all([store.get('_auth/owner'), store.get('shop/info')]);
    return json({ ok: true, version: VERSION, backend: store.kind, backendName: store.label, dbReady: true, setup: !!owner, shop: shopRow ? shopRow.data : null, role, name: sess ? sess.name : null });
  }

  if (path === 'shop') {
    if (method === 'GET') { const s = await store.get('shop/info'); return json(s ? s.data : null); }
    if (method === 'PUT') {
      if (!isOwner) return fail(403, 'Only the owner can change shop settings.');
      if (body && Array.isArray(body.stores) && body.stores.length > MAX_BRANCHES) return fail(400, ONE_BRANCH);
      const shop = cleanShop(body); if (!shop) return fail(400, 'Add the shop name and at least one branch.');
      const was = (await store.get('shop/info'))?.data;
      if (was && was.kind === 'restaurant') {
        const keep = shop.kind === 'restaurant' ? shop.tables : 0;
        for (const st of was.stores) for (let n = keep + 1; n <= was.tables; n++) {
          const t = (await store.get(tableKey(st.id, n)))?.data; if (!t) continue;
          const open = (await findOrders({ sess: t.session, store: st.id })).filter((r) => +r.data.table === n && !r.data.tableClosed && r.data.status !== 'cancelled');
          if (open.length) return fail(409, 'Table ' + ((was.tableNames && was.tableNames[n - 1] && was.tableNames[n - 1].name) || n) + ' still has an open bill. Close that table first, then change the tables.');
        }
      }
      if (was && was.slipCheck) shop.slipCheck = was.slipCheck;
      const rev = await store.put({ path: 'shop/info', coll: 'shop', id: 'info', data: shop });
      return json({ ok: true, rev, shop });
    }
  }

  if (path === 'line/login' && method === 'POST') {
    const shop = (await store.get('shop/info'))?.data;
    const liffId = shop && shop.line && shop.line.liffId;
    if (!liffId) return fail(400, 'LINE login is not turned on for this shop.');
    const idToken = String(body && body.idToken || ''), mine = await tries('line', 30, 10);
    if (mine.over) return fail(429, 'Too many sign-ins from this network. Try again in a few minutes.');
    await mine.add();
    if (!idToken || idToken.length > 4096) return fail(400, 'Send the LINE ID token.');
    let v = null;
    try {
      const r = await fetch(env.LINE_VERIFY_URL || 'https://api.line.me/oauth2/v2.1/verify', {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ id_token: idToken, client_id: liffId.split('-')[0] }).toString(),
      });
      v = await r.json().catch(() => null);
      if (!r.ok || !v || !v.sub) return fail(401, 'LINE did not accept this sign-in. Close the page and open it again from LINE.', { line: v && v.error_description });
    } catch (e) { return fail(502, 'Could not reach LINE to check the sign-in. Try again.'); }
    let pep = (await store.get('_auth/pepper'))?.data;
    if (!pep) { pep = { v: rand(32) }; await store.put({ path: '_auth/pepper', coll: '_auth', id: 'pepper', data: pep }); }
    const key = await sha('line:' + pep.v + ':' + v.sub);
    const device = 'L' + key.slice(0, 47), me = 'm-L' + key.slice(48, 62);
    const cid = (await sha('c:' + v.sub)).slice(0, 32), cur = (await store.get('_line/' + cid))?.data;
    const now = Date.now();
    const name = String(v.name || '').slice(0, 60), picture = /^https:\/\//.test(v.picture || '') ? String(v.picture).slice(0, 300) : '';
    await store.put({ path: '_line/' + cid, coll: '_line', id: cid, data: { sub: v.sub, name, picture, email: String(v.email || '').slice(0, 120), me, first: cur ? cur.first : now, last: now, visits: ((cur && cur.visits) || 0) + 1 } });
    /* the phone ordered as a guest first (the plain website, before LINE login): its orders and member card move to the
       LINE account, so they show on every phone where this LINE account signs in. A phone that was signed in to another
       LINE account keeps that account's orders apart. */
    const lineOwner = (await sha('d:' + device)).slice(0, 32);
    let moved = 0;
    const anonMe = String(body && body.me || '').slice(0, 40);
    if (devOwner && !dev.startsWith('L') && devOwner !== lineOwner) {
      for (const r of await findOrders({ owner: devOwner })) {
        await store.put({ path: r.path, coll: 'orders', id: r.id, owner: lineOwner, data: { ...r.data, customer: r.data.customer ? me : r.data.customer, memberId: r.data.memberId && r.data.memberId === anonMe ? me : r.data.memberId } }); moved++;
      }
      const am = /^m-[A-Za-z0-9]{6,20}$/.test(anonMe) ? await store.get('members/' + anonMe) : null;
      if (am && !am.deleted && am.data && am.owner === devOwner && !(await store.get('members/' + me))?.data) await store.put({ path: 'members/' + me, coll: 'members', id: me, owner: lineOwner, data: { ...am.data, id: me } });
    }
    return json({ ok: true, device, me, name, picture, moved });
  }
  if (path === 'line/richmenu' && method === 'POST') {
    // owner: put the shop's 3-button rich menu on its LINE Official Account through the Messaging API, as the default for
    // everyone. A menu set this way shows before one made in LINE Official Account Manager. The token is used once, not kept.
    if (!isOwner) return fail(403, 'Owner only');
    const shop = (await store.get('shop/info'))?.data;
    const liffId = shop && shop.line && shop.line.liffId;
    if (!liffId) return fail(400, 'Turn on LINE login first (paste the LIFF ID and save).');
    const token = String(body && body.token || '').trim();
    if (!/^[A-Za-z0-9+/=._-]{20,400}$/.test(token)) return fail(400, 'Paste the channel access token from LINE Developers (Messaging API tab).');
    const b64 = String(body && body.image || '').replace(/^data:image\/png;base64,/, '');
    if (!b64 || b64.length > 1400000) return fail(400, 'The menu picture is missing or too big.');
    const img = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const API = env.LINE_API_URL || 'https://api.line.me', DATA = env.LINE_DATA_URL || 'https://api-data.line.me';
    const auth = { authorization: 'Bearer ' + token };
    const said = async (r) => { const t = await r.text().catch(() => ''); try { return JSON.parse(t).message || t; } catch (e) { return t; } };
    const liff = 'https://liff.line.me/' + liffId, W = 2500, H = 843, w3 = Math.floor(W / 3);
    const area = (i, uri) => ({ bounds: { x: i * w3, y: 0, width: i === 2 ? W - 2 * w3 : w3, height: H }, action: { type: 'uri', uri } });
    try {
      const list = await fetch(API + '/v2/bot/richmenu/list', { headers: auth });
      if (list.status === 401 || list.status === 403) return fail(400, 'LINE did not accept this token. Copy the channel access token again from the Messaging API tab.');
      if (!list.ok) return fail(502, 'LINE answered: ' + (await said(list)));
      const removeOthers = !!(body && body.removeOthers);
      const old = ((await list.json()).richmenus || []).filter((m) => removeOthers || /^POS Craft/.test(m.name || ''));
      const made = await fetch(API + '/v2/bot/richmenu', { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({
        size: { width: W, height: H }, selected: true, name: 'POS Craft ' + new Date().toISOString().slice(0, 10), chatBarText: 'Order · สั่งเลย',
        areas: [area(0, liff), area(1, liff + '?go=orders'), area(2, liff + '?go=me')] }) });
      if (!made.ok) return fail(502, 'LINE did not make the menu: ' + (await said(made)));
      const id = (await made.json()).richMenuId;
      const up = await fetch(DATA + '/v2/bot/richmenu/' + id + '/content', { method: 'POST', headers: { ...auth, 'content-type': 'image/png' }, body: img });
      if (!up.ok) return fail(502, 'LINE did not take the picture: ' + (await said(up)));
      const def = await fetch(API + '/v2/bot/user/all/richmenu/' + id, { method: 'POST', headers: auth });
      if (!def.ok) return fail(502, 'LINE did not switch the menu on: ' + (await said(def)));
      for (const m of old) await fetch(API + '/v2/bot/richmenu/' + m.richMenuId, { method: 'DELETE', headers: auth }).catch(() => {});
      // a menu linked to one person by an older app shows before the default, so unlink it for the shop's LINE customers
      const ids = (await store.list('_line')).map((r) => r.data && r.data.sub).filter((x) => /^U[0-9a-f]{32}$/.test(x || ''));
      for (let i = 0; i < ids.length; i += 500) await fetch(API + '/v2/bot/richmenu/bulk/unlink', { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ userIds: ids.slice(i, i + 500) }) }).catch(() => {});
      return json({ ok: true, richMenuId: id, removed: old.length, unlinked: ids.length });
    } catch (e) { return fail(502, 'Could not reach LINE. Try again.'); }
  }
  if (path === 'line/customers' && method === 'GET') {
    if (!isOwner) return fail(403, 'Owner only');
    const list = (await store.list('_line')).map((r) => r.data).filter(Boolean).sort((a, b) => b.last - a.last);
    return json(list.map((c) => ({ name: c.name, picture: c.picture, email: c.email, me: c.me, first: c.first, last: c.last, visits: c.visits, lineId: c.sub })));
  }

  /* restaurant tables. A table has a session that every order at it joins (one bill), and a 4-digit code staff give
     when seating. Close table (after the bill is paid) starts a new session and a new code for the next guests. */
  if (path === 'table/join' && method === 'POST') {
    const shop = (await store.get('shop/info'))?.data;
    if (!shop || shop.kind !== 'restaurant') return fail(400, 'This shop has no tables.');
    const st = String(body && body.store || ''), n = Math.floor(+(body && body.table));
    if (!shop.stores.some((x) => x.id === st) || !(n >= 1 && n <= shop.tables)) return fail(404, 'That table is not in this shop.');
    const t = await tableDoc(store, st, n);
    if (shop.tableCode) {
      const lock = (await store.get('_auth/tfail-' + (devOwner || 'x')))?.data || { n: 0, at: 0 }, mine = await tries('tcode', 120, 10);
      if ((lock.n >= 10 && Date.now() - lock.at < 10 * 60000) || mine.over) return fail(429, 'Too many wrong codes. Ask your server.');
      if (!sameText(String(body && body.code || ''), t.code)) {
        await mine.add();
        await store.put({ path: '_auth/tfail-' + (devOwner || 'x'), coll: '_auth', id: 'tfail-' + (devOwner || 'x'), data: { n: (Date.now() - lock.at < 10 * 60000 ? lock.n : 0) + 1, at: Date.now() } });
        return fail(403, body && body.code ? 'That table code is not right. Ask your server for the 4-digit code.' : 'Type the 4-digit table code your server gave you.', { needCode: true });
      }
    }
    return json({ ok: true, table: n, session: t.session, tag: await tableTag(t.session) });
  }
  /* a guest at a table calls a server or asks for the bill; staff see it on the floor view and tap Done */
  if (path === 'table/call' && method === 'POST') {
    const shop = (await store.get('shop/info'))?.data;
    const st = String(body && body.store || ''), n = Math.floor(+(body && body.table)), kind = body && body.kind === 'bill' ? 'bill' : 'waiter';
    if (!shop || shop.kind !== 'restaurant' || !shop.stores.some((x) => x.id === st) || !(n >= 1 && n <= shop.tables)) return fail(404, 'That table is not in this shop.');
    const k = tableKey(st, n), t = await tableDoc(store, st, n);
    if (t.session !== String(body && body.session || '')) return fail(409, 'This table was closed. Scan the QR on the table again.', { tableClosed: true });
    t.call = { kind, at: Date.now() };
    await store.put({ path: k, coll: '_tables', id: k.slice(8), data: t });
    return json({ ok: true });
  }
  if (path === 'table/ack' && method === 'POST') {
    if (!isStaff) return fail(403, 'Staff only');
    const st = String(body && body.store || ''), n = Math.floor(+(body && body.table)), k = tableKey(st, n);
    const t = (await store.get(k))?.data; if (!t) return fail(404, 'No such table');
    delete t.call; await store.put({ path: k, coll: '_tables', id: k.slice(8), data: t });
    return json({ ok: true, ...t });
  }
  /* an online receipt: one order (its own receipt key, or the phone that placed it, or staff) or a table's whole bill
     (the table session id is the key). Shows what a receipt shows, nothing about the customer. */
  if (path === 'receipt' && method === 'GET') {
    const shopI = (await store.get('shop/info'))?.data || {};
    const head = { name: shopI.name || '', th: shopI.th || '', taxId: shopI.taxId || '', stores: (shopI.stores || []).map((x) => ({ id: x.id, name: x.name, area: x.area })), kind: shopI.kind || 'cafe', promptpay: shopI.promptpay || '', tableNames: (shopI.tableNames || []).map((t) => t.name) };
    const slim = (o) => { const r = redactOrder(o); r.pay = o.pay; return r; };
    const oid = String(url.searchParams.get('o') || '').slice(0, 80), k = String(url.searchParams.get('k') || '');
    if (oid) {
      const row = await store.get('orders/' + oid.replace(/[^A-Za-z0-9_.:-]/g, ''));
      if (!row || row.deleted || !row.data) return fail(404, 'No such receipt.');
      if (!(isStaff || (devOwner && row.owner === devOwner) || (row.data.rk && sameText(k, row.data.rk)))) return fail(403, 'This receipt link is not right.');
      return json({ shop: head, orders: [slim(row.data)] });
    }
    const bill = String(url.searchParams.get('bill') || '').match(/^([a-z0-9-]{1,24})\.(\d{1,3})\.([a-f0-9]{16})$/);
    if (bill) {
      const os = (await findOrders({ sess: bill[3], store: bill[1] })).map((r) => r.data).filter((o) => +o.table === +bill[2] && o.status !== 'cancelled');
      if (!os.length) return fail(404, 'No such bill.');
      return json({ shop: head, orders: os.sort((a, b) => a.createdAt - b.createdAt).map(slim) });
    }
    return fail(400, 'Send o and k, or bill.');
  }
  /* sales for the dashboard: every order of a branch between two times (staff only) */
  if (path === 'sales' && method === 'GET') {
    if (!isStaff) return fail(403, 'Staff only');
    const st = String(url.searchParams.get('store') || ''), from = +url.searchParams.get('from') || 0, to = +url.searchParams.get('to') || Date.now();
    const os = (await findOrders({ store: st || undefined, from, to })).map((r) => r.data);
    return json(os.map((o) => ({ id: o.id, no: o.no, store: o.store, createdAt: o.createdAt, status: o.status, unpaid: !!o.unpaid, pay: o.pay, channel: o.channel,
      fulfil: o.fulfil, table: o.table || null, tableSess: o.tableSess || null, subtotal: o.subtotal, discount: (o.discount || 0) + (o.ptsVal || 0), svc: o.svc || 0, vat: o.vat || 0,
      vatAdded: !!o.vatAdded, total: o.total, items: (o.items || []).map((l) => ({ name: l.name, qty: l.qty, unit: l.unit })) })));
  }
  if (path === 'tables' && method === 'GET') {
    if (!isStaff) return fail(403, 'Staff only');
    const shop = (await store.get('shop/info'))?.data;
    if (!shop || shop.kind !== 'restaurant') return json([]);
    const st = url.searchParams.get('store') || shop.stores[0].id, out = [];
    for (let n = 1; n <= shop.tables; n++) out.push(await tableDoc(store, st, n));
    return json(out);
  }
  if (path === 'table/close' && method === 'POST') {
    if (!isStaff) return fail(403, 'Staff only');
    const shop = (await store.get('shop/info'))?.data;
    const st = String(body && body.store || ''), n = Math.floor(+(body && body.table));
    if (!shop || shop.kind !== 'restaurant' || !shop.stores.some((x) => x.id === st) || !(n >= 1 && n <= shop.tables)) return fail(404, 'That table is not in this shop.');
    const t = newTable(n), k = tableKey(st, n), was = await tableDoc(store, st, n);
    const bill = (await findOrders({ sess: was.session, store: st })).filter((r) => +r.data.table === n && !r.data.tableClosed);
    /* the screen says which orders it billed; an order that came in after that is not closed unseen */
    if (Array.isArray(body && body.ids)) {
      const seen = new Set(body.ids.map(String)), extra = bill.filter((r) => !seen.has(r.id) && r.data.status !== 'cancelled');
      if (extra.length) return fail(409, 'A new order just came for this table (' + extra.map((r) => r.data.no).join(', ') + '). Check the bill, then close the table again.', { newOrders: extra.length });
    }
    const how = ['cash', 'promptpay', 'card', 'counter'].includes(body && body.pay) ? body.pay : null;
    /* closing means paid: the bill's orders are marked done, paid and closed (the same as the staff screen writes), so the guests' phones clear the table and keep them only as history */
    for (const r of bill) {
      const o = r.data, now = Date.now();
      await store.put({ path: r.path, coll: 'orders', id: r.id, owner: r.owner, data: { ...o, tableClosed: now, unpaid: false, paidAt: o.unpaid ? now : o.paidAt, pay: o.unpaid && how ? how : o.pay, status: o.status === 'cancelled' ? o.status : 'done', times: { ...(o.times || {}), done: (o.times && o.times.done) || now } } });
    }
    await store.put({ path: k, coll: '_tables', id: k.slice(8), data: t });
    return json({ ok: true, ...t });
  }

  /* the owner picks a slip-check service and pastes its API key; the key is kept encrypted and never shown again */
  if (path === 'slipcheck/test' && method === 'POST') {
    if (!isOwner) return fail(403, 'Only the owner can change the slip check.');
    const cfg = (await store.get('_auth/slipcheck'))?.data;
    if (!cfg || !SLIP_PROVIDERS[cfg.provider]) return fail(400, 'Pick a service and save its key first.');
    const key = await unseal(store, env, cfg.box);
    if (!key) return fail(400, 'The saved key cannot be read any more. Paste the key again.');
    const t = await testSlipKey(env, cfg, key);
    await store.put({ path: '_auth/slipcheck', coll: '_auth', id: 'slipcheck', data: { ...cfg, lastError: t.ok ? null : { at: Date.now(), code: t.code || null, msg: t.msg } , tested: { at: Date.now(), ok: t.ok } } });
    return json(t);
  }
  if (path === 'slipcheck') {
    if (!isOwner) return fail(403, 'Only the owner can change the slip check.');
    const cur = (await store.get('_auth/slipcheck'))?.data || null;
    const shopRow = await store.get('shop/info');
    if (method === 'GET') {
      if (!cur) return json({ provider: '' });
      return json({ provider: cur.provider, name: SLIP_PROVIDERS[cur.provider].name, branch: cur.branch || '', checkAccount: !!cur.checkAccount, hint: cur.hint, at: cur.at, lastError: cur.lastError || null, needKey: !(await unseal(store, env, cur.box)) });
    }
    if (method !== 'PUT') return fail(405, 'Use PUT');
    const pv = String(body && body.provider || '');
    if (pv && !SLIP_PROVIDERS[pv]) return fail(400, 'Pick EasySlip, Thunder or SlipOK.');
    const setShop = async (mark) => { if (shopRow && shopRow.data) { const d = { ...shopRow.data }; if (mark) d.slipCheck = mark; else delete d.slipCheck; await store.put({ path: 'shop/info', coll: 'shop', id: 'info', data: d }); } };
    if (!pv) { if (cur) await store.del('_auth/slipcheck'); await setShop(null); return json({ ok: true, provider: '' }); }
    const P = SLIP_PROVIDERS[pv], key = String(body && body.key || '').trim(), keep = cur && cur.provider === pv && !key;
    if (!key && !keep) return fail(400, 'Paste the API key from ' + P.name + '.');
    if (key && !/^[A-Za-z0-9._~+/=:-]{8,400}$/.test(key)) return fail(400, 'That does not look like an API key. Copy it again from ' + P.name + ', with no spaces.');
    const branch = String(body && body.branch || '').trim();
    if (P.branch && !/^\d{1,12}$/.test(branch)) return fail(400, 'Type the Branch ID from SlipOK (numbers only).');
    const data = { provider: pv, branch: P.branch ? branch : undefined, checkAccount: !!(body && body.checkAccount !== false), box: key ? await seal(store, env, key) : cur.box, hint: key ? key.slice(-4) : cur.hint, at: Date.now() };
    await store.put({ path: '_auth/slipcheck', coll: '_auth', id: 'slipcheck', data });
    await setShop({ provider: pv, name: P.name });
    return json({ ok: true, provider: pv, name: P.name, hint: data.hint, branch: data.branch || '', checkAccount: data.checkAccount });
  }
  /* a customer uploads the slip for an order (or for the table's bill); the service checks it with the bank, and the
     order counts as paid only when the amount, the shop's account and a never-used slip all check out */
  if (path === 'slip' && method === 'POST') {
    const shop = (await store.get('shop/info'))?.data, cfg = (await store.get('_auth/slipcheck'))?.data;
    if (!shop || shop.testPay !== false || !cfg || !SLIP_PROVIDERS[cfg.provider]) return fail(400, 'This shop does not check slips online. Please show the slip at the counter.');
    if (!devOwner && !isStaff) return fail(401, 'This device has no id. Reload the page.');
    const mine = await tries('slip', 40, 10);
    if (mine.over) return fail(429, 'Too many slips from this network. Wait a few minutes, or show the slip at the counter.');
    await mine.add();
    const image = String(body && body.image || '');
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > 1400 * 1024) return fail(400, 'Send the slip as a picture (JPG, PNG or WebP) under 1 MB.');
    let rows = [], remark = '';
    if (body && body.order) {
      const r = await store.get('orders/' + String(body.order).replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 80));
      if (!r || r.deleted || !r.data) return fail(404, 'No such order.');
      if (!isStaff && r.owner !== devOwner) return fail(403, 'Not your order');
      rows = [r]; remark = r.data.no || '';
    } else if (body && body.session) {
      const st = String(body.store || ''), n = Math.floor(+body.table);
      if (shop.kind !== 'restaurant' || !shop.stores.some((x) => x.id === st) || !(n >= 1 && n <= shop.tables)) return fail(404, 'That table is not in this shop.');
      const t = await tableDoc(store, st, n);
      if (!sameText(String(body.session), t.session)) return fail(409, 'This table was closed. Scan the QR on the table again.', { tableClosed: true });
      rows = (await findOrders({ sess: t.session, store: st })).filter((r) => +r.data.table === n); remark = 'Table ' + n;
    } else return fail(400, 'Send the order or the table.');
    rows = rows.filter((r) => r.data.unpaid && r.data.status !== 'cancelled' && !r.data.tableClosed);
    if (!rows.length) return fail(400, 'There is nothing left to pay here.');
    const due = Math.round(rows.reduce((a, r) => a + (+r.data.total || 0), 0) * 100) / 100;
    const key = await unseal(store, env, cfg.box);
    if (!key) return fail(400, "The shop's slip check needs its API key again. Please show the slip at the counter.");
    const v = await verifySlip(env, cfg, key, image, due, remark);
    const no = async (kind, msg, status = 400) => {
      if (kind === 'shop') await store.put({ path: '_auth/slipcheck', coll: '_auth', id: 'slipcheck', data: { ...cfg, lastError: { at: Date.now(), code: v.code || null, status: v.status || null, msg: String(v.msg || msg).slice(0, 200) } } });
      return fail(status, msg, { slip: kind });
    };
    if (!v.ok) { const [kind, msg] = slipProblem(v); return no(kind, msg, kind === 'shop' ? 502 : 400); }
    if (!v.ref) return no('slip', slipProblem({ code: '1011' })[1]);
    if (v.dup) return no('dup', slipProblem({ code: '1012' })[1]);
    if (v.receiver === false) return no('receiver', slipProblem({ code: '1014' })[1]);
    if (!(v.amount + 0.001 >= due)) return no('amount', 'This slip is for ' + v.amount + ' baht, and there is ' + due + ' baht to pay.');
    const first = Math.min(...rows.map((r) => +r.data.createdAt || Date.now()));
    if (Number.isFinite(v.date) && v.date < first - 30 * 60000) return no('old', 'This slip is from before your order. Upload the slip for this payment.');
    const sk = '_slips/' + (await sha('slip:' + v.ref)).slice(0, 40);
    if ((await store.get(sk))?.data) return no('dup', slipProblem({ code: '1012' })[1]);
    const now = Date.now(), ids = rows.map((r) => r.id);
    await store.put({ path: sk, coll: '_slips', id: sk.slice(7), data: { orders: ids, amount: v.amount, by: cfg.provider, at: now } });
    if (cfg.lastError) await store.put({ path: '_auth/slipcheck', coll: '_auth', id: 'slipcheck', data: { ...cfg, lastError: null } });
    for (const r of rows) await store.put({ path: r.path, coll: 'orders', id: r.id, owner: r.owner, data: { ...r.data, unpaid: false, paidAt: now, pay: 'promptpay', slip: { by: SLIP_PROVIDERS[cfg.provider].name, at: now, amount: v.amount } } });
    return json({ ok: true, amount: v.amount, orders: ids });
  }

  if (path === 'pair/new' && method === 'POST') {
    if (!isOwner) return fail(403, 'Sign in as the owner to connect a device.');
    const c = code(8); const exp = Date.now() + PAIR_MIN * 60000;
    let staff = String(body && body.staff || '').replace(/[^a-z0-9]/g, ''), name = String(body && body.name || '').slice(0, 40);
    if (staff) { const st = (await store.get('_staff/' + staff))?.data; if (!st) return fail(404, 'That staff member was removed.'); name = st.name; }
    await store.put({ path: '_pair/' + c, coll: '_pair', id: c, data: { exp, name, staff: staff || undefined } });
    return json({ code: c, exp, name });
  }
  if (path === 'pair' && method === 'POST') {
    const c = String(body && body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), mine = await tries('pair', 10, 10);
    if (mine.over) return fail(429, 'Too many wrong codes. Wait 10 minutes and make a new code.');
    const p = c.length === 8 ? await store.get('_pair/' + c) : null;
    if (!p || p.deleted || !p.data || p.data.exp < Date.now()) { await mine.add(); return fail(400, 'That code is wrong or too old. Make a new one on the owner screen.'); }
    await store.del('_pair/' + c);
    if (p.data.staff && !(await store.get('_staff/' + p.data.staff))?.data) return fail(400, 'That staff member was removed. Ask the owner for a new code.');
    return json({ ok: true, token: await newSession('staff', p.data.name || (body && body.name) || 'Shop device', p.data.staff), role: 'staff', name: p.data.name || null });
  }
  if (path === 'devices' && method === 'GET') {
    if (!isOwner) return fail(403, 'Owner only');
    const list = await store.list('_sess');
    return json(list.filter((r) => r.data && r.data.exp > Date.now()).map((r) => ({ id: r.id, role: r.data.role, name: r.data.name, staff: r.data.staff || null, created: r.data.created, me: r.path === sessKey })));
  }
  /* staff: people who work in the shop. Each one joins their phone or a shop tablet with a one-time code made for them,
     so the owner sees who is signed in where, and removing a person signs all their devices out. */
  if (path === 'staff' && method === 'GET') {
    if (!isOwner) return fail(403, 'Owner only');
    const sess = (await store.list('_sess')).filter((r) => r.data && r.data.exp > Date.now() && r.data.staff);
    return json((await store.list('_staff')).map((r) => r.data).filter(Boolean).sort((a, b) => a.created - b.created)
      .map((st) => ({ ...st, devices: sess.filter((r) => r.data.staff === st.id).length })));
  }
  if (path === 'staff' && method === 'POST') {
    if (!isOwner) return fail(403, 'Owner only');
    const name = String(body && body.name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) return fail(400, 'Type the staff member\'s name.');
    const all = (await store.list('_staff')).map((r) => r.data).filter(Boolean);
    if (all.length >= 50) return fail(400, 'You can add up to 50 staff.');
    if (all.some((x) => x.name.toLowerCase() === name.toLowerCase())) return fail(409, name + ' is already on the staff list.');
    const st = { id: [...crypto.getRandomValues(new Uint8Array(5))].map((b) => b.toString(16).padStart(2, '0')).join(''), name, created: Date.now() };
    await store.put({ path: '_staff/' + st.id, coll: '_staff', id: st.id, data: st });
    return json({ ok: true, staff: st });
  }
  if (path.startsWith('staff/') && method === 'DELETE') {
    if (!isOwner) return fail(403, 'Owner only');
    const id = path.slice(6).replace(/[^a-z0-9]/g, '');
    for (const r of await store.list('_sess')) if (r.data && r.data.staff === id) await store.del(r.path);
    await store.del('_staff/' + id);
    return json({ ok: true });
  }
  if (path.startsWith('devices/') && method === 'DELETE') {
    if (!isOwner) return fail(403, 'Owner only');
    await store.del('_sess/' + path.slice(8).replace(/[^a-f0-9]/g, ''));
    return json({ ok: true });
  }
  if (path === 'password' && method === 'POST') {
    if (!isOwner) return fail(403, 'Owner only');
    const owner = await store.get('_auth/owner');
    if (!sameText(await hashPw(String(body && body.old || ''), owner.data.salt), owner.data.hash)) return fail(401, 'The current password is not right.');
    const pw = String(body && body.password || ''); if (pw.length < 8) return fail(400, 'Use at least 8 characters.');
    const salt = rand(16);
    await store.put({ path: '_auth/owner', coll: '_auth', id: 'owner', data: { salt, hash: await hashPw(pw, salt), at: Date.now() } });
    /* a new password signs every other device out, so an old password cannot linger */
    for (const r of await store.list('_sess')) if (r.path !== sessKey) await store.del(r.path);
    return json({ ok: true });
  }

  if (path === 'changes' && method === 'GET') {
    const since = Math.max(0, parseInt(url.searchParams.get('since') || '0', 10) || 0);
    const rows = await store.changes(since, 500, PUBLIC, isStaff ? null : { owner: devOwner || '-', after: Date.now() - 36 * 3600e3 });
    const out = [];
    for (const r of rows) {
      if (since === 0 && r.deleted) continue;
      if (r.coll === 'orders' && r.data && r.data.tableSess) r.data.tableTag = await tableTag(r.data.tableSess);
      if (isStaff) { out.push({ p: r.path, d: r.deleted ? null : r.data, r: r.rev }); continue; }
      if (r.coll === 'members') { if (devOwner && r.owner === devOwner) out.push({ p: r.path, d: r.deleted ? null : r.data, r: r.rev }); else if (r.deleted) out.push({ p: r.path, d: null, r: r.rev }); continue; }
      if (r.coll === 'orders') { out.push({ p: r.path, d: r.deleted ? null : (devOwner && r.owner === devOwner ? r.data : redactOrder(r.data)), r: r.rev }); continue; }
      out.push({ p: r.path, d: r.deleted ? null : r.data, r: r.rev });
    }
    const last = rows.length ? rows[rows.length - 1].rev : since;
    return json({ rev: last, more: rows.length >= 500, role, docs: out });
  }

  const m = path.match(/^doc\/([a-z]+)\/([A-Za-z0-9_.:-]{1,80})$/);
  if (m) {
    const [, coll, id] = m; const p = coll + '/' + id;
    if (!PUBLIC.includes(coll) || coll === 'shop') return fail(400, 'Unknown collection');
    const cur = await store.get(p);
    /* the shop's settings and menu items can be read one at a time (Shop setup reads the home page slides this way) */
    if (method === 'GET') { if (coll !== 'config' && coll !== 'menu') return fail(403, 'Read these through changes.'); return json({ d: cur && !cur.deleted ? cur.data : null, r: cur ? cur.rev : 0 }); }
    if (method === 'DELETE') {
      if (!isOwner && !(isStaff && coll === 'menu')) return fail(403, 'Only the owner can delete this.');
      const rev = await store.del(p); return json({ ok: true, rev });
    }
    if (method !== 'PUT') return fail(405, 'Use PUT');
    const data = body && body.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fail(400, 'Send {data: {...}}');
    if (JSON.stringify(data).length > MAX_DOC) return fail(413, 'Too big');
    if (coll !== 'config' && data.id !== id) return fail(400, 'The id inside must match the address');
    /* the home page slides: a title, a line of text and a picture (a JPG, PNG or WebP made smaller in Shop setup) */
    if (coll === 'orders' && Array.isArray(data.items)) data.items = data.items.map((l) => (l && typeof l === 'object' ? { ...l, tops: Array.isArray(l.tops) ? l.tops.filter((t) => typeof t === 'string').slice(0, 12) : [] } : l));
    if (coll === 'config' && /^slide[123]$/.test(id)) {
      if (!isOwner) return fail(403, 'Only the owner can change the home page slides.');
      const img = String(data.img || '');
      if (img && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img)) return fail(400, 'The slide picture must be a JPG, PNG or WebP.');
      for (const k of Object.keys(data)) if (!['id', 'on', 't', 's', 'img'].includes(k)) delete data[k];
      Object.assign(data, { id, on: !!data.on, t: String(data.t || '').slice(0, 40), s: String(data.s || '').slice(0, 80), img });
    }
    /* menu items: colours are colours and a picture is a picture, because they are drawn on every screen */
    if (coll === 'menu') {
      for (const k of ['c', 't']) if (data[k] != null && !HEX.test(String(data[k]))) delete data[k];
      if (data.img && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(data.img))) delete data.img;
    }
    if (coll === 'orders') {
      for (const k of ['lockerNo']) if (data[k] != null && !Number.isInteger(+data[k])) delete data[k];
      if (data.lockerCode != null && !/^\d{4}$/.test(String(data.lockerCode))) delete data.lockerCode;
      delete data.tableTag;
    }
    if (coll === 'orders' && isStaff && cur && !cur.deleted && cur.data) mergeStaffOrder(cur.data, data);
    if (coll === 'members' && isStaff && cur && !cur.deleted && cur.data) { data._got = { ...(cur.data._got || {}), ...(data._got || {}) }; data._ref = { ...(cur.data._ref || {}), ...(data._ref || {}) }; }
    /* a new order belongs to the phone that placed it, also when that phone is signed in as staff (an owner ordering from
       their own phone, or a shop phone signed in with LINE), so it shows in that customer's orders on their other devices */
    let owner = cur ? cur.owner : (coll === 'orders' && devOwner) || null;
    if (!isStaff) {
      if (!devOwner) return fail(401, 'This device has no id. Reload the page.');
      if (coll === 'orders') {
        if (cur && !cur.deleted) {
          if (cur.owner !== devOwner) return fail(403, 'Not your order');
          const was = cur.data && cur.data.status;
          /* the customer may cancel before the shop starts, or say they picked up a paid order; the shop does the rest */
          const selfPick = data.status === 'done' && (was === 'ready' || was === 'delivering') && !(cur.data && cur.data.unpaid);
          if (data.status !== was && data.status !== 'cancelled' && !selfPick) return fail(403, 'Only the shop can move an order on.');
          if (data.status === 'cancelled' && was !== 'paid') return fail(403, 'The shop has started this order. Ask at the counter.');
          const keep = { ...cur.data }; for (const k of GUEST_ORDER_KEYS) if (k in data) keep[k] = data[k];
          if (keep.no !== cur.data.no && !(typeof keep.no === 'string' && /^[A-Z]\d{3,5}$/.test(keep.no))) keep.no = cur.data.no;
          if (keep.status !== was) { keep.times = { ...(cur.data.times || {}), [keep.status]: Date.now() }; if (keep.status === 'done') keep.doneBy = 'customer'; }
          for (const k of Object.keys(data)) delete data[k]; Object.assign(data, keep);
        } else {
          if (data.status !== 'paid') return fail(403, 'New orders start as paid');
          /* with test mode off, only the shop can say an order is paid */
          const shopInfo = (await store.get('shop/info'))?.data;
          if (shopInfo) { const bad = checkGuestOrder(data, shopInfo); if (bad) return fail(400, bad); }
          for (const k of SHOP_ORDER_KEYS) delete data[k];
          const now = Date.now();
          data.times = { paid: now };
          if (!(Math.abs((+data.createdAt || 0) - now) < 10 * 60000)) data.createdAt = now;
          /* with test mode off, only the shop can say an order is paid: every new order waits for staff to tap Mark paid */
          if (shopInfo && shopInfo.testPay === false) { data.unpaid = true; if (data.pay === 'wallet') data.pay = 'counter'; }
          /* every line priced from the menu, then a coupon or points from this phone's own member card, used up on it now */
          if (shopInfo) { const bad = await checkPrices(store, data, shopInfo); if (bad) return fail(400, bad); }
          if (shopInfo) { const bad = await useRewards(store, data, devOwner, shopInfo); if (bad) return fail(400, bad); }
          /* a table order must belong to the table's open session: after Close table, an old phone has to scan again */
          if (data.table != null) {
            const n = Math.floor(+data.table);
            if (!shopInfo || shopInfo.kind !== 'restaurant' || !(n >= 1 && n <= shopInfo.tables)) return fail(400, 'That table is not in this shop.');
            const t = (await store.get(tableKey(data.store, n)))?.data;
            if (!t || t.session !== data.tableSess) return fail(409, 'This table was closed. Scan the QR on the table again to start a new order.', { tableClosed: true });
          }
          const recent = await store.countRecent('orders', devOwner, Date.now() - 10 * 60000);
          if (recent >= 20) return fail(429, 'Too many orders from this phone. Wait a few minutes.');
          const net = await tries('order', 150, 10);
          if (net.over) return fail(429, 'Too many orders from this network. Wait a few minutes.');
          await net.add();
          owner = devOwner;
        }
      } else if (coll === 'members') {
        if (cur && !cur.deleted && cur.owner && cur.owner !== devOwner) return fail(403, 'Not your member card');
        await guardMember(store, id, data, cur, devOwner, (await store.get('shop/info'))?.data);
        owner = devOwner;
      } else return fail(403, 'Staff only. Connect this device on the owner screen first.');
    }
    const rev = await store.put({ path: p, coll, id, data, owner });
    if (Math.random() < 0.02) store.purge(Date.now() - 60 * 864e5).catch(() => {});   // sign-ins, codes and tries only; orders stay
    return json({ ok: true, rev });
  }
  return fail(404, 'Not found');
}
