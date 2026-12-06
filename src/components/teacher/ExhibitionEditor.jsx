'use client';

import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, Copy, Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import EvaluationEditor from '@/components/teacher/EvaluationEditor';
import { DEFAULT_GALLERY_MATERIAL, galleryItems, galleryOptions, materialKey } from '@/lib/gallery';
import {
  EXHIBITION_NAME_MAX,
  FORM_TITLES,
  checkExhibitionEdit,
  cleanEmails,
  copyGrading,
  exhibitionFormUsage,
  exhibitionMaterial,
  formProblems,
  gradingSettings,
  savedScoringForm,
  windowState,
} from '@/lib/exhibitions';
import { cn } from '@/lib/utils';

const selectClass =
  'h-9 w-full rounded-md border border-input bg-white/75 px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

const switchTrack =
  "block h-6 w-11 rounded-full bg-slate-200 transition-colors after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-slate-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-blue-600 peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400 peer-focus-visible:ring-offset-2";

// A datetime-local value ("2026-12-05T14:30"), in this browser's time, for a stored date; and back.
const toLocalInput = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '';
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};
const fromLocalInput = (text) => {
  if (!text) return null;
  const d = new Date(text); // a date and time without a zone is read as local time
  return Number.isFinite(d.getTime()) ? d : null;
};

// A weight as typed: empty counts as 1; null when it is not a number from 0 to 1000.
const readWeight = (text) => {
  const t = String(text ?? '').trim().replace(',', '.');
  if (!t) return 1;
  const w = Number(t);
  return Number.isFinite(w) && w >= 0 && w <= 1000 ? w : null;
};

// Entries of the evaluators' list that cannot be an email address.
const oddEmails = (text) => cleanEmails(text).filter((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));

/** The editable copy of a session's grading. A deep copy: the form editors change nested objects in place. */
function draftOf(grading) {
  const g = gradingSettings(JSON.parse(JSON.stringify(grading || {})));
  return {
    surveyQuestions: g.surveyQuestions,
    surveyWeight: String(g.surveyWeight),
    allowGuest: g.allowGuest,
    specialEnabled: g.specialEvaluationConfig.enabled,
    specialWeight: String(g.specialEvaluationConfig.weight),
    emails: g.specialEvaluationConfig.evaluatorEmails.join(', '),
    specialQuestions: g.specialEvaluationConfig.surveyQuestions,
  };
}

/**
 * Creating or changing one exhibition session (src/lib/exhibitions.js): its name, material and
 * scoring time, and its scoring like the live session's: "Chấm chung" for everyone signed in (and
 * guests where allowed), "Đánh giá riêng" for the evaluators listed, each with a weight. A whole
 * scoring setup can be copied from the live session or another session; one form at a time from
 * the presets. Once a form has reviews, its editor locks what would move them, as the topic's
 * settings do, and the server checks again.
 *
 * `saved` is the session as the list has it (null for a new one), `sessions` the topic's sessions.
 * `onSaved(exhibition, created)` gets the saved session; `onReload()` reads the list again, after
 * the server says reviews came in meanwhile.
 */
