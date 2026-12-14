'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Download, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LoadingState } from '@/components/app/LoadingState';
import { cn } from '@/lib/utils';

const fmt = (x) => (x == null ? '–' : (Math.round(x * 100 + 1e-7) / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 }));
const when = (d) => new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
const ROLE = { student: 'Sinh viên', teacher: 'Giảng viên', guest: 'Khách' };

/** The file name the server gives an export, from its Content-Disposition. */
function fileNameOf(disposition) {
  const star = /filename\*=UTF-8''([^;]+)/i.exec(disposition || '');
  if (star) {
    try {
      return decodeURIComponent(star[1]);
    } catch { /* fall through to the plain name */ }
  }
  const plain = /filename="([^"]+)"/i.exec(disposition || '');
  return plain ? plain[1] : 'Ket-qua.xlsx';
}

/** "Bảng chấm chung tối đa 14 điểm, bảng đánh giá riêng tối đa 10 điểm." for the forms shown. */
function formMaxima(forms, showSurvey, showSpecial) {
  const one = (title, max) => (max > 0 ? `${title} tối đa ${fmt(max)} điểm` : `${title} không có mục tính điểm`);
  const text = [showSurvey && one('bảng chấm chung', forms.survey.max), showSpecial && one('bảng đánh giá riêng', forms.special.max)]
    .filter(Boolean)
    .join(', ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/** How the final score is worked out from the forms shown. */
function finalRule(showSurvey, showSpecial, sw, pw) {
  if (!showSpecial) return 'Điểm cuối = trung bình các lượt chấm chung.';
  if (!showSurvey) return 'Điểm cuối = trung bình các lượt đánh giá riêng.';
  return sw + pw > 0
    ? `Điểm cuối = (TB chấm chung × ${fmt(sw)} + TB đánh giá riêng × ${fmt(pw)}) ÷ ${fmt(sw + pw)} khi cả hai có điểm; chỉ một bên có điểm thì lấy bên đó.`
    : 'Điểm cuối = trung bình cộng của TB chấm chung và TB đánh giá riêng (hai trọng số đều là 0); chỉ một bên có điểm thì lấy bên đó.';
}

/**
 * One exhibition session's results (src/lib/exhibitions.js), over the topic page: per group the
 * average of each form out of 10, how many reviews it has, the final score, and who scored it;
 * and the same as an Excel file. Only the forms the session uses have a column; a session without
 * any is only for looking, and says so. `exhibition` is the session from the list, null when closed.
 */
export function ExhibitionResults({ topicId, exhibition, isOwner = false, onClose }) {
  // Kept while the dialog closes, so its title does not vanish mid-animation.
  const last = useRef(null);
  if (exhibition) last.current = exhibition;
  const shown = exhibition || last.current;
  const id = exhibition?.id || null;

  const [state, setState] = useState({ status: 'loading' });
  const [reload, setReload] = useState(0);
  const [expanded, setExpanded] = useState(() => new Set());
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');

  useEffect(() => {
    setExpanded(new Set());
    setDownloadError('');
  }, [id]);

  useEffect(() => {
    if (!id) return undefined;
    let live = true;
    setState((s) => (s.id === id && s.data ? { ...s, refreshing: true } : { status: 'loading', id }));
    (async () => {
      try {
        const res = await fetch(`/api/teacher/topics/${topicId}/exhibitions/${id}/results`, { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !Array.isArray(data.rows)) throw new Error(data.error || 'Không tải được kết quả. Vui lòng thử lại.');
        if (live) setState({ status: 'ready', id, data });
      } catch (err) {
        if (live) setState({ status: 'error', id, error: err.message || 'Không tải được kết quả. Vui lòng thử lại.' });
      }
    })();
    return () => {
      live = false;
    };
  }, [topicId, id, reload]);

  const toggle = (rowId) => setExpanded((s) => {
    const next = new Set(s);
    if (next.has(rowId)) next.delete(rowId);
    else next.add(rowId);
    return next;
  });

  const download = async () => {
    if (!id) return;
    setDownloading(true);
    setDownloadError('');
    try {
      const res = await fetch(`/api/teacher/topics/${topicId}/exhibitions/${id}/export`, { cache: 'no-store' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Không tải được tệp Excel. Vui lòng thử lại.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileNameOf(res.headers.get('Content-Disposition'));
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setDownloadError(err.message || 'Không tải được tệp Excel. Vui lòng thử lại.');
    } finally {
      setDownloading(false);
    }
  };

  const data = state.status === 'ready' ? state.data : null;
  const forms = data?.forms;
  const rows = data?.rows || [];
  const showSurvey = !!forms?.survey.inUse;
  const showSpecial = !!forms?.special.inUse;
  const viewOnly = !!forms && !showSurvey && !showSpecial;
  const columns = 4 + (showSurvey ? 1 : 0) + (showSpecial ? 1 : 0);
  const withScore = rows.filter((r) => r.final != null).length;
  const reviews = rows.reduce((sum, r) => sum + r.reviews, 0);
  const sw = forms?.survey.weight ?? 1;
  const pw = forms?.special.weight ?? 1;

  return (
    <Dialog open={!!exhibition} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogHeader className="pr-6">
          <DialogTitle className="break-words text-slate-900">Kết quả: {shown?.name}</DialogTitle>
          <DialogDescription>
            Điểm của phiên này, lưu riêng với điểm buổi thuyết trình. Mỗi lượt chấm quy về thang 10.
          </DialogDescription>
        </DialogHeader>

        {!viewOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-600">
              {data ? `${withScore}/${rows.length} nhóm có điểm · ${reviews} lượt chấm` : ' '}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setReload((n) => n + 1)} disabled={state.status === 'loading' || state.refreshing}>
                {state.refreshing ? <Loader2 className="animate-spin" /> : <RefreshCw />} Làm mới
              </Button>
              <Button type="button" size="sm" onClick={download} disabled={downloading || !data}>
                {downloading ? <Loader2 className="animate-spin" /> : <Download />} Tải Excel
              </Button>
            </div>
          </div>
        )}
        {downloadError && (
          <p className="flex items-center gap-1.5 text-sm text-red-600" role="alert">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" /> {downloadError}
          </p>
        )}

        {state.status === 'loading' ? (
          <LoadingState label="Đang tải kết quả…" className="py-10" />
        ) : state.status === 'error' ? (
          <div className="flex flex-wrap items-center gap-3 text-sm text-red-600">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" /> {state.error}
            <Button type="button" variant="outline" size="sm" onClick={() => setReload((n) => n + 1)}>Thử lại</Button>
          </div>
        ) : viewOnly ? (
          <p className="ui-subtle px-3 py-2.5 text-sm text-slate-600">
            Phiên này chỉ để xem, không có bảng chấm nên không có điểm.
            {isOwner && ' Muốn chấm điểm, bấm “Sửa phiên” rồi thêm bảng chấm.'}
          </p>
        ) : !rows.length ? (
          <p className="ui-subtle px-3 py-2.5 text-sm text-slate-500">Chủ đề chưa có dự án nào.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-sm sm:min-w-[560px]">
              <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th scope="col" className="w-10 px-2 py-2"><span className="sr-only">Người chấm</span></th>
                  <th scope="col" className="hidden px-2 py-2 sm:table-cell">Nhóm</th>
                  <th scope="col" className="px-2 py-2">Dự án</th>
                  {showSurvey && <th scope="col" className="px-2 py-2 text-right">Chấm chung</th>}
                  {showSpecial && <th scope="col" className="px-2 py-2 text-right">Đánh giá riêng</th>}
                  <th scope="col" className="px-3 py-2 text-right">Điểm cuối</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const open = expanded.has(row.id);
                  const title = row.projectName || 'Dự án chưa đặt tên';
                  return (
                    <Fragment key={row.id}>
                      <tr className={cn('border-t border-slate-100 align-top', open && 'bg-blue-50/40')}>
                        <td className="px-2 py-2">
                          {row.graders.length > 0 && (
                            <button
                              type="button"
                              onClick={() => toggle(row.id)}
                              aria-expanded={open}
                              className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                              title={open ? 'Ẩn người chấm' : 'Xem người chấm'}
                            >
                              {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                              <span className="sr-only">{open ? 'Ẩn' : 'Xem'} người chấm của {title}</span>
                            </button>
                          )}
                        </td>
                        <td className="hidden whitespace-nowrap px-2 py-2 tabular-nums text-slate-600 sm:table-cell">{row.groupNumber ?? '–'}</td>
                        <td className="px-2 py-2">
                          <div className="font-medium text-slate-900">{title}</div>
                          {/* On a phone the group number moves here, so the score columns fit. */}
                          {(row.groupName || row.groupNumber != null) && (
                            <div className="text-xs text-slate-500">
                              {row.groupNumber != null && <span className="sm:hidden">Nhóm {row.groupNumber}{row.groupName ? ' · ' : ''}</span>}
                              {row.groupName}
                            </div>
                          )}
                        </td>
                        {showSurvey && (
                          <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                            <div className="text-slate-900">{fmt(row.survey.avg)}</div>
                            <div className="text-xs text-slate-500">{row.survey.count} lượt</div>
                          </td>
                        )}
                        {showSpecial && (
                          <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                            <div className="text-slate-900">{fmt(row.special.avg)}</div>
                            <div className="text-xs text-slate-500">{row.special.count} lượt</div>
                          </td>
                        )}
                        <td className="whitespace-nowrap px-3 py-2 text-right text-base font-semibold tabular-nums text-slate-900">{fmt(row.final)}</td>
                      </tr>
                      {open && (
                        <tr className="bg-blue-50/40">
                          <td colSpan={columns} className="px-2 pb-3 pt-0">
                            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white" aria-label={`Người chấm ${title}`}>
                              {row.graders.map((g, i) => (
                                <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-3 py-2 text-xs">
                                  <span className="min-w-0 break-words">
                                    <span className="font-medium text-slate-800">{g.name}</span>
                                    {g.email && <span className="text-slate-500"> · {g.email}</span>}
                                    <span className="block text-slate-500">
                                      {ROLE[g.userType] || 'Sinh viên'} · {g.form === 'special' ? 'Đánh giá riêng' : 'Chấm chung'}
                                      {g.updatedAt ? ` · ${when(g.updatedAt)}` : ''}
                                      {g.enteredBy ? ` · ${g.enteredBy} nhập thay từ phiếu giấy` : ''}
                                    </span>
                                  </span>
                                  <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-800">{fmt(g.score10)}/10</span>
                                </li>
                              ))}
                            </ul>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {forms && !viewOnly && (
          <div className="space-y-1 text-xs text-slate-500">
            <p>Mỗi lượt chấm = tổng điểm ÷ điểm tối đa của bảng × 10. {formMaxima(forms, showSurvey, showSpecial)}</p>
            <p>{finalRule(showSurvey, showSpecial, sw, pw)}</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
