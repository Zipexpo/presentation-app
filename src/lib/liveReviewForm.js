// Which scoring form a live session's review (src/models/PeerReview.js) was given with.
//
// With the special evaluation (Bảng đánh giá riêng) switched on, the graders whose email is on its
// list score with the special form ('special'), whatever their account's role; everyone else,
// guests included, scores with the main one ('survey'). The live page hands out the forms by this
// rule. The review route applies it again when scores come in and keeps the form with the review,
// so a later change to the list does not move scores already given from one form to the other.
// Everything that reads the scores goes through liveReviewForm: the presenter's sidebar, the score
// export, and the guard for already-scored forms (src/lib/rubricGuard.js, src/lib/scoreUsage.js).
//
// Reviews from before the form was kept carry none. They are read as they always were: teachers'
// with the special form while it is on, everyone else's with the main one.
// With the special evaluation off, every review is read with the main form.

/** The form kept with a review, or null for a review from before it was kept. */
export const keptForm = (review) => (review?.form === 'survey' || review?.form === 'special' ? review.form : null);

/** Whether a signed-in grader with this email scores with the special form of a topic's presentationConfig. */
export function isLiveEvaluator(config, email) {
  const special = config?.specialEvaluationConfig;
  if (!special?.enabled || typeof email !== 'string') return false;
  const own = email.trim().toLowerCase();
  return !!own && (special.evaluatorEmails || []).some((e) => typeof e === 'string' && e.trim().toLowerCase() === own);
}

/** The form a grader scores with: 'special' or 'survey'. Guests have no email. */
export const graderLiveForm = (config, email) => (isLiveEvaluator(config, email) ? 'special' : 'survey');

/** The form a review is read with, `specialOn` saying whether the special evaluation is switched on. */
export function liveReviewForm(review, specialOn) {
  if (!specialOn) return 'survey';
  return keptForm(review) ?? (review?.userType === 'teacher' ? 'special' : 'survey');
}

/** The reviews liveReviewForm reads with `form`, as a MongoDB filter on PeerReview. */
export function liveFormFilter(form, specialOn) {
  if (!specialOn) return form === 'survey' ? {} : { form: { $in: [] } };
  // $nin also takes reviews without the field: the ones from before it was kept.
  const older = { form: { $nin: ['survey', 'special'] } };
  return form === 'special'
    ? { $or: [{ form: 'special' }, { ...older, userType: 'teacher' }] }
    : { $or: [{ form: 'survey' }, { ...older, userType: { $ne: 'teacher' } }] };
}
