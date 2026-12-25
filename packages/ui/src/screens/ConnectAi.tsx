/** Letting Claude, Gemini or ChatGPT into his Fieldbook, so he can ask from inside those apps with nothing to copy. */
import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { Segments } from '../components/Segments';
import { ASSISTANT_NAME, type Assistant, ASSISTANTS, type SheetBridge } from '../sheet/bridge';

const HOME: Record<Assistant, string> = { claude: 'https://claude.ai/customize/connectors', gemini: 'https://gemini.google.com', chatgpt: 'https://chatgpt.com' };
const STEPS: Record<Assistant, readonly string[]> = {
  claude: ['Open Claude’s connectors page (the button below) and sign in.', 'Press Add, then Add custom connector. Paste the address and press Continue.', 'Name it Fieldbook, leave the sign-in on OAuth, and press Add, then Connect.', 'A Fieldbook page opens. Type your email and the 6-digit code, check it says Claude, and press Allow Claude.'],
  gemini: ['Open Gemini, then Settings, Connected Apps, Custom apps.', 'Press Add a custom app, paste the address and press Next.', 'A Fieldbook page opens. Type your email and the 6-digit code, check it says Gemini, and press Allow Gemini.'],
  chatgpt: ['Open ChatGPT, then Settings, and find Apps or Connectors.', 'Add your own app or connector (it may ask you to turn on Developer mode), and paste the address.', 'A Fieldbook page opens. Type your email and the 6-digit code, check it says ChatGPT, and press Allow ChatGPT.'],
};
const NOT_THERE: Record<Assistant, string> = {
  claude: 'Claude’s free plan allows one custom connector.',
  gemini: 'Gemini only offers this on some personal accounts in the US. If it isn’t there, use Ask instead: it works with any plan.',
  chatgpt: 'ChatGPT only offers this on some plans. If it isn’t there, use Ask instead: it works with any plan.',
};

/** Where AI apps reach this Fieldbook. Null with practice people: there is no account to let them into. */
export function connectorAddress(env: Record<string, unknown> | undefined): string | null {
  const url = typeof env?.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL.trim().replace(/\/+$/, '') : '';
  return url ? `${url}/functions/v1/fieldbook` : null;
}

const ADDRESS = connectorAddress((import.meta as { env?: Record<string, unknown> }).env);

export function ConnectAi({ bridge, practice, address = ADDRESS }: { bridge: SheetBridge; practice: boolean; address?: string | null }) {
  const [app, setApp] = useState<Assistant>('claude');
  const [copied, setCopied] = useState<boolean | null>(null);
  const [there, setThere] = useState<boolean | null>(null);
  // It answers "sign in first" when it is switched on, and "not found" when it isn't.
  useEffect(() => {
    if (!address || practice) return;
    let stop = false;
    fetch(address, { method: 'GET' }).then(
      (r) => stop || setThere(r.status !== 404 && r.status < 500),
      () => stop || setThere(null),
    );
    return () => void (stop = true);
  }, [address, practice]);

  if (!address || practice)
    return (
      <div className="fb-card fb-ask__empty">
        <strong>Sign in first</strong>
        <span className="fb-muted">These are practice people. Once you are signed in to your own Fieldbook, you can let your AI app into it here.</span>
      </div>
    );
  if (there === false)
    return (
      <div className="fb-card fb-ask__empty">
        <strong>Not switched on yet</strong>
        <span className="fb-muted">Your admin turns this on once, for everyone. Until then, use Ask: it works with any AI app.</span>
      </div>
    );
  return (
    <div className="fb-ask fb-stack">
      <p style={{ margin: 0 }}>Connect it once, then ask right inside the app: “Who is on my board in Fieldbook?” or “Move Dana to Friday at 5.” Every change shows in AI changes, with an Undo.</p>
      <Segments label="AI app" value={app} onChange={setApp} options={ASSISTANTS.map((id) => ({ id, label: ASSISTANT_NAME[id] }))} />
      <section className="fb-card fb-send" aria-label={`Connect ${ASSISTANT_NAME[app]}`}>
        <h2 className="fb-send__title">Your Fieldbook address</h2>
        <code className="fb-mono" style={{ overflowWrap: 'anywhere' }}>
          {address}
        </code>
        <div className="fb-row fb-ask__buttons">
          <Button variant="action" onClick={() => void bridge.copyText(address).then(() => setCopied(true), () => setCopied(false))}>
            {copied ? 'Copied' : 'Copy the address'}
          </Button>
          <a className="fb-btn" href={HOME[app]} target="_blank" rel="noreferrer">
            Open {ASSISTANT_NAME[app]}
          </a>
        </div>
        {copied === false ? <p role="alert" style={{ margin: 0 }}>It couldn’t be copied. Select the address above and copy it.</p> : null}
        <ol className="fb-send__steps">
          {STEPS[app].map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </section>
      <span className="fb-muted fb-small">
        {NOT_THERE[app]} It only ever sees your own clients. To cut it off, remove Fieldbook inside {ASSISTANT_NAME[app]}.
      </span>
    </div>
  );
}
