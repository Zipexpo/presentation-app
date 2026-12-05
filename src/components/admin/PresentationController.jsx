'use client';
import { ChevronLeft, ChevronRight, MonitorPlay } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/app/Panel';

export function PresentationController({ session, onClose }) {
    return (
        <Panel
            title={session.name}
            description={
                <>
                    Mã phiên: <span className="font-mono text-slate-700">{session.code}</span>
                </>
            }
            icon={MonitorPlay}
            actions={<Button variant="outline" onClick={onClose}>Đóng phiên</Button>}
        >
            <div className="grid gap-6 md:grid-cols-2">
                <div className="ui-subtle p-4">
                    <h3 className="mb-3 font-semibold text-slate-900">Slide hiện tại</h3>
                    <div className="flex aspect-video items-center justify-center rounded-lg bg-slate-200/60 px-4 text-center text-sm text-slate-500">
                        Hình slide sẽ hiển thị ở đây
                    </div>
                </div>
                <div className="space-y-4">
                    <h3 className="font-semibold text-slate-900">Điều khiển</h3>
                    <div className="flex gap-2">
                        <Button className="flex-1"><ChevronLeft /> Trước</Button>
                        <Button className="flex-1">Tiếp <ChevronRight /></Button>
                    </div>
                </div>
            </div>
        </Panel>
    );
}
