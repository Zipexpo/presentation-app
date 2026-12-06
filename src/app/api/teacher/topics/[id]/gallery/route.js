import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import Topic from '@/models/Topic';
import { GALLERY_MATERIAL_KINDS, gallerySettings } from '@/lib/gallery';

// Settings of a topic's Phòng trưng bày (src/lib/gallery.js). Only the topic's owner changes them:
// the gallery shows every group's names and work to anyone with the link. Anyone else, an invited
// teacher or an admin included, gets the answer for a missing topic.
//
// PUT  { enabled?, material?, resourceLabel? }  turn it on or off, pick what it shows
// POST                                          new link; the old one stops working at once
// Both answer { gallery: { enabled, token, material, resourceLabel } }.

// 128 random bits in 22 URL-safe characters: the link cannot be guessed, and it says nothing about
// the topic's id.
const newToken = () => randomBytes(16).toString('base64url');

const fail = (status, error) => NextResponse.json({ error }, { status });
const notFound = () => fail(404, 'Không tìm thấy chủ đề.');

async function owner(params) {
  const session = await getServerSession(authOptions);
  if (!session?.user || (session.user.role !== 'teacher' && session.user.role !== 'admin')) {
    return { error: fail(403, 'Bạn không có quyền thực hiện thao tác này.') };
  }
  const { id } = await params;
  // A malformed id would throw a cast error (500) instead of saying the topic is not there.
  if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(session.user.id)) return { error: notFound() };
  return { filter: { _id: id, teacherId: session.user.id } };
}

const answer = (topic) => NextResponse.json({ gallery: gallerySettings(topic) });

export async function PUT(request, { params }) {
  const { filter, error } = await owner(params);
  if (error) return error;

  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, 'Dữ liệu không đúng định dạng.');
  }
  const { enabled, material, resourceLabel } = body || {};
  if (enabled !== undefined && typeof enabled !== 'boolean') return fail(400, 'Dữ liệu không đúng định dạng.');
  if (material !== undefined && !GALLERY_MATERIAL_KINDS.includes(material)) return fail(400, 'Không có loại tài liệu này.');
  if (enabled === undefined && material === undefined) return fail(400, 'Không có thay đổi nào.');

  try {
    await connectToDB();
    const topic = await Topic.findOne(filter).select('gallery resourceRequirements').lean();
    if (!topic) return notFound();

    const set = { updatedAt: new Date() };
    const unset = {};
    if (enabled !== undefined) {
      set['gallery.enabled'] = enabled;
      // The link is made the first time the gallery is turned on, and kept when it is turned off,
      // so turning it on again brings the same link back.
      if (enabled && !topic.gallery?.token) set['gallery.token'] = newToken();
    }
    if (material !== undefined) {
      set['gallery.material'] = material;
      if (material === 'resource') {
        // One of the topic's own items, by the name students see.
        if (typeof resourceLabel !== 'string' || !topic.resourceRequirements?.some((r) => r.label === resourceLabel)) {
          return fail(400, 'Không có mục này trong “Mục sinh viên cần nộp”.');
        }
        set['gallery.resourceLabel'] = resourceLabel;
      } else {
        unset['gallery.resourceLabel'] = 1;
      }
    }

    const update = Object.keys(unset).length ? { $set: set, $unset: unset } : { $set: set };
    const saved = await Topic.findOneAndUpdate(filter, update, { new: true }).select('gallery').lean();
    if (!saved) return notFound();
    return answer(saved);
  } catch (err) {
    console.error('Gallery settings error:', err);
    return fail(500, 'Lỗi máy chủ. Vui lòng thử lại.');
  }
}

export async function POST(_request, { params }) {
  const { filter, error } = await owner(params);
  if (error) return error;

  try {
    await connectToDB();
    const saved = await Topic.findOneAndUpdate(
      filter,
      { $set: { 'gallery.token': newToken(), updatedAt: new Date() } },
      { new: true }
    ).select('gallery').lean();
    if (!saved) return notFound();
    return answer(saved);
  } catch (err) {
    console.error('Gallery link error:', err);
    return fail(500, 'Lỗi máy chủ. Vui lòng thử lại.');
  }
}
