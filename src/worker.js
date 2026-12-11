// Worker entry: /api/* goes to the trip API, everything else is served from ./public.
// The same API file also works as a Cloudflare Pages Function (functions/api/[[route]].js).
import { onRequest } from '../functions/api/[[route]].js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const route = url.pathname.slice('/api/'.length).split('/').filter(Boolean);
      return onRequest({ request, env, params: { route } });
    }
    return env.ASSETS.fetch(request);
  },
};
