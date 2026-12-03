import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import User from '@/models/User';
import Class from '@/models/Class';
import { publicActivation } from '@/lib/activation';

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
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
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
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id, role, active } = await request.json();
  if (!id) {
    return NextResponse.json({ error: 'User id is required' }, { status: 400 });
  }

  await connectToDB();

  const updates = {};
  if (role) updates.role = role;
  if (typeof active === 'boolean') updates.active = active;

  const user = await User.findByIdAndUpdate(id, updates, { new: true });
  if (!user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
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
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: 'User id is required' }, { status: 400 });
  }

  await connectToDB();

  const user = await User.findByIdAndDelete(id);
  if (!user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  // Remove the user from any classes they are a part of
  await Class.updateMany(
    { students: id },
    { $pull: { students: id } }
  );

  return NextResponse.json({ message: 'User deleted successfully' });
}

