import { NextResponse } from 'next/server';
import { connectToDB } from '@/lib/db';
import { exhibitionResults, gradingSettings, reviewScore } from '@/lib/exhibitions';
import { scoreKeys, surveyMaxScore } from '@/lib/rubricScoring';
import { fail, resultsData, teacherTopic, topicExhibition } from '@/lib/exhibitionServer';

// A session's results for the topic page (src/lib/exhibitions.js): per group, each form's average
// out of 10 and its number of reviews, the final score, and who scored it. The topic's owner,
// teachers it is shared with, and admins, as the live session's score sheet.

export const dynamic = 'force-dynamic';

export async function GET(_request, { params }) {
  try {
    await connectToDB();
    const { topic, error } = await teacherTopic(params);
    if (error) return error;
    const { exId } = await params;
    const found = await topicExhibition(topic, exId);
    if (found.error) return found.error;
    const { exhibition } = found;

    const { projects, reviews } = await resultsData(topic, exhibition);
    const results = exhibitionResults(exhibition.grading, projects, reviews);

    const g = gradingSettings(exhibition.grading);
    const forms = {
      survey: { keys: new Set(scoreKeys(g.surveyQuestions)), max: surveyMaxScore(g.surveyQuestions) },
      special: { keys: new Set(scoreKeys(g.specialEvaluationConfig.surveyQuestions)), max: surveyMaxScore(g.specialEvaluationConfig.surveyQuestions) },
    };
    const graders = new Map();
    for (const r of reviews) {
      const form = r.form === 'special' ? 'special' : 'survey';
      const id = String(r.projectId);
      if (!graders.has(id)) graders.set(id, []);
      graders.get(id).push({
        name: r.reviewerName || 'Không tên',
        email: r.reviewerEmail || null,
        userType: r.userType || 'student',
        form,
        score10: reviewScore(r, forms[form]).score10,
        updatedAt: r.updatedAt || r.createdAt || null,
        // Entered from a paper sheet by the topic's teacher (src/lib/paperProxy.js), not by the grader.
        enteredBy: r.enteredBy ? (r.enteredBy.name || r.enteredBy.email || '') : null,
      });
    }

    return NextResponse.json(
      {
        exhibition: { id: String(exhibition._id), name: exhibition.name, startAt: exhibition.startAt || null, endAt: exhibition.endAt || null },
        forms: results.forms,
        rows: results.rows.map((row) => ({ ...row, graders: graders.get(row.id) || [] })),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('Exhibition results error:', err);
    return fail(500, 'Lỗi máy chủ. Vui lòng thử lại.');
  }
}
