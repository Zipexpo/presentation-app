import crypto from 'crypto';
import bcrypt from 'bcryptjs';

/**
 * First sign-in without email. Emails to @student.hcmus.edu.vn (Microsoft 365) are accepted by
 * Resend but never reach students, so a student proves who they are with MSSV + an activation
 * code, then links a Google account and signs in with it from then on.
 *
 * The code is the date of birth from the class roster (ddmmyyyy) until the account is first
 * claimed. A classmate can know a birthday, so after any claim the birthday stops working: when
 * the wrong person claimed an account, a teacher locks it and hands the right student a one-time
 * code instead.
 */

export const MAX_FAILED_ATTEMPTS = 5;
export const BLOCK_MINUTES = 15;
export const CODE_TTL_DAYS = 14;
export const TICKET_MINUTES = 15;
export const TICKET_COOKIE = 'activation_ticket';
const LOG_LIMIT = 50;

/** "05/03/2004", "5-3-2004", "05032004" or "2004-03-05" (Excel) -> "05032004"; null if not a real date. */
export function normalizeDob(input) {
  const s = String(input ?? '').trim();
  let r;
  let d;
  let m;
  let y;
  if ((r = s.match(/^(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{4})$/))) [, d, m, y] = r;
  else if ((r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/))) [, y, m, d] = r;
  else if ((r = s.match(/^(\d{2})(\d{2})(\d{4})$/))) [, d, m, y] = r;
  else return null;
  const day = Number(d);
  const month = Number(m);
  const year = Number(y);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1900 || year > 2100 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return String(day).padStart(2, '0') + String(month).padStart(2, '0') + String(year);
}

export const hashDob = (ddmmyyyy) => bcrypt.hash(ddmmyyyy, 10);

// No 0/O or 1/I: the code is read aloud or copied by hand.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** A one-time code a teacher gives one student in person, e.g. "K7MQ-4XPA". */
export function generateCode() {
  let out = '';
  for (let i = 0; i < 8; i++) out += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

export const normalizeCode = (input) => String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const hashCode = (code) => crypto.createHash('sha256').update(normalizeCode(code)).digest('hex');

/** Constant-time comparison of two hex digests. */
export function sameHash(a, b) {
  const x = Buffer.from(String(a || ''), 'hex');
  const y = Buffer.from(String(b || ''), 'hex');
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** The Google/Microsoft accounts that sign in to this user. */
export const linkedLogins = (user) =>
  (user?.accounts || []).filter((a) => a?.provider && a.provider !== 'credentials');

/** A password the person chose themselves, not the emailed temporary one they never received. */
export const hasOwnPassword = (user) =>
  Boolean(user?.password) && !user?.mustChangePassword && user?.emailVerified !== false;

/**
 * locked    – a teacher locked it: nothing signs in or activates until a new code
 * code      – a teacher's code is waiting to be used (it replaces the date of birth)
 * active    – has a way in: a linked Google/Microsoft account, or a password they set
 * dob       – never claimed; the student can activate with their date of birth
 * no_secret – not activated and nothing to activate with: a teacher must give a code
 */
export function activationStatus(user, now = new Date()) {
  const a = user?.activation || {};
  if (a.locked) return 'locked';
  if (a.codeHash && a.codeExpires && new Date(a.codeExpires) > now) return 'code';
  if (linkedLogins(user).length > 0 || hasOwnPassword(user)) return 'active';
  if (a.dobHash && !a.claimedAt) return 'dob';
  return 'no_secret';
}

/** Adds one access-history line to a Mongo update, keeping only the last 50. */
export function pushLog(update, action, { by, detail } = {}) {
  update.$push = {
    ...(update.$push || {}),
    accessLog: { $each: [{ at: new Date(), action, by, detail }], $slice: -LOG_LIMIT },
  };
  return update;
}

/** What staff screens and the profile may show: never hashes, codes or tokens. */
export function publicActivation(user, now = new Date()) {
  const a = user?.activation || {};
  return {
    status: activationStatus(user, now),
    linked: linkedLogins(user).map((x) => ({
      provider: x.provider,
      email: x.email || '',
      providerAccountId: x.providerAccountId,
    })),
    hasDob: Boolean(a.dobHash),
    claimedAt: a.claimedAt || null,
    codeExpires: a.codeExpires && new Date(a.codeExpires) > now ? a.codeExpires : null,
    blockedUntil: a.blockedUntil && new Date(a.blockedUntil) > now ? a.blockedUntil : null,
  };
}

// --- The ticket between "MSSV + code accepted" and "Google account linked" ----------------------
// A signed cookie naming one account for 15 minutes. It also carries a nonce stored on the
// account; linking clears that nonce, so each ticket links at most once.

function ticketKey() {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('NEXTAUTH_SECRET is not set');
  return crypto.createHash('sha256').update(`activation-ticket:${secret}`).digest();
}

export function signTicket(payload) {
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Date.now() + TICKET_MINUTES * 60_000 })
  ).toString('base64url');
  const mac = crypto.createHmac('sha256', ticketKey()).update(body).digest('base64url');
  return `${body}.${mac}`;
}

export function verifyTicket(token) {
  const [body, mac, extra] = String(token || '').split('.');
  if (!body || !mac || extra !== undefined) return null;
  const expected = crypto.createHmac('sha256', ticketKey()).update(body).digest();
  const given = Buffer.from(mac, 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!payload?.uid || !payload?.nonce || !(payload.exp > Date.now())) return null;
  return payload;
}
