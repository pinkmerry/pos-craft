/* Vercel entry point. vercel.json sends every /api/<path> here as /api?__p=<path>; the app folder is served as files.
   The database is Supabase: the Deploy button asks for SUPABASE_URL and SUPABASE_SECRET_KEY. */
import { handle } from '../server/core.js';
import { pickStore } from '../server/stores.js';

let store = null;
export default {
  fetch(request) {
    const p = new URL(request.url).searchParams.get('__p');
    return handle(request, process.env, (store = store || pickStore(process.env)), { path: p == null ? undefined : p, ip: request.headers.get('x-real-ip') || '' });
  },
};
