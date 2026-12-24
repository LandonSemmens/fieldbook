import '@fieldbook/ui/fonts';
import '@fieldbook/ui/fieldbook.css';
import { Start } from '@fieldbook/ui/online/Start';
import { DesktopApp } from '@fieldbook/ui/screens/DesktopApp';
import { connectShell, type ThemePref } from '@fieldbook/ui/theme';
import { clockFromAddress } from '@fieldbook/ui/useNow';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { connectClaudeCode, type ShellConnector } from './connector';
import { desktopField, type ShellFind } from './field';
import { type ShellBackups, windowsDevice } from './device';
import { type ShellSheets, shellSheets } from './sheets';

// The Windows shell (electron/preload.cjs). Missing when this runs in a plain browser.
declare global {
  interface Window {
    fieldbookShell?: { setTheme(pref: ThemePref): void; sheets: ShellSheets; connector: ShellConnector; find: ShellFind; backups: ShellBackups };
  }
}
if (window.fieldbookShell) connectShell(window.fieldbookShell.setTheme);

const fixedNow = clockFromAddress();
const shell = window.fieldbookShell;
const connect = shell ? connectClaudeCode(shell.connector) : undefined;
const field = desktopField(shell?.find);
const sheetBridge = shell ? shellSheets(shell.sheets) : undefined;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Start env={import.meta.env} device={shell && ((practice) => windowsDevice(shell.backups, practice))} fixedNow={fixedNow}>
      {(who) => <DesktopApp {...who} field={field} fixedNow={fixedNow} connect={connect} askEngine={() => import('@fieldbook/connector/ask')} sheetBridge={sheetBridge} />}
    </Start>
  </StrictMode>,
);
