// Stand-in for LINE, for scripts/test-line.cjs only, on port 9911:
//   POST /verify                      like https://api.line.me/oauth2/v2.1/verify (ID tokens that start with good- pass)
//   /v2/bot/richmenu...               like the Messaging API rich menu calls (the access token good-token passes)
// Run wrangler dev with --var LINE_VERIFY_URL:http://127.0.0.1:9911/verify --var LINE_API_URL:http://127.0.0.1:9911 --var LINE_DATA_URL:http://127.0.0.1:9911
const menus = [{ richMenuId: 'richmenu-old-chatbot', name: 'Old chatbot menu' }, { richMenuId: 'richmenu-pos-old', name: 'POS Craft 2026-12-01' }];
const state = { default: 'richmenu-old-chatbot', images: {}, unlinked: [] };
require('http').createServer((q, r) => { const ch = []; q.on('data', (d) => ch.push(d)); q.on('end', () => { const raw = Buffer.concat(ch); r.setHeader('content-type', 'application/json');
  const u = q.url; const send = (code, o) => { r.statusCode = code; r.end(JSON.stringify(o)); };
  if (u === '/verify') { const p = new URLSearchParams(raw.toString());
    if (p.get('id_token') && p.get('id_token').startsWith('good-')) return send(200, { iss: 'https://access.line.me', sub: 'U' + Buffer.from(p.get('id_token').slice(5)).toString('hex').padEnd(32, '0').slice(0, 32), aud: p.get('client_id'), name: 'Ploy Test', picture: 'https://profile.line-scdn.net/x' });
    return send(400, { error: 'invalid_request', error_description: 'Invalid IdToken.' }); }
  if (u === '/_state') return send(200, { menus, ...state });
  if (q.headers.authorization !== 'Bearer good-token-0123456789abcdef') return send(401, { message: 'Authentication failed' });
  let m;
  if (u === '/v2/bot/richmenu/list' && q.method === 'GET') return send(200, { richmenus: menus });
  if (u === '/v2/bot/richmenu' && q.method === 'POST') { const b = JSON.parse(raw.toString()); const id = 'richmenu-' + Date.now(); menus.push({ richMenuId: id, ...b }); return send(200, { richMenuId: id }); }
  if ((m = u.match(/^\/v2\/bot\/richmenu\/([\w-]+)\/content$/)) && q.method === 'POST') { state.images[m[1]] = raw.length + ' bytes ' + q.headers['content-type']; return send(200, {}); }
  if ((m = u.match(/^\/v2\/bot\/user\/all\/richmenu\/([\w-]+)$/)) && q.method === 'POST') { state.default = m[1]; return send(200, {}); }
  if (u === '/v2/bot/richmenu/bulk/unlink' && q.method === 'POST') { state.unlinked.push(...JSON.parse(raw.toString()).userIds); return send(202, {}); }
  if ((m = u.match(/^\/v2\/bot\/richmenu\/([\w-]+)$/)) && q.method === 'DELETE') { const i = menus.findIndex((x) => x.richMenuId === m[1]); if (i >= 0) menus.splice(i, 1); if (state.default === m[1]) state.default = null; return send(200, {}); }
  send(404, { message: 'Not found' });
}); }).listen(9911);
