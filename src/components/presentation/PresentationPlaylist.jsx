'use client';

import { useState } from 'react';
import { Play, ListMusic, ChevronDown, ChevronRight, ChevronUp, GripVertical, Shuffle, ArrowDown01, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { byGroupNumber, moveItem, shuffle } from '@/lib/presentationOrder';

// A number in [0, 1) from the browser's crypto source, so a draw in front of the class is fair.
function fairRandom() {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
    }
    return Math.random();
}

const sameOrder = (a, b) => a.length === b.length && a.every((p, i) => p._id === b[i]._id);

function HeaderButton({ icon: Icon, label, ...props }) {
    return (
        <button
            type="button"
            className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[11px] font-semibold text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/60 disabled:pointer-events-none disabled:opacity-40"
            {...props}
        >
            <Icon className="h-3.5 w-3.5" aria-hidden />
            {label && <span>{label}</span>}
        </button>
    );
}

// The groups in the order they present. The topic's teacher can shuffle them (a fair random draw),
// put them back in group-number order, or drag a group to another place; the arrows on each row do
// the same on touch screens and from the keyboard. Every change is saved by the page (onReorder),
// and the session's next/skip steps follow this list.
export default function PresentationPlaylist({ topic, projects, currentProject, isOpen, onToggle, onJump, onReorder, orderStatus }) {
    const [dragId, setDragId] = useState(null);
    const [dropAt, setDropAt] = useState(null); // where the dragged group would go: 0…projects.length
    const [undoIds, setUndoIds] = useState(null); // the order before the last change

    const canReorder = typeof onReorder === 'function' && projects.length > 1;

    // While a group is on stage only the groups after it are shuffled: the ones before it have
    // presented already. Otherwise the whole list.
    const session = topic.activeSession;
    const onStage = Boolean(session?.currentProjectId) && session?.status !== 'idle';
    const stageAt = onStage && currentProject ? projects.findIndex((p) => p._id === currentProject._id) : -1;
    const done = stageAt === -1 ? [] : projects.slice(0, stageAt + 1);
    const waiting = stageAt === -1 ? projects : projects.slice(stageAt + 1);

    const byNumber = [...projects].sort(byGroupNumber);

    const change = (next) => {
        if (sameOrder(next, projects)) return;
        setUndoIds(projects.map((p) => p._id));
        onReorder(next);
    };

    const undo = () => {
        if (!undoIds) return;
        const rank = new Map(undoIds.map((id, i) => [id, i]));
        const next = [...projects].sort((a, b) => (rank.get(a._id) ?? 1e9) - (rank.get(b._id) ?? 1e9));
        setUndoIds(null);
        if (!sameOrder(next, projects)) onReorder(next);
    };

    const endDrag = () => {
        setDragId(null);
        setDropAt(null);
    };

    const startDrag = (e, p) => {
        e.dataTransfer.effectAllowed = 'move';
        // Firefox starts a drag only when it carries some data.
        e.dataTransfer.setData('text/plain', `Nhóm ${p.groupNumber ?? ''}`.trim());
        setDragId(p._id);
    };

    const overRow = (e, i) => {
        if (!dragId) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const box = e.currentTarget.getBoundingClientRect();
        const at = e.clientY < box.top + box.height / 2 ? i : i + 1;
        setDropAt((prev) => (prev === at ? prev : at));
    };

    const drop = (e) => {
        if (!dragId) return;
        e.preventDefault();
        const from = projects.findIndex((p) => p._id === dragId);
        let to = dropAt ?? from;
        if (to > from) to -= 1;
        endDrag();
        if (from !== -1 && to !== from) change(moveItem(projects, from, to));
    };

    const nudge = (e, i, step) => {
        e.stopPropagation();
        change(moveItem(projects, i, i + step));
    };

    return (
        <div className="h-full flex flex-col bg-slate-900">
            {/* Playlist Header */}
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-700/50 bg-slate-900/90 p-3 backdrop-blur">
                <h3 className="min-w-0 flex-1">
                    <button
                        type="button"
                        onClick={onToggle}
                        aria-expanded={isOpen}
                        className="flex w-full min-w-0 items-center gap-2 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/60"
                    >
                        <ListMusic className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Playlist</span>
                        {isOpen ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden /> : <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />}
                        {orderStatus === 'saving' && <span className="truncate text-[11px] font-normal text-slate-500">Đang lưu…</span>}
                        {orderStatus === 'saved' && <span className="truncate text-[11px] font-normal text-emerald-400">Đã lưu thứ tự</span>}
                    </button>
                </h3>

                {canReorder && isOpen && (
                    <div className="flex shrink-0 items-center gap-0.5">
                        {undoIds && (
                            <HeaderButton icon={Undo2} label="Hoàn tác" title="Trả lại thứ tự trước lần đổi vừa rồi" onClick={undo} />
                        )}
                        <HeaderButton
                            icon={Shuffle}
                            label="Xáo"
                            title={stageAt === -1 ? 'Xáo ngẫu nhiên thứ tự trình bày' : 'Xáo ngẫu nhiên các nhóm chưa trình bày (sau nhóm đang lên)'}
                            disabled={waiting.length < 2}
                            onClick={() => change([...done, ...shuffle(waiting, fairRandom)])}
                        />
                        <HeaderButton
                            icon={ArrowDown01}
                            title="Xếp lại theo số nhóm"
                            aria-label="Xếp lại theo số nhóm"
                            disabled={sameOrder(byNumber, projects)}
                            onClick={() => change(byNumber)}
                        />
                    </div>
                )}
            </div>

            {isOpen && orderStatus === 'error' && (
                <p role="alert" className="shrink-0 border-b border-red-500/20 bg-red-500/10 px-3 py-1.5 text-xs text-red-300">
                    Chưa lưu được thứ tự mới nên danh sách đã trở lại như trước. Thử lại sau giây lát.
                </p>
            )}

            {/* Scrollable Playlist */}
            {isOpen && (
                <ol className="flex-1 overflow-y-auto divide-y divide-slate-800" onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropAt(null); }}>
                    {projects.map((p, i) => {
                        const isCurrent = currentProject?._id === p._id;
                        const line = dragId && dropAt === i
                            ? 'shadow-[inset_0_2px_0_0_#22d3ee]'
                            : dragId && dropAt === projects.length && i === projects.length - 1
                                ? 'shadow-[inset_0_-2px_0_0_#22d3ee]'
                                : '';
                        return (
                            <li
                                key={p._id}
                                draggable={canReorder}
                                onDragStart={canReorder ? (e) => startDrag(e, p) : undefined}
                                onDragOver={canReorder ? (e) => overRow(e, i) : undefined}
                                onDrop={canReorder ? drop : undefined}
                                onDragEnd={canReorder ? endDrag : undefined}
                                className={`p-3 flex items-center justify-between gap-2 hover:bg-slate-800/50 transition cursor-pointer group ${isCurrent ? 'bg-blue-500/10 border-l-2 border-blue-500' : 'border-l-2 border-transparent'} ${dragId === p._id ? 'opacity-40' : ''} ${line}`}
                                onClick={() => onJump(p)}
                            >
                                <div className="flex min-w-0 items-center gap-1.5">
                                    {canReorder && (
                                        <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-slate-600 group-hover:text-slate-400" aria-hidden />
                                    )}
                                    <span className="w-5 shrink-0 text-right text-xs tabular-nums text-slate-500">{i + 1}.</span>
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 mb-0.5">
                                            <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${isCurrent ? 'bg-blue-500 text-white' : 'bg-slate-800 text-slate-400'}`}>
                                                {p.groupNumber}
                                            </span>
                                            <span className={`text-sm truncate font-medium ${isCurrent ? 'text-blue-300' : 'text-slate-300'}`}>
                                                {p.projectName}
                                            </span>
                                        </div>
                                        <div className="text-xs text-slate-500 truncate">
                                            {p.members?.map(m => m.name).join(', ')}
                                        </div>
                                    </div>
                                </div>

                                <div className="flex shrink-0 items-center gap-0.5">
                                    {canReorder && (
                                        <span className="flex flex-col opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                                            <button
                                                type="button"
                                                className="rounded p-0.5 text-slate-500 hover:bg-slate-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/60 disabled:pointer-events-none disabled:opacity-30"
                                                aria-label={`Đưa nhóm ${p.groupNumber} lên trước`}
                                                title="Lên trước"
                                                disabled={i === 0}
                                                onClick={(e) => nudge(e, i, -1)}
                                            >
                                                <ChevronUp className="h-3.5 w-3.5" />
                                            </button>
                                            <button
                                                type="button"
                                                className="rounded p-0.5 text-slate-500 hover:bg-slate-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/60 disabled:pointer-events-none disabled:opacity-30"
                                                aria-label={`Đưa nhóm ${p.groupNumber} xuống sau`}
                                                title="Xuống sau"
                                                disabled={i === projects.length - 1}
                                                onClick={(e) => nudge(e, i, 1)}
                                            >
                                                <ChevronDown className="h-3.5 w-3.5" />
                                            </button>
                                        </span>
                                    )}
                                    {isCurrent && session?.status === 'active' ? (
                                        <div className="w-8 h-8 flex items-center justify-center">
                                            <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse" />
                                        </div>
                                    ) : (
                                        <Button size="icon" variant="ghost" className="h-8 w-8 opacity-0 group-hover:opacity-100 text-slate-400 hover:text-white">
                                            <Play className="w-4 h-4 fill-current" />
                                        </Button>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ol>
            )}
        </div>
    );
}
