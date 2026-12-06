'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { Check, Clock, FileQuestion, GalleryHorizontalEnd, LogIn, Maximize2, RefreshCw, Search, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuthCard } from '@/components/app/AuthCard';
import { EmptyState } from '@/components/app/EmptyState';
import { LoadingState } from '@/components/app/LoadingState';
import { MaterialView } from '@/components/gallery/GalleryMaterial';
import { GalleryViewer } from '@/components/gallery/GalleryViewer';
import { ScorePanel, answersFrom } from '@/components/gallery/ScorePanel';
import { windowState } from '@/lib/exhibitions';
import { cn } from '@/lib/utils';

// Searching ignores accents and case: "binh" finds "Bình", "nhom 3" finds Nhóm 3.
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();

// Slides and videos are wide; posters and most documents are tall.
const tileShape = (type) => (type === 'video' || type === 'presentation' || type === 'code' ? 'aspect-video' : type ? 'aspect-[4/5]' : 'aspect-[4/3]');

const when = (d) => new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });

// The browser's guest identity, shared with the live page: a made-up id and the name typed last.
function guestIdentity() {
  try {
    let id = localStorage.getItem('presentation_guest_id');
    if (!id) {
      id = `guest_${Math.random().toString(36).slice(2, 11)}${Date.now().toString(36)}`;
      localStorage.setItem('presentation_guest_id', id);
    }
    return { id, name: localStorage.getItem('presentation_guest_name') || '' };
  } catch {
    return { id: '', name: '' };
  }
}

/**
 * The public page of an exhibition session (src/lib/exhibitions.js), or of a topic's first Phòng
 * trưng bày, for anyone with its link. Where the session takes scores, the large view of a group
 * has a scoring panel beside the material, with this grader's form.
 */
