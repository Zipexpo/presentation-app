import mongoose from 'mongoose';

const enteredBySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  name: String,
  email: String,
  at: Date,
}, { _id: false });

/**
 * One grader's scores for one group in one exhibition session (src/models/Exhibition.js). Kept
 * apart from the live session's PeerReview: nothing of the live session reads or writes these.
 * A grader has one per group and session; scoring again replaces it.
 */
const exhibitionReviewSchema = new mongoose.Schema({
  exhibitionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exhibition', required: true },
  topicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', required: true },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProjectSubmission', required: true },
  // The form the scores were given with: 'special' for a designated evaluator, 'survey' for
  // everyone else. Kept with the scores, so a later change to the list of evaluators does not
  // move scores already given from one form to the other.
  form: { type: String, enum: ['survey', 'special'], required: true },
  // Who: a signed-in user, or a guest by the id the browser made up.
  reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  guestId: { type: String },
  reviewerName: { type: String },
  reviewerEmail: { type: String }, // signed-in graders, for the teacher's score sheet
  userType: { type: String, enum: ['student', 'teacher', 'guest'], default: 'student' },
  // As in a live review: under each criterion's or question's name, matrix scores already
  // multiplied by the criterion's weight (src/lib/rubricScoring.js). Text answers score 0.
  scores: [{
    label: String,
    score: Number,
    textValue: String,
  }],
  // A paper sheet the topic's teacher entered for the grader named on it (src/lib/paperProxy.js):
  // who entered it. Gone once the grader saves the review themselves.
  enteredBy: { type: enteredBySchema, default: undefined },
  // The named grader's email while they have no account: their first sign-in hands the review to
  // the account they get. Reviews of a signed-in grader never have it.
  pendingEmail: { type: String },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// One review per grader, group and session, even when two saves cross.
exhibitionReviewSchema.index(
  { exhibitionId: 1, projectId: 1, reviewerId: 1 },
  { unique: true, partialFilterExpression: { reviewerId: { $exists: true } } }
);
exhibitionReviewSchema.index(
  { exhibitionId: 1, projectId: 1, guestId: 1 },
  { unique: true, partialFilterExpression: { guestId: { $exists: true } } }
);
exhibitionReviewSchema.index(
  { pendingEmail: 1, exhibitionId: 1, projectId: 1 },
  { unique: true, partialFilterExpression: { pendingEmail: { $exists: true } } }
);

// Prevent Mongoose model compilation error in Next.js hot reload
if (mongoose.models.ExhibitionReview) {
  delete mongoose.models.ExhibitionReview;
}

export default mongoose.model('ExhibitionReview', exhibitionReviewSchema);
