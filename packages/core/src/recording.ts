/**
 * Who has to be told before a call is recorded. Only the setting and this
 * warning exist for now; recording comes with Call Review (Phase 7). Nothing
 * here hides a recording from anyone, and nothing ever should.
 */
import { normalizePhone } from './duplicates';

/** Florida's area codes (NANPA). A person can move and keep a number, so this is a hint, not proof of where they are. */
export const FLORIDA_CODES: ReadonlySet<string> = new Set([
  '239', '305', '321', '324', '352', '386', '407', '448', '561', '645', '656', '689', '727', '728', '754', '772', '786', '813', '850', '863', '904', '941', '954',
]);

export function isFloridaNumber(phone: string | null | undefined): boolean {
  const n = normalizePhone(phone);
  return n !== null && FLORIDA_CODES.has(n.slice(0, 3));
}
/** "… Pensacola, FL" or "Florida" at the end of an address. */
export const isFloridaAddress = (address: string | null | undefined): boolean => /(,|\s)(fl|florida)\.?(\s+\d{5}(-\d{4})?)?\s*$/i.test(address ?? '');

export interface RecordingWarning {
  title: string;
  body: string;
}

/** Shown before recording can start. Null when recording is off. */
export function recordingWarning(on: boolean, who: { phone?: string | null; address?: string | null }): RecordingWarning | null {
  if (!on) return null;
  if (isFloridaNumber(who.phone) || isFloridaAddress(who.address))
    return {
      title: 'Florida: everyone has to agree first',
      body: 'Florida law says everyone on the call must agree before it is recorded. Tell them you would like to record, and wait for a yes. If they say no, don’t record.',
    };
  return null;
}

export const RECORDING_RULES =
  'The rules are different in each state. In some, like Florida, everyone on the call has to agree. The number only hints at where someone is, so if you aren’t sure, ask first.';
