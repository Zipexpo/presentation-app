'use client';
import { PlayCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/app/Panel';
import { EmptyState } from '@/components/app/EmptyState';

export function SessionList({ onSelectSession }) {
    // Placeholder data
    const sessions = [
        { id: '1', name: 'Phiên thuyết trình mẫu', code: '1234' }
    ];

    return (
        <Panel title="Phiên đang diễn ra" icon={PlayCircle}>
            {sessions.length === 0 ? (
                <EmptyState icon={PlayCircle} title="Chưa có phiên thuyết trình nào đang diễn ra" />
            ) : (
                <ul className="grid gap-3">
                    {sessions.map(session => (
                        <li key={session.id} className="ui-subtle flex flex-wrap items-center justify-between gap-3 p-4">
                            <div className="min-w-0">
                                <h3 className="font-semibold text-slate-900">{session.name}</h3>
                                <p className="text-sm text-slate-500">
                                    Mã phiên: <span className="font-mono text-slate-700">{session.code}</span>
                                </p>
                            </div>
                            <Button onClick={() => onSelectSession(session)}>Quản lý</Button>
                        </li>
                    ))}
                </ul>
            )}
        </Panel>
    );
}
