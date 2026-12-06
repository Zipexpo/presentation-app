'use client';

import { useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Clock, Loader2, LogIn, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import RubricMatrix from '@/components/live/RubricMatrix';
import { formatScore, scoreKeys, surveyMaxScore } from '@/lib/rubricScoring';
import { GUEST_NAME_MAX, TEXT_ANSWER_MAX, answerRules } from '@/lib/exhibitions';
import { cn } from '@/lib/utils';

// The rubric's words on this page.
const RUBRIC_WORDS = {
  notScored: 'Chưa chấm',
  rubric: 'Bảng tiêu chí',
  scored: (n, total) => `Đã chấm ${n}/${total}`,
  criteria: 'Tiêu chí',
  points: 'điểm',
  fineTune: 'Chấm lẻ',
  fineTuneWithin: (level) => `Chấm lẻ trong mức ${level}`,
  scoreFor: (criterion) => `Điểm cho ${criterion}`,
  levelFor: (criterion) => `Mức cho ${criterion}`,
  tapLevel: 'Chọn một mức để xem mô tả.',
  compare: 'So sánh các mức',
  hideCompare: 'Ẩn các mức',
  nextCriterion: 'Tiêu chí tiếp theo',
};

/** Runs of old-style rubric questions are one rubric, as on the live page. */
function groupQuestions(questions) {
  const out = [];
  let run = null;
  for (const q of questions || []) {
    if (q?.type === 'rubric') {
      if (!run) {
        run = { type: 'rubric-group', questions: [] };
        out.push(run);
      }
      run.questions.push(q);
    } else {
      run = null;
      if (q) out.push(q);
    }
  }
  return out;
}

/** A saved review's answers as the form keeps them: { [name]: score, or the text of a text answer }. */
export function answersFrom(review) {
  const out = {};
  for (const s of review?.scores || []) out[s.label] = typeof s.textValue === 'string' ? s.textValue : s.score;
  return out;
}

/** A review's total out of 10 under these questions, or null when the form has no points. */
export function outOf10(answers, questions) {
  const max = surveyMaxScore(questions);
  if (!(max > 0)) return null;
  const keys = new Set(scoreKeys(questions));
  const sum = Object.entries(answers || {}).reduce((total, [key, v]) => total + (keys.has(key) && typeof v === 'number' ? v : 0), 0);
  return (sum / max) * 10;
}

const when = (d) => new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });

function Notice({ icon: Icon, title, children }) {
  return (
    <div className="m-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
      <p className="flex items-center gap-2 font-semibold text-slate-900">
        <Icon className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
        {title}
      </p>
      <div className="mt-1.5 space-y-2">{children}</div>
    </div>
  );
}

/**
 * Scoring one group of an exhibition session, beside its material. The form, the scoring time and
 * the grader's saved review come from the page (src/components/gallery/GalleryPage.jsx); the answers
 * being edited are kept there too, so moving to another group and back loses nothing.
 * Every answer that carries points is required, as the server checks.
 */
