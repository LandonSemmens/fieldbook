/** Runs Claude Code's tools on the app's own live rows, so he sees each change the moment it happens. */
import { mirrorRow, withRow } from '@fieldbook/core/review';
import type { LiveData } from '@fieldbook/ui/live';
import type { ReviewApi } from '@fieldbook/ui/review/api';

export interface ShellConnector {
  /** Answers every call until the returned function is run. */
  answer(run: (tool: string, args: unknown) => Promise<unknown>): () => void;
}

const base64 = (b: Blob) =>
  new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done((r.result as string).split(',')[1]!);
    r.onerror = () => fail(r.error);
    r.readAsDataURL(b);
  });

export const connectClaudeCode = (shell: ShellConnector, review?: ReviewApi) => (live: LiveData) => {
  // One at a time, in the order they came, so no two calls work from the same rows.
  let last: Promise<unknown> = Promise.resolve();
  return shell.answer((tool, args) => {
    const turn = last.then(async () => {
      // Not part of opening the app: only loaded once Claude Code asks for something.
      const [{ runTool }, { localStore }, { ownerId }] = await Promise.all([import('@fieldbook/connector/tools'), import('@fieldbook/connector/store'), live.tables()]);
      const store = localStore({
        ownerId,
        assistant: 'claude_code',
        now: live.now,
        data: live.tables,
        commit: live.commit,
        photo: async (id) => {
          const blob = await live.photo(id);
          return blob && { data: await base64(blob), mimeType: blob.type || 'image/jpeg' };
        },
        ...(review && !live.practice
          ? {
              saveCoaching: async (id, coaching, notes) => {
                const { keptHis } = await review.saveCoaching(id, coaching, notes);
                // On the screen (and the phone) right away, not at the next look.
                const detail = await review.detail(id);
                live.update((d) => ({ ...d, call_reviews: withRow(d.call_reviews, mirrorRow(detail.summary, detail, d.call_reviews.find((r) => r.callreview_call_id === id), { ownerId, now: live.now() })) }));
                return { keptHis };
              },
            }
          : {}),
      });
      return runTool(store, tool, args);
    });
    last = turn.catch(() => {});
    return turn;
  });
};
