/**
 * The one way in for all three apps. With the three public values set it is
 * the real thing: sign in, then his own people. Without them it is made-up
 * people. Never some of each.
 */
import { type PublicConfig, readPublicConfig } from '@fieldbook/core/sync/auth';
import type { TeamApi } from '@fieldbook/core/team';
import { lazy, type ReactNode, Suspense, useState } from 'react';
import type { AppData } from '../data';
import { demoStart } from '../demo';
import { type DeviceBridge, WEB_DEVICE } from '../device';
import '../team/team.css';

// supabase-js and the database are only loaded when there is an account.
const AccountGate = lazy(() => import('./AccountGate'));

export interface StartProps {
  /** The shell's import.meta.env. */
  env: Record<string, string | undefined>;
  /** What this device can do. `practice`: made-up people, whose backups are kept apart. */
  device?: (practice: boolean) => DeviceBridge;
  fixedNow?: Date;
  children: (who: { initial: AppData; team: TeamApi; device: DeviceBridge }) => ReactNode;
}

export function Start({ env, device, fixedNow, children }: StartProps) {
  const [found] = useState((): { config: PublicConfig | null; device: DeviceBridge } | { problem: string } => {
    try {
      const config = readPublicConfig(env);
      return { config, device: device?.(!config) ?? WEB_DEVICE };
    } catch (e) {
      return { problem: (e as Error).message };
    }
  });
  if ('problem' in found)
    return (
      <main className="fb-lock">
        <div className="fb-lock__form" role="alert">
          <h1 className="fb-headline">Fieldbook won’t open like this</h1>
          <p>{found.problem}</p>
        </div>
      </main>
    );
  if (!found.config) return <MadeUp device={found.device} fixedNow={fixedNow} children={children} />;
  return (
    <Suspense fallback={null}>
      <AccountGate config={found.config} device={found.device}>
        {children}
      </AccountGate>
    </Suspense>
  );
}

function MadeUp({ device, fixedNow, children }: Pick<StartProps, 'fixedNow' | 'children'> & { device: DeviceBridge }) {
  const [{ data, team }] = useState(() => demoStart(fixedNow));
  return children({ initial: data, team, device });
}
