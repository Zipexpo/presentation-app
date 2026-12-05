import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import User from '@/models/User';
import Class from '@/models/Class';
import { publicActivation } from '@/lib/activation';

const ROLES = ['student', 'teacher', 'admin'];

async function requireAdmin() {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role !== 'admin') {
    return null;
  }
  return session;
}

export async function GET() {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: 'Bạn không có quyền thực hiện thao tác này.' }, { status: 403 });
  }

  await connectToDB();
  // Sign-in fields are read only to summarise activation; hashes never leave the server.
  const users = await User.find(
    {},
    'name email role active createdAt studentId accounts activation password mustChangePassword emailVerified'
  ).sort({
    createdAt: -1,
  });

  return NextResponse.json(
    users.map((u) => ({
      _id: u._id,
      name: u.name,
      email: u.email,
      role: u.role,
      active: u.active,
      createdAt: u.createdAt,
      studentId: u.studentId || null,
      activation: publicActivation(u),
    }))
  );
}

export async function PATCH(request) {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: 'Bạn không có quyền thực hiện thao tác này.' }, { status: 403 });
  }

  const { id, role, active } = await request.json();
  if (!id) {
    return NextResponse.json({ error: 'Thiếu mã người dùng.' }, { status: 400 });
  }
  // findByIdAndUpdate skips schema validation, so an unknown role would have been stored as is.
  if (role && !ROLES.includes(role)) {
    return NextResponse.json({ error: 'Vai trò không hợp lệ.' }, { status: 400 });
  }
  // One click on their own row could take an admin's admin rights away (or lock them out).
  if (String(id) === String(session.user.id) && (role || typeof active === 'boolean')) {
    return NextResponse.json(
      { error: 'Bạn không thể đổi vai trò hay vô hiệu hóa tài khoản của chính mình.' },
      { status: 400 }
    );
  }

  await connectToDB();

  const updates = {};
  if (role) updates.role = role;
  if (typeof active === 'boolean') updates.active = active;

  const user = await User.findByIdAndUpdate(id, updates, { new: true });
  if (!user) {
    return NextResponse.json({ error: 'Không tìm thấy người dùng.' }, { status: 404 });
  }

  return NextResponse.json({
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active,
  });
}

export async function DELETE(request) {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: 'Bạn không có quyền thực hiện thao tác này.' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: 'Thiếu mã người dùng.' }, { status: 400 });
  }
  if (String(id) === String(session.user.id)) {
    return NextResponse.json({ error: 'Bạn không thể xóa tài khoản của chính mình.' }, { status: 400 });
  }

  await connectToDB();

  const user = await User.findByIdAndDelete(id);
  if (!user) {
    return NextResponse.json({ error: 'Không tìm thấy người dùng.' }, { status: 404 });
  }

  // Remove the user from any classes they are a part of
  await Class.updateMany(
    { students: id },
    { $pull: { students: id } }
  );

  return NextResponse.json({ message: 'Đã xóa người dùng.' });
}

