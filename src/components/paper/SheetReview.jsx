'use client';

import { Check, ImageIcon, Loader2, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EnterFor } from '@/components/paper/EnterFor';
import { cn } from '@/lib/utils';
import { formatTotal, groupLine, totalOutOf10 } from '@/lib/paper/forms';
import { itemLabel } from '@/lib/paper/sheet';

// One paper sheet as it was read, for the grader to check and correct before anything is saved.
// Every item shows what was read and how sure the reading is; the grader can pick another value,
// clear one, or type a number or a comment. Nothing is sent until "Xác nhận và lưu điểm".

const STATUS = {
  ok: { text: 'Đọc rõ', tone: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  weak: { text: 'Tô mờ, xem lại', tone: 'bg-amber-50 text-amber-800 ring-amber-200' },
  multi: { text: 'Tô nhiều ô, chọn một', tone: 'bg-red-50 text-red-700 ring-red-200' },
  blank: { text: 'Chưa tô', tone: 'bg-slate-100 text-slate-600 ring-slate-200' },
  required: { text: 'Chưa tô, cần chấm', tone: 'bg-red-50 text-red-700 ring-red-200' },
  range: { text: 'Số ngoài khoảng, nhập lại', tone: 'bg-red-50 text-red-700 ring-red-200' },
  edited: { text: 'Đã sửa', tone: 'bg-blue-50 text-blue-700 ring-blue-200' },
  page: { text: 'Chưa chụp trang này', tone: 'bg-slate-100 text-slate-600 ring-slate-200' },
};

const same = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9;

function Pill({ status }) {
  const s = STATUS[status];
  if (!s) return null;
  return <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', s.tone)}>{s.text}</span>;
}

function Chip({ selected, flagged, onClick, children, wide = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'min-h-9 rounded-lg border px-2.5 text-sm font-medium tabular-nums transition-colors',
        wide ? 'w-full py-2 text-left' : 'min-w-11',
        selected
          ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
          : flagged
            ? 'border-dashed border-red-400 bg-red-50 text-red-800'
            : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300'
      )}
    >
      {children}
    </button>
  );
}

/**
 * `sheet`: { key, payload, ctx, layout, enter, pages, read, answers, touched, saving, saved, error,
 * dirty } (src/app/paper/page.jsx); `enter` only on a sheet printed for another grader, which the
 * topic's teacher enters for them (`onChoose`, `onCheck`: src/components/paper/EnterFor.jsx).
 * `problems`: what stops saving, from the page.
 */