export function ExhibitionEditor({ topicId, topic, projects, saved, sessions, onCancel, onSaved, onReload }) {
  const savedMaterial = useMemo(() => exhibitionMaterial(saved || {}), [saved]);
  const options = useMemo(() => galleryOptions(topic, savedMaterial), [topic, savedMaterial]);
  const counts = useMemo(
    () => new Map(options.map((o) => [o.key, projects.filter((p) => galleryItems(p, o).length > 0).length])),
    [options, projects]
  );

  const [name, setName] = useState(() => saved?.name || `Phiên triển lãm ${(sessions?.length || 0) + 1}`);
  // A new session shows the teacher's own first item when there is one: a poster is the usual reason.
  const [choice, setChoice] = useState(() => (saved ? materialKey(savedMaterial) : options[0]?.key || DEFAULT_GALLERY_MATERIAL));
  const [startAt, setStartAt] = useState(() => toLocalInput(saved?.startAt));
  const [endAt, setEndAt] = useState(() => toLocalInput(saved?.endAt));
  const [draft, setDraft] = useState(() => draftOf(saved?.grading));
  const [tab, setTab] = useState('info');
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState([]);
  const [copyFrom, setCopyFrom] = useState('');
  const [confirmCopy, setConfirmCopy] = useState(null); // the source waiting for a yes
  const [copiedFrom, setCopiedFrom] = useState('');
  const errorsRef = useRef(null);
  const patch = (p) => setDraft((d) => ({ ...d, ...p }));

  const usage = useMemo(() => exhibitionFormUsage(saved?.usage), [saved]);
  const savedForms = useMemo(
    () => (saved ? { survey: savedScoringForm(saved.grading, 'survey'), special: savedScoringForm(saved.grading, 'special') } : null),
    [saved]
  );
  const reviews = usage.survey.reviews + usage.special.reviews;
  const specialLocked = usage.special.reviews > 0;

  const option = options.find((o) => o.key === choice) || null;
  const own = options.filter((o) => o.group === 'own');
  const builtIn = options.filter((o) => o.group === 'builtIn');
  const optionText = (o) => `${o.label}${o.missing ? ' (không còn trong mục cần nộp)' : ''} · ${counts.get(o.key) ?? 0}/${projects.length} nhóm đã nộp`;

  // Where to copy a whole scoring setup from: the live session, or another session of the topic.
  const sources = useMemo(() => {
    const out = [{ key: 'live', label: 'Buổi thuyết trình của chủ đề này', grading: () => copyGrading(topic?.presentationConfig, { live: true }) }];
    for (const s of sessions || []) {
      if (saved && s.id === saved.id) continue;
      out.push({ key: s.id, label: `Phiên “${s.name}”`, grading: () => copyGrading(s.grading) });
    }
    return out;
  }, [topic, sessions, saved]);

  const applyCopy = (source) => {
    setDraft(draftOf(source.grading()));
    setCopiedFrom(source.label);
    setConfirmCopy(null);
    setErrors([]);
  };
  const askCopy = () => {
    const source = sources.find((s) => s.key === copyFrom);
    if (!source) return;
    const hasWork = draft.surveyQuestions.length > 0 || draft.specialQuestions.length > 0 || draft.emails.trim() !== '';
    if (hasWork) setConfirmCopy(source);
    else applyCopy(source);
  };

  const start = fromLocalInput(startAt);
  const end = fromLocalInput(endAt);
  const timeHint = start && end && end <= start
    ? null
    : { before: 'Theo giờ đã đặt: chưa tới giờ chấm.', open: 'Theo giờ đã đặt: đang trong giờ chấm.', after: 'Theo giờ đã đặt: đã hết giờ chấm, trang phiên chỉ để xem.' }[
      windowState({ startAt: start, endAt: end }, Date.now())
    ];
  const evaluators = cleanEmails(draft.emails);
  const odd = oddEmails(draft.emails);

  const show = (messages) => {
    setErrors(messages);
    requestAnimationFrame(() => errorsRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };

  const save = async () => {
    if (saving) return;
    const problems = [];
    const cleanName = name.trim();
    if (!cleanName) problems.push('Hãy đặt tên cho phiên triển lãm.');
    else if (cleanName.length > EXHIBITION_NAME_MAX) problems.push(`Tên phiên dài quá ${EXHIBITION_NAME_MAX} ký tự.`);
    if (!option) problems.push('Hãy chọn tài liệu trưng bày.');
    if (startAt && !start) problems.push('Giờ bắt đầu chấm không hợp lệ.');
    if (endAt && !end) problems.push('Giờ kết thúc chấm không hợp lệ.');
    if (start && end && end <= start) problems.push('Giờ kết thúc chấm phải sau giờ bắt đầu.');
    const surveyWeight = readWeight(draft.surveyWeight);
    const specialWeight = readWeight(draft.specialWeight);
    if (surveyWeight === null || specialWeight === null) problems.push('Trọng số phải là một số từ 0 đến 1000.');

    const grading = {
      surveyQuestions: draft.surveyQuestions,
      surveyWeight: surveyWeight ?? 1,
      allowGuest: draft.allowGuest,
      specialEvaluationConfig: {
        enabled: draft.specialEnabled,
        weight: specialWeight ?? 1,
        evaluatorEmails: evaluators,
        surveyQuestions: draft.specialQuestions,
      },
    };
    problems.push(...formProblems(FORM_TITLES.survey, grading.surveyQuestions));
    if (grading.specialEvaluationConfig.enabled) problems.push(...formProblems(FORM_TITLES.special, grading.specialEvaluationConfig.surveyQuestions));
    // What the server's guard would refuse, said before sending.
    if (saved) problems.push(...checkExhibitionEdit(saved.grading, grading, saved.usage).refused);
    if (problems.length) {
      show(problems);
      return;
    }

    const body = { name: cleanName, startAt: start ? start.toISOString() : null, endAt: end ? end.toISOString() : null, grading };
    // The material only when it changes: an item since renamed in the topic would refuse the save.
    if (!saved || choice !== materialKey(savedMaterial)) {
      body.material = option.material;
      if (option.material === 'resource') body.resourceLabel = option.resourceLabel;
    }

    setSaving(true);
    setErrors([]);
    try {
      const res = await fetch(saved ? `/api/teacher/topics/${topicId}/exhibitions/${saved.id}` : `/api/teacher/topics/${topicId}/exhibitions`, {
        method: saved ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.exhibition) {
        onSaved(data.exhibition, !saved);
        return;
      }
      show(Array.isArray(data.refused) && data.refused.length ? data.refused : [data.error || 'Không lưu được. Vui lòng thử lại.']);
      // Reviews came in since the editor opened: read them, so the editors lock what they must.
      if (res.status === 409) onReload();
    } catch {
      show(['Không gửi được. Kiểm tra kết nối mạng rồi thử lại.']);
    } finally {
      setSaving(false);
    }
  };

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>Hủy</Button>
      <Button type="button" onClick={save} disabled={saving}>
        {saving ? <Loader2 className="animate-spin" /> : <Save />} {saved ? 'Lưu phiên' : 'Tạo phiên'}
      </Button>
    </>
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words font-semibold text-slate-900">{saved ? `Sửa phiên “${saved.name}”` : 'Phiên triển lãm mới'}</h3>
          {saved && reviews > 0 && (
            <p className="mt-0.5 text-xs text-slate-500">
              Đã có {usage.survey.reviews} lượt chấm chung và {usage.special.reviews} lượt đánh giá riêng.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>

      <div className="mb-5 rounded-xl border border-slate-200/70 bg-slate-50/70 p-3 sm:p-4">
        <Label htmlFor="ex-copy-from">Dùng lại cách chấm</Label>
        <p className="mt-0.5 text-xs text-slate-500">
          Sao chép cả hai bảng chấm, trọng số, quyền chấm của khách và danh sách người chấm riêng. Muốn dùng lại một bảng thì bấm “Dùng mẫu tiêu chí” trong thẻ của bảng đó.
        </p>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <select
            id="ex-copy-from"
            value={copyFrom}
            onChange={(e) => setCopyFrom(e.target.value)}
            disabled={reviews > 0}
            className={selectClass}
          >
            <option value="">Chọn nơi sao chép…</option>
            {sources.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
          <Button type="button" variant="outline" onClick={askCopy} disabled={!copyFrom || reviews > 0} className="shrink-0">
            <Copy /> Sao chép cách chấm
          </Button>
        </div>
        {reviews > 0 && (
          <p className="mt-1.5 text-xs text-amber-800">Phiên đã có lượt chấm nên không thay cả cách chấm được nữa. Vẫn sửa được từng bảng trong các thẻ bên dưới.</p>
        )}
        {copiedFrom && (
          <p className="mt-1.5 text-xs font-medium text-emerald-700" role="status">
            Đã sao chép cách chấm từ {copiedFrom}. Kiểm tra các thẻ rồi bấm “{saved ? 'Lưu phiên' : 'Tạo phiên'}”.
          </p>
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <TabsList className="mb-4 grid h-auto w-full grid-cols-3 bg-white/60 ring-1 ring-white/70">
          <TabsTrigger value="info" className="whitespace-normal">Thông tin</TabsTrigger>
          <TabsTrigger value="survey" className="whitespace-normal">Chấm chung</TabsTrigger>
          <TabsTrigger value="special" className="whitespace-normal">Đánh giá riêng</TabsTrigger>
        </TabsList>

        <TabsContent value="info" className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="ex-name">Tên phiên</Label>
            <Input
              id="ex-name"
              value={name}
              maxLength={EXHIBITION_NAME_MAX}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Triển lãm poster vòng 1"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ex-material">Tài liệu trưng bày</Label>
            <select id="ex-material" value={choice} onChange={(e) => setChoice(e.target.value)} className={selectClass}>
              {own.length > 0 && (
                <optgroup label="Mục tự thêm">
                  {own.map((o) => (
                    <option key={o.key} value={o.key}>{optionText(o)}</option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Mục có sẵn">
                {builtIn.map((o) => (
                  <option key={o.key} value={o.key}>{optionText(o)}</option>
                ))}
              </optgroup>
            </select>
            <p className="text-xs text-slate-500">
              {counts.get(choice) ?? 0}/{projects.length} nhóm đã nộp {option ? `“${option.label}”` : 'mục này'}. Nhóm chưa nộp hiện “Chưa nộp”.
            </p>
            {option?.missing && (
              <p className="text-xs text-amber-700">Mục này đã bị đổi tên hoặc xóa khỏi “Mục sinh viên cần nộp”. Hãy chọn mục khác.</p>
            )}
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium leading-none">Thời gian chấm điểm</legend>
            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ex-start" className="text-xs text-slate-600">Bắt đầu</Label>
                <Input id="ex-start" type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
                {startAt && (
                  <button type="button" onClick={() => setStartAt('')} className="text-xs font-medium text-blue-700 hover:underline">
                    Bỏ giờ bắt đầu
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ex-end" className="text-xs text-slate-600">Kết thúc</Label>
                <Input id="ex-end" type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} />
                {endAt && (
                  <button type="button" onClick={() => setEndAt('')} className="text-xs font-medium text-blue-700 hover:underline">
                    Bỏ giờ kết thúc
                  </button>
                )}
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Để trống là không giới hạn. Ngoài thời gian này, trang phiên (khi đang mở) chỉ để xem, không nhận điểm. Giờ theo đồng hồ máy của bạn.
            </p>
            {timeHint && <p className="text-xs font-medium text-slate-700">{timeHint}</p>}
          </fieldset>
        </TabsContent>

        <TabsContent value="survey" className="space-y-5">
          <p className="text-sm text-slate-600">
            Ai đăng nhập (sinh viên, giảng viên) đều chấm theo bảng này, trừ người được chỉ định đánh giá riêng. Để trống bảng thì phiên chỉ để xem.
          </p>
          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
              checked={draft.allowGuest}
              onChange={(e) => patch({ allowGuest: e.target.checked })}
            />
            <span>
              <span className="font-medium text-slate-900">Cho khách không đăng nhập chấm</span>
              <span className="block text-xs text-slate-500">Khách nhập tên trước khi gửi điểm; mỗi trình duyệt tính là một khách.</span>
            </span>
          </label>
          <EvaluationEditor
            title="Bảng chấm chung"
            questions={draft.surveyQuestions}
            onChange={(questions) => patch({ surveyQuestions: questions })}
            scored={saved ? usage.survey : undefined}
            savedForm={savedForms?.survey}
            formTitle={FORM_TITLES.survey}
          />
          <div className="space-y-1.5">
            <Label htmlFor="ex-survey-weight">Trọng số chấm chung</Label>
            <Input
              id="ex-survey-weight"
              type="number"
              min="0"
              max="1000"
              step="0.1"
              inputMode="decimal"
              value={draft.surveyWeight}
              onChange={(e) => patch({ surveyWeight: e.target.value })}
              className="w-32"
            />
            <p className="text-xs text-slate-500">Trọng số của điểm chấm chung trong điểm cuối của phiên.</p>
          </div>
        </TabsContent>

        <TabsContent value="special" className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h4 className="font-semibold text-slate-900">Đánh giá riêng (tài khoản chỉ định)</h4>
              <p className="text-sm text-slate-500">
                Một bảng riêng cho người được chỉ định (giám khảo, giảng viên). Họ đăng nhập bằng đúng email trong danh sách để chấm theo bảng này.
              </p>
            </div>
            <label className={cn('relative inline-flex shrink-0 items-center', specialLocked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}>
              <input
                type="checkbox"
                className="peer sr-only"
                checked={draft.specialEnabled}
                disabled={specialLocked}
                aria-describedby={specialLocked ? 'ex-special-locked' : undefined}
                onChange={(e) => patch({ specialEnabled: e.target.checked })}
              />
              <span className="sr-only">Bật đánh giá riêng</span>
              <span className={switchTrack} aria-hidden="true" />
            </label>
          </div>
          {specialLocked && (
            <p id="ex-special-locked" className="text-xs text-amber-800">
              Đã có {usage.special.reviews} lượt đánh giá riêng nên không tắt đánh giá riêng được nữa.
            </p>
          )}

          {draft.specialEnabled ? (
            <div className="space-y-5 rounded-xl border border-blue-100 bg-blue-50/50 p-4">
              <div className="space-y-1.5">
                <Label htmlFor="ex-evaluators">Người chấm được chỉ định</Label>
                <p className="text-xs text-slate-500">Email của họ, cách nhau bằng dấu phẩy hoặc xuống dòng.</p>
                <Textarea
                  id="ex-evaluators"
                  className="bg-white font-mono"
                  rows={3}
                  placeholder="giamkhao1@truong.edu.vn, gv2@truong.edu.vn"
                  value={draft.emails}
                  onChange={(e) => patch({ emails: e.target.value })}
                />
                <p className="text-xs text-slate-500">{evaluators.length} người chấm.</p>
                {odd.length > 0 && <p className="text-xs text-amber-700">Không giống địa chỉ email: {odd.join(', ')}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ex-special-weight">Trọng số đánh giá riêng</Label>
                <Input
                  id="ex-special-weight"
                  type="number"
                  min="0"
                  max="1000"
                  step="0.1"
                  inputMode="decimal"
                  value={draft.specialWeight}
                  onChange={(e) => patch({ specialWeight: e.target.value })}
                  className="w-32 bg-white"
                />
                <p className="text-xs text-slate-500">Trọng số của điểm đánh giá riêng trong điểm cuối của phiên.</p>
              </div>

              <EvaluationEditor
                title="Bảng đánh giá riêng"
                questions={draft.specialQuestions}
                onChange={(questions) => patch({ specialQuestions: questions })}
                scored={saved ? usage.special : undefined}
                savedForm={savedForms?.special}
                formTitle={FORM_TITLES.special}
              />
            </div>
          ) : (
            draft.specialQuestions.length > 0 && (
              <p className="text-xs text-slate-500">Bảng đánh giá riêng đã soạn vẫn được giữ; bật lại để dùng.</p>
            )
          )}
        </TabsContent>
      </Tabs>

      <p className="mt-5 text-xs text-slate-500">
        Điểm cuối của mỗi nhóm = trung bình có trọng số của điểm chấm chung và điểm đánh giá riêng (mỗi bên quy về thang 10).
        Nếu chỉ một bên có điểm thì lấy bên đó.
      </p>

      {errors.length > 0 && (
        <div ref={errorsRef} role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Chưa lưu được phiên
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {errors.map((message, i) => (
              <li key={i}>{message}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="sticky bottom-0 z-10 -mx-5 mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-200/70 bg-white/90 px-5 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        {actions}
      </div>

      <Dialog open={!!confirmCopy} onOpenChange={(open) => !open && setConfirmCopy(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <AlertTriangle className="h-5 w-5 text-amber-500" /> Thay cách chấm hiện tại?
            </DialogTitle>
            <DialogDescription>
              Hai bảng chấm, trọng số, quyền chấm của khách và danh sách người chấm riêng đang soạn sẽ được thay bằng của {confirmCopy?.label}.
              Chưa có gì được lưu cho tới khi bấm “{saved ? 'Lưu phiên' : 'Tạo phiên'}”.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmCopy(null)}>Hủy</Button>
            <Button type="button" onClick={() => confirmCopy && applyCopy(confirmCopy)}>Sao chép</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
