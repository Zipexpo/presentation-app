'use client';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function LiveFeedbackInterface({ session, studentInfo, onLeave }) {
    return (
        <div className="max-w-xl space-y-6">
            <div className="ui-panel flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                    <h2 className="font-semibold text-slate-900">{session.name}</h2>
                    <p className="text-xs text-slate-500">Tham gia với tên {studentInfo.name}</p>
                </div>
                <Button variant="ghost" size="sm" onClick={onLeave}>
                    <LogOut /> Rời phiên
                </Button>
            </div>

            <div className="ui-panel space-y-4 p-6 text-center">
                <h3 className="text-lg font-semibold text-slate-900">Đang chờ buổi thuyết trình bắt đầu…</h3>
                <p className="text-sm text-slate-500">Dùng màn hình này để gửi nhận xét trực tiếp trong buổi thuyết trình.</p>
                <div className="grid grid-cols-3 gap-2">
                    <Button variant="outline" className="h-20 flex-col gap-1">
                        <span aria-hidden="true">👍</span>
                        <span className="text-xs">Thích</span>
                    </Button>
                    <Button variant="outline" className="h-20 flex-col gap-1">
                        <span aria-hidden="true">🤔</span>
                        <span className="text-xs">Chưa hiểu</span>
                    </Button>
                    <Button variant="outline" className="h-20 flex-col gap-1">
                        <span aria-hidden="true">🔥</span>
                        <span className="text-xs">Tuyệt vời</span>
                    </Button>
                </div>
            </div>
        </div>
    );
}
