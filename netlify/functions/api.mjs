/* Netlify entry point: /api/* runs here; the app folder is served as plain files.
   The database is Supabase: the Deploy to Netlify button asks for SUPABASE_URL and SUPABASE_SECRET_KEY. */
import { handle } from '../../server/core.js';
import { pickStore } from '../../server/stores.js';

let store = null;
export default async (request, context) => handle(request, process.env, (store = store || pickStore(process.env)), { ip: (context && context.ip) || '' });
export const config = { path: ['/api', '/api/*'] };
