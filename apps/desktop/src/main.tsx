import '@fieldbook/ui/fonts';
import '@fieldbook/ui/fieldbook.css';
import { toISODate } from '@fieldbook/core/dates';
import { buildSeed } from '@fieldbook/core/seed';
import { DesktopApp } from '@fieldbook/ui/screens/DesktopApp';
import { connectShell, type ThemePref } from '@fieldbook/ui/theme';
import { clockFromAddress } from '@fieldbook/ui/useNow';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { connectClaudeCode, type ShellConnector } from './connector';
import { type ShellSheets, shellSheets } from './sheets';

// The Windows shell (electron/preload.cjs). Missing when this runs in a plain browser.
declare global {
  interface Window {
    fieldbookShell?: { setTheme(pref: ThemePref): void; sheets: ShellSheets; connector: ShellConnector };
  }
}
if (window.fieldbookShell) connectShell(window.fieldbookShell.setTheme);

// Fictional demo data only. The local PowerSync database replaces it once sync is set up.
const fixedNow = clockFromAddress();
const connect = window.fieldbookShell ? connectClaudeCode(window.fieldbookShell.connector) : undefined;
const data = buildSeed(toISODate(fixedNow ?? new Date()));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DesktopApp initial={data} fixedNow={fixedNow} connect={connect} askEngine={() => import('@fieldbook/connector/ask')} sheetBridge={window.fieldbookShell ? shellSheets(window.fieldbookShell.sheets) : undefined} />
  </StrictMode>,
);
