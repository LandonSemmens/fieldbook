import { type Assistant, type SheetBridge, toPng } from '@fieldbook/ui/sheet/bridge';

/** What electron/sheets.cjs does for the page. */
export interface ShellSheets {
  copyText(text: string): Promise<void>;
  copyPhoto(png: Uint8Array): Promise<void>;
  savePhoto(jpeg: Uint8Array): Promise<void>;
  open(app: Assistant | 'claude-app' | 'claude-code', question?: string): Promise<void>;
  paste(): Promise<string>;
}

const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

export const shellSheets = (shell: ShellSheets): SheetBridge => ({
  device: 'pc',
  autoPaste: true,
  copyText: shell.copyText,
  copyPhoto: async (photo) => shell.copyPhoto(await bytes(await toPng(photo))),
  savePhoto: async (photo) => shell.savePhoto(await bytes(photo)),
  open: (app) => shell.open(app),
  openClaudeApp: (question) => shell.open('claude-app', question),
  openClaudeCode: (question) => shell.open('claude-code', question),
  paste: shell.paste,
});
