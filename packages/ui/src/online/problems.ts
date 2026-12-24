/** What the sign-in service said, made plain. */
export function signInProblem(e: unknown): Error {
  const { message = '', status, code } = e as { message?: string; status?: number; code?: string };
  if (status === 429 || /rate limit/i.test(message)) return new Error('Too many codes were asked for. Wait an hour, then try again.');
  if (code === 'otp_expired' || /token.*(expired|invalid)/i.test(message)) return new Error('That code isn’t right, or it’s too old. Use the newest email, or ask for another code.');
  if (status === 540 || /paused/i.test(message)) return new Error('The account is paused. Ask your admin to wake it up, then try again.');
  if (!status || /fetch|network/i.test(message)) return new Error('Signing in needs a signal. Try again when you have one.');
  if (/not allowed|signups|invite|database error/i.test(message)) return new Error('That email isn’t on the team. Check the spelling, or ask your admin to invite you.');
  return new Error('That didn’t go through. Try again in a minute.');
}