export function GalleryPage({ token }) {
  const { data: session, status: authStatus } = useSession();
  const [state, setState] = useState({ status: 'loading' }); // loading | ready | missing | error
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState('');
  const [viewing, setViewing] = useState(null); // place in `shown` of the group in the large view

  // Scoring: this grader's form and saved reviews, the answers being edited per group, the
  // guest's identity, and the server's clock (the scoring time follows it).
  const [grading, setGrading] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [guest, setGuest] = useState({ id: '', name: '' });
  const [skew, setSkew] = useState(0);
  const [, setTick] = useState(0);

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
        if (!live) return;
        if (typeof data.now === 'number') setSkew(data.now - Date.now());
        setState({ status: 'ready', data });
      } catch {
        if (live) setState({ status: 'error' });
      }
    })();
    return () => {
      live = false;
    };
  }, [token, reload]);

  const data = state.data;
  const exhibition = data?.exhibition;
  const scoring = !!(exhibition?.grading?.survey || exhibition?.grading?.special);
  useEffect(() => {
    if (exhibition?.name) document.title = `${exhibition.name} · ${data.topic?.title || 'Phiên triển lãm'}`;
  }, [exhibition, data]);

  useEffect(() => setGuest(guestIdentity()), []);
  const setGuestName = useCallback((name) => {
    setGuest((g) => ({ ...g, name }));
    try {
      localStorage.setItem('presentation_guest_name', name);
    } catch { /* private mode: the name is kept for this visit only */ }
  }, []);

  // Who is looking: a signed-in user, or a guest once the browser has given their id.
  const grader = authStatus === 'authenticated' ? 'user' : authStatus === 'unauthenticated' && guest.id ? guest.id : null;
  const asGuest = grader !== null && grader !== 'user';

  // The grader's form and their saved reviews.
  const loadGrading = useCallback(async () => {
    if (!grader) return;
    try {
      const params = grader === 'user' ? '' : `?guestId=${encodeURIComponent(grader)}`;
      const res = await fetch(`/api/gallery/${encodeURIComponent(token)}/scores${params}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const next = await res.json();
      if (typeof next.now === 'number') setSkew(next.now - Date.now());
      setGrading(next);
    } catch {
      setGrading((g) => (g && g.reason !== 'error' ? g : { form: null, reason: 'error', questions: [], mine: {} }));
    }
  }, [token, grader]);
  useEffect(() => {
    if (state.status === 'ready' && scoring) loadGrading();
  }, [state.status, scoring, loadGrading]);

  // Scoring opens and closes on its own: look at the clock now and then.
  useEffect(() => {
    if (!scoring || (!exhibition?.startAt && !exhibition?.endAt)) return;
    const timer = setInterval(() => setTick((n) => n + 1), 15000);
    return () => clearInterval(timer);
  }, [scoring, exhibition?.startAt, exhibition?.endAt]);
  const windowNow = exhibition ? windowState(exhibition, Date.now() + skew) : 'open';

  const groups = useMemo(() => data?.projects || [], [data]);
  const shown = useMemo(() => {
    const q = fold(query.trim());
    if (!q) return groups;
    return groups.filter((g) =>
      fold([g.projectName, g.groupName, g.groupNumber != null ? `nhom ${g.groupNumber}` : '', ...g.members].filter(Boolean).join(' · ')).includes(q)
    );
  }, [groups, query]);

  // A review counts as this grader's for the form they use now.
  const savedFor = useCallback((id) => {
    const r = grading?.mine?.[id];
    return r && r.form === grading.form ? r : null;
  }, [grading]);
  const scoredCount = grading?.form ? groups.filter((g) => savedFor(g.id)).length : 0;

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

  const saveScores = useCallback(async (group, list, guestName) => {
    try {
      const res = await fetch(`/api/gallery/${encodeURIComponent(token)}/scores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: group.id, scores: list, ...(asGuest ? { guestId: guest.id, reviewerName: guestName } : {}) }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.review) {
        setGrading((g) => ({ ...g, mine: { ...(g?.mine || {}), [group.id]: body.review } }));
        setDrafts((d) => {
          const next = { ...d };
          delete next[group.id];
          return next;
        });
        return { ok: true };
      }
      // The form or the time changed since the page loaded: show what holds now.
      if (['form_changed', 'incomplete', 'signin', 'no_form', 'closed'].includes(body.code)) loadGrading();
      if (body.code === 'closed') setTick((n) => n + 1);
      const changed = body.code === 'form_changed' ? ' Bảng chấm đã được tải lại.' : '';
      return { ok: false, error: `${body.error || 'Không lưu được điểm. Vui lòng thử lại.'}${changed}`, missing: body.missing };
    } catch {
      return { ok: false, error: 'Không gửi được điểm. Kiểm tra kết nối mạng rồi thử lại.' };
    }
  }, [token, asGuest, guest.id, loadGrading]);

  // The next group this grader has not scored yet, after the one in view (wrapping round).
  const nextUnscored = useCallback((from) => {
    for (let step = 1; step < shown.length; step++) {
      const i = (from + step) % shown.length;
      if (!savedFor(shown[i].id)) return i;
    }
    return -1;
  }, [shown, savedFor]);

  const panel = scoring && grading && grading.reason !== 'none' && grading.reason !== 'error'
    ? (group) => {
      const saved = savedFor(group.id);
      const answers = drafts[group.id] ?? (saved ? answersFrom(saved) : {});
      const next = viewing != null ? nextUnscored(viewing) : -1;
      return (
        <ScorePanel
          key={`${group.id}-${grading.form}`}
          group={group}
          form={grading.form}
          reason={grading.reason}
          questions={grading.questions || []}
          state={windowNow}
          startAt={exhibition.startAt}
          saved={saved}
          answers={answers}
          dirty={group.id in drafts}
          onAnswers={(value) => setDrafts((d) => ({ ...d, [group.id]: value }))}
          onSave={(list, name) => saveScores(group, list, name)}
          guest={grading.grader?.guest ? { name: guest.name, setName: setGuestName } : null}
          graderName={grading.grader?.name || session?.user?.name || ''}
          signInHref={`/login?callbackUrl=${encodeURIComponent(`/gallery/${token}`)}`}
          onNext={next >= 0 ? () => setViewing(next) : null}
        />
      );
    }
    : null;

  if (state.status === 'loading') return <LoadingState fullPage label="Đang mở phiên triển lãm…" />;

  if (state.status === 'missing') {
    return (
      <AuthCard
        icon={SearchX}
        title="Không mở được phiên triển lãm"
        description="Liên kết không đúng, đã được thay bằng liên kết mới, hoặc phiên đang đóng. Hãy hỏi giảng viên liên kết mới nhất."
      >
        <Button asChild className="w-full">
          <Link href="/">Về trang chủ</Link>
        </Button>
      </AuthCard>
    );
  }

  if (state.status === 'error') {
    return (
      <AuthCard icon={RefreshCw} title="Không tải được phiên triển lãm" description="Kiểm tra kết nối mạng rồi thử lại.">
        <Button className="w-full" onClick={() => setReload((n) => n + 1)}>
          Thử lại
        </Button>
      </AuthCard>
    );
  }

  const { topic, material } = data;
  const handedIn = groups.filter((g) => g.items.length > 0).length;
  const shape = tileShape(material.type);
  const signIn = `/login?callbackUrl=${encodeURIComponent(`/gallery/${token}`)}`;

  return (
    <div className="mx-auto w-full max-w-[1440px] px-3 pb-12 pt-6 sm:px-4 lg:px-6 lg:pt-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 grow basis-[32rem]">
          <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/70 px-3 py-1 text-xs font-semibold text-blue-700 shadow-sm">
            <GalleryHorizontalEnd className="h-3.5 w-3.5" /> Phiên triển lãm
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{exhibition.name}</h1>
          <p className="mt-1.5 text-sm text-slate-600 sm:text-base">
            <span className="font-medium text-slate-800">{topic.title}</span>
            {' · '}Trưng bày <span className="font-semibold text-slate-800">{material.label}</span> của {groups.length} nhóm
            {groups.length > 0 && ` · ${handedIn} nhóm đã nộp`}
          </p>
          {scoring && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <WindowChip state={windowNow} startAt={exhibition.startAt} endAt={exhibition.endAt} />
              <GraderLine grading={grading} scored={scoredCount} total={groups.length} signIn={signIn} onRetry={loadGrading} />
            </div>
          )}
          {groups.length > 0 && (
            <p className="mt-2 text-xs text-slate-500">
              {scoring && grading?.form && windowNow === 'open' ? 'Bấm vào một nhóm để xem lớn và chấm điểm.' : 'Bấm vào một nhóm để xem lớn.'}
            </p>
          )}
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
              key={group.id || `${group.groupNumber ?? ''}-${group.projectName}-${i}`}
              index={i}
              group={group}
              material={material}
              shape={shape}
              mark={!grading?.form ? null : group.id in drafts ? 'draft' : savedFor(group.id) ? 'saved' : null}
              onOpen={() => openAt(i)}
            />
          ))}
        </ul>
      )}

      <GalleryViewer
        groups={shown}
        index={viewing}
        material={material}
        onIndex={setViewing}
        onClose={close}
        onCloseAutoFocus={focusTile}
        panel={panel}
        panelDot={(group) => group.id in drafts}
      />
    </div>
  );
}

