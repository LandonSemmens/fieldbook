// Call Review on this PC, as the Review screens see it. Everything goes through the Windows shell
// (electron/callreview.cjs), which holds the secret. This file only turns shell answers into the screens' words.
import type { CallDetail, CallSummary, Link, Waveform } from '@fieldbook/core/review';
import { type LiveHeard, type RebuttalAi, ReviewError, type ReviewApi, type Snapshot } from '@fieldbook/ui/review/api';

interface Answer {
  ok: boolean;
  status: number;
  json: (Record<string, unknown> & { error?: string }) | null;
  down?: boolean;
}

export interface ShellCallReview {
  snapshot(): Promise<Snapshot>;
  ensure(): Promise<Snapshot>;
  call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Answer>;
  chooseFolder(): Promise<{ ok: boolean; why?: string }>;
  pickCopy(): Promise<Answer | null>;
  dial(phone: string): Promise<boolean>;
  audioUrl(id: string): Promise<string | null>;
}

const base = (id: string) => `/api/fb/calls/${encodeURIComponent(id)}`;

export function shellReviewApi(shell: ShellCallReview, ai?: RebuttalAi): ReviewApi {
  /** A call that must work: anything else becomes words he can read. */
  const ask = async <T = Record<string, unknown>>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> => {
    const r = await shell.call(method, path, body);
    if (r.down) throw new ReviewError('Call Review isn’t running. Press Start it again at the top.');
    if (!r.ok) throw new ReviewError(typeof r.json?.error === 'string' ? r.json.error : 'Call Review couldn’t do that.');
    return r.json as T;
  };
  const post = (path: string, body: unknown = {}) => ask('POST', path, body).then(() => undefined);
  return {
    kind: 'shell',
    snapshot: () => shell.snapshot(),
    ensure: () => shell.ensure(),
    chooseFolder: () => shell.chooseFolder(),
    calls: async () => (await ask<{ calls: CallSummary[] }>('GET', '/api/fb/calls')).calls,
    detail: (id) => ask<CallDetail>('GET', base(id)),
    waveform: (id) => ask<Waveform>('GET', `${base(id)}/waveform?n=200`),
    audioUrl: (id) => shell.audioUrl(id),
    saveCoach: (id, text) => post(`${base(id)}/review`, { text }),
    saveCoaching: async (id, coaching, notes) => ({ keptHis: (await ask<{ kept_his?: boolean }>('POST', `${base(id)}/coaching`, { coaching, notes })).kept_his === true }),
    edit: (id, i, change) => post(`${base(id)}/edit`, { i, ...change }),
    restoreOriginal: (id) => post(`${base(id)}/restore_original`),
    addHighlight: (id, h) => post(`${base(id)}/highlights`, h),
    removeHighlight: (id, highlightId) => post(`${base(id)}/highlights/delete`, { id: highlightId }),
    keep: (id, keep) => post(`${base(id)}/keep`, { keep }),
    remove: (id) => post(`${base(id)}/delete`),
    bringBack: (id) => post(`${base(id)}/undelete`),
    transcribe: (id) => post(`${base(id)}/transcribe`),
    link: (id, link) => post(`${base(id)}/link`, link),
    unlink: (id) => post(`${base(id)}/unlink`),
    // "setting: on" is what the agent's own switch says; the server refuses without it.
    startRecording: (p) => post('/api/fb/record/start', { ...p, setting: 'on' }),
    setRecordingPerson: (p) => post('/api/fb/record/person', p),
    pauseRecording: (paused) => post('/api/fb/record/pause', { paused }),
    stopRecording: () => post('/api/fb/record/stop'),
    endRecording: (p) => post('/api/fb/record/end', p),
    live: (rev) => ask<LiveHeard>('GET', `/api/fb/live?after=${rev}`),
    ai,
    setPolicy: (recording) => post('/api/fb/policy', { recording }),
    dial: (phone) => shell.dial(phone),
    importPreview: () => ask('GET', '/api/fb/import/preview'),
    openOldWindow: () => post('/api/fb/open_window'),
  };
}

