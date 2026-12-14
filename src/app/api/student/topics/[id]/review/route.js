import mongoose from 'mongoose';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../../../auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import PeerReview from '@/models/PeerReview';
import ProjectSubmission from '@/models/ProjectSubmission';
import Topic from '@/models/Topic';
import { publishTopicEvent } from '@/lib/realtimeServer';
import { scoreKeys } from '@/lib/rubricScoring';
import { graderLiveForm } from '@/lib/liveReviewForm';
import { graderHash } from '@/lib/paper/sheet';
import {
    NOT_OWNER,
    NOT_YOUR_SHEET,
    SHEET_MISMATCH,
    enteredByOf,
    isTopicOwner,
    lowerEmail,
    ownSheet,
    proxyTarget,
    sheetGraderCode,
    validEmail,
} from '@/lib/paperProxy';

// Nudges the presentation view to re-fetch reviews. Safe to await: it swallows
// its own errors so a realtime outage can't fail a review that was just saved.
function broadcastReviewUpdate(topicId) {
    return publishTopicEvent(topicId, 'new_review');
}

export async function POST(request, { params }) {
    const session = await getServerSession(authOptions);

    // 1. Validate Input
    const { id } = await params; // Topic ID
    const requestJson = await request.json();
    const { projectId, scores, comment, guestId, reviewerName: bodyReviewerName, feedbackType, onBehalfOf, sheetGrader } = requestJson;

    if (!projectId || (!scores && comment === undefined)) {
        return NextResponse.json({ error: 'Missing Data' }, { status: 400 });
    }

    await connectToDB();

    // 2. Fetch Topic to check Permissions
    const topic = await Topic.findById(id);
    if (!topic) return NextResponse.json({ error: 'Topic not found' }, { status: 404 });

    const config = topic.presentationConfig || {};

    // A paper sheet (src/app/paper) says which grader it was printed for. That grader saves it as
    // their own; the topic's teacher may enter it for them (`onBehalfOf`, src/lib/paperProxy.js);
    // nobody else may save it.
    const code = sheetGraderCode(sheetGrader);
    if (code === null) return NextResponse.json({ error: 'Invalid sheet' }, { status: 400 });
    let proxy = null; // the grader whose sheet the topic's teacher enters
    if (onBehalfOf !== undefined && onBehalfOf !== null) {
        const email = lowerEmail(onBehalfOf);
        if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        if (!validEmail(email)) return NextResponse.json({ error: 'Email người chấm không hợp lệ.' }, { status: 400 });
        if (!isTopicOwner(topic, session.user.id)) return NextResponse.json({ error: NOT_OWNER, code: 'not_owner' }, { status: 403 });
        if (code && graderHash(email) !== code) return NextResponse.json({ error: SHEET_MISMATCH, code: 'grader_mismatch' }, { status: 400 });
        if (comment !== undefined || !Array.isArray(scores)) return NextResponse.json({ error: 'Missing Data' }, { status: 400 });
        if (email !== lowerEmail(session.user.email)) proxy = email;
    }
    if (!proxy && !ownSheet(code, session?.user?.email)) {
        return NextResponse.json({ error: NOT_YOUR_SHEET, code: 'not_your_sheet' }, { status: 403 });
    }

    // The form this grader scores with, by the live page's rule: the special evaluation's
    // designated evaluators get its form, whatever their role, everyone else the main one
    // (src/lib/liveReviewForm.js). Kept with the review: the sidebar and the score export read
    // the review with it.
    const form = graderLiveForm(config, proxy || session?.user?.email);

    // Scores are stored under the names of the criteria and questions of the grader's form. A page
    // opened before the teacher renamed or removed one, or changed who the evaluators are, still
    // sends names its form no longer has, which the score export cannot place but would still add
    // to the total: ask the grader to check and send again.
    if (scores != null) {
        if (!Array.isArray(scores)) {
            return NextResponse.json({ error: 'Invalid scores' }, { status: 400 });
        }
        const names = new Set(form === 'special'
            ? scoreKeys(config.specialEvaluationConfig?.surveyQuestions)
            : [...scoreKeys(config.surveyQuestions), ...(config.gradingRubric || []).map((c) => c.label ?? '')]);
        if (scores.some((s) => !names.has(s?.label ?? ''))) {
            return NextResponse.json({
                error: 'The scoring form has just been changed. Check your scores and send them again.',
                code: 'form_changed',
            }, { status: 409 });
        }
    }

    // 3. Determine User & Permissions
    let reviewerId = null;

    let reviewerName = 'Guest';
    let userType = 'guest';

    if (session?.user) {
        reviewerId = session.user.id;
        reviewerName = session.user.name;
        userType = session.user.role === 'teacher' ? 'teacher' : 'student';
    } else {
        // Guest Mode Check
        if (!config.allowGuest) {
            return NextResponse.json({ error: 'Unauthorized: Guest mode disabled' }, { status: 401 });
        }

        if (bodyReviewerName) reviewerName = bodyReviewerName;

        // Rate Limit Enforcement Requirement: Guest ID is mandatory if comments are rate-limited
        if (config.maxCommentsPerProject > 0 && !guestId && !reviewerId) {
            return NextResponse.json({ error: 'Guest ID required for comment rate limiting' }, { status: 400 });
        }
    }

    // The group must be one of this topic's. Any id used to be taken, which filed scores and
    // comments under this topic for a group of another topic. Any group of the topic will do, not
    // only the one presenting now.
    if (typeof projectId !== 'string' || !mongoose.isValidObjectId(projectId) ||
        !(await ProjectSubmission.exists({ _id: projectId, topicId: topic._id }))) {
        return NextResponse.json({ error: 'Không tìm thấy nhóm này trong chủ đề. Tải lại trang rồi thử lại.' }, { status: 404 });
    }

    let result = null;

    // 4. Handle COMMENT (Append / Create New)
    if (comment !== undefined) {
        if (config.allowComments) {
            // Rate Limit Check
            if (config.maxCommentsPerProject > 0) {
                const countQuery = {
                    topicId: id,
                    projectId,
                    comment: { $exists: true, $ne: '' }
                };

                if (reviewerId) countQuery.reviewerId = reviewerId;
                else if (guestId) countQuery.guestId = guestId;

                const count = await PeerReview.countDocuments(countQuery);

                if (count >= config.maxCommentsPerProject) {
                    return NextResponse.json({ error: `Comment limit reached (${config.maxCommentsPerProject} max)` }, { status: 429 });
                }
            }

            // Allow multiple comments -> Create new document
            result = await PeerReview.create({
                topicId: id,
                projectId,
                reviewerId, // Null for guests
                guestId,    // String for guests
                reviewerName,
                userType,
                form,
                comment,
                feedbackType: feedbackType || 'comment',
                createdAt: new Date(),
                updatedAt: new Date()
            });
        }
    }

    // 5. Handle SCORES (Upsert / Update Single Entry)
    if (scores && proxy) {
        // The named grader's review, with who entered it: under their account, or under their email
        // until they first sign in.
        const target = await proxyTarget(proxy);
        // A sheet printed with another address of the teacher's own account is their own review.
        const own = String(target.account?._id ?? '') === String(session.user.id);
        const now = new Date();
        const filter = { topicId: id, projectId, ...target.filter };
        const update = {
            $set: {
                reviewerName: target.name,
                userType: target.userType,
                form,
                scores,
                updatedAt: now,
                ...(own ? {} : { enteredBy: enteredByOf(session.user, now) }),
            },
            $setOnInsert: { createdAt: now },
            ...(own ? { $unset: { enteredBy: 1 } } : {})
        };
        try {
            result = await PeerReview.findOneAndUpdate(filter, update, { upsert: true, new: true, setDefaultsOnInsert: true });
        } catch (err) {
            // Two saves of a waiting review crossed: the other one made it, so update it.
            if (err?.code !== 11000) throw err;
            result = await PeerReview.findOneAndUpdate(filter, update, { new: true });
        }
    } else if (scores) {
        const query = { topicId: id, projectId };
        if (reviewerId) query.reviewerId = reviewerId;
        else if (guestId) query.guestId = guestId; // Now we can upsert for guests too!
        else {
            // Fallback if absolutely no ID (shouldn't happen with updated client)
            // We can't upsert reliably, so we create.
            // But let's assume guestId is present as we require it or client sends it.
        }

        if (reviewerId || guestId) {
            const updateOps = {
                $set: {
                    reviewerName,
                    userType,
                    form,
                    scores,
                    updatedAt: new Date(),
                    ...(guestId ? { guestId } : {}) // Ensure guestId is saved
                },
                $setOnInsert: {
                    createdAt: new Date()
                },
                // Saved by the grader now: no longer a sheet the topic's teacher entered for them.
                ...(reviewerId ? { $unset: { enteredBy: 1 } } : {})
            };

            // Should usually correspond to ONE score doc per user per project
            result = await PeerReview.findOneAndUpdate(
                query,
                updateOps,
                { upsert: true, new: true, setDefaultsOnInsert: true }
            );
        } else {
            // Fallback create
            result = await PeerReview.create({
                topicId: id,
                projectId,
                reviewerName,
                userType,
                form,
                scores,
                createdAt: new Date(),
                updatedAt: new Date()
            });
        }
    }
    if (result) {
        await broadcastReviewUpdate(id);
    }

    return NextResponse.json(result || { success: true });
}

