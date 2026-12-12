import mongoose from 'mongoose';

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
    createdAt: { type: Date, default: Date.now }
});

// Prevent Mongoose model compilation error in Next.js hot reload
if (mongoose.models.PeerReview) {
    delete mongoose.models.PeerReview;
}

export default mongoose.model('PeerReview', peerReviewSchema);
