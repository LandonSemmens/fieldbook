/**
 * Getting the photo and the question to Claude, Gemini or ChatGPT, and the answer back.
 * Fieldbook never talks to either one itself: he sends it from his own account.
 * Each app passes its own version (iPhone share list, Windows clipboard); this
 * file has the plain-browser one.
 */
export type Assistant = 'claude' | 'gemini' | 'chatgpt';
export const ASSISTANTS: readonly Assistant[] = ['claude', 'gemini', 'chatgpt'];
export const ASSISTANT_NAME: Record<Assistant, string> = { claude: 'Claude', gemini: 'Gemini', chatgpt: 'ChatGPT' };

/** The iPhone opens its app for these when it is installed, and the website when it isn't. */
export const ASSISTANT_URL: Record<Assistant, string> = {
  claude: 'https://claude.ai/new',
  gemini: 'https://gemini.google.com/app',
  chatgpt: 'https://chatgpt.com/',
};

export interface SheetBridge {
  device: 'phone' | 'pc';
  copyText(text: string): Promise<void>;
  /** The share list with the photo in it. False when he closed it without picking anything. */
  sharePhoto?(photo: Blob): Promise<boolean>;
  copyPhoto?(photo: Blob): Promise<void>;
  savePhoto(photo: Blob): Promise<void>;
  open(app: Assistant): Promise<void>;
  /** Claude's own Windows app, with the question already typed (support.claude.com/en/articles/14729294). */
  openClaudeApp?(question: string): Promise<void>;
  /** The Code tab of that app, with the question typed. It has the tools that can save coaching. */
  openClaudeCode?(question: string): Promise<void>;
  /** What is copied right now. */
  paste(): Promise<string>;
  /** Paste may be tried when the window comes back to the front, without asking. Windows only: iPhone would ask him every time. */
  autoPaste: boolean;
}

export async function toPng(photo: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(photo);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  bmp.close();
  return new Promise((done, fail) => c.toBlob((b) => (b ? done(b) : fail(new Error('The photo could not be copied.'))), 'image/png'));
}

export const photoFile = (photo: Blob) => new File([photo], 'day-sheet.jpg', { type: 'image/jpeg' });

export function browserBridge(device: 'phone' | 'pc'): SheetBridge {
  const canShare = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [photoFile(new Blob(['x']))] });
  return {
    device,
    autoPaste: false,
    copyText: (text) => navigator.clipboard.writeText(text),
    copyPhoto: device === 'pc' ? (photo) => navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(photo) })]) : undefined,
    sharePhoto:
      device === 'phone' && canShare
        ? async (photo) => {
            try {
              await navigator.share({ files: [photoFile(photo)] });
              return true;
            } catch (e) {
              if (e instanceof DOMException && e.name === 'AbortError') return false;
              throw e;
            }
          }
        : undefined,
    async savePhoto(photo) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(photo);
      a.download = 'day-sheet.jpg';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    },
    async open(app) {
      window.open(ASSISTANT_URL[app], '_blank', 'noopener');
    },
    paste: () => navigator.clipboard.readText(),
  };
}
