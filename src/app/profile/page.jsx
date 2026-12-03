import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { redirect } from 'next/navigation';
import { connectToDB } from '@/lib/db';
import User from '@/models/User';
import AccountLinker from './AccountLinker';
import { linkedLogins, hasOwnPassword } from '@/lib/activation';
import { User as UserIcon, Mail, ShieldAlert } from 'lucide-react';

const FLASH = {
    activated: () => ({ ok: true, text: 'Đã kích hoạt tài khoản. Từ giờ đăng nhập bằng nút “Google” với tài khoản vừa chọn. Muốn đổi sang tài khoản Google khác: bấm “Liên kết tài khoản Google khác”, rồi gỡ tài khoản cũ.' }),
    linked: (p) => ({ ok: true, text: `Đã liên kết ${p === 'azure-ad' || p === 'microsoft' ? 'Microsoft' : 'Google'}. Từ giờ có thể đăng nhập bằng tài khoản đó.` }),
    AccountAlreadyLinked: () => ({ ok: false, text: 'Tài khoản Google/Microsoft này đã liên kết với một người dùng khác.' }),
};

export default async function ProfilePage({ searchParams }) {
    const sp = (await searchParams) || {};
    // ?linked=… comes back from AccountLinker, ?error=… from the sign-in callback; neither was shown.
    const flash = sp.error === 'AccountAlreadyLinked' ? FLASH.AccountAlreadyLinked()
        : sp.activated ? FLASH.activated()
        : sp.linked ? FLASH.linked(sp.linked) : null;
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
        <div className="min-h-screen bg-slate-50 py-12">
            <div className="max-w-4xl mx-auto px-6">
                <div className="mb-10">
                    <h1 className="text-4xl font-extrabold text-slate-800 tracking-tight">Your Profile</h1>
                    <p className="text-slate-500 mt-2 text-lg">Manage your personal information and login methods.</p>
                </div>

                {flash && (
                    <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${flash.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
                        {flash.text}
                    </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                    {/* Left Column: Personal Info */}
                    <div className="md:col-span-1 space-y-6">
                        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                            <div className="w-16 h-16 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-600 mb-6">
                                <UserIcon className="w-8 h-8" />
                            </div>
                            
                            <h2 className="text-xl font-bold text-slate-800 mb-4">Personal Details</h2>
                            
                            <div className="space-y-4">
                                <div>
                                    <label className="text-xs font-semibold text-slate-400 tracking-wider uppercase">Full Name</label>
                                    <p className="font-medium text-slate-800">{user.name || 'Not provided'}</p>
                                </div>
                                
                                <div>
                                    <label className="text-xs font-semibold text-slate-400 tracking-wider uppercase flex items-center gap-1">
                                        <Mail className="w-3 h-3" /> Email Address
                                    </label>
                                    <p className="font-medium text-slate-800 break-all">{user.email}</p>
                                </div>

                                <div>
                                    <label className="text-xs font-semibold text-slate-400 tracking-wider uppercase">Role</label>
                                    <p className="font-medium text-slate-800 capitalize">
                                        <span className={`inline-block px-2 py-1 rounded-md text-sm ${
                                            user.role === 'admin' ? 'bg-red-100 text-red-700' :
                                            user.role === 'teacher' ? 'bg-amber-100 text-amber-700' :
                                            'bg-emerald-100 text-emerald-700'
                                        }`}>
                                            {user.role}
                                        </span>
                                    </p>
                                </div>

                                {user.studentId && (
                                    <div>
                                        <label className="text-xs font-semibold text-slate-400 tracking-wider uppercase">Student/Staff ID</label>
                                        <p className="font-medium text-slate-800">{user.studentId}</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Right Column: Account Linking */}
                    <div className="md:col-span-2">
                        <div className="bg-white p-6 md:p-8 rounded-2xl shadow-sm border border-slate-200">
                            <h2 className="text-2xl font-bold text-slate-800 mb-2">Tài khoản đăng nhập</h2>
                            <p className="text-slate-500 mb-8">
                                Mỗi tài khoản Google liên kết ở đây đều đăng nhập thẳng vào hồ sơ này, không cần mật khẩu.
                                Muốn đổi tài khoản: liên kết tài khoản mới trước, rồi gỡ tài khoản cũ.
                            </p>

                            <AccountLinker accounts={accounts} hasPassword={hasOwnPassword(user)} providers={providers} />

                            <div className="mt-8 p-4 bg-amber-50 rounded-xl border border-amber-200 flex gap-4 items-start">
                                <ShieldAlert className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
                                <div>
                                    <h4 className="font-semibold text-amber-800 text-sm">Lưu ý bảo mật</h4>
                                    <p className="text-sm text-amber-700 mt-1">
                                        Chỉ liên kết tài khoản của chính bạn. Nếu thấy một tài khoản lạ trong danh sách, gỡ nó và báo giảng viên.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
