import mongoose from 'mongoose';
import { surveyQuestionSchema } from '@/models/Topic';
import { DEFAULT_GALLERY_MATERIAL, GALLERY_MATERIAL_KINDS } from '@/lib/gallery';

/**
 * Phiên triển lãm: a public page, /gallery/<token>, that shows one material of every group of a
 * topic (a poster, a report…) and lets people score it within the session's own time, with the
 * session's own forms. A topic can have any number of them. Their scores are kept apart from the
 * live session's, in ExhibitionReview, so the two never touch. Rules: src/lib/exhibitions.js.
 */
const exhibitionSchema = new mongoose.Schema({
  topicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  // The page opens only while this is on. The link is made with the session and replaced on
  // request, which makes the old link stop working.
  enabled: { type: Boolean, default: false },
  token: { type: String, required: true, index: { unique: true } },
  material: { type: String, enum: GALLERY_MATERIAL_KINDS, default: DEFAULT_GALLERY_MATERIAL },
  resourceLabel: { type: String }, // the teacher's own item, when material is 'resource'
  // Scores are taken only from startAt to endAt; outside that the page is for looking only. Either
  // may be unset: no limit on that side.
  startAt: { type: Date },
  endAt: { type: Date },
  // Same fields as a topic's presentationConfig, so forms, presets and the scoring guard
  // (src/lib/rubricGuard.js) work the same way: a form for everyone, and a separate form for the
  // designated evaluators.
  grading: {
    surveyQuestions: [surveyQuestionSchema],
    surveyWeight: { type: Number, default: 1, min: 0 },
    allowGuest: { type: Boolean, default: false },
    specialEvaluationConfig: {
      enabled: { type: Boolean, default: false },
      weight: { type: Number, default: 1, min: 0 },
      evaluatorEmails: [{ type: String }], // lower case
      surveyQuestions: [surveyQuestionSchema],
    },
  },
  // Made from the topic's first Phòng trưng bày (Topic.gallery), keeping its link.
  legacyGallery: { type: Boolean },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// Prevent Mongoose model compilation error in Next.js hot reload
if (mongoose.models.Exhibition) {
  delete mongoose.models.Exhibition;
}

export default mongoose.model('Exhibition', exhibitionSchema);
