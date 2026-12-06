import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { redirect } from 'next/navigation';
import { connectToDB } from '@/lib/db';
import User from '@/models/User';
import AccountLinker from './AccountLinker';
import ContinueTo from './ContinueTo';
import { linkedLogins, hasOwnPassword } from '@/lib/activation';
import { returnTarget } from '@/lib/returnTo';
import { User as UserIcon, Mail, ShieldAlert, Link2 } from 'lucide-react';
import { PageHeader } from '@/components/app/PageHeader';
import { Panel } from '@/components/app/Panel';

const FLASH = {
    activated: () => ({ ok: true, text: 'Đã kích hoạt tài khoản. Từ giờ đăng nhập bằng nút “Google” với tài khoản vừa chọn. Muốn đổi sang tài khoản Google khác: bấm “Liên kết tài khoản Google khác”, rồi gỡ tài khoản cũ.' }),
    linked: (p) => ({ ok: true, text: `Đã liên kết ${p === 'azure-ad' || p === 'microsoft' ? 'Microsoft' : 'Google'}. Từ giờ có thể đăng nhập bằng tài khoản đó.` }),
    AccountAlreadyLinked: () => ({ ok: false, text: 'Tài khoản Google/Microsoft này đã liên kết với một người dùng khác.' }),
};

/** How the role stored on the account is shown; the stored value stays as it is. */
const ROLE_LABEL = { admin: 'Quản trị viên', teacher: 'Giảng viên', student: 'Sinh viên' };
const ROLE_PILL = {
    admin: 'bg-red-50 text-red-700 ring-red-200',
    teacher: 'bg-amber-50 text-amber-700 ring-amber-200',
};

export default async function ProfilePage({ searchParams }) {
    const sp = (await searchParams) || {};
    // ?linked=… comes back from AccountLinker, ?error=… from the sign-in callback; neither was shown.
    const flash = sp.error === 'AccountAlreadyLinked' ? FLASH.AccountAlreadyLinked()
        : sp.activated ? FLASH.activated()
        : sp.linked ? FLASH.linked(sp.linked) : null;
    // /activate passes on the page the student was opening when asked to sign in.
    const next = flash?.ok && sp.activated ? returnTarget(sp.next) : null;
    const session = await getServerSession(authOptions);
    if (!session) redirect('/login');

    await connectToDB();
    const user = await User.findById(session.user.id).lean();

    if (!user) {
        redirect('/login');
    }

    // Each linked account with its address, so the person can tell them apart and remove one.
    const accounts = linkedLogins(user).map((a) => ({
        provider: a.provider,
        email: a.email || '',
        providerAccountId: a.providerAccountId,
    }));
    // Only providers this deployment configured get a "link" button.
    const providers = authOptions.providers.filter((p) => p.type === 'oauth').map((p) => p.id);

    return (
        <>
            <PageHeader title="Hồ sơ" description="Thông tin cá nhân và các cách đăng nhập vào tài khoản của bạn." />

            {flash && (
                <div
                    role={flash.ok ? 'status' : 'alert'}
                    className={`mb-6 rounded-xl border px-4 py-3 text-sm ${flash.ok ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800' : 'border-red-200 bg-red-50/80 text-red-700'}`}
                >
                    {flash.text}
                    {next && <ContinueTo href={next} />}
                </div>
            )}

            <div className="grid items-start gap-6 xl:grid-cols-3">
                <Panel title="Thông tin tài khoản" icon={UserIcon}>
                    <dl className="space-y-4 text-sm">
                        <div>
                            <dt className="text-xs font-medium text-slate-500">Họ và tên</dt>
                            <dd className="mt-1 font-medium text-slate-900">{user.name || 'Chưa cập nhật'}</dd>
                        </div>

                        <div>
                            <dt className="flex items-center gap-1 text-xs font-medium text-slate-500">
                                <Mail className="h-3 w-3" /> Email
                            </dt>
                            <dd className="mt-1 break-all font-medium text-slate-900">{user.email}</dd>
                        </div>

                        <div>
                            <dt className="text-xs font-medium text-slate-500">Vai trò</dt>
                            <dd className="mt-1">
                                <span
                                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
                                        ROLE_PILL[user.role] || 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                                    }`}
                                >
                                    {ROLE_LABEL[user.role] ?? user.role}
                                </span>
                            </dd>
                        </div>

                        {user.studentId && (
                            <div>
                                <dt className="text-xs font-medium text-slate-500">MSSV / Mã cán bộ</dt>
                                <dd className="mt-1 font-medium text-slate-900">{user.studentId}</dd>
                            </div>
                        )}
                    </dl>
                </Panel>

                <Panel
                    className="xl:col-span-2"
                    title="Tài khoản đăng nhập"
                    description="Mỗi tài khoản Google liên kết ở đây đều đăng nhập thẳng vào hồ sơ này, không cần mật khẩu. Muốn đổi tài khoản: liên kết tài khoản mới trước, rồi gỡ tài khoản cũ."
                    icon={Link2}
                >
                    <AccountLinker accounts={accounts} hasPassword={hasOwnPassword(user)} providers={providers} />

                    <div className="mt-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4">
                        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                        <div>
                            <h3 className="text-sm font-semibold text-amber-800">Lưu ý bảo mật</h3>
                            <p className="mt-1 text-sm text-amber-700">
                                Chỉ liên kết tài khoản của chính bạn. Nếu thấy một tài khoản lạ trong danh sách, gỡ nó và báo giảng viên.
                            </p>
                        </div>
                    </div>
                </Panel>
            </div>
        </>
    );
}
