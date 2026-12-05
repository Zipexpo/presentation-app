import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { X, Upload, AlertTriangle, Lock } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { stepFor, levelBands, formatScore, scoreKeyClashes } from '@/lib/rubricScoring';
import { checkForm, scoredItems } from '@/lib/rubricGuard';

// Notch sizes a teacher can pick for scoring inside a level ('auto' leaves scoreStep unset).
const STEP_CHOICES = [
    { value: '0', label: 'Tắt: chỉ chọn mức' },
    { value: '0.25', label: 'Bước 0.25 điểm' },
    { value: '0.5', label: 'Bước 0.5 điểm' },
    { value: '1', label: 'Bước 1 điểm' },
];

const rangeText = (lo, hi) => (Math.abs(hi - lo) < 1e-9 ? formatScore(hi) : `${formatScore(lo)}–${formatScore(hi)}`);

// What graders on the live page get from a matrix: the notch size and each level's score range.
function matrixScale(q) {
    const tops = (q.columns || []).map((c) => (typeof c.baseScore === 'number' && Number.isFinite(c.baseScore) ? c.baseScore : 0));
    const step = stepFor(q, tops);
    // Levels with one base score: a grader's score cannot tell them apart.
    const byTop = new Map();
    tops.forEach((t, i) => byTop.set(formatScore(t), [...(byTop.get(formatScore(t)) || []), i]));
    return {
        step,
        autoStep: stepFor({}, tops),
        bands: levelBands(tops, step),
        shared: [...byTop.entries()].filter(([, idx]) => idx.length > 1),
    };
}

/**
 * `scored` ({ reviews, labels }) and `savedForm` describe the form as saved and the reviews it
 * already has (src/lib/rubricGuard.js). With reviews, whatever would move their scores is locked
 * here, and the topic route refuses it too; renames are listed with the reviews they carry along.
 */