export async function GET(request, { params }) {
    const session = await getServerSession(authOptions);
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get('projectId');
    const guestId = searchParams.get('guestId');

    if (!projectId) return NextResponse.json({ error: 'Missing Project ID' }, { status: 400 });

    await connectToDB();

    // Auth Check
    let reviewerId = null;
    if (session?.user) {
        reviewerId = session.user.id;
    } else {
        const topic = await Topic.findById(id).select('presentationConfig');
        if (!topic?.presentationConfig?.allowGuest) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        // guestId is required for guest access
        if (!guestId) return NextResponse.json({ error: 'Guest ID required' }, { status: 400 });
    }

    const query = {
        topicId: id,
        projectId,
        comment: { $exists: true, $ne: '' }
    };

    if (reviewerId) query.reviewerId = reviewerId;
    else if (guestId) query.guestId = guestId;

    const reviews = await PeerReview.find(query).sort({ createdAt: -1 });

    return NextResponse.json(reviews);
}

export async function PUT(request, { params }) {
    const session = await getServerSession(authOptions);
    const { id } = await params;
    const { reviewId, comment, guestId, feedbackType } = await request.json();

    await connectToDB();

    let reviewerId = null;
    if (session?.user) {
        reviewerId = session.user.id;
    } else {
        const topic = await Topic.findById(id).select('presentationConfig');
        if (!topic?.presentationConfig?.allowGuest) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        if (!guestId) return NextResponse.json({ error: 'Guest ID required' }, { status: 400 });
    }

    if (!reviewId || !comment) return NextResponse.json({ error: 'Missing Data' }, { status: 400 });

    const query = { _id: reviewId, topicId: id };
    if (reviewerId) query.reviewerId = reviewerId;
    else if (guestId) query.guestId = guestId;

    const result = await PeerReview.findOneAndUpdate(
        query,
        { $set: { comment, feedbackType: feedbackType || 'comment', updatedAt: new Date() } },
        { new: true }
    );

    if (!result) return NextResponse.json({ error: 'Review not found or unauthorized' }, { status: 404 });

    await broadcastReviewUpdate(id);
    return NextResponse.json(result);
}

