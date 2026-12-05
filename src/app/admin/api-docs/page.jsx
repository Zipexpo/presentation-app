'use client';

import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ArrowRight, Shield, RefreshCw, Key, Link as LinkIcon, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { PageHeader } from '@/components/app/PageHeader';
import { Panel } from '@/components/app/Panel';
import { LoadingState } from '@/components/app/LoadingState';

const METHOD_STYLE = {
    GET: 'bg-blue-50 text-blue-700 ring-blue-200',
    POST: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    PUT: 'bg-amber-50 text-amber-700 ring-amber-200',
    DELETE: 'bg-red-50 text-red-700 ring-red-200',
};

const inlineCode = 'rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.85em] text-slate-800';

/** HTTP method, path and an optional short title on one line. */
function Endpoint({ method, path, title, titleClassName }) {
    return (
        <div className="flex flex-wrap items-center gap-2">
            <span
                className={cn(
                    'inline-flex items-center rounded-md px-2 py-0.5 font-mono text-xs font-bold uppercase tracking-wider ring-1 ring-inset',
                    METHOD_STYLE[method]
                )}
            >
                {method}
            </span>
            <code className="break-all rounded-md bg-white/80 px-2 py-0.5 font-mono text-sm text-slate-700 ring-1 ring-slate-200">
                {path}
            </code>
            {title && <span className={cn('text-sm font-semibold text-slate-700', titleClassName)}>{title}</span>}
        </div>
    );
}

/** Dark code sample with an optional caption above it. */
function CodeBlock({ label, children }) {
    return (
        <div className="space-y-1.5">
            {label && <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>}
            <pre className="rounded-xl bg-slate-900 p-4 font-mono text-xs text-slate-100 overflow-x-auto">{children}</pre>
        </div>
    );
}

