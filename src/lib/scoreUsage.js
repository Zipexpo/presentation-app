import PeerReview from '@/models/PeerReview';
import { keptForm } from '@/lib/liveReviewForm';

/**
 * A topic's scored reviews, in the groups the score export reads with different forms
 * (src/lib/liveReviewForm.js), each with how many reviews store an answer under each name:
 *   survey, special: reviews kept with the main form and with the special one;
 *   teacher, student: older reviews, which carry no form: teachers' and everyone else's.
 * { survey: { reviews, labels: [[name, reviews]] }, special, teacher, student }, for src/lib/rubricGuard.js.
 */
export async function scoreUsage(topicId) {
  const reviews = await PeerReview.find({ topicId, 'scores.0': { $exists: true } })
    .select('form userType scores.label')
    .lean();
  const groups = {};
  for (const name of ['survey', 'special', 'teacher', 'student']) groups[name] = { reviews: 0, labels: new Map() };
  for (const review of reviews) {
    const group = groups[keptForm(review) ?? (review.userType === 'teacher' ? 'teacher' : 'student')];
    group.reviews += 1;
    for (const label of new Set((review.scores || []).map((s) => s?.label ?? ''))) {
      group.labels.set(label, (group.labels.get(label) || 0) + 1);
    }
  }
  const out = (group) => ({ reviews: group.reviews, labels: [...group.labels] });
  return { survey: out(groups.survey), special: out(groups.special), teacher: out(groups.teacher), student: out(groups.student) };
}
