import { toISODate } from '@fieldbook/core/dates';
import '@fieldbook/ui/fonts';
import '@fieldbook/ui/fieldbook.css';
import { Start } from '@fieldbook/ui/online/Start';
import { DesktopApp } from '@fieldbook/ui/screens/DesktopApp';
import { connectPrinter } from '@fieldbook/ui/calls/printer';
import { connectShell, type ThemePref } from '@fieldbook/ui/theme';
import { clockFromAddress } from '@fieldbook/ui/useNow';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { connectClaudeCode, type ShellConnector } from './connector';
import { desktopField, type ShellFind } from './field';
import { type ShellCallReview, shellReviewApi } from './callreview';
import type { Lead } from '@fieldbook/core/schema';
import { demoReviewApi, type RebuttalAi, type ReviewApi } from '@fieldbook/ui/review/api';
import { type ShellPrefs, WindowsOptions } from './options';
import { type ShellBackups, windowsDevice } from './device';
import { type ShellSheets, shellSheets } from './sheets';

// The Windows shell (electron/preload.cjs). Missing when this runs in a plain browser.
declare global {
  interface Window {
    fieldbookShell?: { setTheme(pref: ThemePref): void; sheets: ShellSheets; connector: ShellConnector; find: ShellFind; backups: ShellBackups; callReview: ShellCallReview; gemini: RebuttalAi; prefs: ShellPrefs; print(): Promise<unknown> };
  }
}
if (window.fieldbookShell) {
  connectShell(window.fieldbookShell.setTheme);
  connectPrinter(window.fieldbookShell.print);
}

const fixedNow = clockFromAddress();
const shell = window.fieldbookShell;
const field = desktopField(shell?.find);
const sheetBridge = shell ? shellSheets(shell.sheets) : undefined;

// The real Call Review in the Windows app; made-up calls in a plain browser (?review=empty|stopped|not-installed|starting|older-copy|recording to look at a state).
const reviewState = new URLSearchParams(location.search).get('review');
let review: ReviewApi | undefined = shell && shellReviewApi(shell.callReview, shell.gemini);
const connect = shell ? connectClaudeCode(shell.connector, review) : undefined;
const reviewFor = (leads: readonly Lead[]) =>
  (review ??= demoReviewApi(toISODate(fixedNow ?? new Date()), leads, {
    // A first-day agent has no people, so no recorded calls either.
    empty: reviewState === 'empty' || leads.length === 0,
    recording: reviewState === 'recording',
    link: reviewState && ['stopped', 'not-installed', 'starting', 'older-copy', 'failed', 'checking'].includes(reviewState) ? (reviewState as 'stopped') : 'ready',
  }));

// The Windows app's own row in Settings: tray and start-with-Windows, both off until he turns them on.
const moreItems = shell ? [{ id: 'windows', label: 'This Windows app', hint: 'Copy your recordings, microphone setup, start with Windows', icon: 'settings' as const, render: () => <WindowsOptions prefs={shell.prefs} callReview={shell.callReview} openCallReview={shellReviewApi(shell.callReview).openOldWindow} /> }] : undefined;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Start env={import.meta.env} device={shell && ((practice) => windowsDevice(shell.backups, practice))} fixedNow={fixedNow}>
      {(who) => <DesktopApp {...who} review={reviewFor(who.initial.leads)} moreItems={moreItems} field={field} fixedNow={fixedNow} connect={connect} askEngine={() => import('@fieldbook/connector/ask')} sheetBridge={sheetBridge} />}
    </Start>
  </StrictMode>,
);
