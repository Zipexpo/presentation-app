import { NextResponse } from 'next/server';
import { connectToDB } from '@/lib/db';
import Topic from '@/models/Topic';
import ProjectSubmission from '@/models/ProjectSubmission';
import {
  GALLERY_MATERIALS,
  GALLERY_TOKEN_PATTERN,
  galleryItems,
  galleryMaterialInfo,
  gallerySettings,
} from '@/lib/gallery';

// The public Phòng trưng bày of a topic (src/lib/gallery.js), for /gallery/<token>. No sign-in: the
// token in the link is the key. A wrong token and a gallery that is turned off get the same 404, so
// the answer says nothing about which topics exist.
//
// Only what the page shows leaves: the topic's title, what the material is called, and per group
// its project name, group number and name, member names and links of the chosen material. No ids,
// emails, student ids, scores or comments. Links are http(s) only.

export const dynamic = 'force-dynamic';

// Turning the gallery off, or making a new link, works at once: nothing may keep a copy.
const NO_STORE = { 'Cache-Control': 'no-store' };

const notFound = () => NextResponse.json({ error: 'Not found' }, { status: 404, headers: NO_STORE });

const text = (value, max = 300) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// Group number order, groups without a number last, then by project name.
const byGroup = (a, b) =>
  (a.groupNumber ?? Infinity) - (b.groupNumber ?? Infinity) ||
  a.projectName.localeCompare(b.projectName, 'vi', { numeric: true });

export async function GET(_request, { params }) {
  const { token } = await params;
  if (typeof token !== 'string' || !GALLERY_TOKEN_PATTERN.test(token)) return notFound();

  try {
    await connectToDB();
    const topic = await Topic.findOne({ 'gallery.token': token, 'gallery.enabled': true })
      .select('title gallery submissionConfig.labels resourceRequirements')
      .lean();
    if (!topic) return notFound();

    const settings = gallerySettings(topic);
    const { field } = GALLERY_MATERIALS[settings.material];
    const projects = await ProjectSubmission.find({ topicId: topic._id })
      .select(`projectName groupNumber groupName members.name ${field}`)
      .lean();

    const groups = projects
      .map((p) => ({
        projectName: text(p.projectName),
        groupNumber: Number.isFinite(p.groupNumber) ? p.groupNumber : null,
        groupName: text(p.groupName, 200) || null,
        members: (Array.isArray(p.members) ? p.members : []).map((m) => text(m?.name, 120)).filter(Boolean),
        items: galleryItems(p, settings),
      }))
      .sort(byGroup);

    return NextResponse.json(
      {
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
