import User from '@/models/User';
import DomainRole from '@/models/DomainRole';
import PeerReview from '@/models/PeerReview';
import ExhibitionReview from '@/models/ExhibitionReview';
import { STUDENT_DOMAINS } from '@/lib/registration';
import { graderHash } from '@/lib/paper/sheet';

// Paper sheets the topic's teacher enters for the graders named on them (src/app/paper).
//
// A sheet printed with a grader's name (src/app/teacher/topic/[id]/paper) carries a code made from
// that grader's email (graderHash). Graders save their own sheets under their own account, as when
// scoring on screen, and a sheet printed for someone else is refused to them. The topic's teacher,
// the account that created the topic (not one the topic is shared with), may also collect the
// sheets and enter them for everyone: the save routes take `onBehalfOf` from that account only, and
// the review is then the named grader's, with `enteredBy` saying who entered it.
//
// A grader who has never signed in has no account to save under. Their review waits under
// `pendingEmail` and becomes their account's at their first sign-in (claimPendingReviews, from the
// jwt callback of src/app/api/auth/[...nextauth]/route.js).

export const NOT_OWNER = 'Chỉ giảng viên phụ trách chủ đề (người tạo chủ đề) mới nhập thay phiếu của người chấm khác.';
export const NOT_YOUR_SHEET = 'Phiếu này in tên một người chấm khác. Chỉ người có tên trên phiếu, hoặc giảng viên phụ trách chủ đề, lưu được phiếu này.';
export const SHEET_MISMATCH = 'Email này không phải email in trên phiếu.';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const HEX24 = /^[0-9a-f]{24}$/i;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const lowerEmail = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
export const validEmail = (v) => typeof v === 'string' && v.length <= 254 && EMAIL.test(v);

/** Whether this user created the topic. Sharing a topic with a teacher does not make them its teacher here. */
export const isTopicOwner = (topic, userId) => Boolean(topic?.teacherId && userId) && String(topic.teacherId) === String(userId);

/**
 * The grader code a save says its sheet was printed with: 0 for a sheet without a name, or a save
 * made on screen; null when the value is not a code.
 */
export function sheetGraderCode(value) {
  if (value === undefined || value === null || value === 0) return 0;
  return Number.isInteger(value) && value > 0 && value <= 0xffffff ? value : null;
}

/** Whether whoever signs in with this email may save a sheet printed with this code as their own. */
export const ownSheet = (code, email) => !code || (!!lowerEmail(email) && graderHash(email) === code);

/**
 * The account an email belongs to: its own address, case aside, or else the address of a Google or
 * Microsoft account linked to it, as /api/teacher/people matches them.
 */
export async function accountByEmail(email) {
  const pattern = new RegExp(`^${escapeRegex(email)}$`, 'i');
  const users = await User.find({ $or: [{ email: pattern }, { 'accounts.email': pattern }] })
    .select('_id name email role')
    .limit(5)
    .lean();
  return users.find((u) => lowerEmail(u.email) === email) || users[0] || null;
}

/** The type of review of a grader with no account: by the role signing in would give the address. */
export async function newGraderType(email) {
  const domain = email.split('@')[1] || '';
  const rule = await DomainRole.findOne({ domain }).select('role').lean();
  if (rule) return rule.role === 'teacher' ? 'teacher' : 'student';
  // Neither a lecturers' nor a students' domain: a guest examiner the teacher printed a sheet for.
  return STUDENT_DOMAINS.includes(domain) ? 'student' : 'teacher';
}

/** Who entered a review for someone else, as kept with it. `user`: { id, name, email }. */
export const enteredByOf = (user, at = new Date()) => ({
  userId: user.id,
  name: String(user.name ?? '').trim().slice(0, 200),
  email: lowerEmail(user.email),
  at,
});

/** How a review someone else may have entered reads on the photo page: { at, by: 'grader' | 'you' | 'other', byName }. */
export function savedBy(review, userId) {
  if (!review) return null;
  const at = review.updatedAt || review.createdAt || null;
  const e = review.enteredBy;
  if (!e) return { at, by: 'grader', byName: '' };
  return { at, by: String(e.userId) === String(userId) ? 'you' : 'other', byName: e.name || e.email || '' };
}

