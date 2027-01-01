// Stand-ins for the three slip-check services, for scripts/test-slip.cjs (no accounts needed). Port 9922.
//   POST /easyslip and /thunder   like api.easyslip.com/v2/verify/bank and api.thunder.in.th/v2/verify/bank (Bearer key, JSON base64)
//   POST /slipok/<branch>         like api.slipok.com/api/line/apikey/<branch> (x-authorization key, multipart "files")
//   GET /easyslip/info, /easyslip/bank-accounts (same for thunder), /slipok/<branch>/quota: the Test connection calls
//   GET /admin/accounts?n=0       sets how many bank accounts the stand-in says are added
// The test's "slip picture" is text in the base64: SLIP|<ref>|<amount>|<receiverOk 1/0>|<pending 1/0>
// A real JPEG counts as a good slip for the amount asked (EasySlip and Thunder), for the browser check.
const http = require('http');
let accounts = 1;
const GOOD = 'good-key-1234', seen = { easyslip: new Set(), thunder: new Set(), slipok: new Set() };
const read = (req) => new Promise((ok) => { const b = []; req.on('data', (c) => b.push(c)); req.on('end', () => ok(Buffer.concat(b))); });
const slipOf = (text) => { const [tag, ref, amount, recv, pending] = String(text).split('|'); return tag === 'SLIP' ? { ref, amount: +amount, recv: recv !== '0', pending: pending === '1' } : null; };
const send = (res, status, obj) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
http.createServer(async (req, res) => {
  const body = await read(req), u = new URL(req.url, 'http://x');
  if (u.pathname === '/admin/accounts') { accounts = +u.searchParams.get('n'); return send(res, 200, { accounts }); }
  const info = u.pathname.match(/^\/(easyslip|thunder)\/(info|bank-accounts)$/);
  if (info) {
    if (!req.headers.authorization) return send(res, 401, { success: false, error: { code: 'MISSING_API_KEY', message: 'API key is required' } });
    if (req.headers.authorization !== 'Bearer ' + GOOD) return send(res, 401, { success: false, error: { code: 'INVALID_API_KEY', message: 'Invalid API key' } });
    if (info[2] === 'bank-accounts') return send(res, 200, { success: true, data: { items: [], total: accounts, page: 1, limit: 1 } });
    return send(res, 200, { success: true, data: { application: { name: 'Shop', autoRenew: { expired: false, quota: true, expiresAt: '2027-02-01T00:00:00+07:00' }, quota: { used: 3, max: 250, remaining: 247, totalUsed: 3 } }, branch: { name: 'Main', isActive: true }, product: { name: 'Start' } }, message: 'ok' });
  }
  const quota = u.pathname.match(/^\/slipok\/(\d+)\/quota$/);
  if (quota) {
    if (req.headers['x-authorization'] !== GOOD) return send(res, 401, { code: 1002, message: 'Authorization Header ไม่ถูกต้อง' });
    if (quota[1] === '99999') return send(res, 400, { code: 1001, message: 'ไม่พบข้อมูลสาขา' });
    return send(res, 200, { success: true, data: { quota: 380, overQuota: 0, specialQuota: 0, endDate: '2027-02-01' } });
  }
  const m = u.pathname.match(/^\/(easyslip|thunder)$/);
  if (m) {
    const p = m[1];
    if ((req.headers.authorization || '') !== 'Bearer ' + GOOD) return send(res, 401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Invalid API key' } });
    const j = JSON.parse(body.toString() || '{}');
    const raw = Buffer.from(String(j.base64 || '').replace(/^data:[^,]+,/, ''), 'base64');
    // a real picture (the app's own upload in a browser test) counts as a good slip for the amount asked
    const s = raw[0] === 0xff && raw[1] === 0xd8 ? { ref: 'IMG' + require('crypto').createHash('sha1').update(raw).digest('hex').slice(0, 12), amount: j.matchAmount, recv: true } : slipOf(raw.toString());
    if (!s) return send(res, 404, { success: false, error: { code: 'SLIP_NOT_FOUND', message: 'The slip could not be found or is invalid' } });
    if (s.pending) return send(res, 404, { success: false, error: { code: 'SLIP_PENDING', message: 'Bangkok Bank slip is pending' } });
    const dup = j.checkDuplicate && seen[p].has(s.ref); seen[p].add(s.ref);
    return send(res, 200, { success: true, message: 'Bank slip verified successfully', data: { isDuplicate: !!dup, remark: j.remark, matchedAccount: j.matchAccount && s.recv ? { id: 'acc1' } : null, amountInOrder: j.matchAmount, isAmountMatched: j.matchAmount === s.amount,
      rawSlip: { transRef: s.ref, date: new Date().toISOString(), countryCode: 'TH', amount: { amount: s.amount, local: { amount: s.amount, currency: 'THB' } }, fee: 0,
        sender: { bank: { id: '004', short: 'KBANK' }, account: { name: { th: 'ลูกค้า' }, bank: { type: 'BANKAC', account: 'xxx-x-x1234-x' } } },
        receiver: { bank: { id: '014', short: 'SCB' }, account: { name: { th: 'ร้าน' }, bank: { type: 'BANKAC', account: 'xxx-x-x5678-x' } } } } } });
  }
  const k = u.pathname.match(/^\/slipok\/(\d+)$/);
  if (k) {
    if (req.headers['x-authorization'] !== GOOD) return send(res, 401, { code: 1002, message: 'Authorization Header ไม่ถูกต้อง' });
    const fd = await new Request('http://x', { method: 'POST', headers: { 'content-type': req.headers['content-type'] }, body }).formData();
    const f = fd.get('files'); if (!f) return send(res, 400, { code: 1000, message: 'กรุณาใส่ข้อมูล QR Code' });
    const s = slipOf(Buffer.from(await f.arrayBuffer()).toString());
    if (!s) return send(res, 400, { code: 1007, message: 'รูปภาพไม่มี QR Code' });
    if (s.pending) return send(res, 400, { code: 1010, message: 'กรุณารอ' });
    if (!s.recv) return send(res, 400, { code: 1014, message: 'บัญชีผู้รับไม่ตรงกับบัญชีหลักของร้าน' });
    if (fd.get('amount') != null && +fd.get('amount') !== s.amount) return send(res, 400, { code: 1013, message: 'ยอดไม่ตรงกับยอดที่โอน' });
    if (fd.get('log') === 'true' && seen.slipok.has(s.ref)) return send(res, 400, { code: 1012, message: 'สลิปซ้ำ' });
    seen.slipok.add(s.ref);
    const d = new Date(Date.now() + 7 * 3600e3).toISOString();
    return send(res, 200, { success: true, data: { success: true, message: '✅', transRef: s.ref, sendingBank: '004', receivingBank: '014', transDate: d.slice(0, 10).replace(/-/g, ''), transTime: d.slice(11, 19),
      sender: { displayName: 'ลูกค้า', account: { type: 'BANKAC', value: 'xxx-x-x1234-x' } }, receiver: { displayName: 'ร้าน', account: { type: 'BANKAC', value: 'xxx-x-x5678-x' } }, amount: s.amount, paidLocalAmount: s.amount, countryCode: 'TH' } });
  }
  send(res, 404, { error: 'no such path' });
}).listen(9922, '127.0.0.1', () => console.log('mock slip services on 127.0.0.1:9922'));
