/* Where POS Craft keeps its data. Every store has the same small set of calls, so server/core.js never knows which
   database it talks to. Add another database by writing one more of these.

     ready()                          -> { ok, needSql?, error? }   creates the table where it can
     get(path)                        -> row or null
     put({ path, coll, id, data, owner }) -> new revision number
     del(path)                        -> new revision number (soft delete, so other devices hear about it)
     changes(since, limit, colls, guest) -> rows changed after revision `since`, oldest first; with guest {owner, after},
                                         orders only if that owner's or created after `after`
     list(coll)                       -> live rows of one collection
     findOrders({ store, table, sess, from, to, owner }) -> live orders that match (the database does the filtering)
     countRecent(coll, owner, after)  -> how many rows that owner created since `after`
     purge(before)                    -> drop expired sign-ins, pairing codes and tries (orders are kept for sales and tax)

   A row is { path, coll, id, data (object), owner, deleted (bool), rev (number) }. */

export const SQL_SETUP = [
  `CREATE TABLE IF NOT EXISTS pc_docs (path TEXT PRIMARY KEY, coll TEXT NOT NULL, id TEXT NOT NULL, data TEXT, owner TEXT,
     deleted INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS pc_docs_rev ON pc_docs (rev)',
  'CREATE INDEX IF NOT EXISTS pc_docs_coll ON pc_docs (coll, owner, created_at)',
  /* orders by branch and time (the Sales tab) and by table bill (receipts, Close table), so they stay fast as years of orders pile up */
  "CREATE INDEX IF NOT EXISTS pc_docs_osales ON pc_docs (json_extract(data, '$.store'), json_extract(data, '$.createdAt')) WHERE coll = 'orders'",
  "CREATE INDEX IF NOT EXISTS pc_docs_obill ON pc_docs (json_extract(data, '$.tableSess')) WHERE coll = 'orders'",
];
const NEXT_REV = '(SELECT COALESCE(MAX(rev), 0) + 1 FROM pc_docs)';
const rowOut = (r) => r && ({ path: r.path, coll: r.coll, id: r.id, data: r.data == null ? null : JSON.parse(r.data), owner: r.owner, deleted: !!r.deleted, rev: Number(r.rev) });

/* SQLite in both of its homes: Cloudflare D1, and a file on disk (node:sqlite) for Docker and your own server.
   `q(sql, args)` returns rows. Writes are one statement each, and SQLite runs them one at a time, so revisions never clash. */
export function sqlStore(kind, label, q, setup) {
  let once = null;
  return {
    kind, label,
    ready() { once = once || setup().then(() => ({ ok: true }), (e) => { once = null; return { ok: false, error: String(e && e.message || e) }; }); return once; },
    async get(path) { return rowOut((await q('SELECT * FROM pc_docs WHERE path = ?', [path]))[0]) || null; },
    async put({ path, coll, id, data, owner }) {
      const r = await q(`INSERT INTO pc_docs (path, coll, id, data, owner, deleted, rev, created_at) VALUES (?, ?, ?, ?, ?, 0, ${NEXT_REV}, ?)
        ON CONFLICT(path) DO UPDATE SET data = excluded.data, owner = excluded.owner, deleted = 0, rev = excluded.rev RETURNING rev`,
      [path, coll, id, JSON.stringify(data), owner || null, Date.now()]);
      return Number(r[0].rev);
    },
    async del(path) {
      /* never a hard delete here: revision numbers come from the highest row, so removing it would hand its number out again */
      const r = await q(`UPDATE pc_docs SET deleted = 1, data = NULL, rev = ${NEXT_REV} WHERE path = ? RETURNING rev`, [path]);
      return r[0] ? Number(r[0].rev) : 0;
    },
    async changes(since, limit, colls, guest) {
      const g = guest ? " AND (coll <> 'orders' OR owner = ? OR created_at > ?)" : '';
      /* "+coll" keeps SQLite on the rev index, so a poll reads only what changed, not every order ever kept */
      return (await q(`SELECT * FROM pc_docs WHERE rev > ? AND +coll IN (${colls.map(() => '?').join(',')})${g} ORDER BY rev LIMIT ?`,
        [since, ...colls, ...(guest ? [guest.owner, guest.after] : []), limit])).map(rowOut);
    },
    async list(coll) { return (await q('SELECT * FROM pc_docs WHERE coll = ? AND deleted = 0', [coll])).map(rowOut); },
    async findOrders(f) {
      const w = ["coll = 'orders'", 'deleted = 0'], a = [];
      if (f.owner) { w.push('owner = ?'); a.push(f.owner); }
      if (f.sess) { w.push("json_extract(data, '$.tableSess') = ?"); a.push(f.sess); }
      if (f.store) { w.push("json_extract(data, '$.store') = ?"); a.push(f.store); }
      if (f.from != null) { w.push("json_extract(data, '$.createdAt') >= ?"); a.push(+f.from); }
      if (f.to != null) { w.push("json_extract(data, '$.createdAt') < ?"); a.push(+f.to); }
      return (await q(`SELECT * FROM pc_docs WHERE ${w.join(' AND ')}`, a)).map(rowOut);
    },
    async countRecent(coll, owner, after) { return Number((await q('SELECT COUNT(*) AS n FROM pc_docs WHERE coll = ? AND owner = ? AND created_at > ?', [coll, owner, after]))[0].n); },
    async purge(before) {
      await q(`UPDATE pc_docs SET deleted = 1, data = NULL WHERE coll IN ('_sess', '_pair', '_rl') AND deleted = 0 AND json_extract(data, '$.exp') < ?`, [Date.now()]);
      /* only private rows are removed for good: a deleted menu item or order stays as a marker, so a tablet that was off
         for weeks still hears that it is gone */
      await q(`DELETE FROM pc_docs WHERE deleted = 1 AND coll IN ('_sess', '_pair', '_rl') AND created_at < ? AND rev < (SELECT MAX(rev) FROM pc_docs)`, [before]);
    },
  };
}

/* Cloudflare D1: the database Cloudflare makes for you when you press Deploy to Cloudflare */
export function d1Store(db) {
  const q = async (sql, args) => (await db.prepare(sql).bind(...args).all()).results || [];
  return sqlStore('d1', 'Cloudflare D1', q, async () => { await db.batch(SQL_SETUP.map((s) => db.prepare(s))); });
}

/* Supabase (Postgres) through its REST API, with the project's secret key. The key stays on the server: phones only
   ever talk to /api. The table comes from supabase/schema.sql, pasted once into Supabase's SQL editor. */
export function supabaseStore(baseUrl, key) {
  const base = String(baseUrl).replace(/\/+$/, '') + '/rest/v1/pc_docs';
  const headers = { apikey: key, 'content-type': 'application/json' };
  if (/^eyJ/.test(key)) headers.authorization = 'Bearer ' + key;   // older service_role keys are JWTs
  const call = async (qs, init = {}) => {
    const r = await fetch(base + qs, { ...init, headers: { ...headers, ...(init.headers || {}) } });
    const text = await r.text();
    let v = null; try { v = text ? JSON.parse(text) : null; } catch (e) { v = text; }
    if (!r.ok) { const e = new Error((v && v.message) || ('Supabase answered ' + r.status)); e.status = r.status; e.code = v && v.code; throw e; }
    return v;
  };
  const eq = (v) => 'eq.' + encodeURIComponent(v);
  const COLS = 'select=path,coll,id,data,owner,deleted,rev';
  const fix = (r) => r && ({ ...r, rev: Number(r.rev), deleted: !!r.deleted });
  /* Supabase answers at most 1000 rows at a time, so long lists are read page by page */
  const all = async (qs) => {
    const out = [];
    for (let off = 0; ; off += 1000) {
      const page = await call(`${qs}&order=rev.asc&limit=1000&offset=${off}`);
      out.push(...page); if (page.length < 1000 || off > 2e6) return out;
    }
  };
  let once = null;
  return {
    kind: 'supabase', label: 'Supabase',
    ready() {
      once = once || call('?select=path&limit=1').then(() => ({ ok: true }), (e) => {
        once = null;
        if (e.status === 404 || e.code === 'PGRST205' || e.code === '42P01') return { ok: false, needSql: true, error: 'The pc_docs table is missing' };
        if (e.status === 401 || e.status === 403) return { ok: false, error: 'Supabase did not accept the key. Use the project\'s secret (service role) key.' };
        return { ok: false, error: e.message };
      });
      return once;
    },
    async get(path) { const r = await call(`?${COLS}&path=${eq(path)}`); return fix(r[0]) || null; },
    async put({ path, coll, id, data, owner }) {
      const r = await call('?on_conflict=path&select=rev', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({ path, coll, id, data, owner: owner || null, deleted: false }) });
      return Number(r[0].rev);
    },
    async del(path) {
      if (path.startsWith('_')) { await call(`?path=${eq(path)}`, { method: 'DELETE' }); return 0; }
      const r = await call(`?path=${eq(path)}&select=rev`, { method: 'PATCH', headers: { prefer: 'return=representation' }, body: JSON.stringify({ deleted: true, data: null }) });
      return r[0] ? Number(r[0].rev) : 0;
    },
    async changes(since, limit, colls, guest) {
      const g = guest ? `&or=(coll.neq.orders,owner.eq.${encodeURIComponent(guest.owner)},created_at.gt.${Math.floor(guest.after)})` : '';
      return (await call(`?${COLS}&rev=gt.${since}&coll=in.(${colls.join(',')})${g}&order=rev.asc&limit=${limit}`)).map(fix);
    },
    async list(coll) { return (await all(`?${COLS}&coll=${eq(coll)}&deleted=is.false`)).map(fix); },
    async findOrders(f) {
      let qs = `?${COLS}&coll=eq.orders&deleted=is.false`;
      if (f.owner) qs += '&owner=' + eq(f.owner);
      if (f.sess) qs += '&data->>tableSess=' + eq(f.sess);
      if (f.store) qs += '&data->>store=' + eq(f.store);
      /* createdAt is a 13-digit time, so comparing it as text is the same as comparing the numbers */
      if (f.from != null) qs += '&data->>createdAt=gte.' + Math.floor(+f.from);
      if (f.to != null) qs += '&data->>createdAt=lt.' + Math.floor(+f.to);
      return (await all(qs)).map(fix);
    },
    async countRecent(coll, owner, after) { return (await call(`?select=path&coll=${eq(coll)}&owner=${eq(owner)}&created_at=gt.${after}&limit=100`)).length; },
    async purge(before) {
      await call(`?coll=in.(_sess,_pair,_rl)&data->>exp=lt.${Date.now()}`, { method: 'DELETE' });
      await call(`?deleted=is.true&coll=in.(_sess,_pair,_rl)&created_at=lt.${before}`, { method: 'DELETE' });
    },
  };
}

/* Pick the store from the settings the cloud gives us. Supabase wins when its two settings are there, so you can keep
   the app on one cloud and the data on another. */
export function pickStore(env, fallback) {
  const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) return supabaseStore(url, key);
  if (env.DB && typeof env.DB.prepare === 'function') return d1Store(env.DB);
  if (fallback) return fallback;
  return {
    kind: 'none', label: 'No database',
    ready: async () => ({ ok: false, error: 'No database is set. Add SUPABASE_URL and SUPABASE_SECRET_KEY in your cloud settings, then deploy again.' }),
  };
}
