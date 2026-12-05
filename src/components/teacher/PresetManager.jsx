import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Save, FolderOpen, Trash2 } from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from '@/components/app/EmptyState';
import { LoadingState } from '@/components/app/LoadingState';

// `loadDisabled`: the form already has reviews, and a preset would replace all of it.
export default function PresetManager({ type, onLoad, onSave, currentConfig, loadDisabled = false }) {
    const [presets, setPresets] = useState([]);
    const [loading, setLoading] = useState(false);
    const [isOpen, setIsOpen] = useState(false);
    const [mode, setMode] = useState('load'); // 'load' or 'save'
    const [newPresetName, setNewPresetName] = useState('');

    useEffect(() => {
        if (isOpen) {
            fetchPresets();
        }
    }, [isOpen]);

    const fetchPresets = async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/teacher/presets');
            if (res.ok) {
                const data = await res.json();
                // Filter by current type (rubric/survey)
                setPresets(data.filter(p => p.type === type));
            }
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        if (!newPresetName) return;
        try {
            const res = await fetch('/api/teacher/presets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: newPresetName,
                    type: type,
                    data: currentConfig // The questions or criteria
                })
            });
            if (res.ok) {
                setIsOpen(false);
                setNewPresetName('');
                if (onSave) onSave(); // Callback for success notification
            }
        } catch (err) {
            console.error(err);
        }
    };

    const handleDelete = async (id) => {
        if (!confirm('Bạn có chắc muốn xóa mẫu tiêu chí này?')) return;
        try {
            const res = await fetch(`/api/teacher/presets/${id}`, { method: 'DELETE' });
            if (res.ok) {
                setPresets(prev => prev.filter(p => p._id !== id));
            }
        } catch (err) {
            console.error(err);
        }
    };

    return (
        <>
            <div className="flex flex-wrap gap-2">
                <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    disabled={loadDisabled}
                    title={loadDisabled ? 'Đã có lượt chấm nên không thay cả bảng bằng mẫu được' : undefined}
                    onClick={() => { setMode('load'); setIsOpen(true); }}
                >
                    <FolderOpen /> Dùng mẫu tiêu chí
                </Button>
                <Button variant="secondary" size="sm" type="button" onClick={() => { setMode('save'); setIsOpen(true); }}>
                    <Save /> Lưu thành mẫu
                </Button>
            </div>

            <Dialog open={isOpen} onOpenChange={setIsOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-slate-900">
                            {mode === 'save' ? <Save className="h-5 w-5 text-blue-600" /> : <FolderOpen className="h-5 w-5 text-blue-600" />}
                            {mode === 'save' ? 'Lưu mẫu tiêu chí mới' : 'Chọn mẫu tiêu chí'}
                        </DialogTitle>
                    </DialogHeader>

                    {mode === 'save' ? (
                        <div className="space-y-4">
                            <div className="space-y-1.5">
                                <Label htmlFor="preset-name">Tên mẫu</Label>
                                <Input
                                    id="preset-name"
                                    placeholder="Ví dụ: Chấm điểm cuối kỳ"
                                    value={newPresetName}
                                    onChange={(e) => setNewPresetName(e.target.value)}
                                />
                            </div>
                            <div className="rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs text-slate-600">
                                Thao tác này lưu <strong className="text-slate-800">{type === 'rubric' ? 'tiêu chí chấm điểm' : 'bộ câu hỏi khảo sát'}</strong> hiện tại thành một mẫu để dùng lại.
                            </div>
                            <div className="flex justify-end gap-2">
                                <Button variant="outline" type="button" onClick={() => setIsOpen(false)}>Hủy</Button>
                                <Button onClick={handleSave} disabled={!newPresetName}>Lưu</Button>
                            </div>
                        </div>
                    ) : (
                        <div>
                            {loading ? (
                                <LoadingState label="Đang tải mẫu tiêu chí…" className="py-8" />
                            ) : presets.length === 0 ? (
                                <EmptyState
                                    icon={FolderOpen}
                                    title="Chưa có mẫu tiêu chí nào"
                                    description="Bấm “Lưu thành mẫu” để lưu bộ câu hỏi hiện tại và dùng lại cho chủ đề khác."
                                    className="py-8"
                                />
                            ) : (
                                <ul className="max-h-[300px] space-y-2 overflow-y-auto p-1">
                                    {presets.map(preset => (
                                        <li key={preset._id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 transition-colors hover:border-blue-200">
                                            <div className="min-w-0 flex-1">
                                                <h4 className="truncate text-sm font-semibold text-slate-900">{preset.name}</h4>
                                                <p className="text-xs text-slate-500">
                                                    {new Date(preset.createdAt).toLocaleDateString('vi-VN')} &bull; {Array.isArray(preset.data) ? `${preset.data.length} mục` : 'Cấu hình'}
                                                </p>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-1">
                                                <Button
                                                    size="icon"
                                                    variant="ghost"
                                                    className="h-8 w-8 text-red-500 hover:bg-red-50 hover:text-red-600"
                                                    aria-label={`Xóa mẫu ${preset.name}`}
                                                    title="Xóa mẫu tiêu chí"
                                                    onClick={() => handleDelete(preset._id)}
                                                >
                                                    <Trash2 />
                                                </Button>
                                                <Button size="sm" onClick={() => { onLoad(preset.data); setIsOpen(false); }}>
                                                    Dùng mẫu
                                                </Button>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
}
