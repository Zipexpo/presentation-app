'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BarChart3,
  Check,
  Clock,
  Copy,
  ExternalLink,
  GalleryHorizontalEnd,
  Info,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Panel } from '@/components/app/Panel';
import { EmptyState } from '@/components/app/EmptyState';
import { LoadingState } from '@/components/app/LoadingState';
import { ExhibitionEditor } from '@/components/teacher/ExhibitionEditor';
import { ExhibitionResults } from '@/components/teacher/ExhibitionResults';
import { galleryItems, galleryMaterialInfo } from '@/lib/gallery';
import { exhibitionMaterial, formsInUse, gradingSettings, windowState } from '@/lib/exhibitions';
import { scoreKeys } from '@/lib/rubricScoring';
import { cn } from '@/lib/utils';

const PANEL_ID = 'exhibition-sessions';

const when = (d) => new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });

const switchTrack =
  "block h-6 w-11 rounded-full bg-slate-200 transition-colors after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-slate-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-blue-600 peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400 peer-focus-visible:ring-offset-2";

/** Which forms of a session take scores: { survey, special } items, 0 when that form is off or empty. */
function formSizes(grading) {
  const g = gradingSettings(grading);
  return {
    survey: scoreKeys(g.surveyQuestions).length,
    special: g.specialEvaluationConfig.enabled ? scoreKeys(g.specialEvaluationConfig.surveyQuestions).length : 0,
    evaluators: g.specialEvaluationConfig.evaluatorEmails.length,
    allowGuest: g.allowGuest,
  };
}

const scores = (grading) => {
  const used = formsInUse(grading);
  return used.survey || used.special;
};

/**
 * The topic page's exhibition sessions (src/lib/exhibitions.js): each a public page showing one
 * material of every group, with its own scoring time, forms and weights, and scores kept apart
 * from the live session's. Only the topic's owner creates, opens, changes or deletes sessions; a
 * teacher the topic is shared with sees them, their results, and a session's link while it is open.
 *
 * `notify(type, title, message)` shows a message.
 */