export function ScorePanel({
  group,
  form,
  reason,
  questions,
  state,
  startAt,
  saved,
  answers,
  dirty,
  onAnswers,
  onSave,
  guest,
  graderName,
  signInHref,
  onNext,
}) {
  const formId = useId();
  const rules = useMemo(() => answerRules(questions), [questions]);
  const grouped = useMemo(() => groupQuestions(questions), [questions]);
  const required = useMemo(() => [...rules].filter(([, r]) => r.required).map(([key]) => key), [rules]);
  const [showMissing, setShowMissing] = useState(false);
  const [reveal, setReveal] = useState(null); // { key, n }: the rubric criterion to bring into view
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [justSaved, setJustSaved] = useState(false);
  const [nameMissing, setNameMissing] = useState(false);
  const cards = useRef({});
  const nameRef = useRef(null);

  const rubricKeys = useMemo(
    () => new Set(grouped.filter((item) => item.type === 'matrix' || item.type === 'rubric-group')
      .flatMap((item) => (item.type === 'matrix' ? (item.rows || []).map((r) => r?.text ?? '') : item.questions.map((q) => q.question ?? '')))),
    [grouped]
  );
  const answered = (key) => typeof answers?.[key] === 'number';
  const left = required.filter((key) => !answered(key)).length;
  const total = outOf10(answers, questions);
  const savedTotal = saved ? outOf10(answersFrom(saved), questions) : null;
  const title = form === 'special' ? 'Đánh giá riêng' : 'Chấm điểm';

  const set = (key, value) => {
    setJustSaved(false);
    setError('');
    onAnswers({ ...(answers || {}), [key]: value });
  };

  const bringIntoView = (key) => {
    if (rubricKeys.has(key)) setReveal((prev) => ({ key, n: (prev?.n || 0) + 1 }));
    else cards.current[key]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const submit = async (e) => {
    e.preventDefault();
    const first = required.find((key) => !answered(key));
    if (first !== undefined) {
      setShowMissing(true);
      setError(`Còn ${left} mục chưa chấm.`);
      bringIntoView(first);
      return;
    }
    if (guest && !guest.name.trim()) {
      setNameMissing(true);
      setError('Nhập tên của bạn để lưu điểm.');
      nameRef.current?.focus();
      return;
    }
    setSaving(true);
    setError('');
    const list = Object.entries(answers || {})
      .filter(([key, v]) => rules.has(key) && (rules.get(key).text ? typeof v === 'string' && v.trim() : typeof v === 'number'))
      .map(([key, v]) => (rules.get(key).text ? { label: key, score: 0, textValue: v } : { label: key, score: v }));
    const result = await onSave(list, guest?.name.trim());
    setSaving(false);
    if (result.ok) {
      setShowMissing(false);
      setJustSaved(true);
    } else {
      setError(result.error);
      if (result.missing?.length) {
        setShowMissing(true);
        bringIntoView(result.missing[0]);
      }
    }
  };

  const pill = saved && !dirty ? (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
      <Check className="h-3 w-3" aria-hidden="true" /> Đã lưu{savedTotal !== null ? ` · ${formatScore(savedTotal)}/10` : ''}
    </span>
  ) : dirty ? (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" /> Chưa lưu
    </span>
  ) : form ? (
    <span className="inline-flex shrink-0 items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 ring-1 ring-inset ring-slate-200">Chưa chấm</span>
  ) : null;

  const header = (
    <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        {pill}
      </div>
      <p className="mt-0.5 truncate text-xs text-slate-500">{group.projectName || 'Dự án chưa đặt tên'}{group.groupNumber != null ? ` · Nhóm ${group.groupNumber}` : ''}</p>
    </div>
  );

  if (reason === 'signin') {
    return (
      <div className="flex h-full min-h-0 flex-col">
        {header}
        <Notice icon={LogIn} title="Đăng nhập để chấm điểm">
          <p>Phiên này chỉ nhận điểm của người đã đăng nhập.</p>
          <Button asChild size="sm" className="w-full">
            <Link href={signInHref}>Đăng nhập</Link>
          </Button>
        </Notice>
      </div>
    );
  }
  if (reason === 'empty' || !form) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        {header}
        <Notice icon={Clock} title="Chưa có bảng chấm">
          <p>{form === 'special' ? 'Bảng đánh giá riêng của phiên này chưa có câu hỏi.' : 'Bảng chấm của phiên này chưa có câu hỏi.'} Hãy báo giảng viên.</p>
        </Notice>
      </div>
    );
  }
  if (state !== 'open') {
    return (
      <div className="flex h-full min-h-0 flex-col">
        {header}
        <Notice icon={Clock} title={state === 'before' ? 'Chưa tới giờ chấm' : 'Đã hết giờ chấm'}>
          <p>{state === 'before' ? `Phiên mở chấm lúc ${when(startAt)}. Bạn vẫn xem được tài liệu.` : 'Phiên đã đóng chấm điểm. Bạn vẫn xem được tài liệu.'}</p>
          {saved && savedTotal !== null && <p>Điểm bạn đã gửi cho nhóm này: <strong className="text-slate-900">{formatScore(savedTotal)}/10</strong>.</p>}
        </Notice>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {header}
      <form id={formId} onSubmit={submit} noValidate className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-slate-50 p-3">
        {grouped.map((item, i) => {
          if (item.type === 'matrix' || item.type === 'rubric-group') {
            return (
              <RubricMatrix
                key={`${group.id}-${i}`}
                item={item}
                scores={answers || {}}
                onScore={set}
                showMissing={showMissing}
                reveal={reveal}
                text={RUBRIC_WORDS}
              />
            );
          }
          const q = item;
          if (q.type === 'section') {
            return <h3 key={i} className="px-1 pt-2 text-xs font-bold uppercase tracking-wide text-slate-500">{q.title || q.question}</h3>;
          }
          const key = q.question ?? '';
          const rule = rules.get(key);
          const missing = showMissing && rule?.required && !answered(key);
          return (
            <div
              key={i}
              ref={(el) => { cards.current[key] = el; }}
              className={cn('scroll-mt-4 rounded-xl border bg-white p-3.5 shadow-sm', missing ? 'border-red-300 ring-2 ring-red-100' : 'border-slate-200')}
            >
              <div className="mb-2.5 flex items-start justify-between gap-2">
                <p className="text-sm font-semibold leading-snug text-slate-800">{q.question}</p>
                {rule?.required && !answered(key) && (
                  <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', missing ? 'bg-red-50 text-red-700 ring-red-200' : 'bg-amber-50 text-amber-800 ring-amber-200')}>
                    Chưa chấm
                  </span>
                )}
              </div>
              <Answer q={q} value={answers?.[key]} onChange={(v) => set(key, v)} />
            </div>
          );
        })}
      </form>

      <div className="shrink-0 space-y-2 border-t border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <span className={cn('text-xs', showMissing && left > 0 ? 'font-semibold text-red-600' : 'text-slate-500')}>
            {required.length ? `Đã chấm ${required.length - left}/${required.length} mục` : 'Không có mục tính điểm'}
          </span>
          {total !== null && <span className="font-mono text-base font-bold text-slate-900">{formatScore(total)} / 10</span>}
        </div>
        {guest ? (
          <div>
            <label htmlFor={`${formId}-name`} className={cn('mb-1 block text-xs font-medium', nameMissing && !guest.name.trim() ? 'text-red-600' : 'text-slate-600')}>
              Tên của bạn (bắt buộc)
            </label>
            <Input
              id={`${formId}-name`}
              ref={nameRef}
              value={guest.name}
              maxLength={GUEST_NAME_MAX}
              onChange={(e) => {
                guest.setName(e.target.value);
                setError('');
              }}
              placeholder="Nhập tên để gửi điểm"
              aria-invalid={(nameMissing && !guest.name.trim()) || undefined}
              className="h-9"
            />
          </div>
        ) : (
          <p className="text-xs text-slate-500">Gửi với tên <span className="font-semibold text-slate-700">{graderName}</span></p>
        )}
        {error && <p role="alert" className="text-xs font-medium text-red-600">{error}</p>}
        {justSaved && !dirty && !error && (
          <p role="status" className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
            <Check className="h-3.5 w-3.5" aria-hidden="true" /> Đã lưu điểm cho nhóm này.
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" form={formId} disabled={saving} className="flex-1">
            {saving ? <Loader2 className="animate-spin" /> : null}
            {saving ? 'Đang lưu…' : saved ? 'Cập nhật điểm' : 'Lưu điểm'}
          </Button>
          {justSaved && !dirty && onNext && (
            <Button type="button" variant="outline" onClick={onNext} className="shrink-0">
              Nhóm chưa chấm <ArrowRight />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** One question's answer, as on the live page: choice, stars, scale or text. */
function Answer({ q, value, onChange }) {
  const type = q.type || 'choice';
  if (type === 'choice' || type === 'rubric') {
    return (
      <div className="space-y-1.5" role="group" aria-label={q.question}>
        {(q.options || []).map((opt, i) => {
          const v = typeof opt.score === 'number' ? opt.score : typeof opt.baseScore === 'number' ? opt.baseScore : 0;
          const on = value === v;
          return (
            <button
              key={i}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(v)}
              className={cn(
                'flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors',
                on ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50'
              )}
            >
              <span className="font-medium">{opt.label || opt.columnLabel || `Lựa chọn ${i + 1}`}</span>
              {on && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    );
  }
  if (type === 'rating') {
    return (
      <div className="flex gap-1.5" role="group" aria-label={q.question}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={value === n}
            aria-label={`${n} sao`}
            onClick={() => onChange(n)}
            className="rounded-md p-0.5 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Star className={cn('h-8 w-8', typeof value === 'number' && value >= n ? 'fill-yellow-400 text-yellow-400' : 'text-slate-300')} strokeWidth={typeof value === 'number' && value >= n ? 0 : 2} />
          </button>
        ))}
      </div>
    );
  }
  if (type === 'scale') {
    const min = Number.isFinite(q.scaleConfig?.min) ? q.scaleConfig.min : 1;
    const max = Number.isFinite(q.scaleConfig?.max) ? q.scaleConfig.max : 5;
    const steps = max >= min ? Math.floor(max - min) + 1 : 0;
    return (
      <div>
        {steps > 0 && steps <= 11 ? (
          <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${Math.min(steps, 6)}, minmax(0, 1fr))` }} role="group" aria-label={q.question}>
            {Array.from({ length: steps }, (_, i) => min + i).map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={value === n}
                onClick={() => onChange(n)}
                className={cn('h-9 rounded-lg border text-sm font-bold transition-colors', value === n ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300')}
              >
                {n}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={min}
              max={max}
              step="1"
              value={typeof value === 'number' ? value : min}
              onChange={(e) => onChange(Number(e.target.value))}
              aria-label={q.question}
              className="flex-1 accent-blue-600"
            />
            <span className="w-14 text-right font-mono text-sm font-bold text-slate-900">{typeof value === 'number' ? value : '–'}</span>
          </div>
        )}
        {(q.scaleConfig?.minLabel || q.scaleConfig?.maxLabel) && (
          <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
            <span>{q.scaleConfig?.minLabel}</span>
            <span>{q.scaleConfig?.maxLabel}</span>
          </div>
        )}
      </div>
    );
  }
  if (type === 'text') {
    return (
      <textarea
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => onChange(e.target.value)}
        maxLength={TEXT_ANSWER_MAX}
        rows={3}
        aria-label={q.question}
        placeholder="Nhập câu trả lời…"
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-inner focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
      />
    );
  }
  return null;
}
