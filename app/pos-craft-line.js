/* POS Craft: LINE login, for shops that turned it on in Shop setup > LINE.

   The owner pastes one thing, a LIFF ID (from a LINE Login channel or a LINE MINI App channel in LINE Developers).
   Then:
   - Opened inside LINE (from the shop's rich menu, a QR code or a chat link), the customer is signed in with their LINE
     account straight away. Outside LINE there is a "Log in with LINE" button.
   - The server checks LINE's ID token and gives this phone a key that is the same for this LINE account on every
     phone, so the member card, points and orders follow the customer, and the shop keeps its customer list.

   The app only sees window.PosCraftLine. With no LIFF ID it stays off and the app works as a plain website. */
(function () {
  'use strict';
  const SDK = 'https://static.line-scdn.net/liff/edge/2/sdk.js';
  const L = window.PosCraftLine = {
    on: false, ready: false, inClient: false, loggedIn: false, profile: null, liffId: '', oa: '', liffUrl: '', error: '',
    login: () => {}, logout: () => {},
  };
  const LS = (() => { try { return localStorage; } catch (e) { return { getItem: () => null, setItem: () => {}, removeItem: () => {} }; } })();
  let sdkP = null;
  const loadSdk = () => sdkP || (sdkP = new Promise((res, rej) => {
    if (window.liff) return res(window.liff);
    const s = document.createElement('script'); s.src = SDK; s.async = true;
    s.onload = () => (window.liff ? res(window.liff) : rej(new Error('LINE did not load')));
    s.onerror = () => rej(new Error('Could not load LINE. Check the internet.'));
    document.head.appendChild(s);
  }).catch((e) => { sdkP = null; throw e; }));
  /* pos-craft-db.js starts loading LINE's script while it asks the shop for its settings, to save a round trip */
  L.preload = () => { loadSdk().catch(() => {}); };
  const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('LINE took too long')), ms))]);

  /* called by pos-craft-db.js before the app starts, with the shop's settings */
  L.start = async function (M) {
    const cfg = (M && M.shop && M.shop.line) || {};
    L.oa = cfg.oa || '';
    if (!cfg.liffId) return;
    L.on = true; L.liffId = cfg.liffId; L.liffUrl = 'https://liff.line.me/' + cfg.liffId;
    let liff;
    try {
      liff = await timeout(loadSdk(), 8000);
      await timeout(liff.init({ liffId: cfg.liffId }), 10000);
    } catch (e) { L.error = String(e && e.message || e); console.warn('POS Craft LINE:', L.error); return; }
    L.ready = true;
    L.inClient = !!liff.isInClient();
    L.login = () => { try { if (/^#s=/i.test(location.hash)) LS.setItem('pc-entry', JSON.stringify({ h: location.hash, at: Date.now() })); liff.login({ redirectUri: location.href.split('#')[0] }); } catch (e) { alert('Could not open LINE login: ' + (e && e.message || e)); } };
    L.logout = () => {
      try { liff.logout(); } catch (e) { /* not signed in */ }
      ['pc-line', 'pc-device', 'pc-me'].forEach((k) => LS.removeItem(k));
      const anon = LS.getItem('pc-anon'); if (anon) { try { const a = JSON.parse(anon); LS.setItem('pc-device', a.device); LS.setItem('pc-me', a.me); } catch (e) { /* keep new */ } }
      location.reload();
    };
    /* the plain shop link opened inside LINE's own browser (a QR scanned in LINE, a link in a chat): sign in with LINE
       straight away, once, so the customer gets the same orders and member card as in the LINE mini app */
    /* LINE's sign-in in a web browser runs out after a while; this phone already holds that LINE account's own key, so it
       stays signed in as that member (the key, not LINE's token, is what the shop's server knows it by) */
    if (!liff.isLoggedIn()) {
      let kept = null; try { kept = JSON.parse(LS.getItem('pc-line') || 'null'); } catch (e) { kept = null; }
      if (kept && kept.liffId === cfg.liffId && kept.device && kept.me) {
        LS.setItem('pc-device', kept.device); LS.setItem('pc-me', kept.me); M.setDevice(kept.device);
        L.profile = { userId: kept.sub, name: kept.name || 'LINE member', pictureUrl: kept.picture || '' }; L.loggedIn = true; return;
      }
      let tried = null; try { tried = sessionStorage.getItem('pc-autoline'); } catch (e) { tried = '1'; }
      if (!L.inClient && / Line\//i.test(navigator.userAgent) && !tried) { try { sessionStorage.setItem('pc-autoline', '1'); } catch (e) { /* private mode */ } L.login(); }
      return;
    }
    const token = liff.getIDToken();
    const sub = (() => { try { return liff.getDecodedIDToken().sub; } catch (e) { return ''; } })();
    let saved = null; try { saved = JSON.parse(LS.getItem('pc-line') || 'null'); } catch (e) { saved = null; }
    /* swap LINE's ID token for this LINE account's own key, once per phone (again if a different LINE account signs in) */
    if (!saved || saved.sub !== sub || saved.liffId !== cfg.liffId) {
      if (!token) return;
      /* `me` is this phone's guest member id, so the server can move a guest's orders and member card to the LINE account */
      const r = await M.call('line/login', { method: 'POST', body: { idToken: token, me: saved ? '' : LS.getItem('pc-me') } }).catch(() => null);
      if (!r || !r.ok || !r.json || !r.json.device) { L.error = (r && r.json && r.json.error) || 'LINE sign-in failed'; return; }
      if (!saved && !LS.getItem('pc-anon')) LS.setItem('pc-anon', JSON.stringify({ device: LS.getItem('pc-device'), me: LS.getItem('pc-me') }));
      saved = { sub, liffId: cfg.liffId, device: r.json.device, me: r.json.me, name: r.json.name, picture: r.json.picture };
      LS.setItem('pc-line', JSON.stringify(saved));
    }
    LS.setItem('pc-device', saved.device); LS.setItem('pc-me', saved.me);
    M.setDevice(saved.device);
    /* start the app with the name LINE gave at sign-in; the fresh profile fills in when it comes */
    L.profile = { userId: sub, name: saved.name || 'LINE member', pictureUrl: saved.picture || '' };
    L.loggedIn = true;
    timeout(liff.getProfile(), 6000).then((p) => { if (p) { L.profile.name = p.displayName || L.profile.name; L.profile.pictureUrl = p.pictureUrl || L.profile.pictureUrl; } }).catch(() => {});
  };
})();
