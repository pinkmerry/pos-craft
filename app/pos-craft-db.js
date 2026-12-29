/* POS Craft: connects the app to the shop's database, when there is one.

   - On a site with the POS Craft server (Cloudflare, Netlify, Vercel, Docker), every phone, counter iPad, kitchen tablet
     and TV shares the same orders through /api. Store screens need a signed-in owner or a connected shop device.
   - On a plain web host with no server (or opened from a file), the app runs as before: a one-device demo.

   The app itself only sees window.PosCraftDB. Its data layer was already written for a shared database
   (collection / doc / onSnapshot / set / delete), so this file gives it one, backed by /api/changes. */
(function () {
  'use strict';
  const LS = (() => { try { localStorage.setItem('__m', '1'); localStorage.removeItem('__m'); return localStorage; } catch (e) { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; } })();
  const rnd = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const get = (k) => LS.getItem(k), set = (k, v) => LS.setItem(k, v);
  if (!get('pc-device')) set('pc-device', rnd(24));
  if (!get('pc-me')) set('pc-me', 'm-' + rnd(9).replace(/[-_]/g, 'x'));
  const API = new URL('api/', location.href).href;
  let DEVICE = get('pc-device');

  const M = window.PosCraftDB = {
    shared: false, role: 'guest', me: null, key: null, backend: null, shop: null,
    token: () => get('pc-token') || '',
    stores: () => (M.shared && M.shop && Array.isArray(M.shop.stores) && M.shop.stores.length ? M.shop.stores.map((s) => ({ ...s })) : null),
    isStaff: () => M.role === 'owner' || M.role === 'staff',
    isOwner: () => M.role === 'owner',
    canView: (v) => !M.shared || v === 'c' || M.isStaff(),
    signIn: (v) => { location.href = 'setup.html#login' + (v ? '=' + v : ''); },
    confirmReset: () => {
      if (!M.isOwner()) { alert('Only the owner can clear all data. Sign in as the owner on the Shop setup page.'); return false; }
      return confirm('Clear every order, member and menu change for the whole shop, on every device? This cannot be undone.');
    },
    db: () => Promise.resolve(M.shared ? makeDb() : null),
    /* LINE login (pos-craft-line.js) swaps this phone's key for its LINE account's key */
    setDevice: (d) => { DEVICE = d; },
  };

  async function call(path, opts = {}) {
    const headers = { 'x-poscraft-device': DEVICE };
    if (M.token()) headers.authorization = 'Bearer ' + M.token();
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), opts.timeout || 10000);
    try {
      const r = await fetch(API + path, { method: opts.method || 'GET', headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body), signal: ctl.signal, cache: 'no-store' });
      const type = r.headers.get('content-type') || '';
      const v = type.includes('json') ? await r.json() : null;
      return { status: r.status, ok: r.ok, json: v, isApi: !!v };
    } finally { clearTimeout(t); }
  }
  M.call = call;

  /* the shared database, in the shape the app expects */
  function makeDb() {
    const docs = new Map();            // path -> { d: data or null, r: revision }
    const subs = [];                   // { coll | path, cb }
    let rev = 0, loaded = false, timer = null, busy = false, backoff = 0;
    const collSnap = (c) => ({ metadata: { fromCache: false }, docs: [...docs].filter(([p, v]) => v.d && p.startsWith(c + '/')).map(([p, v]) => ({ id: p.slice(c.length + 1), data: () => v.d })) });
    const docSnap = (p) => { const v = docs.get(p); return { exists: !!(v && v.d), data: () => (v ? v.d : undefined) }; };
    const fire = (paths) => {
      const colls = new Set([...paths].map((p) => p.split('/')[0]));
      for (const s of subs.slice()) {
        try { if (s.coll && colls.has(s.coll)) s.cb(collSnap(s.coll)); else if (s.path && paths.has(s.path)) s.cb(docSnap(s.path)); } catch (e) { setTimeout(() => { throw e; }); }
      }
    };
    const apply = (list) => {
      const changed = new Set();
      for (const x of list) { const cur = docs.get(x.p); if (!cur || x.r > cur.r) { docs.set(x.p, { d: x.d, r: x.r }); changed.add(x.p); } }
      return changed;
    };
    async function poll() {
      if (busy) return; busy = true;
      try {
        const all = new Set(); let more = true, first = !loaded;
        while (more) {
          const since = Math.max(0, rev - (M.backend === 'supabase' ? 20 : 0));
          const r = await call('changes?since=' + since);
          if (!r.ok || !r.json) throw new Error('changes ' + r.status);
          if (r.json.role !== M.role) { const was = M.role; M.role = r.json.role; if (was !== 'guest' && M.role === 'guest') set('pc-token', ''); paint(); }
          for (const p of apply(r.json.docs)) all.add(p);
          rev = Math.max(rev, r.json.rev); more = r.json.more;
        }
        backoff = 0; M.online = true;
        if (first) { loaded = true; for (const s of subs) s.coll ? s.cb(collSnap(s.coll)) : s.cb(docSnap(s.path)); }
        else if (all.size) fire(all);
      } catch (e) { backoff = Math.min(30000, backoff ? backoff * 2 : 4000); M.online = false; }
      finally { busy = false; schedule(); }
    }
    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(poll, backoff || (document.visibilityState === 'hidden' ? 20000 : 2500));
    }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { backoff = 0; schedule(); } });
    addEventListener('online', () => { backoff = 0; schedule(); });
    poll();
    async function write(path, data) {
      const [c, id] = path.split('/');
      const r = await call('doc/' + encodeURIComponent(c) + '/' + encodeURIComponent(id), data === null ? { method: 'DELETE' } : { method: 'PUT', body: { data } });
      if (!r.ok) throw new Error((r.json && r.json.error) || ('Could not save (' + r.status + ')'));
      if (r.json && r.json.rev) { const ch = apply([{ p: path, d: data, r: r.json.rev }]); if (ch.size) fire(ch); }
    }
    const sub = (s) => { subs.push(s); if (loaded) setTimeout(() => s.cb(s.coll ? collSnap(s.coll) : docSnap(s.path))); return () => { const i = subs.indexOf(s); if (i >= 0) subs.splice(i, 1); }; };
    return {
      collection: (coll) => ({ onSnapshot: (cb) => sub({ coll, cb }) }),
      doc: (path) => ({ set: (data) => write(path, JSON.parse(JSON.stringify(data))), delete: () => write(path, null), onSnapshot: (cb) => sub({ path, cb }) }),
    };
  }

  /* small things on the app's top bar: the shop name, and a way in for staff */
  function paint() {
    if (!M.shared) return;
    document.documentElement.classList.toggle('pc-guest', !M.isStaff());
    const top = document.querySelector('.top'); if (!top) return;
    const b = top.querySelector('.brand'); if (b && M.shop && M.shop.name) b.textContent = M.shop.name;
    const d = top.querySelector('.demo'); if (d) d.textContent = M.isOwner() ? 'owner' : M.isStaff() ? (M.name && !/^(Shop device|Tablet)$/.test(M.name) ? M.name : 'shop device') : '';
    let a = top.querySelector('.pc-shop');
    if (!a) { a = document.createElement('a'); a.className = 'pc-shop'; a.href = 'setup.html'; top.appendChild(a); }
    a.textContent = M.isStaff() ? 'Shop setup' : 'Staff';
  }
  M.paint = paint;

  function runApp() {
    const css = document.createElement('style');
    css.textContent = '.pc-shop{margin-left:auto;font-size:13px;color:var(--tea,#2f6b4f);text-decoration:none;border:1px solid currentColor;border-radius:999px;padding:4px 10px;white-space:nowrap}'
      + 'html.pc-guest .top .seg,html.pc-guest .top .iconbtn,html.pc-guest [data-a="auto"]{display:none}'
      /* a real shop: no demo labels, demo switches or sample-order buttons */
      + 'html.pc-real .tvdemo,html.pc-real .chswitch,html.pc-real [data-a="seed"],html.pc-real [data-a="auto"],html.pc-real .top [data-a="about"]{display:none}'
      + 'html.pc-real .pc-realbar .t{font-size:14px;font-weight:600}'
      /* a real shop has pickup only, so the Pickup button takes the whole row */
      + 'html.pc-real .bigchoice{grid-template-columns:minmax(0,1fr)}'
      /* narrow screens: the shop name and Shop setup on the first row, the view buttons on a full row under them */
      + '.top .brand{min-width:0;overflow:hidden;text-overflow:ellipsis}'
      + '@media(max-width:760px){.top{flex-wrap:wrap;row-gap:6px}.top .brand{flex:1 1 0}.top .seg{order:3;flex:1 1 100%;margin-left:0}.top .seg button{flex:1 1 0;min-width:0;padding:7px 4px}}'
      /* a customer's phone shows only the shop; staff open Shop setup from its own address */
      + '@media(max-width:999px){html.pc-guest .pc-shop{display:none}}';
    document.documentElement.classList.toggle('pc-real', !!M.shared);   /* on <html>: the app sets <body>'s class itself */
    document.head.appendChild(css);
    for (const old of document.querySelectorAll('script[type="text/x-poscraft"]')) {
      const s = document.createElement('script'); s.textContent = old.textContent; old.replaceWith(s);
    }
    paint();
  }

  async function boot() {
    /* #pair=CODE: this device was just connected from the owner's screen */
    const pm = location.hash.match(/^#pair=([A-Za-z0-9-]+)/);
    if (pm) {
      const r = await call('pair', { method: 'POST', body: { code: pm[1], name: /iPad|Tablet|Android/i.test(navigator.userAgent) ? 'Tablet' : 'Shop device' } }).catch(() => null);
      history.replaceState(null, '', location.pathname + location.search);
      if (r && r.ok && r.json.token) { set('pc-token', r.json.token); set('pc-view', JSON.stringify(innerWidth < 1000 ? 's' : 'b')); }
      else alert((r && r.json && r.json.error) || 'Could not connect this device. Check the internet and try the code again.');
    }
    const cached = (() => { try { return JSON.parse(get('pc-shop-cache') || 'null'); } catch (e) { return null; } })();
    if (cached && cached.line && cached.line.liffId && window.PosCraftLine && window.PosCraftLine.preload) window.PosCraftLine.preload();
    /* one round trip: the server's status, the shop's settings and who this device is */
    let st = null;
    try { st = await call('boot', { timeout: 6000 }); } catch (e) { st = null; }
    if (st && !(st.ok && st.json && st.json.version)) { try { st = await call('status', { timeout: 6000 }); } catch (e) { st = null; } }
    if (st && st.isApi && st.json && st.json.version) {
      if (!st.json.dbReady || !st.json.setup) { location.replace('setup.html'); return; }
      M.backend = st.json.backend;
      const [shop, me] = 'shop' in st.json ? [{ json: st.json.shop }, { json: st.json }] : await Promise.all([call('shop').catch(() => null), call('me').catch(() => null)]);
      M.shop = (shop && shop.json) || cached;
      if (shop && shop.json) set('pc-shop-cache', JSON.stringify(shop.json));
      M.role = (me && me.json && me.json.role) || 'guest';
      M.name = (me && me.json && me.json.name) || '';
      if (M.role === 'guest' && M.token()) set('pc-token', '');
      M.shared = !!M.shop;
    } else if (!st && cached) {
      /* no internet right now, but this device has used the shop before: start with what it knows */
      M.shop = cached; M.shared = true; M.role = M.token() ? (get('pc-role') || 'staff') : 'guest';
    }
    if (M.shared && window.PosCraftLine) { try { await window.PosCraftLine.start(M); } catch (e) { console.warn('POS Craft LINE:', e); } }
    if (M.shared) {
      M.me = get('pc-me');
      M.key = 'pc-live-' + location.host;
      set('pc-role', M.role);
      document.title = (M.shop.name || 'POS Craft');
    }
    runApp();
  }
  M.ready = new Promise((res) => { const go = () => boot().catch((e) => { console.error(e); runApp(); }).finally(res); if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go(); });
})();
