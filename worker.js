/* Cloudflare entry point. Pages and pictures come straight from the app folder (free, not counted as requests);
   only /api/* runs this code. The database is D1 (binding DB), unless SUPABASE_URL and SUPABASE_SECRET_KEY are set. */
import { handle } from './server/core.js';
import { pickStore } from './server/stores.js';

let store = null;
export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/')) return handle(request, env, (store = store || pickStore(env)), { ip: request.headers.get('cf-connecting-ip') || '' });
    return env.ASSETS.fetch(request);
  },
};
