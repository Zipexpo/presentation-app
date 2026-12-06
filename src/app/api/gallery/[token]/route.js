import { NextResponse } from 'next/server';
import { connectToDB } from '@/lib/db';
import Topic from '@/models/Topic';
import ProjectSubmission from '@/models/ProjectSubmission';
import { GALLERY_MATERIALS, galleryItems, galleryMaterialInfo } from '@/lib/gallery';
import { exhibitionMaterial, gradingSettings, hasQuestions, windowState } from '@/lib/exhibitions';
import { exhibitionByToken } from '@/lib/exhibitionServer';

// The public page of an exhibition session (src/lib/exhibitions.js), /gallery/<token>; also a
// topic's first Phòng trưng bày until the topic page moves it into a session. No sign-in: the
// token in the link is the key. A wrong token and a closed session get the same 404, so the
// answer says nothing about which topics exist.
//
// Only what the page shows leaves: the session's name and scoring time, whether there is anything
// to score, the topic's title, what the material is called, and per group its id (to score it),
// project name, group number and name, member names and links of the chosen material. No emails,
// student ids, scores or comments. Links are http(s) only. What each grader may score, and their
// own scores, come from ./scores.

export const dynamic = 'force-dynamic';

// Closing a session, or making a new link, works at once: nothing may keep a copy.
const NO_STORE = { 'Cache-Control': 'no-store' };

const notFound = () => NextResponse.json({ error: 'Not found' }, { status: 404, headers: NO_STORE });

const text = (value, max = 300) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// Group number order, groups without a number last, then by project name.
const byGroup = (a, b) =>
  (a.groupNumber ?? Infinity) - (b.groupNumber ?? Infinity) ||
  a.projectName.localeCompare(b.projectName, 'vi', { numeric: true });

export async function GET(_request, { params }) {
  const { token } = await params;

  try {
    await connectToDB();
    const found = await exhibitionByToken(token);
    if (!found) return notFound();
    const { exhibition, legacy } = found;

    const topic = await Topic.findById(found.topicId).select('title submissionConfig.labels resourceRequirements').lean();
    if (!topic) return notFound();

    const settings = exhibitionMaterial(exhibition);
    const { field } = GALLERY_MATERIALS[settings.material];
    const projects = await ProjectSubmission.find({ topicId: found.topicId })
      .select(`projectName groupNumber groupName members.name ${field}`)
      .lean();

    const groups = projects
      .map((p) => ({
        id: String(p._id),
        projectName: text(p.projectName),
        groupNumber: Number.isFinite(p.groupNumber) ? p.groupNumber : null,
        groupName: text(p.groupName, 200) || null,
        members: (Array.isArray(p.members) ? p.members : []).map((m) => text(m?.name, 120)).filter(Boolean),
        items: galleryItems(p, settings),
      }))
      .sort(byGroup);

    const g = gradingSettings(exhibition.grading);
    return NextResponse.json(
      {
        exhibition: {
          name: text(exhibition.name, 200) || 'Phòng trưng bày',
          startAt: legacy ? null : exhibition.startAt || null,
          endAt: legacy ? null : exhibition.endAt || null,
          state: legacy ? 'open' : windowState(exhibition),
          // Which forms have anything to score; guests may score when allowed.
          grading: {
            survey: !legacy && hasQuestions(g.surveyQuestions),
            special: !legacy && g.specialEvaluationConfig.enabled && hasQuestions(g.specialEvaluationConfig.surveyQuestions),
            allowGuest: !legacy && g.allowGuest,
          },
        },
        // The server's clock, so the page can tell when scoring opens and closes.
        now: Date.now(),
        topic: { title: text(topic.title) },
        material: galleryMaterialInfo(topic, settings),
        projects: groups,
      },
      { headers: NO_STORE }
    );
  } catch (err) {
    console.error('Gallery error:', err);
    return NextResponse.json({ error: 'Server error' }, { status: 500, headers: NO_STORE });
  }
}