export function SheetReview({ sheet, email, itemPage, problems, required, onSet, onSave, onRemove, onChoose, onCheck }) {
  const { ctx, layout, payload } = sheet;
  const total = totalOutOf10(ctx.entry, sheet.answers);
  const pagesRead = Object.keys(sheet.pages).map(Number).sort((a, b) => a - b);
  const weak = Object.entries(sheet.read).filter(([key, r]) => r.status === 'weak' && !sheet.touched[key]).length;
  const savedNow = sheet.saved && !sheet.dirty;

  let scoredNo = 0;
  const statusOf = (index, key) => {
    if (!sheet.pages[itemPage.get(index) + 1]) return 'page';
    const empty = () => (required.has(key) ? 'required' : 'blank');
    if (sheet.touched[key]) return typeof sheet.answers[key] === 'number' ? 'edited' : empty();
    const r = sheet.read[key];
    return !r || r.status === 'blank' ? empty() : r.status;
  };

  // overflow-clip, not hidden: hidden would make the card a scroll box and stop the footer from sticking.
  return (
    <section className="ui-panel overflow-clip">
      <div className="border-b border-slate-200/70 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900">{groupLine(ctx.project)}</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              <span className="font-medium text-slate-800">{ctx.entry.title}</span> · {ctx.sessionName}
            </p>
            <p className="mt-0.5 truncate text-xs text-slate-500">{ctx.topicTitle}</p>
          </div>
          <Button variant="ghost" size="sm" onClick={onRemove} className="text-slate-500">
            <Trash2 /> Bỏ phiếu này
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
          {Array.from({ length: payload.pages }, (_, i) => i + 1).map((p) => (
            <span
              key={p}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ring-1 ring-inset',
                sheet.pages[p] ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-amber-200'
              )}
            >
              {sheet.pages[p] && <Check className="h-3 w-3" aria-hidden="true" />}
              Trang {p}/{payload.pages}{sheet.pages[p] ? ' đã đọc' : ': chưa chụp'}
            </span>
          ))}
        </div>
        {sheet.enter ? (
          <EnterFor enter={sheet.enter} savedNow={Boolean(savedNow)} onChoose={onChoose} onCheck={onCheck} />
        ) : (
          <p className="mt-2 text-xs text-slate-500">
            {payload.grader ? 'Điểm lưu dưới tài khoản ' : 'Phiếu để trống tên: điểm lưu dưới tài khoản của bạn, '}
            <span className="font-medium text-slate-700">{email}</span>.
          </p>
        )}
        {sheet.notice && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-inset ring-amber-200">{sheet.notice}</p>}
      </div>

      {pagesRead.length > 0 && (
        <details className="border-b border-slate-200/70 px-4 py-3 sm:px-5">
          <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-blue-700">
            <ImageIcon className="h-4 w-4" aria-hidden="true" /> Xem ảnh phiếu đã đọc
          </summary>
          <p className="mt-2 text-xs text-slate-500">Vòng xanh: ô đọc rõ. Vòng cam: ô tô mờ. Vòng đỏ: các ô tô cùng một mục.</p>
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {pagesRead.map((p) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={p} src={sheet.pages[p].image} alt={`Trang ${p} của phiếu, đã làm phẳng`} className="w-full rounded-md ring-1 ring-slate-200" />
            ))}
          </div>
        </details>
      )}

      <div className="divide-y divide-slate-100">
        {layout.items.map((item, index) => {
          if (item.kind === 'section') {
            return <h3 key={index} className="bg-slate-50/80 px-4 pb-2 pt-4 text-xs font-bold uppercase tracking-wide text-slate-500 sm:px-5">{item.title}</h3>;
          }
          if (item.kind === 'title') {
            return <h3 key={index} className="px-4 pb-1 pt-4 text-sm font-semibold text-blue-900 sm:px-5">{item.title}</h3>;
          }
          scoredNo += 1;
          const key = item.key;
          const value = sheet.answers[key];
          const status = statusOf(index, key);
          const read = sheet.read[key];
          const flagged = !sheet.touched[key] && read?.status === 'multi' ? read.candidates : [];
          const head = (
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-semibold text-slate-900">
                {itemLabel(item.label, scoredNo)}
                {item.note && <span className="font-normal text-slate-500"> ({item.note})</span>}
              </p>
              {item.kind !== 'text' && <Pill status={status} />}
            </div>
          );
          const clear = (value !== undefined || read?.status === 'multi' || read?.status === 'range') && (
            <button type="button" className="mt-2 text-xs font-medium text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline" onClick={() => onSet(key, undefined)}>
              Để trống mục này
            </button>
          );

          if (item.kind === 'text') {
            return (
              <div key={index} className="px-4 py-3 sm:px-5">
                {head}
                <textarea
                  className="mt-2 min-h-[72px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100"
                  placeholder="Nhận xét viết tay không được đọc tự động. Gõ lại ở đây nếu muốn lưu."
                  value={typeof value === 'string' ? value : ''}
                  onChange={(e) => onSet(key, e.target.value)}
                />
              </div>
            );
          }

          if (item.kind === 'number') {
            // What is typed stays as typed; only a whole number within the scale becomes the answer.
            const draft = sheet.drafts?.[key];
            const shown = draft !== undefined ? draft : typeof value === 'number' ? String(value) : '';
            const invalid = draft !== undefined && draft.trim() !== '' && value === undefined;
            return (
              <div key={index} className="px-4 py-3 sm:px-5">
                {head}
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label={item.label}
                    className={cn(
                      'h-10 w-32 rounded-lg border bg-white px-3 text-base tabular-nums focus:outline-none focus:ring-2',
                      invalid ? 'border-red-300 focus:ring-red-100' : 'border-slate-200 focus:border-blue-400 focus:ring-blue-100'
                    )}
                    value={shown}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const v = raw.trim() === '' ? NaN : Number(raw.replace(',', '.'));
                      const ok = Number.isInteger(v) && v >= item.min && v <= item.max;
                      onSet(key, ok ? v : undefined, raw);
                    }}
                  />
                  {invalid ? (
                    <span className="text-xs text-red-700">Nhập số nguyên từ {item.min} đến {item.max}.</span>
                  ) : read?.status === 'range' && !sheet.touched[key] ? (
                    <span className="text-xs text-red-700">Đọc được {read.read}, ngoài khoảng {item.min}–{item.max}.</span>
                  ) : null}
                </div>
                {clear}
              </div>
            );
          }

          // A pick: one value among the bubbles, in level groups as on the paper.
          const pick = (opt) => onSet(key, same(value, opt.stored) ? undefined : opt.stored);
          return (
            <div key={index} className="px-4 py-3 sm:px-5">
              {head}
              {item.style === 'choices' ? (
                <div className="mt-2 grid grid-cols-1 gap-1.5">
                  {item.groups[0].options.map((opt, i) => (
                    <Chip key={i} wide selected={same(value, opt.stored)} flagged={flagged.some((c) => same(c, opt.stored))} onClick={() => pick(opt)}>
                      {opt.text}
                    </Chip>
                  ))}
                </div>
              ) : (
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
                  {item.groups.filter((g) => g.options.length).map((g, gi) => (
                    <div key={gi} className="min-w-0">
                      {g.label && <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{g.label}</p>}
                      <div className="flex flex-wrap gap-1.5">
                        {g.options.map((opt, i) => (
                          <Chip key={i} selected={same(value, opt.stored)} flagged={flagged.some((c) => same(c, opt.stored))} onClick={() => pick(opt)}>
                            {opt.text}
                          </Chip>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {clear}
            </div>
          );
        })}
      </div>

      <div className="sticky bottom-0 rounded-b-2xl border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 text-sm">
            {total !== null && (
              <p className="font-semibold text-slate-900">
                Tổng: <span className="tabular-nums">{formatTotal(total)}</span>
              </p>
            )}
            {problems.length ? (
              <p className="text-xs font-medium text-red-700">{problems[0]}</p>
            ) : savedNow ? (
              <p className="text-xs font-medium text-emerald-700">
                Đã lưu lúc {new Date(sheet.saved.at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                {sheet.saved.total !== null ? ` · ${formatTotal(sheet.saved.total)}` : ''}.
              </p>
            ) : weak ? (
              <p className="text-xs text-amber-800">{weak} mục tô mờ: xem lại trước khi lưu.</p>
            ) : (
              <p className="text-xs text-slate-500">Kiểm tra từng mục so với phiếu giấy rồi lưu.</p>
            )}
            {sheet.error && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{sheet.error}</p>}
          </div>
          <Button onClick={onSave} disabled={sheet.saving || problems.length > 0 || savedNow}>
            {sheet.saving ? <Loader2 className="animate-spin" /> : savedNow ? <Check /> : <Save />}
            {sheet.saving ? 'Đang lưu…' : savedNow ? 'Đã lưu' : sheet.saved ? 'Lưu lại thay đổi' : 'Xác nhận và lưu điểm'}
          </Button>
        </div>
      </div>
    </section>
  );
}
