import PresetManager from '@/components/teacher/PresetManager';
import SurveyEditor from '@/components/teacher/SurveyEditor';
import { useState } from 'react';
import FeedbackModal from '@/components/ui/FeedbackModal';

/**
 * A scoring form with its presets. `scored`, `savedForm` and `formTitle` go to SurveyEditor:
 * once the form has reviews, a preset (which replaces every question) cannot be applied either.
 */
export default function EvaluationEditor({
    title = "Phương thức chấm điểm",
    questions = [],
    onChange,
    className = "",
    scored,
    savedForm,
    formTitle,
}) {
    const [feedback, setFeedback] = useState({ isOpen: false, type: 'info', title: '', message: '' });

    return (
        <div className={className}>
            <FeedbackModal
                isOpen={feedback.isOpen}
                type={feedback.type}
                title={feedback.title}
                message={feedback.message}
                onClose={() => setFeedback({ ...feedback, isOpen: false })}
            />

            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
                <PresetManager
                    type="survey"
                    currentConfig={questions}
                    loadDisabled={(scored?.reviews || 0) > 0}
                    onSave={() => setFeedback({ isOpen: true, type: 'success', title: 'Đã lưu', message: 'Đã lưu mẫu tiêu chí.' })}
                    onLoad={(data) => {
                        onChange(data);
                        setFeedback({ isOpen: true, type: 'success', title: 'Đã áp dụng', message: 'Đã áp dụng mẫu tiêu chí cho bộ câu hỏi.' });
                    }}
                />
            </div>

            <SurveyEditor
                questions={questions}
                onChange={onChange}
                scored={scored}
                savedForm={savedForm}
                formTitle={formTitle}
            />
        </div>
    );
}
