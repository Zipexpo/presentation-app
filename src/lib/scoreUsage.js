import PeerReview from '@/models/PeerReview';

/**
 * A topic's scored reviews, split as the score export splits them: teachers' reviews and
 * everyone else's, each with how many reviews store an answer under each name.
 * { student: { reviews, labels: [[name, reviews]] }, teacher: { … } }, for src/lib/rubricGuard.js.
 */
export async function scoreUsage(topicId) {
  const reviews = await PeerReview.find({ topicId, 'scores.0': { $exists: true } })
    .select('userType scores.label')
    .lean();
  const sides = { student: { reviews: 0, labels: new Map() }, teacher: { reviews: 0, labels: new Map() } };
  for (const review of reviews) {
    const side = sides[review.userType === 'teacher' ? 'teacher' : 'student'];
    side.reviews += 1;
    for (const label of new Set((review.scores || []).map((s) => s?.label ?? ''))) {
      side.labels.set(label, (side.labels.get(label) || 0) + 1);
    }
  }
  const out = (side) => ({ reviews: side.reviews, labels: [...side.labels] });
  return { student: out(sides.student), teacher: out(sides.teacher) };
}
