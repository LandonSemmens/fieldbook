/**
 * The words of a text, filled in, and the link that opens it in his own
 * Messages app. Which texts there are is in texts.ts.
 */
import { formatDay, formatTime, type HHMM, type ISODate } from './dates';

export const TEXT_FIELDS = ['first', 'me', 'visit', 'when', 'day', 'time', 'address'] as const;

export interface TextWords {
  name: string;
  me: string;
  day: ISODate;
  /** "tomorrow", "today", or the day in words. */
  relative: string;
  time: string | null;
  address: string | null;
  virtual: boolean;
}

export function fillText(body: string, v: TextWords): string {
  const address = v.virtual ? '' : (v.address?.trim() ?? '');
  const words: Record<(typeof TEXT_FIELDS)[number], string> = {
    first: v.name.trim().split(/\s+/)[0] || 'there',
    me: v.me.trim().split(/\s+/)[0] || 'your agent',
    visit: v.virtual ? 'call' : 'visit',
    when: v.time ? `${v.relative} at ${v.time}` : v.relative,
    day: formatDay(v.day),
    time: v.time ?? 'the time we set',
    address,
  };
  // By phone, or no address yet: "at {address}" goes, not just the address.
  const said = address ? body : body.replace(/,?\s*(?:\bat\s+)?\{address\}/g, '');
  return said.replace(/\{(first|me|visit|when|day|time|address)\}/g, (_, k: keyof typeof words) => words[k]).trim();
}

/** Opens a new text. iPhone and Android both read this form. */
export const smsLink = (phone: string, text: string): string => `sms:${phone.replace(/[^\d+]/g, '')}${text ? `?&body=${encodeURIComponent(text)}` : ''}`;

/** For someone who wasn't there: two new times to pick from, or just the question when no day is open. */
export function missedText(v: { name: string; me: string; today: boolean; offer: { day: ISODate; times: readonly [HHMM, HHMM] } | null }): string {
  const first = v.name.trim().split(/\s+/)[0];
  const me = v.me.trim().split(/\s+/)[0];
  const when = v.offer ? `Would ${formatDay(v.offer.day)} at ${formatTime(v.offer.times[0])} or ${formatTime(v.offer.times[1])} work better?` : 'What day works better for you?';
  return `Hi${first ? ` ${first}` : ''}${me ? `, it’s ${me}` : ''}. Sorry I missed you${v.today ? ' today' : ''}. ${when}`;
}
