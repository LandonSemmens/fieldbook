/**
 * Getting a day sheet photo to the Claude or Gemini app and the answer back
 * (ios/App/App/FieldbookSheetsPlugin.swift). Fieldbook sends nothing itself.
 */
import { registerPlugin } from '@capacitor/core';
import type { Assistant, SheetBridge } from '@fieldbook/ui/sheet/bridge';

interface FieldbookSheetsPlugin {
  copyText(options: { text: string }): Promise<void>;
  /** iPhone asks "Allow Paste?" each time. */
  paste(): Promise<{ text: string }>;
  /** `photo` is a JPEG in base64. */
  sharePhoto(options: { photo: string }): Promise<{ shared: boolean }>;
  savePhoto(options: { photo: string }): Promise<void>;
  open(options: { app: Assistant }): Promise<void>;
}

const native = registerPlugin<FieldbookSheetsPlugin>('FieldbookSheets');

const base64 = (photo: Blob) =>
  new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done((r.result as string).split(',')[1]!);
    r.onerror = () => fail(r.error);
    r.readAsDataURL(photo);
  });

export const phoneSheets: SheetBridge = {
  device: 'phone',
  autoPaste: false,
  copyText: (text) => native.copyText({ text }),
  sharePhoto: async (photo) => (await native.sharePhoto({ photo: await base64(photo) })).shared,
  savePhoto: async (photo) => native.savePhoto({ photo: await base64(photo) }),
  open: (app) => native.open({ app }),
  paste: async () => (await native.paste()).text,
};
