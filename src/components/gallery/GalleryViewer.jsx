'use client';

import { useEffect, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ChevronLeft, ChevronRight, ClipboardCheck, ExternalLink, FileQuestion, Maximize, Minimize, PanelRightClose, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MaterialView } from '@/components/gallery/GalleryMaterial';

const barButton =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:pointer-events-none disabled:opacity-35 [&_svg]:h-5 [&_svg]:w-5 [&_svg]:shrink-0';

/**
 * The large view of one group, over the whole screen: its material, who made it, and buttons (or
 * the arrow keys) to the group before and after. `index` is the group's place in `groups`, null
 * when closed. The browser's full-screen mode is offered where the browser has it (not on iPhone).
 * `onCloseAutoFocus(event)` puts the focus back on the page when the view closes.
 *
 * `panel(group)`, when given, is the scoring panel of an exhibition session: beside the material
 * on wide screens (it can be hidden there), and on phones one of two views, "Tài liệu" and
 * "Chấm điểm". `panelDot(group)` marks the switch while that group has answers not saved yet.
 */
export function GalleryViewer({ groups, index, material, onIndex, onClose, onCloseAutoFocus, panel, panelDot }) {
  const open = index != null && index >= 0 && index < groups.length;
  const group = open ? groups[index] : null;
  const contentRef = useRef(null);
  const [tab, setTab] = useState(0);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const panelRef = useRef(null);
  // Phones: which view fills the screen. Wide screens: whether the panel shows beside the material.
  const [pane, setPane] = useState('material');
  const [panelOpen, setPanelOpen] = useState(true);

  // Each group opens on its material.
  useEffect(() => {
    setTab(0);
    setPane('material');
  }, [index]);

  useEffect(() => {
    setCanFullscreen(!!document.fullscreenEnabled);
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // Closing the view leaves full screen too.
  useEffect(() => {
    if (!open && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, [open]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else contentRef.current?.requestFullscreen?.().catch(() => {});
  };

  const hasPrev = open && index > 0;
  const hasNext = open && index < groups.length - 1;
  const items = group?.items || [];
  const item = items[Math.min(tab, items.length - 1)] || null;
  const name = group?.projectName || 'Dự án chưa đặt tên';
  const hasPanel = !!panel && !!group;
  const dot = hasPanel && !!panelDot?.(group);

  const onKeyDown = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    // Arrow keys move between groups, except while scoring: there they belong to the form.
    if (panelRef.current?.contains(e.target) || e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    if (e.key === 'ArrowLeft' && hasPrev) {
      e.preventDefault();
      onIndex(index - 1);
    } else if (e.key === 'ArrowRight' && hasNext) {
      e.preventDefault();
      onIndex(index + 1);
    }
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-950" />
        <DialogPrimitive.Content
          ref={contentRef}
          onKeyDown={onKeyDown}
          // Focus the view itself, so the arrow keys work at once and no button shows a focus ring.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            contentRef.current?.focus();
          }}
          // Opened without a Dialog trigger, so Radix would leave the focus on <body>.
          onCloseAutoFocus={onCloseAutoFocus}
          className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white outline-none"
        >
          {group && (
            <>
              <header className="flex items-start gap-2 border-b border-white/10 px-3 py-2.5 sm:gap-3 sm:px-5 sm:py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    {group.groupNumber != null && (
                      <span className="shrink-0 rounded-full bg-blue-500/20 px-2.5 py-0.5 text-xs font-semibold text-blue-100 ring-1 ring-inset ring-blue-400/30">
                        Nhóm {group.groupNumber}
                      </span>
                    )}
                    <DialogPrimitive.Title className="min-w-0 truncate text-base font-semibold sm:text-lg">{name}</DialogPrimitive.Title>
                  </div>
                  <DialogPrimitive.Description className="mt-0.5 line-clamp-2 text-xs text-slate-300 sm:line-clamp-1 sm:text-sm">
                    {[group.groupName, group.members.join(', ')].filter(Boolean).join(' · ') || 'Chưa có danh sách thành viên'}
                  </DialogPrimitive.Description>
                </div>
                <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                  {hasPanel && (
                    <button
                      type="button"
                      onClick={() => setPanelOpen((v) => !v)}
                      className={cn(barButton, 'hidden lg:inline-flex', !panelOpen && 'bg-blue-600 text-white hover:bg-blue-500')}
                      aria-pressed={panelOpen}
                      title={panelOpen ? 'Ẩn bảng chấm để xem tài liệu rộng hơn' : 'Hiện bảng chấm'}
                    >
                      {panelOpen ? <PanelRightClose /> : <ClipboardCheck />}
                      <span>{panelOpen ? 'Ẩn bảng chấm' : 'Chấm điểm'}</span>
                    </button>
                  )}
                  {item && (
                    <a href={item.url} target="_blank" rel="noopener noreferrer" className={barButton} title="Mở trong tab mới">
                      <ExternalLink />
                      <span className="hidden md:inline">Mở trong tab mới</span>
                      <span className="sr-only md:hidden">Mở trong tab mới</span>
                    </a>
                  )}
                  {canFullscreen && (
                    <button type="button" onClick={toggleFullscreen} className={barButton} title={fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}>
                      {fullscreen ? <Minimize /> : <Maximize />}
                      <span className="sr-only">{fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}</span>
                    </button>
                  )}
                  <DialogPrimitive.Close className={barButton} title="Đóng (Esc)">
                    <X />
                    <span className="sr-only">Đóng</span>
                  </DialogPrimitive.Close>
                </div>
              </header>

              {hasPanel && (
                <div className="grid grid-cols-2 gap-1 border-b border-white/10 p-1.5 lg:hidden" role="group" aria-label="Xem tài liệu hoặc chấm điểm">
                  {[
                    ['material', 'Tài liệu'],
                    ['score', 'Chấm điểm'],
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={pane === value}
                      onClick={() => setPane(value)}
                      className={cn(
                        'relative rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
                        pane === value ? 'bg-white text-slate-900' : 'text-slate-300 hover:bg-white/10'
                      )}
                    >
                      {label}
                      {value === 'score' && dot && (
                        <>
                          <span className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
                          <span className="sr-only"> (chưa lưu)</span>
                        </>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {items.length > 1 && (
                <div role="tablist" aria-label="Tài liệu của nhóm" className={cn('flex gap-1.5 overflow-x-auto border-b border-white/10 px-3 py-2 sm:px-5', hasPanel && pane === 'score' && 'max-lg:hidden')}>
                  {items.map((it, i) => (
                    <button
                      key={`${i}-${it.url}`}
                      type="button"
                      role="tab"
                      aria-selected={i === tab}
                      onClick={() => setTab(i)}
                      className={cn(
                        'max-w-[14rem] shrink-0 truncate rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
                        i === tab ? 'bg-white text-slate-900' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      )}
                    >
                      {it.label || `Tài liệu ${i + 1}`}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex min-h-0 flex-1">
                {/* Kept on the page while the phone shows the panel, so a document does not load again. */}
                <div className={cn('relative min-h-0 flex-1 bg-slate-900', hasPanel && pane === 'score' && 'max-lg:hidden')}>
                  {item ? (
                    <MaterialView key={item.url} item={item} variant="full" title={`${material.label}: ${name}`} />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                      <FileQuestion className="h-12 w-12 text-slate-500" />
                      <p className="text-lg font-semibold">Chưa nộp</p>
                      <p className="max-w-sm text-sm text-slate-400">Nhóm này chưa nộp “{material.label}”.</p>
                    </div>
                  )}
                </div>
                {hasPanel && (
                  <aside
                    ref={panelRef}
                    aria-label="Chấm điểm"
                    className={cn(
                      'min-h-0 w-full bg-slate-50 text-slate-900 lg:w-[440px] lg:shrink-0 lg:border-l lg:border-white/10 xl:w-[480px]',
                      pane !== 'score' && 'max-lg:hidden',
                      !panelOpen && 'lg:hidden'
                    )}
                  >
                    {panel(group)}
                  </aside>
                )}
              </div>

              <footer className="flex items-center justify-between gap-2 border-t border-white/10 px-2 py-1.5 sm:px-4">
                <button type="button" onClick={() => onIndex(index - 1)} disabled={!hasPrev} className={barButton}>
                  <ChevronLeft />
                  <span className="sm:hidden">Trước</span>
                  <span className="hidden sm:inline">Nhóm trước</span>
                </button>
                <span className="text-sm tabular-nums text-slate-300" aria-live="polite">
                  {index + 1} / {groups.length}
                </span>
                <button type="button" onClick={() => onIndex(index + 1)} disabled={!hasNext} className={barButton}>
                  <span className="sm:hidden">Sau</span>
                  <span className="hidden sm:inline">Nhóm sau</span>
                  <ChevronRight />
                </button>
              </footer>
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
