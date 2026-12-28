// Stand-in for LINE's ID token check (https://api.line.me/oauth2/v2.1/verify), for scripts/test-line.cjs only.
// Tokens that start with good- are accepted; anything else is refused the way LINE refuses it.
require('http').createServer((q, r) => { let b=''; q.on('data', d => b += d); q.on('end', () => { const p = new URLSearchParams(b); r.setHeader('content-type','application/json');
 if (p.get('id_token') && p.get('id_token').startsWith('good-')) { r.end(JSON.stringify({ iss:'https://access.line.me', sub:'U' + p.get('id_token').slice(5).padEnd(32,'0'), aud:p.get('client_id'), name:'Ploy Test', picture:'https://profile.line-scdn.net/x' })); }
 else { r.statusCode = 400; r.end(JSON.stringify({ error:'invalid_request', error_description:'Invalid IdToken.' })); } console.log('verify', p.get('client_id'), p.get('id_token')); }); }).listen(9911);
