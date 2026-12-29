// QR codes are easy to scan: every kind of QR the app prints or shows is drawn the way the app draws it (vendor/qrcode.js,
// error level M, 4-module quiet zone, sharp edges), shrunk to 3 px per module (the smallest the app shows one), blurred a
// little and read back with jsQR.
// Also checks the app's own files: every QR uses a 4-module quiet zone, and no fake QR picture is shown in a live shop.
//   node scripts/test-qr.cjs            (no server needed; needs puppeteer-core, @sparticuz/chromium and jsqr)
const chromiumMod = require('@sparticuz/chromium');
const chromium = chromiumMod.default || chromiumMod;
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path');
const APP = path.join(__dirname, '..', 'app');
let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const BASE = 'https://order.example-shop.co.th/';
const pp = (id, amt) => { // PromptPay payload, the same way the app builds it
  const f = (k, v) => k + String(v.length).padStart(2, '0') + v;
  const acct = id.length === 13 ? f('02', id) : f('01', '0066' + id.replace(/^0/, ''));
  let s = f('00', '01') + f('01', '12') + f('29', f('00', 'A000000677010111') + acct) + f('53', '764') + f('54', amt.toFixed(2)) + f('58', 'TH') + '6304';
  let crc = 0xFFFF; for (const ch of s) { crc ^= ch.charCodeAt(0) << 8; for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF; }
  return s + crc.toString(16).toUpperCase().padStart(4, '0');
};
const CASES = [
  ['table poster', BASE + '#s=b1&t=12'], ['takeaway poster', BASE + '#s=b1'], ['store poster, long domain', 'https://matcha-house-test.macmerry.workers.dev/#s=b1&t=100'],
  ['order receipt link', BASE + 'receipt.html#o=mz8k2p4q9x1abcde~k3j9q2m7x8p4n6v5w'], ['table bill link', BASE + 'receipt.html#bill=b1.12.5af98e2d11d34a8c'],
  ['PromptPay ฿561.00', pp('0812345678', 561)], ['PromptPay 13-digit ID ฿12,345.50', pp('1234567890123', 12345.5)],
  ['connect a device', BASE + '#pair=ABCD-2345-WXYZ'], ['LINE ordering link', 'https://liff.line.me/2007654321-AbCdEfGh?s=b1'],
];
(async () => {
  for (const f of ['index.html', 'qr.html', 'receipt.html', 'setup.html']) {
    const s = fs.readFileSync(path.join(APP, f), 'utf8');
    const m = [...s.matchAll(/createSvgTag\(\{[^}]*margin:\s*(\d+)/g)].map((x) => +x[1]);
    ok(m.length && m.every((x) => x >= 4), `${f}: every QR has a 4-module quiet zone (${m.join(', ') || 'none'})`);
  }
  const idx = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
  ok(/class="card pcode">\$\{REAL \? '' :/.test(idx), 'index.html: a live shop shows no fake pickup QR picture');
  ok(/shape-rendering="crispEdges"/.test(fs.readFileSync(path.join(APP, 'vendor', 'qrcode.js'), 'utf8')), 'vendor/qrcode.js draws sharp module edges');
  const browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true });
  const p = await browser.newPage();
  await p.setContent('<html><body></body></html>');
  await p.addScriptTag({ content: fs.readFileSync(path.join(APP, 'vendor', 'qrcode.js'), 'utf8') });
  await p.addScriptTag({ content: fs.readFileSync(require.resolve('jsqr/dist/jsQR.js'), 'utf8') });
  for (const [name, text] of CASES) {
    const r = await p.evaluate(async (text) => {
      const q = qrcode(0, 'M'); q.addData(text); q.make();
      const svg = q.createSvgTag({ cellSize: 4, margin: 4, scalable: true }).replace('<svg ', '<svg width="400" height="400" ');
      const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
      const out = {}, side = q.getModuleCount() + 8;
      for (const px of [3 * side, 4 * side, 240]) for (const blur of [0, 0.8]) {
        const c = document.createElement('canvas'); c.width = c.height = px + 20; const x = c.getContext('2d');
        x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, c.width, c.height); x.filter = blur ? `blur(${blur}px)` : 'none'; x.drawImage(img, 10, 10, px, px);
        const d = x.getImageData(0, 0, c.width, c.height); const res = jsQR(d.data, c.width, c.height);
        out[px + (blur ? 'b' : '')] = res ? res.data === text : false;
      }
      return { modules: q.getModuleCount(), out };
    }, text);
    const all = Object.values(r.out).every(Boolean);
    ok(all, `${name}: ${r.modules}×${r.modules} modules, reads at 3 and 4 px per module and at 240 px, sharp and blurred (${Object.entries(r.out).filter((e) => !e[1]).map((e) => e[0]).join(' ') || 'all read'})`);
  }
  console.log(`${n - fails}/${n} QR checks passed`);
  await browser.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL  test crashed: ' + e.message); process.exit(1); });