export default function SurveyEditor({ questions, onChange, onImport, scored, savedForm, formTitle = 'Bảng chấm' }) {
    const [confirmModal, setConfirmModal] = useState({ isOpen: false, message: '', onConfirm: null });
    // Prefix for the ids that tie labels to inputs (the editor can appear twice on one page).
    const uid = useId();
    // A review stores each score under the question's or criterion's name: two with one name
    // overwrite each other's score, so saving is refused until they differ.
    const clashes = useMemo(() => new Set(scoreKeyClashes(questions)), [questions]);
    const scales = useMemo(() => (questions || []).map((q) => (q?.type === 'matrix' ? matrixScale(q) : null)), [questions]);
    const locked = (scored?.reviews || 0) > 0;
    const lockedTitle = locked ? 'Đã có lượt chấm nên không đổi được' : undefined;
    const guard = useMemo(() => (locked && savedForm
        ? checkForm(formTitle, savedForm, { byName: false, items: scoredItems(questions) }, scored)
        : { refused: [], renames: [] }), [locked, savedForm, questions, scored, formTitle]);

    const updateQuestion = (idx, updates) => {
        const newQs = [...questions];
        newQs[idx] = { ...newQs[idx], ...updates };
        onChange(newQs);
    };

    const removeQuestion = (idx) => {
        const newQs = questions.filter((_, i) => i !== idx);
        onChange(newQs);
    };

    const addQuestion = () => {
        const newQs = [...(questions || [])];
        newQs.push({ question: '', type: 'choice', options: [{ label: 'Có', score: 10 }, { label: 'Không', score: 0 }] });
        onChange(newQs);
    };

    const handleCSVImport = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
            const lines = evt.target.result.split('\n').filter(l => l.trim());
            if (lines.length < 2) return alert('Tệp CSV không hợp lệ. Tệp cần có dòng tiêu đề và ít nhất một dòng câu hỏi.');

            const rawQuestions = [];
            // Skip header
            for (let i = 1; i < lines.length; i++) {
                const parseCSVLine = (str) => {
                    const res = [];
                    let current = "";
                    let inQuote = false;
                    for (let c = 0; c < str.length; c++) {
                        const char = str[c];
                        if (char === '"' && str[c + 1] === '"') { current += '"'; c++; continue; }
                        if (char === '"') { inQuote = !inQuote; continue; }
                        if (char === ',' && !inQuote) { res.push(current.trim()); current = ""; continue; }
                        current += char;
                    }
                    res.push(current.trim());
                    return res;
                };

                const parts = parseCSVLine(lines[i]);
                const type = parts[0]?.toLowerCase() || 'choice';
                const question = parts[1];
                const configStr = parts[2];

                if (!question) continue;

                const qObj = { type: type, question };

                if (type === 'choice') {
                    qObj.options = configStr ? configStr.split(';').map(opt => {
                        const [label, score] = opt.split(':').map(s => s.trim());
                        return { label: label || 'Lựa chọn', score: Number(score) || 0 };
                    }) : [];
                } else if (type === 'rubric') {
                    let effectiveConfig = configStr;
                    let weight = 1;

                    const weightMatch = effectiveConfig?.match(/^weight\s*:\s*([\d.]+)\s*;/i);
                    if (weightMatch) {
                        weight = parseFloat(weightMatch[1]) || 1;
                        effectiveConfig = effectiveConfig.substring(weightMatch[0].length).trim();
                    }
                    qObj.weight = weight; // Store weight for Matrix derivation

                    qObj.options = effectiveConfig ? effectiveConfig.split(';').map(opt => {
                        let parts = opt.split('|');
                        if (parts.length < 2) parts = opt.split(':');

                        let colLabel = parts[0]?.trim();
                        let baseScore = Number(parts[1]);
                        let desc = parts[2]?.trim();

                        // Auto-detect format: Score|Desc (e.g. "1|Description")
                        // If parts[1] is NOT a number AND parts[0] IS a number
                        if (parts.length === 2 && !isNaN(parseFloat(parts[0])) && isNaN(parseFloat(parts[1]))) {
                            baseScore = parseFloat(parts[0]);
                            colLabel = parts[0];
                            desc = parts[1].trim();
                        } else {
                            // Standard: Header|Score|Desc (Header|Score)
                            baseScore = baseScore || 0;
                            desc = desc || colLabel;
                        }

                        return {
                            columnLabel: colLabel,
                            score: baseScore * weight,
                            baseScore: baseScore, // Store this!
                            label: desc
                        };
                    }) : [];
                } else if (type === 'section') {
                    qObj.title = question;
                } else if (type === 'scale' || type === 'rating') {
                    const [min, max, minLabel, maxLabel] = configStr ? configStr.split(';') : [1, 5, 'Kém', 'Xuất sắc'];
                    qObj.scaleConfig = {
                        min: Number(min) || 1,
                        max: Number(max) || 5,
                        minLabel: minLabel || 'Kém',
                        maxLabel: maxLabel || 'Xuất sắc'
                    };
                } else if (type === 'text') {
                    qObj.textConfig = { maxScore: Number(configStr) || 0 };
                }
                rawQuestions.push(qObj);
            }

            // Aggregate Rubric Rows into Matrix
            const newQuestions = [];
            let pendingMatrix = null;

            rawQuestions.forEach((q, idx) => {
                if (q.type === 'rubric') {
                    const qLabels = q.options.map(o => o.columnLabel || '').join('|');

                    if (pendingMatrix) {
                        const pendingLabels = pendingMatrix.columns.map(c => c.label).join('|');
                        if (pendingLabels === qLabels) {
                            pendingMatrix.rows.push({
                                id: Date.now() + idx, // Simple ID
                                text: q.question,
                                weight: q.weight,
                                cells: q.options
                            });
                            return;
                        } else {
                            newQuestions.push(pendingMatrix);
                            pendingMatrix = null;
                        }
                    }

                    // Start new matrix
                    // If previous item was a section, use it as title?
                    let title = 'Ma trận tiêu chí';
                    const lastQ = newQuestions[newQuestions.length - 1];
                    if (lastQ && lastQ.type === 'section') {
                        title = lastQ.title;
                        // Remove the section strictly?
                        // Or keep it? If we treat Matrix as self-contained, remove section.
                        newQuestions.pop();
                    }

                    pendingMatrix = {
                        type: 'matrix',
                        question: title,
                        columns: q.options.map(o => ({ label: o.columnLabel, baseScore: o.baseScore })), // Store initial scores
                        rows: [{ id: Date.now() + idx, text: q.question, weight: q.weight, cells: q.options }]
                    };
                } else {
                    if (pendingMatrix) {
                        newQuestions.push(pendingMatrix);
                        pendingMatrix = null;
                    }
                    newQuestions.push(q);
                }
            });
            if (pendingMatrix) newQuestions.push(pendingMatrix);

            setConfirmModal({
                isOpen: true,
                message: `Nhập ${newQuestions.length} mục? (Các dòng tiêu chí sẽ được gộp thành ma trận.)`,
                onConfirm: () => {
                    onChange([...(questions || []), ...newQuestions]);
                    setConfirmModal({ isOpen: false, message: '', onConfirm: null });
                }
            });
            e.target.value = null;
        };
        reader.readAsText(file);
    };

    return (
        <div className="space-y-4">
            {locked && (
                <div role="status" className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                    <p className="flex gap-2">
                        <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                            Đã có <strong>{scored.reviews} lượt chấm</strong> theo bảng này. Để điểm đã chấm không bị lệch, chỉ sửa được tên tiêu chí, mô tả, nhãn mức và bước chấm lẻ.
                            Không thêm, xoá tiêu chí hay đổi trọng số, điểm các mức.
                        </span>
                    </p>
                    {guard.renames.length > 0 && (
                        <div className="pl-6 text-xs">
                            <p className="font-semibold">Khi lưu, các lượt chấm cũ được đổi theo tên mới (điểm giữ nguyên):</p>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4">
                                {guard.renames.map((r) => (
                                    <li key={r.from}>“{r.from}” → “{r.to}”: {r.reviews} lượt chấm</li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {guard.refused.map((message) => (
                        <p key={message} role="alert" className="pl-6 text-xs font-medium text-red-700">{message}</p>
                    ))}
                    {/* A row deleted before the reviews came in cannot be added back here (adding is locked). */}
                    {guard.refused.length > 0 && (
                        <p className="pl-6 text-xs">Sửa lại những mục trên, hoặc bấm “Hủy chỉnh sửa” để bỏ mọi thay đổi chưa lưu.</p>
                    )}
                </div>
            )}
            {clashes.size > 0 && (
                <div role="alert" className="flex gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <p>
                        Trùng tên: {[...clashes].map((name) => `“${name}”`).join(', ')}. Điểm được lưu theo tên tiêu chí nên các mục trùng tên sẽ ghi đè điểm của nhau.
                        Hãy đặt tên khác nhau, ví dụ thêm “(báo cáo)” hoặc “(thuyết trình)”.
                    </p>
                </div>
            )}
            {questions?.map((q, qIdx) => (
                <div key={qIdx} className="ui-subtle group p-4">
                    {/* Header */}
                    <div className="mb-4 flex flex-col-reverse items-start justify-between gap-3 sm:flex-row sm:items-start">
                        <div className="w-full flex-1">
                            {q.type !== 'section' ? (
                                <div className="space-y-1.5">
                                    <Label htmlFor={`${uid}-q${qIdx}`} className="text-xs font-semibold uppercase tracking-wide text-slate-500">Câu hỏi {qIdx + 1}</Label>
                                    <Input
                                        id={`${uid}-q${qIdx}`}
                                        placeholder="Ví dụ: Đánh giá chất lượng thiết kế"
                                        value={q.question}
                                        aria-invalid={(q.type !== 'matrix' && clashes.has(q.question)) || undefined}
                                        className={`w-full font-medium ${q.type !== 'matrix' && clashes.has(q.question) ? 'border-red-400 ring-1 ring-red-200' : ''}`}
                                        onChange={(e) => updateQuestion(qIdx, { question: e.target.value })}
                                    />
                                </div>
                            ) : (
                                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Ngắt phần</p>
                            )}
                        </div>
                        <div className="flex items-center gap-2 self-end sm:self-auto sm:pt-6">
                            <select
                                aria-label={`Loại câu hỏi ${qIdx + 1}`}
                                value={q.type || 'choice'}
                                disabled={locked}
                                title={lockedTitle}
                                onChange={(e) => {
                                    const t = e.target.value;
                                    const update = { type: t };
                                    if ((t === 'scale' || t === 'rating') && !q.scaleConfig) {
                                        update.scaleConfig = { min: 1, max: 5, minLabel: 'Kém', maxLabel: 'Xuất sắc' };
                                    }
                                    // A matrix needs its levels (columns) and criteria (rows). A question switched to it
                                    // had neither, so "+ Thêm dòng tiêu chí" threw and only a CSV import could fill it.
                                    if (t === 'matrix') {
                                        if (!q.columns?.length) {
                                            update.columns = [
                                                { label: 'Kém', baseScore: 1 },
                                                { label: 'Trung bình', baseScore: 2 },
                                                { label: 'Khá', baseScore: 3 },
                                                { label: 'Tốt', baseScore: 4 },
                                            ];
                                        }
                                        if (!Array.isArray(q.rows)) update.rows = [];
                                    }
                                    updateQuestion(qIdx, update);
                                }}
                                className="h-9 cursor-pointer rounded-md border border-input bg-white/75 px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                <option value="choice">Trắc nghiệm</option>
                                <option value="matrix">Ma trận tiêu chí</option>
                                <option value="rubric">Dòng tiêu chí (kiểu cũ)</option>
                                <option value="section">Tiêu đề phần</option>
                                <option value="rating">Chấm sao (5 sao)</option>
                                <option value="scale">Thang điểm số</option>
                                <option value="text">Trả lời bằng văn bản</option>
                            </select>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="text-slate-400 hover:bg-red-50 hover:text-red-600"
                                aria-label={`Xóa câu hỏi ${qIdx + 1}`}
                                title={locked && q.type !== 'section' ? lockedTitle : 'Xóa câu hỏi'}
                                disabled={locked && q.type !== 'section'}
                                onClick={() => removeQuestion(qIdx)}
                            >
                                <X />
                            </Button>
                        </div>
                    </div>

                    {/* CONFIG: SECTION HEADER */}
                    {q.type === 'section' && (
                        <div className="rounded-lg border-l-4 border-blue-500 bg-white/70 px-3 py-2">
                            <Input
                                aria-label={`Tiêu đề phần ${qIdx + 1}`}
                                value={q.title || q.question}
                                onChange={(e) => updateQuestion(qIdx, { title: e.target.value, question: e.target.value })}
                                className="h-auto border-transparent bg-transparent px-0 text-lg font-bold shadow-none focus-visible:border-slate-300"
                                placeholder="Tên phần (ví dụ: Chất lượng nội dung)"
                            />
                        </div>
                    )}

                    {/* CONFIG: CHOICE OR RUBRIC */}
                    {(q.type === 'choice' || q.type === 'rubric' || !q.type) && (
                        <div className="space-y-2 border-l-2 border-blue-100 pl-4">
                            {q.type === 'rubric' && <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-blue-700">Cấu hình dòng tiêu chí</p>}
                            {q.options?.map((opt, oIdx) => (
                                <div key={oIdx} className="flex flex-wrap items-center gap-2">
                                    <div className={`h-4 w-4 shrink-0 border border-slate-300 ${q.type === 'rubric' ? 'rounded-sm bg-blue-100' : 'rounded-full bg-white'}`} />
                                    <Input
                                        aria-label={q.type === 'rubric' ? `Mô tả mức ${oIdx + 1}` : `Lựa chọn ${oIdx + 1}`}
                                        placeholder={q.type === 'rubric' ? 'Mô tả (hỗ trợ HTML)' : 'Nhãn lựa chọn'}
                                        value={opt.label}
                                        className="h-8 min-w-[10rem] flex-1 text-sm"
                                        onChange={(e) => {
                                            const newOpts = [...q.options];
                                            newOpts[oIdx] = { ...newOpts[oIdx], label: e.target.value };
                                            updateQuestion(qIdx, { options: newOpts });
                                        }}
                                    />
                                    {q.type === 'rubric' && (
                                        <Input
                                            aria-label={`Tiêu đề cột của mức ${oIdx + 1}`}
                                            placeholder="Tiêu đề cột"
                                            value={opt.columnLabel || ''}
                                            className="h-8 w-28 text-xs"
                                            onChange={(e) => {
                                                const newOpts = [...q.options];
                                                newOpts[oIdx] = { ...newOpts[oIdx], columnLabel: e.target.value };
                                                updateQuestion(qIdx, { options: newOpts });
                                            }}
                                        />
                                    )}
                                    <div className="relative w-24 shrink-0">
                                        <Input
                                            type="number"
                                            aria-label={`Điểm của lựa chọn ${oIdx + 1}`}
                                            value={opt.score}
                                            disabled={locked}
                                            title={lockedTitle}
                                            className="h-8 pr-10 text-sm"
                                            onChange={(e) => {
                                                const newOpts = [...q.options];
                                                newOpts[oIdx] = { ...newOpts[oIdx], score: Number(e.target.value) };
                                                updateQuestion(qIdx, { options: newOpts });
                                            }}
                                        />
                                        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400">điểm</span>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 shrink-0 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                        aria-label={`Xóa lựa chọn ${oIdx + 1}`}
                                        title={lockedTitle || 'Xóa lựa chọn'}
                                        disabled={locked}
                                        onClick={() => {
                                            const newOpts = q.options.filter((_, i) => i !== oIdx);
                                            updateQuestion(qIdx, { options: newOpts });
                                        }}
                                    >
                                        <X />
                                    </Button>
                                </div>
                            ))}
                            <Button type="button" size="sm" variant="ghost" className="h-8 text-xs text-blue-700" disabled={locked} title={lockedTitle} onClick={() => {
                                const newOpts = [...(q.options || []), { label: '', score: 0 }];
                                updateQuestion(qIdx, { options: newOpts });
                            }}>+ Thêm lựa chọn</Button>
                        </div>
                    )}

                    {/* CONFIG: MATRIX EDITOR */}
                    {q.type === 'matrix' && (
                        <div className="overflow-x-auto rounded-xl border border-slate-200/70 bg-white/60 p-4">
                            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cấu hình ma trận</p>
                                <div className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-500">
                                    Công thức: <span className="font-mono text-slate-700">Điểm gốc × Trọng số = Điểm cuối</span>
                                </div>
                            </div>

                            {/* Scoring inside a level: the notch size, and what it gives graders */}
                            <div className="mb-4 rounded-lg border border-blue-100 bg-blue-50/60 p-3">
                                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                    <Label htmlFor={`${uid}-q${qIdx}-step`} className="shrink-0 text-xs font-semibold text-slate-700">Chấm lẻ trong mức</Label>
                                    <select
                                        id={`${uid}-q${qIdx}-step`}
                                        value={typeof q.scoreStep === 'number' ? String(q.scoreStep) : 'auto'}
                                        onChange={(e) => updateQuestion(qIdx, { scoreStep: e.target.value === 'auto' ? undefined : Number(e.target.value) })}
                                        className="h-8 w-full cursor-pointer rounded-md border border-input bg-white px-2 text-sm sm:w-56 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                    >
                                        <option value="auto">Tự động (bước {formatScore(scales[qIdx].autoStep)} điểm)</option>
                                        {STEP_CHOICES.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
                                        {typeof q.scoreStep === 'number' && !STEP_CHOICES.some((choice) => Number(choice.value) === q.scoreStep) && (
                                            <option value={String(q.scoreStep)}>Bước {formatScore(q.scoreStep)} điểm</option>
                                        )}
                                    </select>
                                </div>
                                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                                    {scales[qIdx].step > 0
                                        ? 'Người chấm chọn mức, rồi có thể chỉnh lẻ trong khoảng chấm của mức đó (ghi dưới điểm gốc của từng cột). Mức thấp nhất chỉ có một điểm. Điểm tối đa không đổi.'
                                        : 'Người chấm chỉ chọn mức, mỗi mức đúng một điểm như trước đây.'}
                                </p>
                                {scales[qIdx].shared.map(([top, idx]) => (
                                    <p key={top} className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-amber-700">
                                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                        Các mức {idx.map((i) => `“${q.columns[i]?.label || `Cột ${i + 1}`}”`).join(', ')} cùng điểm gốc {top}: người chấm không phân biệt được các mức này qua điểm.
                                    </p>
                                ))}
                            </div>

                            <table className="w-full min-w-[600px] border-collapse text-sm">
                                <thead>
                                    <tr>
                                        <th className="w-1/4 p-2 text-left text-xs font-semibold text-slate-600">Tiêu chí / Trọng số</th>
                                        {q.columns?.map((col, cIdx) => (
                                            <th key={cIdx} className="min-w-[140px] rounded-t-lg border-b border-slate-200 bg-slate-100/60 p-2">
                                                <div className="flex flex-col gap-1">
                                                    <Input
                                                        aria-label={`Tên cột ${cIdx + 1}`}
                                                        value={col.label}
                                                        onChange={e => {
                                                            const newCols = [...q.columns];
                                                            newCols[cIdx] = { ...newCols[cIdx], label: e.target.value };
                                                            const newRows = (q.rows || []).map(r => ({
                                                                ...r,
                                                                cells: r.cells.map((cell, idx) => idx === cIdx ? { ...cell, columnLabel: e.target.value } : cell)
                                                            }));
                                                            updateQuestion(qIdx, { columns: newCols, rows: newRows });
                                                        }}
                                                        className="h-7 text-center text-xs font-bold"
                                                        placeholder="Tên cột"
                                                    />
                                                    <div className="flex items-center justify-center gap-1">
                                                        <span className="text-[10px] font-medium text-slate-500">Điểm gốc:</span>
                                                        <Input
                                                            type="number"
                                                            aria-label={`Điểm gốc của cột ${cIdx + 1}`}
                                                            value={col.baseScore}
                                                            disabled={locked}
                                                            title={lockedTitle}
                                                            onChange={e => {
                                                                const val = Number(e.target.value);
                                                                const newCols = [...q.columns];
                                                                newCols[cIdx] = { ...newCols[cIdx], baseScore: val };
                                                                // Recalc all rows
                                                                const newRows = (q.rows || []).map(r => ({
                                                                    ...r,
                                                                    cells: r.cells.map((cell, idx) => idx === cIdx ? { ...cell, baseScore: val, score: val * (r.weight || 1) } : cell)
                                                                }));
                                                                updateQuestion(qIdx, { columns: newCols, rows: newRows });
                                                            }}
                                                            className="h-6 w-12 bg-white p-0 text-center text-[10px]"
                                                        />
                                                    </div>
                                                    {scales[qIdx].bands[cIdx] && (
                                                        <span className="text-center text-[10px] text-slate-500">
                                                            Khoảng chấm: <span className="font-mono font-semibold text-slate-700">{rangeText(scales[qIdx].bands[cIdx].lo, scales[qIdx].bands[cIdx].hi)}</span>
                                                        </span>
                                                    )}
                                                </div>
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {q.rows?.map((row, rIdx) => (
                                        <tr key={rIdx} className="border-b border-slate-100 last:border-0">
                                            <td className="bg-white/50 p-2 align-top">
                                                <div className="flex flex-col gap-2 pt-2">
                                                    <Input
                                                        aria-label={`Tên tiêu chí ${rIdx + 1}`}
                                                        value={row.text}
                                                        aria-invalid={clashes.has(row.text) || undefined}
                                                        onChange={e => {
                                                            const newRows = [...q.rows];
                                                            newRows[rIdx] = { ...row, text: e.target.value };
                                                            updateQuestion(qIdx, { rows: newRows });
                                                        }}
                                                        className={`h-9 text-sm font-bold ${clashes.has(row.text) ? 'border-red-400 ring-1 ring-red-200' : ''}`}
                                                        placeholder="Tên tiêu chí"
                                                    />
                                                    <div className="flex w-fit items-center gap-2 rounded-md bg-slate-100 p-1">
                                                        <span className="pl-1 text-[10px] font-bold uppercase text-slate-500">Trọng số:</span>
                                                        <Input
                                                            type="number"
                                                            aria-label={`Trọng số của tiêu chí ${rIdx + 1}`}
                                                            value={row.weight ?? 1}
                                                            disabled={locked}
                                                            title={lockedTitle}
                                                            onChange={e => {
                                                                const w = parseFloat(e.target.value) || 0;
                                                                const newRows = [...q.rows];
                                                                // Recalc this row's scores
                                                                const newCells = row.cells.map((c, idx) => ({
                                                                    ...c,
                                                                    score: (q.columns[idx]?.baseScore || 0) * w
                                                                }));
                                                                newRows[rIdx] = { ...row, weight: w, cells: newCells };
                                                                updateQuestion(qIdx, { rows: newRows });
                                                            }}
                                                            className="h-6 w-14 bg-white text-center text-xs"
                                                        />
                                                    </div>
                                                    <Button type="button" variant="ghost" className="h-6 justify-start px-0 text-[11px] text-red-500 hover:bg-transparent hover:text-red-600" disabled={locked} title={lockedTitle} onClick={() => {
                                                        const newRows = q.rows.filter((_, i) => i !== rIdx);
                                                        updateQuestion(qIdx, { rows: newRows });
                                                    }}>
                                                        Xóa dòng
                                                    </Button>
                                                </div>
                                            </td>
                                            {row.cells?.map((cell, cIdx) => (
                                                <td key={cIdx} className="p-2 align-top">
                                                    <textarea
                                                        aria-label={`Mô tả mức ${cIdx + 1} của tiêu chí ${rIdx + 1}`}
                                                        value={cell.label}
                                                        onChange={e => {
                                                            const newRows = [...q.rows];
                                                            newRows[rIdx] = {
                                                                ...row,
                                                                cells: row.cells.map((c, i) => (i === cIdx ? { ...c, label: e.target.value } : c)),
                                                            };
                                                            updateQuestion(qIdx, { rows: newRows });
                                                        }}
                                                        className="h-24 w-full resize-y rounded-lg border border-input bg-white p-3 text-xs shadow-sm outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                                                        placeholder="Mô tả…"
                                                    />
                                                    <div className="mt-1 text-right font-mono text-[10px] text-slate-500">
                                                        {scales[qIdx].bands[cIdx]
                                                            ? rangeText(scales[qIdx].bands[cIdx].lo * (row.weight ?? 1), typeof cell.score === 'number' ? cell.score : scales[qIdx].bands[cIdx].hi * (row.weight ?? 1))
                                                            : cell.score} điểm
                                                    </div>
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="mt-4 border-dashed text-xs text-slate-600 hover:border-blue-200 hover:text-blue-700"
                                disabled={locked}
                                title={lockedTitle}
                                onClick={() => {
                                    const newRows = [...(q.rows || [])];
                                    const newCells = (q.columns || []).map(c => ({
                                        label: '',
                                        baseScore: c.baseScore,
                                        score: c.baseScore * 1,
                                        columnLabel: c.label
                                    }));
                                    newRows.push({ id: Date.now(), text: 'Tiêu chí mới', weight: 1, cells: newCells });
                                    updateQuestion(qIdx, { rows: newRows });
                                }}
                            >
                                + Thêm dòng tiêu chí
                            </Button>
                        </div>
                    )}

                    {/* CONFIG: RATING / SCALE */}
                    {(q.type === 'rating' || q.type === 'scale') && (
                        <div className="rounded-lg border border-slate-200/70 bg-white/60 p-3">
                            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                                <div className="space-y-1.5">
                                    <Label htmlFor={`${uid}-q${qIdx}-min`} className="text-xs text-slate-500">Giá trị nhỏ nhất</Label>
                                    <Input id={`${uid}-q${qIdx}-min`} type="number" disabled={locked} title={lockedTitle} value={q.scaleConfig?.min ?? 1} onChange={(e) => updateQuestion(qIdx, { scaleConfig: { ...q.scaleConfig, min: Number(e.target.value) } })} className="h-8 text-sm" />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor={`${uid}-q${qIdx}-max`} className="text-xs text-slate-500">Giá trị lớn nhất</Label>
                                    <Input id={`${uid}-q${qIdx}-max`} type="number" disabled={locked} title={lockedTitle} value={q.scaleConfig?.max ?? 5} onChange={(e) => updateQuestion(qIdx, { scaleConfig: { ...q.scaleConfig, max: Number(e.target.value) } })} className="h-8 text-sm" />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor={`${uid}-q${qIdx}-min-label`} className="text-xs text-slate-500">Nhãn mức thấp</Label>
                                    <Input id={`${uid}-q${qIdx}-min-label`} placeholder="Kém" value={q.scaleConfig?.minLabel ?? ''} onChange={(e) => updateQuestion(qIdx, { scaleConfig: { ...q.scaleConfig, minLabel: e.target.value } })} className="h-8 text-sm" />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor={`${uid}-q${qIdx}-max-label`} className="text-xs text-slate-500">Nhãn mức cao</Label>
                                    <Input id={`${uid}-q${qIdx}-max-label`} placeholder="Xuất sắc" value={q.scaleConfig?.maxLabel ?? ''} onChange={(e) => updateQuestion(qIdx, { scaleConfig: { ...q.scaleConfig, maxLabel: e.target.value } })} className="h-8 text-sm" />
                                </div>
                            </div>
                        </div>
                    )}

                    {/* CONFIG: TEXT */}
                    {q.type === 'text' && (
                        <div className="space-y-1.5 rounded-lg border border-slate-200/70 bg-white/60 p-3">
                            <Label htmlFor={`${uid}-q${qIdx}-max-score`} className="text-xs text-slate-500">Điểm tối đa</Label>
                            <Input id={`${uid}-q${qIdx}-max-score`} type="number" disabled={locked} title={lockedTitle} value={q.textConfig?.maxScore ?? 0} onChange={(e) => updateQuestion(qIdx, { textConfig: { ...q.textConfig, maxScore: Number(e.target.value) } })} className="h-8 w-32 text-sm" />
                            <p className="pt-1 text-xs text-slate-500">
                                <span className="font-semibold text-amber-700">Lưu ý:</span> Câu trả lời bằng văn bản cần chấm thủ công. Điểm mặc định là 0.
                            </p>
                        </div>
                    )}
                </div>
            ))}

            <div className="flex flex-col gap-2 pt-2 sm:flex-row">
                <Button type="button" variant="outline" className="flex-1 border-dashed" disabled={locked} title={lockedTitle} onClick={addQuestion}>+ Thêm câu hỏi khảo sát</Button>
                <div className="flex flex-wrap gap-2">
                    {/* Standard CSV Import */}
                    <div className={`group relative ${locked ? 'opacity-50' : ''}`}>
                        <div className="flex gap-1">
                            <Button type="button" variant="secondary" tabIndex={-1} aria-hidden="true" className="pointer-events-none group-focus-within:ring-2 group-focus-within:ring-ring">
                                <Upload /> Nhập câu hỏi từ CSV
                            </Button>
                        </div>
                        <Input type="file" accept=".csv" aria-label="Nhập câu hỏi từ tệp CSV" title={lockedTitle || 'Nhập câu hỏi từ tệp CSV'} disabled={locked} className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-not-allowed" onChange={handleCSVImport} />
                    </div>
                </div>
            </div>

            <div className="flex gap-4 text-xs text-slate-500">
                <button type="button" className="underline hover:text-blue-700" onClick={() => {
                    const csvContent = "Type,Question,Config\nsection,Content Quality,\nrubric,Grammar (Weighted),Weight:1.5; Ineffective|1|Poor Grammar;Effective|3|Good Grammar\nrubric,Logic,Ineffective|1|Illogical;Effective|3|Logical\nchoice,Example Choice,Option1:10;Option2:5";
                    const blob = new Blob([csvContent], { type: 'text/csv' });
                    const url = window.URL.createObjectURL(blob);
                    const a = document.createElement('a'); a.href = url; a.download = 'survey_sample.csv'; a.click();
                }}>Tải xuống CSV mẫu</button>
            </div>

            <Dialog open={confirmModal.isOpen} onOpenChange={(open) => !open && setConfirmModal(p => ({ ...p, isOpen: false }))}>
                <DialogContent className="max-w-sm">
                    <DialogHeader>
                        <DialogTitle className="text-slate-900">Xác nhận nhập</DialogTitle>
                    </DialogHeader>
                    <div className="text-sm text-slate-600">{confirmModal.message}</div>
                    <div className="flex justify-end gap-2">
                        <Button variant="outline" onClick={() => setConfirmModal(p => ({ ...p, isOpen: false }))}>Hủy</Button>
                        <Button onClick={confirmModal.onConfirm}>Xác nhận</Button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
