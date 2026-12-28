/* SQLite file on disk, for Docker and your own server (Node 22.13 or newer has SQLite built in).
   Kept out of stores.js so the Cloudflare build never sees node:sqlite. */
import { DatabaseSync } from 'node:sqlite';
import { sqlStore, SQL_SETUP } from './stores.js';

export function fileStore(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  const q = async (sql, args) => db.prepare(sql).all(...args.map((a) => (a === undefined ? null : a)));
  return sqlStore('sqlite', 'SQLite file on this server', q, async () => { for (const s of SQL_SETUP) db.exec(s); });
}
