/**
 * For `npm run dev` only. A web page can't ask the Census itself, and nobody
 * has a route account yet, so the dev server answers for both:
 *  - /dev/find?line=…  passes one address line to the real Census geocoder;
 *  - /dev/route        runs the real route function against a stand-in.
 * Neither is in a built app. Use made-up or public addresses here.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { answer } from '../../../backend/supabase/functions/route/index';
import { geocodeUrl } from '../../core/src/geocode';
import { orsStandIn, STAND_IN_KEY } from '../../core/test/ors-stand-in';

const read = async (req: IncomingMessage): Promise<string> => {
  let text = '';
  for await (const chunk of req) text += chunk;
  return text;
};
const send = async (res: ServerResponse, from: Response) => {
  res.statusCode = from.status;
  res.setHeader('content-type', 'application/json');
  res.end(await from.text());
};

export const fieldStandIns = (): Plugin => ({
  name: 'fieldbook-field-stand-ins',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/dev/find', (req, res) => {
      const line = new URL(req.url ?? '', 'http://dev').searchParams.get('line') ?? '';
      fetch(geocodeUrl(line), { signal: AbortSignal.timeout(12_000) })
        .then((r) => send(res, r))
        .catch(() => send(res, Response.json({ error: 'offline' }, { status: 502 })));
    });
    server.middlewares.use('/dev/route', (req, res) => {
      void read(req).then(async (body) => {
        const token = `x.${btoa(JSON.stringify({ sub: 'dev' }))}.x`;
        await send(res, await answer(new Request('http://dev/route', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body }), { key: STAND_IN_KEY, supabaseUrl: 'http://dev', supabaseKey: '', fetch: orsStandIn(), now: Date.now }));
      });
    });
  },
});
