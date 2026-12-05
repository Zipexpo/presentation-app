import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import DomainRole from '@/models/DomainRole';

// A domain rule decides the role a new Google account gets (teacher for a whole domain), and the
// middleware does not guard /api, so this route must check the admin itself. It was open to anyone.
async function requireAdmin() {
  const session = await getServerSession(authOptions);
  return session?.user?.role === 'admin' ? session : null;
}

const FORBIDDEN = { error: 'Bạn không có quyền thực hiện thao tác này.' };

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json(FORBIDDEN, { status: 403 });
  }

  await connectToDB();

  const domains = await DomainRole.find({}).sort({ createdAt: -1 });
  return NextResponse.json(domains);
}

export async function POST(request) {
  if (!(await requireAdmin())) {
    return NextResponse.json(FORBIDDEN, { status: 403 });
  }

  await connectToDB();

  const { domain, role, requiresVerification } = await request.json();

  if (!domain || !role) {
    return NextResponse.json(
      { error: 'Vui lòng nhập tên miền và chọn vai trò.' },
      { status: 400 }
    );
  }

  try {
    const existing = await DomainRole.findOne({ domain });
    if (existing) {
      return NextResponse.json(
        { error: 'Tên miền này đã có trong danh sách.' },
        { status: 400 }
      );
    }

    const doc = await DomainRole.create({
      domain,
      role,
      requiresVerification: typeof requiresVerification === 'boolean'
        ? requiresVerification
        : true,
    });

    return NextResponse.json(doc, { status: 201 });
  } catch (err) {
    console.error('Error creating domain role:', err);
    return NextResponse.json(
      { error: 'Không thêm được tên miền.' },
      { status: 500 }
    );
  }
}