export async function DELETE(request, { params }) {
    const session = await getServerSession(authOptions);
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const reviewId = searchParams.get('reviewId');
    const guestId = searchParams.get('guestId');

    await connectToDB();

    const topic = await Topic.findById(id);
    if (!topic) return NextResponse.json({ error: 'Topic not found' }, { status: 404 });

    // Check if user is the Topic Owner (Teacher)
    const isOwner = session?.user?.id && topic.teacherId && session.user.id === topic.teacherId.toString();

    let reviewerId = null;

    // Authorization Check
    if (!isOwner) {
        if (session?.user) {
            reviewerId = session.user.id;
        } else {
            if (!topic.presentationConfig?.allowGuest) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
            if (!guestId) return NextResponse.json({ error: 'Guest ID required' }, { status: 400 });
        }
    }

    if (!reviewId) return NextResponse.json({ error: 'Missing Data' }, { status: 400 });

    const query = { _id: reviewId, topicId: id };

    // Enforce ownership if NOT teacher
    if (!isOwner) {
        if (reviewerId) query.reviewerId = reviewerId;
        else if (guestId) query.guestId = guestId;
        else return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const result = await PeerReview.findOneAndDelete(query);

    if (!result) return NextResponse.json({ error: 'Review not found or unauthorized' }, { status: 404 });

    await broadcastReviewUpdate(id);
    return NextResponse.json({ success: true });
}