/**
 * Who a sheet entered for `email` is saved under: the account the email belongs to, after handing it
 * any review still waiting under that email, or else the email itself until its first sign-in.
 * { account, filter, name, userType }: `filter` picks the grader's review among a session's.
 */
export async function proxyTarget(email) {
  const account = await accountByEmail(email);
  if (account) {
    await claimPendingReviews(account, [email, account.email]);
    return {
      account,
      filter: { reviewerId: account._id },
      name: String(account.name ?? '').trim() || email,
      userType: account.role === 'teacher' || account.role === 'admin' ? 'teacher' : 'student',
    };
  }
  return { account: null, filter: { pendingEmail: email }, name: email, userType: await newGraderType(email) };
}

/**
 * Hands the reviews waiting under these emails to the account (`{ _id, name }`): at sign-in, and
 * before entering a sheet for a grader whose account was made since. Where the grader has saved a
 * review of that group themselves in the meantime, theirs stays and the entered one goes. Returns
 * how many waiting reviews it dealt with.
 */
export async function claimPendingReviews(account, emails) {
  const id = String(account?._id ?? '');
  const list = [...new Set((emails || []).map(lowerEmail).filter(Boolean))];
  if (!HEX24.test(id) || !list.length) return 0;
  const reviewerId = account._id;
  const name = String(account.name ?? '').trim();
  const named = name ? { reviewerName: name } : {};
  let handled = 0;

  for (const p of await PeerReview.find({ pendingEmail: { $in: list } }).lean()) {
    // The review the grader's own next save of this group would update (the review route's upsert).
    const theirs = await PeerReview.findOne({ topicId: p.topicId, projectId: p.projectId, reviewerId }).lean();
    if (!theirs) {
      await PeerReview.updateOne(
        { _id: p._id, pendingEmail: p.pendingEmail },
        { $set: { reviewerId, ...named }, $unset: { pendingEmail: 1 } }
      );
    } else {
      if (!theirs.scores?.length) {
        // Only comments of theirs so far: the scores join them, where their own save would put them.
        await PeerReview.updateOne(
          { _id: theirs._id },
          { $set: { scores: p.scores, form: p.form, userType: p.userType, enteredBy: p.enteredBy, updatedAt: p.updatedAt } }
        );
      }
      await PeerReview.deleteOne({ _id: p._id, pendingEmail: p.pendingEmail });
    }
    handled++;
  }

  for (const p of await ExhibitionReview.find({ pendingEmail: { $in: list } }).select('_id pendingEmail').lean()) {
    try {
      await ExhibitionReview.updateOne(
        { _id: p._id, pendingEmail: p.pendingEmail },
        { $set: { reviewerId, ...named }, $unset: { pendingEmail: 1 } }
      );
    } catch (err) {
      if (err?.code !== 11000) throw err;
      // They have scored this group themselves since: one review per grader and group, theirs.
      await ExhibitionReview.deleteOne({ _id: p._id, pendingEmail: p.pendingEmail });
    }
    handled++;
  }
  return handled;
}

/**
 * Whose email a sheet's grader code can be made from, for the topic's teacher: the session's
 * designated evaluators, the teachers the topic is shared with, and teachers' accounts with their
 * linked addresses. A grader printed by an email none of these has is found by the email the
 * teacher reads off the sheet instead. At most five, in that order.
 */
export async function graderCandidates(code, { evaluators = [], invited = [] } = {}) {
  const out = new Set();
  const add = (e) => {
    const email = lowerEmail(e);
    if (email && graderHash(email) === code) out.add(email);
  };
  [...evaluators, ...invited].forEach(add);
  const teachers = await User.find({ role: { $in: ['teacher', 'admin'] } }).select('email accounts.email').lean();
  for (const u of teachers) {
    add(u.email);
    for (const a of u.accounts || []) add(a?.email);
  }
  return [...out].slice(0, 5);
}
