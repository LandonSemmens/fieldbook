/**
 * Phase 2 LiveContainer test screen (More > Device tests).
 *  (a) a local notification scheduled 1 minute ahead (no push under SideStore);
 *  (b) whether Apple's on-device Foundation Models answers.
 * Results stay on screen so he can screenshot them and report back.
 */
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { FoundationModels } from '@fieldbook/foundation-models';
import { Button } from '@fieldbook/ui/components/Button';
import { useState } from 'react';
import { checkForUpdate, currentVersion } from './ota';

type Result = { ok: boolean | null; text: string };
const IDLE: Result = { ok: null, text: '' };
const TEST_ID = 4201;

function ResultBox({ r }: { r: Result }) {
  if (!r.text) return null;
  const cls = r.ok === null ? 'fb-result' : r.ok ? 'fb-result fb-result--ok' : 'fb-result fb-result--bad';
  return (
    <div className={cls} role="status">
      {r.text}
    </div>
  );
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function DeviceTests() {
  const native = Capacitor.isNativePlatform();
  const [notif, setNotif] = useState<Result>(IDLE);
  const [ai, setAi] = useState<Result>(IDLE);
  const [ota, setOta] = useState<Result>(IDLE);

  async function scheduleReminder() {
    setNotif({ ok: null, text: 'Asking for permission…' });
    try {
      const perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') {
        setNotif({ ok: false, text: `Notifications are "${perm.display}". Turn them on in Settings, then try again.` });
        return;
      }
      const at = new Date(Date.now() + 60_000);
      await LocalNotifications.schedule({
        notifications: [
          {
            id: TEST_ID,
            title: 'Fieldbook test reminder',
            body: 'If you can read this, reminders work inside LiveContainer.',
            schedule: { at, allowWhileIdle: true },
          },
        ],
      });
      const pending = await LocalNotifications.getPending();
      const found = pending.notifications.some((n) => n.id === TEST_ID);
      setNotif({
        ok: found,
        text: found
          ? `Scheduled for ${at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}. Lock the phone now and wait for it.`
          : 'Scheduled, but iOS does not list it as pending. Wait a minute and note whether it still shows up.',
      });
    } catch (e) {
      setNotif({ ok: false, text: `Could not schedule: ${errText(e)}` });
    }
  }

  async function askModel() {
    setAi({ ok: null, text: 'Checking…' });
    try {
      const a = await FoundationModels.availability();
      if (!a.available) {
        setAi({ ok: false, text: `Not available: ${a.reason}` });
        return;
      }
      setAi({ ok: null, text: 'Available. Asking a question…' });
      const r = await FoundationModels.ask({ prompt: 'In one short sentence, say hello to Landon.' });
      setAi({ ok: true, text: `Answered in ${(r.ms / 1000).toFixed(1)} s:\n“${r.text}”` });
    } catch (e) {
      setAi({ ok: false, text: `Error: ${errText(e)}` });
    }
  }

  async function updates() {
    setOta({ ok: null, text: 'Checking…' });
    try {
      const version = await currentVersion();
      const r = await checkForUpdate();
      const msg: Record<typeof r.kind, string> = {
        'not-native': 'Only works in the iPhone app.',
        'not-set-up': 'Updates are not set up yet (no GitHub release address).',
        'up-to-date': 'Up to date.',
        'needs-new-ipa': 'A new version needs a new IPA from SideStore.',
        'ready-next-launch': 'Downloaded. Close Fieldbook and open it again to use it.',
      };
      setOta({ ok: r.kind === 'up-to-date' || r.kind === 'ready-next-launch', text: `Running ${version}. ${msg[r.kind]}` });
    } catch (e) {
      setOta({ ok: false, text: `Error: ${errText(e)}` });
    }
  }

  return (
    <>
      {native ? null : (
        <div className="fb-result fb-result--bad">These tests only work in the iPhone app, not in a browser.</div>
      )}
      <section className="fb-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="fb-label">1 · Reminder in 1 minute</div>
        <p className="fb-muted fb-phone__small" style={{ margin: 0 }}>
          Schedules a local reminder 60 seconds from now. Lock the phone after tapping.
        </p>
        <Button variant="action" onClick={scheduleReminder}>
          Schedule test reminder
        </Button>
        <ResultBox r={notif} />
      </section>
      <section className="fb-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="fb-label">2 · Apple Intelligence on this phone</div>
        <p className="fb-muted fb-phone__small" style={{ margin: 0 }}>
          Asks Apple's on-device model one short question. No internet needed.
        </p>
        <Button variant="action" onClick={askModel}>
          Ask Apple's model
        </Button>
        <ResultBox r={ai} />
      </section>
      <section className="fb-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="fb-label">3 · Updates</div>
        <Button onClick={updates}>Check for an update</Button>
        <ResultBox r={ota} />
      </section>
    </>
  );
}
