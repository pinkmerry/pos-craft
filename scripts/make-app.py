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
rep('<script>{\nconst $ = (s) =>', '<script src="mali-db.js"></script>\n<script type="text/x-mali">{\nconst $ = (s) =>')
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
out = R / 'app'
(out / 'index.html').write_text(h)

m = re.search(r'const STORES = [^\n\[]*\[(.*?)\n\];', h, re.S)
stores = [{'id': i, 'name': n, 'th': t} for i, n, t in
          re.findall(r"\{ id: '([a-z0-9]+)', name: '([^']+)', th: '([^']+)'", m.group(1))]
(out / 'stores.json').write_text(json.dumps(stores, ensure_ascii=False, indent=1) + '\n')
print(f'app/index.html {len(h):,} bytes, {len(stores)} stores in app/stores.json')
