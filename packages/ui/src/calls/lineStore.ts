/**
 * What is on the line right now, kept outside the screens. Every letter is
 * saved on this device as he types it, so a half-filled line is still there
 * after another section, a locked phone or a closed app. The last thing he did
 * and its Undo live here too, so changing sections never loses the way back.
 * Signing out clears it with the rest of the device (online/erase.ts).
 */
import { BLANK_LINE, type CallLine, type Landing, lineEmpty } from '@fieldbook/core/call-line';
import type { ISODate } from '@fieldbook/core/dates';

export interface Notice {
  text: string;
  /** The row on the sheet it is about, so the row can stand out. */
  appointmentId?: string;
  undo?: () => void;
  /** Undo, unless it is the line itself that comes back. */
  undoLabel?: string;
  /** One more thing he may mean, said quietly after Undo. */
  more?: { label: string; run: () => void };
  /** The likely next thing, in another app (a text with the time in it). */
  link?: { label: string; href: string };
}

export interface LineState {
  line: CallLine;
  notice: Notice | null;
  /** What is wrong with what he just tried, in plain words. Gone as soon as he types. */
  problem: string | null;
  /** The day in front. Null: the first day. */
  active: ISODate | null;
  /** A day he picked or typed besides the next two. */
  extra: ISODate | null;
  /** The booking he is moving on the sheet, waiting for its new time. */
  moving: string | null;
  /** The row he is writing on. A time that makes no sense yet doesn't take him off it. */
  row: Landing | null;
  /** What is in the Time box while he is in it. It counts once he leaves the box. */
  typing: string | null;
}

export interface LineStore {
  get(): LineState;
  set(patch: Partial<LineState>): void;
  subscribe(cb: () => void): () => void;
}

const keyOf = (ownerId: string) => `fieldbook.line.${ownerId}`;

function read(ownerId: string): CallLine {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(keyOf(ownerId)) ?? 'null');
    if (!kept || typeof kept !== 'object') return BLANK_LINE;
    const line = { ...BLANK_LINE } as Record<string, unknown>;
    // Only what the line has, and only when it is the right kind of thing.
    for (const [k, usual] of Object.entries(BLANK_LINE)) {
      const v = (kept as Record<string, unknown>)[k];
      if (typeof v === typeof usual || (usual === null && (typeof v === 'string' || typeof v === 'number'))) line[k] = v;
    }
    return line as unknown as CallLine;
  } catch {
    return BLANK_LINE;
  }
}

function make(ownerId: string): LineStore {
  let state: LineState = { line: read(ownerId), notice: null, problem: null, active: null, extra: null, moving: null, row: null, typing: null };
  const heard = new Set<() => void>();
  return {
    get: () => state,
    set(patch) {
      const was = state.line;
      state = { ...state, ...patch };
      if (state.line !== was)
        try {
          if (lineEmpty(state.line)) localStorage.removeItem(keyOf(ownerId));
          else localStorage.setItem(keyOf(ownerId), JSON.stringify(state.line));
        } catch {
          /* No room, or storage is off: the line still works while the app is open. */
        }
      for (const cb of heard) cb();
    },
    subscribe: (cb) => (heard.add(cb), () => void heard.delete(cb)),
  };
}

const stores = new Map<string, LineStore>();
export function lineStore(ownerId: string): LineStore {
  let s = stores.get(ownerId);
  if (!s) stores.set(ownerId, (s = make(ownerId)));
  return s;
}
/** For tests: as if the app was closed and opened again. */
export const forgetStores = () => stores.clear();
