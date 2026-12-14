import mongoose from 'mongoose';

const enteredBySchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: String,
    email: String,
    at: Date
}, { _id: false });

const peerReviewSchema = new mongoose.Schema({
    topicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProjectSubmission', required: true },
    reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Can be null if anonymous, but we usually track
    guestId: String, // For rate limiting guests
    reviewerName: String, // Snapshot of name
    scores: [{
        label: String,
        score: Number,
        textValue: String
    }],
    userType: { type: String, enum: ['student', 'teacher', 'guest'], default: 'student' },
    // The form the reviewer scores with: 'special' for a designated evaluator of the special
    // evaluation, 'survey' for everyone else, decided by the review route (src/lib/liveReviewForm.js).
    // Kept with the review, so a later change to the list of evaluators does not move scores
    // already given from one form to the other. Reviews from before it was kept have none.
    form: { type: String, enum: ['survey', 'special'] },
    feedbackType: { type: String, enum: ['comment', 'question'], default: 'comment' },
    comment: String,
    // A paper sheet the topic's teacher entered for the grader named on it (src/lib/paperProxy.js):
    // who entered it. Gone once the grader saves the review themselves.
    enteredBy: { type: enteredBySchema, default: undefined },
    // The named grader's email while they have no account: their first sign-in hands the review
    // to the account they get. Reviews of a signed-in grader never have it.
    pendingEmail: String,
    createdAt: { type: Date, default: Date.now },
    // The review route has always set it; kept since paper sheets need to say when a review was saved.
    updatedAt: Date
});

// One review waiting for each grader and group, even when two saves cross.
peerReviewSchema.index(
    { pendingEmail: 1, topicId: 1, projectId: 1 },
    { unique: true, partialFilterExpression: { pendingEmail: { $exists: true } } }
);

// Prevent Mongoose model compilation error in Next.js hot reload
if (mongoose.models.PeerReview) {
    delete mongoose.models.PeerReview;
}

export default mongoose.model('PeerReview', peerReviewSchema);