function WindowChip({ state, startAt, endAt }) {
  const [tone, text] = state === 'before'
    ? ['bg-amber-50 text-amber-800 ring-amber-200', `Chưa tới giờ chấm · mở lúc ${when(startAt)}`]
    : state === 'after'
      ? ['bg-slate-100 text-slate-600 ring-slate-200', 'Đã hết giờ chấm điểm']
      : ['bg-emerald-50 text-emerald-700 ring-emerald-200', endAt ? `Đang chấm điểm · đến ${when(endAt)}` : 'Đang chấm điểm'];
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset', tone)}>
      <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {text}
    </span>
  );
}

function GraderLine({ grading, scored, total, signIn, onRetry }) {
  if (!grading) return null;
  if (grading.reason === 'error') {
    return (
      <span className="text-xs text-red-600">
        Không tải được bảng chấm.{' '}
        <button type="button" onClick={onRetry} className="font-semibold underline">Thử lại</button>
      </span>
    );
  }
  if (grading.reason === 'signin') {
    return (
      <Link href={signIn} className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline">
        <LogIn className="h-3.5 w-3.5" aria-hidden="true" /> Đăng nhập để chấm điểm
      </Link>
    );
  }
  if (!grading.form) return null;
  const who = grading.form === 'special' ? 'Bạn là người đánh giá riêng' : grading.grader?.guest ? 'Bạn chấm với tư cách khách' : `Bạn chấm với tên ${grading.grader?.name || ''}`;
  return (
    <span className="text-xs text-slate-600">
      {who} · <span className="font-semibold text-slate-800">đã chấm {scored}/{total} nhóm</span>
    </span>
  );
}

function GroupTile({ index, group, material, shape, mark, onOpen }) {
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
        {mark === 'saved' && (
          <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white shadow-sm">
            <Check className="h-3.5 w-3.5" aria-hidden="true" /> Đã chấm
          </span>
        )}
        {mark === 'draft' && (
          <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white shadow-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" /> Chưa lưu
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
            <span className="sr-only">
              : xem lớn{mark === 'saved' ? ' (đã chấm)' : mark === 'draft' ? ' (chưa lưu điểm)' : ''}
            </span>
          </button>
        </h2>
        {group.groupName && <p className="truncate text-xs font-medium text-blue-700">{group.groupName}</p>}
        <p className="line-clamp-2 text-sm text-slate-500">{group.members.join(', ') || 'Chưa có danh sách thành viên'}</p>
      </div>
    </li>
  );
}