export function ExhibitionsPanel({ topicId, topic, projects, isOwner: ownerProp, notify }) {
  const [list, setList] = useState(null); // null while loading
  const [loadError, setLoadError] = useState('');
  const [isOwner, setIsOwner] = useState(ownerProp);
  const [reloading, setReloading] = useState(false);
  const [editing, setEditing] = useState(null); // { id: null } for a new session, { id } to edit one
  const [busy, setBusy] = useState({}); // id → 'enabled' | 'link' | 'delete'
  const [confirm, setConfirm] = useState(null); // { kind: 'link' | 'delete', ex }
  const [results, setResults] = useState(null); // the session whose results are open
  const [copiedId, setCopiedId] = useState(null);
  const [origin, setOrigin] = useState('');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => setOrigin(window.location.origin), []);
  // Scoring opens and closes on its own: the chips follow the clock.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const load = useCallback(async () => {
    setReloading(true);
    try {
      const res = await fetch(`/api/teacher/topics/${topicId}/exhibitions`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(data.exhibitions)) throw new Error(data.error || 'Không tải được danh sách phiên triển lãm.');
      setList(data.exhibitions);
      setIsOwner(data.isOwner === true);
      setLoadError('');
    } catch (err) {
      setLoadError(err.message || 'Không tải được danh sách phiên triển lãm.');
    } finally {
      setReloading(false);
    }
  }, [topicId]);
  useEffect(() => {
    load();
  }, [load]);

  const total = projects.length;
  const handedIn = useCallback(
    (ex) => projects.filter((p) => galleryItems(p, exhibitionMaterial(ex)).length > 0).length,
    [projects]
  );

  const replace = (ex) => setList((l) => (l || []).map((e) => (e.id === ex.id ? ex : e)));
  const setBusyFor = (id, what) => setBusy((b) => {
    const next = { ...b };
    if (what) next[id] = what;
    else delete next[id];
    return next;
  });

  const call = async (ex, what, method, body) => {
    setBusyFor(ex.id, what);
    try {
      const res = await fetch(`/api/teacher/topics/${topicId}/exhibitions/${ex.id}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không lưu được. Vui lòng thử lại.');
      return data;
    } catch (err) {
      notify('error', 'Không lưu được', err.message || 'Không lưu được. Vui lòng thử lại.');
      return null;
    } finally {
      setBusyFor(ex.id, null);
    }
  };

  const setEnabled = async (ex, enabled) => {
    const data = await call(ex, 'enabled', 'PUT', { enabled });
    if (data?.exhibition) replace(data.exhibition);
  };

  const makeNewLink = async (ex) => {
    setConfirm(null);
    const data = await call(ex, 'link', 'POST');
    if (data?.exhibition) {
      replace(data.exhibition);
      notify('success', 'Đã tạo liên kết mới', `Liên kết cũ của phiên “${ex.name}” không mở được nữa. Gửi liên kết mới cho những người cần vào.`);
    }
  };

  const remove = async (ex) => {
    setConfirm(null);
    const data = await call(ex, 'delete', 'DELETE');
    if (data?.ok) {
      setList((l) => (l || []).filter((e) => e.id !== ex.id));
      notify(
        'success',
        'Đã xóa phiên triển lãm',
        data.deletedReviews ? `Đã xóa phiên “${ex.name}” và ${data.deletedReviews} lượt chấm của phiên.` : `Đã xóa phiên “${ex.name}”.`
      );
    }
  };

  // The Clipboard API can be refused (no permission, a browser inside another app); copying the
  // selected link the old way still works there.
  const copy = async (ex, link) => {
    let done = false;
    try {
      await navigator.clipboard.writeText(link);
      done = true;
    } catch {
      const input = document.getElementById(`exhibition-link-${ex.id}`);
      if (input) {
        input.focus();
        input.select();
        try {
          done = document.execCommand('copy');
        } catch {
          done = false;
        }
      }
    }
    if (done) {
      setCopiedId(ex.id);
      setTimeout(() => setCopiedId((id) => (id === ex.id ? null : id)), 2000);
    } else {
      notify('error', 'Không sao chép được', 'Trình duyệt không cho sao chép. Hãy chọn liên kết rồi sao chép thủ công.');
    }
  };

  // The editor and the list differ a lot in height: when one replaces the other, bring the panel's
  // top back into view instead of leaving the page somewhere in the middle of what came in.
  const editorOpen = !!editing;
  const wasOpen = useRef(editorOpen);
  useEffect(() => {
    if (wasOpen.current === editorOpen) return;
    wasOpen.current = editorOpen;
    const el = document.getElementById(PANEL_ID);
    if (el && el.getBoundingClientRect().top < 64) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [editorOpen]);

  const editingSaved = editing?.id ? list?.find((e) => e.id === editing.id) || null : null;
  const startEdit = (ex) => {
    setEditing({ id: ex.id });
    load(); // the reviews given so far decide what the editor locks
  };

  const onEditorSaved = (ex, created) => {
    setList((l) => (created ? [...(l || []), ex] : (l || []).map((e) => (e.id === ex.id ? ex : e))));
    setEditing(null);
    notify(
      'success',
      created ? 'Đã tạo phiên triển lãm' : 'Đã lưu phiên triển lãm',
      created && !ex.enabled
        ? `Phiên “${ex.name}” đang đóng. Bật “Mở phiên” khi muốn mọi người vào xem và chấm.`
        : `Đã lưu phiên “${ex.name}”.`
    );
  };

  const header = (
    <>
      <Button variant="outline" size="sm" onClick={load} disabled={reloading} title="Tải lại danh sách và số lượt chấm">
        {reloading ? <Loader2 className="animate-spin" /> : <RefreshCw />} Làm mới
      </Button>
      {isOwner && !editing && (
        <Button size="sm" onClick={() => setEditing({ id: null })} disabled={!list}>
          <Plus /> Tạo phiên mới
        </Button>
      )}
    </>
  );

  return (
    <Panel
      id={PANEL_ID}
      className="scroll-mt-20"
      title="Phiên triển lãm"
      description="Mỗi phiên là một trang riêng trưng bày một tài liệu của mọi nhóm, có thời gian chấm, bảng chấm và trọng số riêng. Điểm của phiên lưu riêng, không ảnh hưởng điểm buổi thuyết trình."
      icon={GalleryHorizontalEnd}
      actions={header}
    >
      {editing && list ? (
        editing.id && !editingSaved ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">Phiên này không còn nữa: có thể đã bị xóa ở một trang khác.</p>
            <Button variant="outline" onClick={() => setEditing(null)}>Về danh sách phiên</Button>
          </div>
        ) : (
          <ExhibitionEditor
            key={editing.id || 'new'}
            topicId={topicId}
            topic={topic}
            projects={projects}
            saved={editingSaved}
            sessions={list}
            onCancel={() => setEditing(null)}
            onSaved={onEditorSaved}
            onReload={load}
          />
        )
      ) : !list ? (
        loadError ? (
          <div className="flex flex-wrap items-center gap-3 text-sm text-red-600">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" /> {loadError}
            <Button variant="outline" size="sm" onClick={load}>Thử lại</Button>
          </div>
        ) : (
          <LoadingState label="Đang tải phiên triển lãm…" className="py-8" />
        )
      ) : !list.length ? (
        <EmptyState
          icon={GalleryHorizontalEnd}
          title="Chưa có phiên triển lãm nào"
          description={
            isOwner
              ? 'Tạo một phiên để trưng bày poster, slide hay video của các nhóm và cho mọi người chấm điểm trong thời gian của phiên.'
              : 'Giảng viên tạo chủ đề chưa tạo phiên triển lãm nào.'
          }
          action={isOwner && <Button onClick={() => setEditing({ id: null })}><Plus /> Tạo phiên đầu tiên</Button>}
        />
      ) : (
        <ul className="space-y-3">
          {list.map((ex) => (
            <ExhibitionRow
              key={ex.id}
              ex={ex}
              topic={topic}
              isOwner={isOwner}
              now={now}
              handedIn={handedIn(ex)}
              total={total}
              link={origin && ex.token ? `${origin}/gallery/${ex.token}` : ''}
              busy={busy[ex.id]}
              copied={copiedId === ex.id}
              onEnabled={(enabled) => setEnabled(ex, enabled)}
              onCopy={(link) => copy(ex, link)}
              onResults={() => setResults(ex)}
              paperHref={`/teacher/topic/${topicId}/paper?session=${ex.id}`}
              onEdit={() => startEdit(ex)}
              onNewLink={() => setConfirm({ kind: 'link', ex })}
              onDelete={() => setConfirm({ kind: 'delete', ex })}
            />
          ))}
        </ul>
      )}

      {loadError && list && <p className="mt-3 text-xs text-red-600">{loadError}</p>}

      <p className="mt-5 flex items-start gap-2 border-t border-slate-200/60 pt-4 text-xs text-slate-500">
        <Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Trang của phiên chỉ hiện tên dự án, số và tên nhóm, họ tên thành viên và tài liệu đã chọn; không hiện email, mã số sinh viên hay điểm.
          Ngoài thời gian chấm, trang chỉ để xem.
          {!isOwner && ' Chỉ giảng viên tạo chủ đề mới tạo, mở hay sửa phiên triển lãm.'}
        </span>
      </p>

      <ExhibitionResults topicId={topicId} exhibition={results} isOwner={isOwner} onClose={() => setResults(null)} />

      <Dialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent className="max-w-sm">
          {confirm?.kind === 'link' && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-slate-900">
                  <AlertTriangle className="h-5 w-5 text-amber-500" /> Tạo liên kết mới?
                </DialogTitle>
                <DialogDescription>
                  Liên kết hiện tại của phiên “{confirm.ex.name}” sẽ không mở được nữa. Ai đang giữ liên kết cũ cần nhận liên kết mới, và phiếu chấm giấy đã in cho phiên này không lưu được nữa (in lại phiếu mới). Điểm đã chấm vẫn giữ nguyên.
                </DialogDescription>
              </DialogHeader>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setConfirm(null)}>Hủy</Button>
                <Button onClick={() => makeNewLink(confirm.ex)}>Tạo liên kết mới</Button>
              </div>
            </>
          )}
          {confirm?.kind === 'delete' && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-slate-900">
                  <AlertTriangle className="h-5 w-5 text-red-500" /> Xóa phiên “{confirm.ex.name}”?
                </DialogTitle>
                <DialogDescription>
                  Trang của phiên sẽ không mở được nữa
                  {reviewCount(confirm.ex) > 0 ? ` và ${reviewCount(confirm.ex)} lượt chấm của phiên bị xóa theo` : ''}. Không hoàn tác được.
                  Điểm buổi thuyết trình và các phiên khác không bị ảnh hưởng.
                </DialogDescription>
              </DialogHeader>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setConfirm(null)}>Hủy</Button>
                <Button variant="destructive" onClick={() => remove(confirm.ex)}>
                  <Trash2 /> Xóa phiên
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

const reviewCount = (ex) => (ex.usage?.survey?.reviews || 0) + (ex.usage?.special?.reviews || 0);

function OpenBadge({ enabled }) {
  return enabled ? (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" /> Đang mở
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 ring-1 ring-inset ring-slate-200">
      <span className="h-1.5 w-1.5 rounded-full bg-slate-400" aria-hidden="true" /> Đang đóng
    </span>
  );
}

function ScoringChip({ ex, now }) {
  if (!scores(ex.grading)) {
    return <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-200">Chỉ xem, không chấm điểm</span>;
  }
  const state = windowState(ex, now);
  const [tone, text] = state === 'before'
    ? ['bg-amber-50 text-amber-800 ring-amber-200', 'Chưa tới giờ chấm']
    : state === 'after'
      ? ['bg-slate-100 text-slate-600 ring-slate-200', 'Đã hết giờ chấm']
      : ['bg-blue-50 text-blue-700 ring-blue-200', 'Đang trong giờ chấm'];
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset', tone)}>
      <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {text}
    </span>
  );
}

function scoringTime(ex) {
  if (ex.startAt && ex.endAt) return `Chấm từ ${when(ex.startAt)} đến ${when(ex.endAt)}`;
  if (ex.startAt) return `Chấm từ ${when(ex.startAt)}, không hạn kết thúc`;
  if (ex.endAt) return `Chấm đến ${when(ex.endAt)}`;
  return 'Không giới hạn thời gian chấm';
}

function ExhibitionRow({ ex, topic, isOwner, now, handedIn, total, link, busy, copied, onEnabled, onCopy, onResults, paperHref, onEdit, onNewLink, onDelete }) {
  const material = exhibitionMaterial(ex);
  const label = galleryMaterialInfo(topic, material).label;
  const missing = material.material === 'resource' && !(topic?.resourceRequirements || []).some((r) => r?.label === material.resourceLabel);
  const sizes = formSizes(ex.grading);
  const surveyReviews = ex.usage?.survey?.reviews || 0;
  const specialReviews = ex.usage?.special?.reviews || 0;
  const showLink = link && (isOwner || ex.enabled);
  const switchId = `exhibition-open-${ex.id}`;

  const forms = [
    sizes.survey ? `Chấm chung ${sizes.survey} mục${sizes.allowGuest ? ', khách được chấm' : ''}` : null,
    sizes.special ? `Đánh giá riêng ${sizes.special} mục, ${sizes.evaluators} người chấm` : null,
  ].filter(Boolean);
  const given = [
    surveyReviews ? `${surveyReviews} lượt chấm chung` : null,
    specialReviews ? `${specialReviews} lượt đánh giá riêng` : null,
  ].filter(Boolean);

  return (
    <li className="rounded-xl border border-slate-200/70 bg-white/70 p-4 shadow-sm">
      {/* The name and the switch share a line; the details below take the whole width, which a phone needs. */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <h3 className="min-w-0 break-words font-semibold text-slate-900">{ex.name}</h3>
          <OpenBadge enabled={ex.enabled} />
          <ScoringChip ex={ex} now={now} />
        </div>
        {isOwner && (
          <div className="flex shrink-0 items-center gap-2">
            {busy === 'enabled' && <Loader2 className="h-4 w-4 animate-spin text-blue-600" aria-hidden="true" />}
            <label className={cn('inline-flex items-center gap-2 text-sm font-medium text-slate-700', busy ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}>
              Mở phiên<span className="sr-only"> “{ex.name}”</span>
              <span className="relative inline-flex items-center">
                <input
                  id={switchId}
                  type="checkbox"
                  className="peer sr-only"
                  checked={ex.enabled}
                  disabled={!!busy}
                  onChange={(e) => onEnabled(e.target.checked)}
                />
                <span className={switchTrack} aria-hidden="true" />
              </span>
            </label>
          </div>
        )}
      </div>
      <p className="mt-1 text-sm text-slate-600">
        Trưng bày <span className="font-medium text-slate-800">{label}</span> · {handedIn}/{total} nhóm đã nộp
      </p>
      {missing && <p className="mt-0.5 text-xs text-amber-700">Mục “{material.resourceLabel}” đã bị đổi tên hoặc xóa khỏi “Mục sinh viên cần nộp”. Sửa phiên để chọn mục khác.</p>}
      {scores(ex.grading) && (
        <p className="mt-0.5 text-xs text-slate-500">
          {scoringTime(ex)} · {forms.join(' · ')}
        </p>
      )}
      <p className="mt-0.5 text-xs text-slate-500">{given.length ? `Đã có ${given.join(' · ')}` : 'Chưa có lượt chấm nào'}</p>

      {showLink ? (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Input
            id={`exhibition-link-${ex.id}`}
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
            aria-label={`Liên kết phiên ${ex.name}`}
            className={cn('min-w-0 flex-1 text-sm', !ex.enabled && 'text-slate-400')}
          />
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" size="sm" className="h-9" onClick={() => onCopy(link)}>
              {copied ? <Check /> : <Copy />}
              {copied ? 'Đã sao chép' : 'Sao chép'}
              <span className="sr-only"> liên kết phiên “{ex.name}”</span>
            </Button>
            {ex.enabled ? (
              <Button asChild variant="outline" size="sm" className="h-9">
                <a href={link} target="_blank" rel="noopener noreferrer">
                  <ExternalLink /> Mở trang<span className="sr-only"> phiên “{ex.name}” (mở tab mới)</span>
                </a>
              </Button>
            ) : (
              <Button variant="outline" size="sm" className="h-9" disabled title="Phiên đang đóng">
                <ExternalLink /> Mở trang<span className="sr-only"> phiên “{ex.name}” (phiên đang đóng)</span>
              </Button>
            )}
          </div>
        </div>
      ) : null}
      {isOwner && !ex.enabled && <p className="mt-1.5 text-xs text-amber-700">Phiên đang đóng nên liên kết chưa mở được.</p>}

      <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200/60 pt-3">
        <Button variant="outline" size="sm" onClick={onResults}>
          <BarChart3 /> Kết quả<span className="sr-only"> phiên “{ex.name}”</span>
        </Button>
        {!ex.legacyGallery && (sizes.survey > 0 || sizes.special > 0) && (
          <Button variant="outline" size="sm" asChild>
            <Link href={paperHref}>
              <Printer /> In phiếu chấm<span className="sr-only"> phiên “{ex.name}”</span>
            </Link>
          </Button>
        )}
        {isOwner && (
          <>
            <Button variant="outline" size="sm" onClick={onEdit} disabled={!!busy}>
              <Pencil /> Sửa phiên<span className="sr-only"> “{ex.name}”</span>
            </Button>
            <Button variant="outline" size="sm" onClick={onNewLink} disabled={!!busy}>
              {busy === 'link' ? <Loader2 className="animate-spin" /> : <RefreshCw />} Tạo liên kết mới<span className="sr-only"> cho phiên “{ex.name}”</span>
            </Button>
            <Button variant="outline" size="sm" onClick={onDelete} disabled={!!busy} className="text-red-600 hover:bg-red-50 hover:text-red-700">
              {busy === 'delete' ? <Loader2 className="animate-spin" /> : <Trash2 />} Xóa<span className="sr-only"> phiên “{ex.name}”</span>
            </Button>
          </>
        )}
      </div>
    </li>
  );
}