export default function ApiDocsPage() {
    const { data: session, status } = useSession();
    const router = useRouter();

    useEffect(() => {
        if (status === 'unauthenticated' || (session && session.user.role !== 'admin')) {
            router.push('/dashboard');
        }
    }, [status, session, router]);

    if (status === 'loading') return <LoadingState fullPage label="Đang tải tài liệu…" />;

    const hostname = typeof window !== 'undefined' ? window.location.origin : 'https://your-app.com';

    return (
        <>
            <PageHeader
                title="Tài liệu API"
                description="Kết nối an toàn các ứng dụng bên ngoài với PresentX."
                actions={
                    <Button variant="outline" asChild>
                        <Link href="/admin/api-keys">
                            <Key /> Quản lý API key <ArrowRight />
                        </Link>
                    </Button>
                }
            />

            <div className="space-y-6">

                {/* Authentication Section */}
                <Panel title="Xác thực" icon={Shield}>
                    <div className="space-y-4">
                        <p className="text-sm leading-relaxed text-slate-600">
                            Mọi yêu cầu tới các endpoint <code className={inlineCode}>/api/external/*</code> phải kèm API key bí mật (tạo trong khu vực quản trị). Hãy giữ key này như mật khẩu và <strong className="text-slate-900">tuyệt đối không</strong> để lộ nó trong ứng dụng phía client (như ứng dụng web front-end hay ứng dụng iOS). Mọi yêu cầu nên đi qua máy chủ backend của ứng dụng bên ngoài.
                        </p>

                        <CodeBlock label="Định dạng header">
{`x-api-key: ext_YOUR_SECRET_KEY_HERE`}
                        </CodeBlock>
                    </div>
                </Panel>

                {/* 1. Account Linking */}
                <Panel title="1. Xác thực và liên kết tài khoản" icon={LinkIcon}>
                    <div className="space-y-4">
                        <p className="text-sm leading-relaxed text-slate-600">
                            Dùng endpoint POST này để đăng nhập người dùng từ ứng dụng bên ngoài và liên kết an toàn ID PresentX của họ với hệ thống của bạn.
                        </p>

                        <Endpoint method="POST" path={`${hostname}/api/external/auth/login`} />

                        <CodeBlock label="Nội dung yêu cầu (JSON)">
{`{
  "email": "student@example.com",
  "password": "mypassword123"
}`}
                        </CodeBlock>

                        <CodeBlock label="Phản hồi thành công (JSON)">
{`{
  "success": true,
  "user": {
    "id": "60d5ecb8b3...", // <-- STORE THIS IN YOUR DB TO LINK ACCOUNTS
    "email": "student@example.com",
    "name": "Jane Doe",
    "role": "student"
  },
  "userToken": "eyJhb..."   // Optional 30-day JWT specific to this user
}`}
                        </CodeBlock>
                    </div>
                </Panel>

                {/* 2. Bulk Sync */}
                <Panel title="2. Đồng bộ người dùng hàng loạt" icon={RefreshCw}>
                    <div className="space-y-4">
                        <p className="text-sm leading-relaxed text-slate-600">
                            Lấy toàn bộ danh sách người dùng. Có thể thêm tham số truy vấn <code className={inlineCode}>?role=student</code> để lọc kết quả.
                        </p>

                        <Endpoint method="GET" path={`${hostname}/api/external/users`} />

                        <CodeBlock label="Phản hồi thành công (JSON)">
{`{
  "success": true,
  "count": 42,
  "users": [
    {
      "_id": "60d5ec...",
      "name": "John Doe",
      "email": "john@example.com",
      "role": "student"
    }
  ]
}`}
                        </CodeBlock>
                    </div>
                </Panel>

                {/* 3. Account Management */}
                <Panel title="3. Quản lý tài khoản (CRUD)" icon={Users}>
                    <div className="space-y-4">
                        <p className="text-sm leading-relaxed text-slate-600">
                            Ứng dụng bên ngoài có thể đóng vai trò hệ thống chính: tạo, cập nhật hoặc xóa tài khoản trực tiếp trong cơ sở dữ liệu PresentX.
                        </p>

                        {/* LINK ACCOUNT */}
                        <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/60 p-4">
                            <Endpoint
                                method="POST"
                                path="/api/external/users/[id]/link"
                                title="Đẩy nhà cung cấp bên ngoài (liên kết hai chiều)"
                                titleClassName="text-blue-800"
                            />
                            <p className="text-sm text-slate-600">
                                Liên kết trực tiếp một nhà cung cấp OAuth bên thứ ba (ví dụ Google, Microsoft) với một người dùng PresentX đã có.
                            </p>
                            <CodeBlock>
{`{ 
  "provider": "google", 
  "providerAccountId": "104230492304923049",
  "email": "user.google@example.com"
}`}
                            </CodeBlock>
                        </div>

                        {/* CREATE */}
                        <div className="ui-subtle space-y-3 p-4">
                            <Endpoint method="POST" path="/api/external/users" title="Tạo người dùng" />
                            <CodeBlock>
{`{ "email": "new@app.com", "name": "Name", "password": "Pass!", "role": "student" }`}
                            </CodeBlock>
                        </div>

                        {/* FETCH SPECIFIC */}
                        <div className="ui-subtle p-4">
                            <Endpoint method="GET" path="/api/external/users/[id]" title="Lấy một người dùng" />
                        </div>

                        {/* UPDATE */}
                        <div className="ui-subtle space-y-3 p-4">
                            <Endpoint method="PUT" path="/api/external/users/[id]" title="Cập nhật người dùng" />
                            <CodeBlock>
{`{ "role": "teacher", "name": "Updated Name" }`}
                            </CodeBlock>
                        </div>

                        {/* DELETE */}
                        <div className="rounded-xl border border-red-200 bg-red-50/60 p-4">
                            <Endpoint
                                method="DELETE"
                                path="/api/external/users/[id]"
                                title="Xóa vĩnh viễn người dùng"
                                titleClassName="text-red-700"
                            />
                        </div>

                    </div>
                </Panel>

                <div className="flex justify-center">
                    <Button size="lg" asChild>
                        <Link href="/admin/api-keys">
                            Tạo API key ngay <ArrowRight />
                        </Link>
                    </Button>
                </div>
            </div>
        </>
    );
}
