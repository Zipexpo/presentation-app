import bcrypt from 'bcryptjs';
import User from '@/models/User';

// Wrong passwords in a row before password sign-in stops for a while, as on /activate
// (lib/activation.js). The app's own sign-in (api/auth/[...nextauth]) and partner apps'
// /api/external/auth/login share one counter per account. The /login page repeats these numbers
// in its "too_many" message.
export const MAX_PASSWORD_FAILURES = 5;
export const PASSWORD_BLOCK_MINUTES = 15;

const notBlocked = (now) => ({
  $or: [{ 'login.blockedUntil': null }, { 'login.blockedUntil': { $lte: now } }],
});

/**
 * Checks the password of an account that has one: 'ok', 'wrong', or 'blocked' (too many wrong
 * tries: even the right password is refused, without being compared, until the block ends).
 *
 * Each try is counted before bcrypt runs, by one conditional update, so guesses sent in parallel
 * cannot all be compared before the block exists. The last allowed try writes the block itself;
 * if it turns out to be the right password, the block is lifted again.
 */
export async function checkPassword(user, password, now = new Date()) {
  const id = user._id;
  let lastTry = false;
  let counted = await User.findOneAndUpdate(
    {
      _id: id,
      $and: [
        notBlocked(now),
        { $or: [{ 'login.failedAttempts': null }, { 'login.failedAttempts': { $lt: MAX_PASSWORD_FAILURES - 1 } }] },
      ],
    },
    { $inc: { 'login.failedAttempts': 1 } },
    { new: true }
  );
  if (!counted) {
    counted = await User.findOneAndUpdate(
      { _id: id, $and: [notBlocked(now), { 'login.failedAttempts': { $gte: MAX_PASSWORD_FAILURES - 1 } }] },
      {
        $set: {
          'login.failedAttempts': 0,
          'login.blockedUntil': new Date(now.getTime() + PASSWORD_BLOCK_MINUTES * 60_000),
        },
      },
      { new: true }
    );
    if (!counted) return 'blocked';
    lastTry = true;
  }

  const ok = await bcrypt.compare(String(password ?? ''), user.password);
  if (ok) {
    await User.updateOne({ _id: id }, { $set: { 'login.failedAttempts': 0 }, $unset: { 'login.blockedUntil': 1 } });
    return 'ok';
  }
  return lastTry ? 'blocked' : 'wrong';
}
