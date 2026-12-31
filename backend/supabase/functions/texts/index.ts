/**
 * The texts he approved, for the free Shortcut on his own iPhone. A Supabase
 * Edge Function named "texts", in one file so it can be pasted into the
 * dashboard. "Verify JWT" is off: a Shortcut can't sign in, so the long
 * private link he made in Fieldbook is what lets it in.
 *
 *  - ?k=LINK               the approved texts, each given out once.
 *  - ?k=LINK&sent=ID       "that one went".
 *
 * It sends nothing itself. Which texts may go is decided in the database
 * (20261236000000_texts.sql). Nothing is logged.
 */
export interface TextsEnv {
  supabaseUrl: string;
  /** The project's public key. The link decides everything. */
  supabaseKey: string;
  fetch: typeof fetch;
}

const HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' };
const say = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const LINK = /^[0-9a-f]{64}$/;
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const OLD_LINK = 'This link doesn’t work any more. Make a new one in Fieldbook, in Texts.';

/** Ten digits get the 1 in front, so the phone never wonders. */
const dialable = (phone: string) => {
  const d = phone.replace(/\D/g, '');
  return d.length === 10 ? `+1${d}` : `+${d}`;
};

export async function answer(req: Request, env: TextsEnv): Promise<Response> {
  if (req.method !== 'GET') return say(405, { texts: [], problem: 'get-only' });
  const url = new URL(req.url);
  const link = url.searchParams.get('k') ?? '';
  if (!LINK.test(link)) return say(401, { texts: [], problem: OLD_LINK });
  const sent = url.searchParams.get('sent');
  if (sent !== null && !ID.test(sent)) return say(400, { ok: false });

  const ask = (name: string, args: object) =>
    env.fetch(`${env.supabaseUrl}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: env.supabaseKey, 'content-type': 'application/json' }, body: JSON.stringify(args) });
  let res: Response;
  try {
    res = await (sent ? ask('texts_sent', { p_token: link, p_id: sent }) : ask('texts_take', { p_token: link }));
  } catch {
    return say(502, { texts: [], problem: 'No answer. Try again in a minute.' });
  }
  if (res.status === 401) return say(401, { texts: [], problem: OLD_LINK });
  if (!res.ok) return say(502, { texts: [], problem: 'No answer. Try again in a minute.' });
  const got: unknown = await res.json().catch(() => null);
  if (sent) return say(200, { ok: got === true });
  if (!Array.isArray(got)) return say(502, { texts: [], problem: 'No answer. Try again in a minute.' });
  // The address the Shortcut called, so it only ever holds one link.
  const back = `${env.supabaseUrl}/functions/v1/texts?k=${link}&sent=`;
  return say(200, { texts: (got as { id: string; to: string; words: string }[]).map((t) => ({ to: dialable(t.to), words: t.words, done: back + t.id })) });
}

declare const Deno: { env: { get(name: string): string | undefined } };

export default {
  fetch: (req: Request) => answer(req, { supabaseUrl: Deno.env.get('SUPABASE_URL') ?? '', supabaseKey: Deno.env.get('SUPABASE_ANON_KEY') ?? '', fetch }),
};
