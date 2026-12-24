import { toISODate } from '@fieldbook/core/dates';
import '@fieldbook/ui/fonts';
import '@fieldbook/ui/fieldbook.css';
import { demoStart } from '@fieldbook/ui/demo';
import { DesktopApp } from '@fieldbook/ui/screens/DesktopApp';
import { connectShell, type ThemePref } from '@fieldbook/ui/theme';
import { clockFromAddress } from '@fieldbook/ui/useNow';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { connectClaudeCode, type ShellConnector } from './connector';
import { type ShellCallReview, shellReviewApi } from './callreview';
import { demoReviewApi } from '@fieldbook/ui/review/api';
import { type ShellPrefs, WindowsOptions } from './options';
import { type ShellBackups, windowsDevice } from './device';
import { type ShellSheets, shellSheets } from './sheets';

// The Windows shell (electron/preload.cjs). Missing when this runs in a plain browser.
declare global {
  interface Window {
    fieldbookShell?: { setTheme(pref: ThemePref): void; sheets: ShellSheets; connector: ShellConnector; backups: ShellBackups; callReview: ShellCallReview; prefs: ShellPrefs };
  }
}
if (window.fieldbookShell) connectShell(window.fieldbookShell.setTheme);

// Fictional demo data only. The local PowerSync database replaces it once sync is set up.
const fixedNow = clockFromAddress();
const connect = window.fieldbookShell ? connectClaudeCode(window.fieldbookShell.connector) : undefined;
const { data, team } = demoStart(fixedNow);
const device = window.fieldbookShell ? windowsDevice(window.fieldbookShell.backups, team.demo) : undefined;
// The real Call Review in the Windows app; made-up calls in a plain browser (?review=empty|stopped|not-installed|starting|older-copy|recording to look at a state).
const reviewState = new URLSearchParams(location.search).get('review');
const review = window.fieldbookShell
  ? shellReviewApi(window.fieldbookShell.callReview)
  : demoReviewApi(toISODate(fixedNow ?? new Date()), data.leads, {
      empty: reviewState === 'empty',
      recording: reviewState === 'recording',
      link: reviewState && ['stopped', 'not-installed', 'starting', 'older-copy', 'failed', 'checking'].includes(reviewState) ? (reviewState as 'stopped') : 'ready',
    });

// The Windows app's own row on More: tray and start-with-Windows, both off until he turns them on.
const moreItems = window.fieldbookShell ? [{ id: 'windows', label: 'This Windows app', hint: 'Tray icon, start with Windows', icon: 'settings' as const, render: () => <WindowsOptions prefs={window.fieldbookShell!.prefs} /> }] : undefined;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DesktopApp review={review} moreItems={moreItems} initial={data} team={team} device={device} fixedNow={fixedNow} connect={connect} askEngine={() => import('@fieldbook/connector/ask')} sheetBridge={window.fieldbookShell ? shellSheets(window.fieldbookShell.sheets) : undefined} />
  </StrictMode>,
);
