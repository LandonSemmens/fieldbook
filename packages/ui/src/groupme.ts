/**
 * GroupMe: where the team posts what happened after every meeting. Fieldbook
 * only ever copies the message. On the iPhone the Copy button also opens the
 * GroupMe app, so he only has to paste and send. The PC and the web version
 * only copy. Nothing here sends anything.
 */
import { createContext, useCallback, useContext } from 'react';
import { copyText } from './screens/OtherMessages';

/** What the iPhone shell gives us. Left out on the PC and the web. */
export interface GroupMeBridge {
  /** 'missing': the phone says GroupMe isn't there, or it didn't open. */
  open(): Promise<'opened' | 'missing'>;
}

export const GroupMeContext = createContext<GroupMeBridge | null>(null);

export interface CopyResult {
  copied: boolean;
  groupMe: 'opened' | 'missing' | 'off';
}

/** Copies first. GroupMe is only opened once the words are safely on the clipboard. */
export async function copyForGroupMe(text: string, bridge: GroupMeBridge | null, copy: (t: string) => Promise<boolean>): Promise<CopyResult> {
  const copied = await copy(text);
  if (!copied || !bridge) return { copied, groupMe: 'off' };
  try {
    return { copied, groupMe: await bridge.open() };
  } catch {
    return { copied, groupMe: 'missing' };
  }
}

/** What to tell him after Copy. */
export function copyWords(r: CopyResult | null): string | null {
  if (!r) return null;
  if (!r.copied) return 'Couldn’t copy. Select the words above and copy them.';
  if (r.groupMe === 'opened') return 'Copied. GroupMe is open: paste and send.';
  if (r.groupMe === 'missing') return 'Copied. GroupMe didn’t open, so open it yourself and paste.';
  return null;
}

/** The Copy button's behavior and label for the screen it is on. */
export function useGroupMeCopy() {
  const bridge = useContext(GroupMeContext);
  const copy = useCallback((text: string) => copyForGroupMe(text, bridge, copyText), [bridge]);
  return { copy, opens: bridge !== null };
}

/** GroupMe's address on an iPhone. Not documented by GroupMe, so a phone that doesn't answer to it just gets the copied message and a plain note. */
export const GROUPME_URL = 'groupme://';

/** What the shell can do with an address: Capacitor's App plugin on the iPhone. */
export interface UrlOpener {
  canOpenUrl(o: { url: string }): Promise<{ value: boolean }>;
  openUrl(o: { url: string }): Promise<unknown>;
}

/** Opens GroupMe if the phone has it. Says 'missing' if it isn't there or won't open. */
export function groupMeBridge(app: UrlOpener, url = GROUPME_URL): GroupMeBridge {
  return {
    async open() {
      try {
        if (!(await app.canOpenUrl({ url })).value) return 'missing';
        await app.openUrl({ url });
        return 'opened';
      } catch {
        return 'missing';
      }
    },
  };
}
