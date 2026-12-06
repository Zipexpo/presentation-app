'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { FileQuestion, GalleryHorizontalEnd, Maximize2, RefreshCw, Search, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuthCard } from '@/components/app/AuthCard';
import { EmptyState } from '@/components/app/EmptyState';
import { LoadingState } from '@/components/app/LoadingState';
import { MaterialView } from '@/components/gallery/GalleryMaterial';
import { GalleryViewer } from '@/components/gallery/GalleryViewer';
import { cn } from '@/lib/utils';

// Searching ignores accents and case: "binh" finds "Bình", "nhom 3" finds Nhóm 3.
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();

// Slides and videos are wide; posters and most documents are tall.
const tileShape = (type) => (type === 'video' || type === 'presentation' || type === 'code' ? 'aspect-video' : type ? 'aspect-[4/5]' : 'aspect-[4/3]');

/** A topic's Phòng trưng bày (src/lib/gallery.js) for anyone with its link. */
export function GalleryPage({ token }) {
  const [state, setState] = useState({ status: 'loading' }); // loading | ready | missing | error
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState('');
  const [viewing, setViewing] = useState(null); // place in `shown` of the group in the large view

  useEffect(() => {
    let live = true;
    (async () => {
      setState({ status: 'loading' });
      try {
        const res = await fetch(`/api/gallery/${encodeURIComponent(token)}`, { cache: 'no-store' });
        if (res.status === 404) {
          if (live) setState({ status: 'missing' });
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (live) setState({ status: 'ready', data });
      } catch {
        if (live) setState({ status: 'error' });
      }
    })();
    return () => {
      live = false;
    };
  }, [token, reload]);

  const data = state.data;
  useEffect(() => {
    if (data?.topic?.title) document.title = `${data.topic.title} · Phòng trưng bày`;
  }, [data]);

  const groups = useMemo(() => data?.projects || [], [data]);
  const shown = useMemo(() => {
    const q = fold(query.trim());
    if (!q) return groups;
    return groups.filter((g) =>
      fold([g.projectName, g.groupName, g.groupNumber != null ? `nhom ${g.groupNumber}` : '', ...g.members].filter(Boolean).join(' · ')).includes(q)
    );
  }, [groups, query]);

  // On a phone, Back closes the large view instead of leaving the gallery: opening it adds an entry
  // to the history (same address, same router state), and Back takes it off again.
  const historyEntry = useRef(false);
  const openAt = (i) => {
    setViewing(i);
    if (!historyEntry.current) {
      window.history.pushState(window.history.state, '');
      historyEntry.current = true;
    }
  };
  const close = useCallback(() => {
    if (historyEntry.current) window.history.back(); // the popstate below closes the view
    else setViewing(null);
  }, []);
  useEffect(() => {
    const onPop = () => {
      if (!historyEntry.current) return;
      historyEntry.current = false;
      setViewing(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Closing the large view puts the focus on the tile of the group it showed last, so keyboard
  // users carry on from there.
  const listRef = useRef(null);
  const lastViewed = useRef(null);
  useEffect(() => {
    if (viewing != null) lastViewed.current = viewing;
  }, [viewing]);
  const focusTile = useCallback((e) => {
    e.preventDefault();
    listRef.current?.querySelector(`button[data-tile="${lastViewed.current}"]`)?.focus();
  }, []);

  if (state.status === 'loading') return <LoadingState fullPage label="Đang mở phòng trưng bày…" />;

  if (state.status === 'missing') {
    return (
      <AuthCard
        icon={SearchX}
        title="Không mở được phòng trưng bày"
        description="Liên kết không đúng, đã được thay bằng liên kết mới, hoặc phòng trưng bày đang đóng. Hãy hỏi giảng viên liên kết mới nhất."
      >
        <Button asChild className="w-full">
          <Link href="/">Về trang chủ</Link>
        </Button>
      </AuthCard>
    );
  }

  if (state.status === 'error') {
    return (
      <AuthCard icon={RefreshCw} title="Không tải được phòng trưng bày" description="Kiểm tra kết nối mạng rồi thử lại.">
        <Button className="w-full" onClick={() => setReload((n) => n + 1)}>
          Thử lại
        </Button>
      </AuthCard>
    );
  }

  const { topic, material } = data;
  const handedIn = groups.filter((g) => g.items.length > 0).length;
  const shape = tileShape(material.type);

  return (
    <div className="mx-auto w-full max-w-[1440px] px-3 pb-12 pt-6 sm:px-4 lg:px-6 lg:pt-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 grow basis-[32rem]">
          <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/70 px-3 py-1 text-xs font-semibold text-blue-700 shadow-sm">
            <GalleryHorizontalEnd className="h-3.5 w-3.5" /> Phòng trưng bày
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{topic.title}</h1>
          <p className="mt-1.5 text-sm text-slate-600 sm:text-base">
            Trưng bày <span className="font-semibold text-slate-800">{material.label}</span> của {groups.length} nhóm
            {groups.length > 0 && ` · ${handedIn} nhóm đã nộp`}
          </p>
          {groups.length > 0 && <p className="mt-1 text-xs text-slate-500">Bấm vào một nhóm để xem lớn.</p>}
        </div>
        {groups.length > 0 && (
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              type="search"
              aria-label="Tìm nhóm"
              placeholder="Tìm dự án, nhóm, thành viên…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        )}
      </header>

      {!groups.length ? (
        <EmptyState icon={GalleryHorizontalEnd} title="Chưa có nhóm nào" description="Chủ đề này chưa có dự án nào để trưng bày." />
      ) : !shown.length ? (
        <EmptyState icon={SearchX} title="Không có nhóm nào khớp với tìm kiếm" description="Thử từ khóa khác hoặc xóa nội dung ô tìm kiếm." />
      ) : (
        <ul ref={listRef} className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 2xl:grid-cols-4">
          {shown.map((group, i) => (
            <GroupTile
              key={`${group.groupNumber ?? ''}-${group.projectName}-${i}`}
              index={i}
              group={group}
              material={material}
              shape={shape}
              onOpen={() => openAt(i)}
            />
          ))}
        </ul>
      )}

      <GalleryViewer groups={shown} index={viewing} material={material} onIndex={setViewing} onClose={close} onCloseAutoFocus={focusTile} />
    </div>
  );
}

function GroupTile({ index, group, material, shape, onOpen }) {
  const [first] = group.items;
  const more = group.items.length - 1;
  const name = group.projectName || 'Dự án chưa đặt tên';
  return (
    <li className="ui-panel ui-panel-hover group relative flex flex-col overflow-hidden">
      <div className={cn('relative w-full overflow-hidden bg-gradient-to-br from-slate-100 to-blue-50', shape)}>
        {first ? (
          <MaterialView key={first.url} item={first} variant="tile" title={`${material.label}: ${name}`} />
        ) : (
          <div className="absolute inset-3 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300/80 text-slate-400">
            <FileQuestion className="h-8 w-8" />
            <span className="text-sm font-semibold text-slate-500">Chưa nộp</span>
          </div>
        )}
        {group.groupNumber != null && (
          <span className="absolute left-2.5 top-2.5 rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-blue-700 shadow-sm backdrop-blur">
            Nhóm {group.groupNumber}
          </span>
        )}
        {more > 0 && (
          <span className="absolute right-2.5 top-2.5 rounded-full bg-slate-900/75 px-2 py-0.5 text-xs font-semibold text-white" title={`Thêm ${more} tài liệu`}>
            +{more}
          </span>
        )}
        <span className="pointer-events-none absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-slate-700 opacity-0 shadow-sm transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
          <Maximize2 className="h-4 w-4" />
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-1 border-t border-white/60 p-4">
        <h2 className="line-clamp-2 font-semibold leading-snug text-slate-900">
          {/* The button's ::after covers the whole tile, so the tile is one big button. */}
          <button
            type="button"
            data-tile={index}
            onClick={onOpen}
            className="text-left after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-blue-500"
          >
            {name}
            <span className="sr-only">: xem lớn</span>
          </button>
        </h2>
        {group.groupName && <p className="truncate text-xs font-medium text-blue-700">{group.groupName}</p>}
        <p className="line-clamp-2 text-sm text-slate-500">{group.members.join(', ') || 'Chưa có danh sách thành viên'}</p>
      </div>
    </li>
  );
}
