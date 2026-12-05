'use client';
import { Video, Presentation, Link as LinkIcon, Palette, FileText, MonitorPlay, ExternalLink, Image as ImageIcon, BadgeCheck, Check, CheckCircle2, Code2, FileSpreadsheet, FolderOpen, Loader2, Paperclip, Plus, Trash2, Upload, UserPlus, Users, X } from 'lucide-react';
import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useSession } from 'next-auth/react';
import FeedbackModal from '@/components/ui/FeedbackModal';
import { cn, getEmbedUrl, getLinkType, getGoogleDriveDirectLink, isEmbeddable } from '@/lib/utils';

const PDFPreview = dynamic(() => import('./PDFPreview'), { ssr: false });
const PDF_LABELS = {
    openOriginal: 'Mở tệp gốc',
    loadFailed: 'Không tải được PDF',
    openDirect: 'Mở liên kết trực tiếp',
    pageOf: (total) => `Trang 1/${total}`,
};

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogTrigger, DialogTitle, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { EmptyState } from '@/components/app/EmptyState';
import MemberSearchDialog from './MemberSearchDialog';
import { showLabel } from '@/lib/submissionLabels';


// How a required resource's type (compared in code) is shown next to its label.
const RESOURCE_TYPE_LABEL = {
    pdf: 'PDF',
    doc: 'tài liệu',
    image: 'hình ảnh',
    video: 'video',
    presentation: 'slide',
};

function SectionTitle({ icon: Icon, children }) {
    return (
        <h2 className="flex items-center gap-2.5 text-base font-semibold text-slate-900">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                <Icon className="h-4 w-4" />
            </span>
            {children}
        </h2>
    );
}

function RequiredMark() {
    return <span className="ml-0.5 text-red-500" aria-hidden="true">*</span>;
}

// The kind of link getLinkType() detects, shown in Vietnamese. The shared LinkBadge (kept as is for
// the presenter screen) prints the raw English type, so this form uses its own small badge.
const LINK_TYPES = new Map([
    ['image', { label: 'Hình ảnh', icon: ImageIcon }],
    ['video', { label: 'Video', icon: Video }],
    ['presentation', { label: 'Slide', icon: Presentation }],
    ['document', { label: 'Tài liệu', icon: FileText }],
    ['spreadsheet', { label: 'Bảng tính', icon: FileSpreadsheet }],
    ['pdf', { label: 'PDF', icon: FileText }],
    ['storage', { label: 'Lưu trữ', icon: FolderOpen }],
    ['code', { label: 'Mã nguồn', icon: Code2 }],
    ['link', { label: 'Liên kết', icon: LinkIcon }],
]);

function LinkTypeBadge({ type }) {
    const known = LINK_TYPES.get(type);
    const Icon = known?.icon ?? LinkIcon;
    return (
        <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-white/70 px-2 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-200">
            <Icon className="h-3 w-3" aria-hidden="true" />
            {known?.label ?? type}
        </span>
    );
}

export default function TopicSubmissionForm({ topicId, topicConfig, existingSubmission }) {
    const { data: session } = useSession();
    const config = topicConfig || {};

    // URL helper used from outer scope


    const getDocViewerUrl = (url) => {
        if (!url) return '';
        return `https://docs.google.com/viewer?url=${encodeURIComponent(url)}&embedded=true`;
    };

    // ...existing code...
    const [form, setForm] = useState({
        groupNumber: '',
        groupName: '',
        projectName: '',
        videoLink: '',
        presentationLink: '',
        storageLink: '',
        sourceCodeLink: '',
        thumbnailUrl: '',
        resources: [],
    });

    const [members, setMembers] = useState([]);
    const [additionalMaterials, setAdditionalMaterials] = useState([]);

    const [submitting, setSubmitting] = useState(false);
    const [success, setSuccess] = useState(false);
    // Consolidated feedback state for Modal
    const [feedback, setFeedback] = useState({ isOpen: false, type: 'error', title: '', message: '' });
    const [videoTitle, setVideoTitle] = useState('');
    const [showCoverUrlInput, setShowCoverUrlInput] = useState(false);
    const [pendingDeletions, setPendingDeletions] = useState([]);

    // Pre-fill if editing
    useEffect(() => {
        if (existingSubmission) {
            setForm({
                groupNumber: existingSubmission.groupNumber || '',
                groupName: existingSubmission.groupName || '',
                projectName: existingSubmission.projectName || '',
                videoLink: existingSubmission.videoLink || '',
                presentationLink: existingSubmission.presentationLink || '',
                storageLink: existingSubmission.storageLink || '',
                sourceCodeLink: existingSubmission.sourceCodeLink || '',
                thumbnailUrl: existingSubmission.thumbnailUrl || '',
                resources: existingSubmission.resources || [],
            });
            if (existingSubmission.members?.length) {
                setMembers(existingSubmission.members);
            }
            if (existingSubmission.additionalMaterials?.length) {
                setAdditionalMaterials(existingSubmission.additionalMaterials);
            }
        }
    }, [existingSubmission]);

    // Fetch video title
    useEffect(() => {
        const url = form.videoLink;
        if (!url) {
            setVideoTitle('');
            return;
        }

        // Only YouTube and Vimeo answer oEmbed. getLinkType() calls every video link 'video', so the
        // old check for 'YouTube' / 'Vimeo' never matched and the title never showed.
        if (!/(?:youtube\.com|youtu\.be|vimeo\.com)/i.test(url)) {
            setVideoTitle('');
            return;
        }

        // An answer for a link the student has since changed must not label the new one.
        let cancelled = false;
        const timer = setTimeout(async () => {
            try {
                const res = await fetch(`/api/utils/oembed?url=${encodeURIComponent(url)}`);
                const data = res.ok ? await res.json() : null;
                if (!cancelled) setVideoTitle(data?.title || '');
            } catch (err) {
                console.error('Failed to fetch video title', err);
                if (!cancelled) setVideoTitle('');
            }
        }, 500); // 500ms debounce

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [form.videoLink]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setForm(prev => ({ ...prev, [name]: value }));
    };

    const handleMemberChange = (index, field, value) => {
        const newMembers = [...members];
        newMembers[index][field] = value;
        setMembers(newMembers);
    };

    const addMember = () => {
        setMembers([...members, { name: '', studentId: '', email: '' }]);
    };

    const removeMember = (index) => {
        setMembers(members.filter((_, i) => i !== index));
    };

    const handleMaterialChange = (index, field, value) => {
        const newMats = [...additionalMaterials];
        newMats[index][field] = value;
        setAdditionalMaterials(newMats);
    };

    const addMaterial = () => {
        setAdditionalMaterials([...additionalMaterials, { label: '', url: '' }]);
    };

    const removeMaterial = (index) => {
        setAdditionalMaterials(additionalMaterials.filter((_, i) => i !== index));
    };

    const [uploadingImage, setUploadingImage] = useState(false);

    const getPublicIdFromUrl = (url) => {
        if (!url || !url.includes('cloudinary.com')) return null;
        try {
            const regex = /\/upload\/(?:v\d+\/)?(.+)\.[a-zA-Z]+$/;
            const match = url.match(regex);
            return match ? match[1] : null;
        } catch (e) {
            return null;
        }
    };

    const deleteOldImage = async (url) => {
        const publicId = getPublicIdFromUrl(url);
        if (!publicId) return;

        try {
            await fetch('/api/utils/delete-image', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ public_id: publicId })
            });
        } catch (err) {
            console.error('Failed to delete old image', err);
        }
    };

    const handleImageUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        // Get config from Env
        const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
        const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

        if (!cloudName || !uploadPreset) {
            alert('Thiếu cấu hình Cloudinary. Vui lòng kiểm tra tệp .env.');
            return;
        }

        setUploadingImage(true);
        try {
            // Queue old image for deletion if it exists
            if (form.thumbnailUrl) {
                setPendingDeletions(prev => [...prev, form.thumbnailUrl]);
            }

            const formData = new FormData();
            formData.append('file', file);
            formData.append('upload_preset', uploadPreset);

            const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
                method: 'POST',
                body: formData
            });

            if (!res.ok) {
                const err = await res.json();
                console.error('Cloudinary error:', err);
                throw new Error(err.error?.message || 'đã có lỗi xảy ra');
            }

            const data = await res.json();
            setForm(prev => ({ ...prev, thumbnailUrl: data.secure_url }));
        } catch (err) {
            console.error(err);
            alert(`Không tải được ảnh lên: ${err.message}`);
        } finally {
            setUploadingImage(false);
            e.target.value = '';
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSubmitting(true);
        // Reset feedback
        setFeedback({ isOpen: false, type: 'error', title: '', message: '' });

        // Validation for Dynamic Resources
        const missingResources = [];
        if (config?.resourceRequirements) {
            config.resourceRequirements.forEach(req => {
                if (req.optional) return;
                const userRes = form.resources.find(r => r.label === req.label);
                if (!userRes || !userRes.url || !userRes.url.trim()) {
                    missingResources.push(req.label);
                }
            });
        }

        if (missingResources.length > 0) {
            setFeedback({
                isOpen: true,
                type: 'error',
                title: 'Thiếu tài liệu bắt buộc',
                message: `Vui lòng nhập liên kết cho các tài liệu bắt buộc sau: ${missingResources.join(', ')}`
            });
            setSubmitting(false);
            return;
        }

        try {
            const payload = {
                topicId,
                groupNumber: form.groupNumber ? Number(form.groupNumber) : undefined,
                groupName: form.groupName,
                projectName: form.projectName,
                members,
                links: {
                    video: form.videoLink,
                    presentation: form.presentationLink,
                    storage: form.storageLink,
                    sourceCode: form.sourceCodeLink,
                    thumbnailUrl: form.thumbnailUrl,
                },
                resources: form.resources,
                additionalMaterials
            };

            const res = await fetch('/api/student/submit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Không nộp được bài. Vui lòng thử lại.');

            // Process pending image deletions on success
            if (pendingDeletions.length > 0) {
                pendingDeletions.forEach(url => deleteOldImage(url));
                setPendingDeletions([]);
            }

            setSuccess(true);
            // Don't clear form if updating, maybe just show success
        } catch (err) {
            setFeedback({
                isOpen: true,
                type: 'error',
                title: 'Nộp bài không thành công',
                message: err.message || 'Đã có lỗi xảy ra. Vui lòng thử lại.'
            });
        } finally {
            setSubmitting(false);
        }
    };

    if (success) {
        return (
            <div className="ui-panel max-w-3xl px-6 py-10 text-center">
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
                    <CheckCircle2 className="h-6 w-6" />
                </div>
                <h2 className="text-xl font-semibold text-slate-900">
                    {existingSubmission ? 'Cập nhật thành công' : 'Nộp bài thành công'}
                </h2>
                <p className="mt-1 text-sm text-slate-600">Dự án của bạn đã được lưu.</p>
                <Button onClick={() => setSuccess(false)} variant="outline" className="mt-5">
                    Tiếp tục chỉnh sửa
                </Button>
            </div>
        );
    }




    const addMemberFromDialog = (memberData) => {
        const exists = members.some(m =>
            (m.email && m.email === memberData.email) ||
            (m.studentId && m.studentId === memberData.studentId)
        );

        if (exists) {
            setFeedback({
                isOpen: true,
                type: 'error',
                title: 'Thành viên bị trùng',
                message: 'Sinh viên này đã có trong danh sách nhóm.'
            });
            return;
        }
        setMembers([...members, memberData]);
    };

    return (
        <form onSubmit={handleSubmit} className="ui-panel max-w-3xl overflow-hidden">

            {/* Global Error Alert */}
            <FeedbackModal
                isOpen={feedback.isOpen}
                onClose={() => setFeedback({ ...feedback, isOpen: false })}
                type={feedback.type}
                title={feedback.title}
                message={feedback.message}
            />

            {/* Hero / Thumbnail Section */}
            <div className="group relative h-48 border-b border-slate-200/60 bg-slate-100/60 sm:h-64">
                {!showCoverUrlInput && form.thumbnailUrl ? (
                    <>
                        {/* If embeddable (e.g. Drive), use iframe. Else use img */}
                        {isEmbeddable(form.thumbnailUrl) ? (
                            <div className="absolute inset-0 w-full h-full bg-black">
                                <iframe
                                    src={getEmbedUrl(form.thumbnailUrl, 'image')}
                                    className="w-full h-full border-0"
                                    allowFullScreen
                                    referrerPolicy="no-referrer"
                                    title="Ảnh bìa"
                                />
                                {/* Overlay transparent div to process clicks for overlay buttons if needed? No, buttons are z-index higher */}
                            </div>
                        ) : (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img src={getGoogleDriveDirectLink(form.thumbnailUrl)} alt="Ảnh bìa" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        )}

                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 bg-slate-900/40 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                            {/* Inner buttons need pointer-events-auto */}
                            <div className="pointer-events-auto flex flex-wrap justify-center gap-2 px-4">
                                <Button type="button" variant="secondary" size="sm" onClick={() => document.getElementById('thumbnail-upload-hero').click()}>
                                    <ImageIcon /> Đổi ảnh
                                </Button>
                                <Button type="button" variant="secondary" size="sm" onClick={() => setShowCoverUrlInput(true)}>
                                    <LinkIcon /> Dán URL
                                </Button>
                                <Button type="button" variant="destructive" size="sm" onClick={() => { if (form.thumbnailUrl) setPendingDeletions(prev => [...prev, form.thumbnailUrl]); handleChange({ target: { name: 'thumbnailUrl', value: '' } }); }}>
                                    <Trash2 /> Gỡ ảnh
                                </Button>
                            </div>
                        </div>
                    </>
                ) : (
                    showCoverUrlInput ? (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-slate-50/70 p-6">
                            <div className="flex w-full max-w-sm gap-2">
                                {/* The "Thêm" button reads this input as its previousElementSibling: keep them adjacent. */}
                                <Input
                                    placeholder="Dán URL ảnh (https://…)"
                                    aria-label="URL ảnh bìa"
                                    autoFocus
                                    className="bg-white"
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            if (e.target.value) {
                                                if (form.thumbnailUrl) setPendingDeletions(prev => [...prev, form.thumbnailUrl]);
                                                handleChange({ target: { name: 'thumbnailUrl', value: e.target.value } });
                                                setShowCoverUrlInput(false);
                                            }
                                        }
                                    }}
                                />
                                <Button
                                    type="button"
                                    onClick={(e) => {
                                        const input = e.currentTarget.previousElementSibling;
                                        if (input.value) {
                                            if (form.thumbnailUrl) setPendingDeletions(prev => [...prev, form.thumbnailUrl]);
                                            handleChange({ target: { name: 'thumbnailUrl', value: input.value } });
                                            setShowCoverUrlInput(false);
                                        }
                                    }}
                                >
                                    Thêm
                                </Button>
                                <Button type="button" variant="ghost" onClick={() => setShowCoverUrlInput(false)}>Hủy</Button>
                            </div>
                            <p className="text-xs text-slate-500">Hỗ trợ: JPG, PNG, WebP, GIF</p>
                        </div>
                    ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-4 px-4 text-slate-400">
                            <div className="flex flex-col items-center gap-1">
                                <ImageIcon className="h-12 w-12 opacity-40" />
                                <span className="text-sm font-medium text-slate-500">{showLabel(config.labels?.thumbnail, 'Thêm ảnh bìa')}</span>
                            </div>
                            <div className="flex flex-wrap items-center justify-center gap-3">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => document.getElementById('thumbnail-upload-hero').click()}
                                >
                                    <Upload /> Tải lên
                                </Button>
                                <span className="text-xs text-slate-400">hoặc</span>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setShowCoverUrlInput(true)}
                                >
                                    <LinkIcon /> Dán URL
                                </Button>
                            </div>
                        </div>
                    )
                )}
                <input id="thumbnail-upload-hero" type="file" accept="image/*" className="hidden" onChange={handleImageUpload} disabled={uploadingImage} />
                {uploadingImage && (
                    <div role="status" className="absolute inset-0 z-10 flex items-center justify-center bg-white/80 backdrop-blur-sm">
                        <span className="inline-flex items-center gap-2 text-sm font-semibold text-blue-700">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Đang tải ảnh bìa lên…
                        </span>
                    </div>
                )}
            </div>

            {/* Content Body */}
            <div className="space-y-8 p-5 sm:p-8">

                {/* Header Inputs */}
                <div className="space-y-5 border-b border-slate-200/70 pb-6">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        {/* Group Badge / Number */}
                        <div className={cn('flex min-w-0 items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-blue-700 ring-1 ring-blue-100 sm:text-sm', config.includeGroupName && 'w-full sm:w-auto')}>
                            <span className="whitespace-nowrap">{showLabel(config.labels?.groupName, 'Nhóm')}<RequiredMark /></span>
                            <Input
                                id="groupNumber" name="groupNumber" type="number"
                                aria-label="Số nhóm"
                                className="h-7 w-16 shrink-0 rounded-md border-none bg-white/80 px-1 py-0 text-center font-bold text-blue-700 shadow-none hover:bg-white focus:bg-white"
                                value={form.groupNumber} onChange={handleChange} required placeholder="#"
                            />
                            {config.includeGroupName && (
                                <>
                                    <span className="text-blue-300" aria-hidden="true">|</span>
                                    <Input
                                        id="groupName" name="groupName"
                                        aria-label="Tên nhóm"
                                        className="h-7 min-w-[100px] flex-1 rounded-md border-none bg-white/80 px-2 py-0 font-bold text-blue-700 shadow-none hover:bg-white focus:bg-white sm:w-56 sm:flex-none"
                                        value={form.groupName} onChange={handleChange} placeholder="Tên nhóm"
                                    />
                                </>
                            )}
                        </div>
                        {/* Status or other metadata could go here */}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="projectName" className="text-slate-700">Tên dự án<RequiredMark /></Label>
                        <Input
                            id="projectName" name="projectName" required
                            className="h-auto rounded-xl px-4 py-2.5 text-2xl font-bold text-slate-900 placeholder:font-semibold placeholder:text-slate-300 md:text-3xl"
                            value={form.projectName} onChange={handleChange}
                            placeholder="Nhập tên dự án"
                        />
                    </div>
                </div>

                {/* Main Fields */}
                <div className="grid gap-8">

                    {/* Team Members Section */}
                    <section className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <SectionTitle icon={Users}>Thành viên nhóm</SectionTitle>
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={session?.user && members.some(m => m.email === session.user.email)}
                                    onClick={() => {
                                        if (session?.user) {
                                            addMemberFromDialog({
                                                name: session.user.name,
                                                email: session.user.email,
                                                studentId: '', // We don't have exact studentId in session yet, use empty
                                                isRegistered: true
                                            });
                                        }
                                    }}
                                >
                                    {session?.user && members.some(m => m.email === session.user.email)
                                        ? <><Check /> Đã thêm</>
                                        : <><UserPlus /> Thêm tôi</>}
                                </Button>
                                <MemberSearchDialog onAddMember={addMemberFromDialog} topicId={topicId} />
                            </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                            {members.map((member, idx) => (
                                <div key={idx} className="ui-subtle flex items-start gap-3 p-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-50 text-lg font-bold text-blue-600 ring-1 ring-blue-100">
                                        {member.name.charAt(0).toUpperCase()}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1 text-sm font-semibold text-slate-900">
                                            <span className="truncate">{member.name}</span>
                                            {member.isRegistered && (
                                                <span className="shrink-0 text-emerald-600" title="Đã xác minh">
                                                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                                    <span className="sr-only">Đã xác minh</span>
                                                </span>
                                            )}
                                        </div>
                                        <div className="truncate text-xs text-slate-500">{member.studentId}</div>
                                        <div className="truncate text-xs text-slate-400">{member.email}</div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => removeMember(idx)}
                                        aria-label={`Gỡ ${member.name} khỏi nhóm`}
                                        title="Gỡ khỏi nhóm"
                                        className="shrink-0 rounded-md p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                    >
                                        <X className="h-4 w-4" />
                                    </button>
                                </div>
                            ))}
                            {members.length === 0 && (
                                <EmptyState
                                    className="py-8 sm:col-span-2"
                                    icon={Users}
                                    title="Chưa có thành viên nào"
                                    description="Bấm “Thêm tôi” hoặc “Thêm thành viên” để thêm sinh viên vào nhóm."
                                />
                            )}
                        </div>
                    </section>

                    {/* Links Section */}
                    <section className="space-y-4">
                        <SectionTitle icon={LinkIcon}>Liên kết dự án</SectionTitle>

                        <div className="space-y-5">
                            {/* Presentation */}
                            {(config.includePresentation !== false) && (
                                <div className="space-y-1.5">
                                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                                        <Label htmlFor="presentationLink" className="text-slate-700">
                                            {showLabel(config.labels?.presentation, 'Slide thuyết trình')}
                                        </Label>
                                        <div className="flex items-center gap-2">
                                            {form.presentationLink && getLinkType(form.presentationLink) && <LinkTypeBadge type={getLinkType(form.presentationLink)} />}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <div className="relative flex-1">
                                            <Input
                                                id="presentationLink" name="presentationLink"
                                                value={form.presentationLink} onChange={handleChange}
                                                placeholder="https://docs.google.com/presentation/…"
                                                className="pl-9"
                                            />
                                            <Presentation className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                                        </div>

                                        {form.presentationLink && (
                                            <Dialog>
                                                <DialogTrigger asChild>
                                                    <Button
                                                        type="button" variant="ghost" size="icon"
                                                        className="shrink-0 text-blue-600 hover:bg-blue-50 hover:text-blue-700"
                                                        aria-label="Xem trước slide thuyết trình" title="Xem trước"
                                                    >
                                                        <MonitorPlay />
                                                    </Button>
                                                </DialogTrigger>
                                                <DialogContent className="max-w-4xl w-full h-[80vh] p-0 flex flex-col bg-black/90 border-0">
                                                    <DialogHeader className="sr-only">
                                                        <DialogTitle>Xem trước slide thuyết trình</DialogTitle>
                                                    </DialogHeader>
                                                    <div className="flex-1 w-full overflow-hidden relative">
                                                        <iframe src={getEmbedUrl(form.presentationLink, 'presentation')} className="w-full h-full absolute inset-0" frameBorder="0" allowFullScreen referrerPolicy="no-referrer" title="Xem trước" />
                                                    </div>
                                                    <div className="p-2 flex justify-center">
                                                        <Button asChild variant="secondary" size="sm" className="h-8 text-xs">
                                                            <a href={form.presentationLink} target="_blank" rel="noopener noreferrer">
                                                                Mở bản gốc <ExternalLink />
                                                            </a>
                                                        </Button>
                                                    </div>
                                                </DialogContent>
                                            </Dialog>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Video */}
                            {(config.includeVideo !== false) && (
                                <div className="space-y-1.5">
                                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                                        <Label htmlFor="videoLink" className="text-slate-700">
                                            {showLabel(config.labels?.video, 'Video demo')}
                                        </Label>
                                        <div className="flex min-w-0 items-center gap-2">
                                            {form.videoLink && getLinkType(form.videoLink) && <LinkTypeBadge type={getLinkType(form.videoLink)} />}
                                            {videoTitle && <span className="max-w-[200px] truncate rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600" title={videoTitle}>{videoTitle}</span>}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <div className="relative flex-1">
                                            <Input
                                                id="videoLink" name="videoLink"
                                                value={form.videoLink} onChange={handleChange}
                                                placeholder="https://youtube.com/…"
                                                className="pl-9"
                                            />
                                            <Video className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                                        </div>
                                        {form.videoLink && (
                                            <Dialog>
                                                <DialogTrigger asChild>
                                                    <Button
                                                        type="button" variant="ghost" size="icon"
                                                        className="shrink-0 text-blue-600 hover:bg-blue-50 hover:text-blue-700"
                                                        aria-label="Xem trước video" title="Xem trước"
                                                    >
                                                        <MonitorPlay />
                                                    </Button>
                                                </DialogTrigger>
                                                <DialogContent className="max-w-4xl w-full h-[80vh] p-0 flex flex-col bg-black/90 border-0">
                                                    <DialogHeader className="sr-only">
                                                        <DialogTitle>Xem trước video</DialogTitle>
                                                    </DialogHeader>
                                                    <div className="flex-1 w-full overflow-hidden relative">
                                                        <iframe src={getEmbedUrl(form.videoLink, 'video')} className="w-full h-full absolute inset-0" frameBorder="0" allowFullScreen referrerPolicy="no-referrer" title="Xem trước" />
                                                    </div>
                                                </DialogContent>
                                            </Dialog>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Source Code */}
                            {config.includeSourceCode && (
                                <div className="space-y-1.5">
                                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                                        <Label htmlFor="sourceCodeLink" className="text-slate-700">{showLabel(config.labels?.sourceCode, 'Mã nguồn (GitHub/GitLab)')}</Label>
                                        <div className="flex items-center gap-2">
                                            {form.sourceCodeLink && getLinkType(form.sourceCodeLink) && (
                                                <LinkTypeBadge type={getLinkType(form.sourceCodeLink)} />
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <div className="relative flex-1">
                                            <Input
                                                id="sourceCodeLink" name="sourceCodeLink"
                                                value={form.sourceCodeLink} onChange={handleChange}
                                                placeholder="https://github.com/…"
                                                className="pl-9"
                                            />
                                            <LinkIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                                        </div>
                                        {form.sourceCodeLink && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="shrink-0 text-blue-600 hover:bg-blue-50 hover:text-blue-700"
                                                onClick={() => window.open(form.sourceCodeLink, '_blank')}
                                                aria-label="Mở mã nguồn trong tab mới"
                                                title="Mở trong tab mới"
                                            >
                                                <ExternalLink />
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Dynamic Resource Inputs */}
                            {topicConfig?.resourceRequirements?.map((req, idx) => {
                                const resourceValue = form.resources.find(r => r.label === req.label)?.url || '';

                                // Helper to extract filename
                                const getFilename = (url) => {
                                    if (!url) return null;
                                    try {
                                        const urlObj = new URL(url);
                                        const pathname = urlObj.pathname;
                                        const name = pathname.split('/').pop();
                                        return name.length > 20 ? name.substring(0, 20) + '…' : name;
                                    } catch { return null; }
                                };
                                const filename = getFilename(resourceValue);

                                return (
                                    <div key={idx} className="space-y-1.5">
                                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                                            <Label htmlFor={`resource-${idx}`} className="text-slate-700">
                                                {req.label}
                                                {!req.optional && <RequiredMark />}
                                                {req.type !== 'url' && <span className="ml-1 text-xs font-normal text-slate-400">({RESOURCE_TYPE_LABEL[req.type] ?? req.type})</span>}
                                                {req.optional && <span className="ml-2 text-xs font-normal italic text-slate-400">(không bắt buộc)</span>}
                                            </Label>
                                            <div className="flex min-w-0 items-center gap-2">
                                                {resourceValue && getLinkType(resourceValue) && <LinkTypeBadge type={getLinkType(resourceValue)} />}
                                                {filename && <span className="max-w-[150px] truncate rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-600" title={resourceValue}>{filename}</span>}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <div className="relative flex-1">
                                                <Input
                                                    id={`resource-${idx}`}
                                                    aria-required={!req.optional}
                                                    value={resourceValue}
                                                    onChange={(e) => {
                                                        const val = e.target.value;
                                                        setForm(prev => {
                                                            const newResources = prev.resources.filter(r => r.label !== req.label);
                                                            if (val) {
                                                                newResources.push({ label: req.label, url: val, type: req.type });
                                                            }
                                                            return { ...prev, resources: newResources };
                                                        });
                                                    }}
                                                    placeholder={`Liên kết tới ${req.label}…`}
                                                    className="pl-9"
                                                />
                                                {/* Icon Mapping */}
                                                {req.type === 'video' ? <Video className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" /> :
                                                    req.type === 'image' ? <ImageIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" /> :
                                                        (req.type === 'pdf' || req.type === 'doc') ? <FileText className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" /> :
                                                            req.type === 'presentation' ? <Presentation className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-amber-500" /> :
                                                                <LinkIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />}
                                            </div>

                                            {/* Preview Button (Right of Input) */}
                                            {(req.type === 'pdf' || req.type === 'doc' || req.type === 'image' || req.type === 'presentation') && (
                                                <Dialog>
                                                    <DialogTrigger asChild>
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            disabled={!resourceValue}
                                                            className={cn('shrink-0', !resourceValue ? 'text-slate-300' : 'text-blue-600 hover:bg-blue-50 hover:text-blue-700')}
                                                            title={`Xem trước ${req.label}`}
                                                            aria-label={`Xem trước ${req.label}`}
                                                        >
                                                            {req.type === 'image' ? <ImageIcon /> :
                                                                req.type === 'presentation' ? <Presentation /> :
                                                                    <FileText />}
                                                        </Button>
                                                    </DialogTrigger>
                                                    {resourceValue && (
                                                        <DialogContent className={`border-0 p-0 ${req.type === 'image' ? 'bg-transparent shadow-none sm:max-w-3xl flex items-center justify-center' : 'bg-white sm:max-w-4xl h-[80vh] overflow-hidden'}`}>
                                                            <DialogTitle className="sr-only">Xem trước {req.label}</DialogTitle>

                                                            {req.type === 'pdf' && (
                                                                <div className="w-full h-full overflow-y-auto">
                                                                    <PDFPreview url={resourceValue} labels={PDF_LABELS} />
                                                                </div>
                                                            )}

                                                            {req.type === 'doc' && (
                                                                <div className="relative w-full h-full">
                                                                    <iframe
                                                                        src={getDocViewerUrl(resourceValue)}
                                                                        className="w-full h-full"
                                                                        frameBorder="0"
                                                                        referrerPolicy="no-referrer"
                                                                        title={`Xem trước ${req.label}`}
                                                                    />
                                                                    <div className="pointer-events-none absolute bottom-2 right-2 rounded bg-white/80 px-2 text-[10px] text-slate-500">
                                                                        Cần liên kết công khai
                                                                    </div>
                                                                </div>
                                                            )}

                                                            {req.type === 'presentation' && (
                                                                <div className="relative w-full h-full bg-black">
                                                                    <iframe
                                                                        src={getEmbedUrl(resourceValue, req.type)}
                                                                        className="w-full h-full"
                                                                        frameBorder="0"
                                                                        allowFullScreen
                                                                        referrerPolicy="no-referrer"
                                                                        title={`Xem trước ${req.label}`}
                                                                    />
                                                                </div>
                                                            )}

                                                            {req.type === 'image' && (
                                                                <div className="w-full h-full flex items-center justify-center">
                                                                    {isEmbeddable(resourceValue) ? (
                                                                        <div className="relative w-full h-full bg-black">
                                                                            <iframe
                                                                                src={getEmbedUrl(resourceValue, 'image')}
                                                                                className="w-full h-full"
                                                                                frameBorder="0"
                                                                                allowFullScreen
                                                                                referrerPolicy="no-referrer"
                                                                                title={`Xem trước ${req.label}`}
                                                                            />
                                                                        </div>
                                                                    ) : (
                                                                        /* eslint-disable-next-line @next/next/no-img-element */
                                                                        <img
                                                                            src={resourceValue}
                                                                            alt={`Xem trước ${req.label}`}
                                                                            className="max-h-[85vh] max-w-full rounded-lg shadow-2xl"
                                                                        />
                                                                    )}
                                                                </div>
                                                            )}
                                                        </DialogContent>
                                                    )}
                                                </Dialog>
                                            )}
                                        </div>
                                    </div>

                                );
                            })}
                        </div>
                    </section>

                    {/* Additional Materials */}
                    {config.includeMaterials && (
                        <section className="space-y-3">
                            <SectionTitle icon={Paperclip}>{showLabel(config.labels?.materials, 'Tài liệu bổ sung')}</SectionTitle>
                            <div className="ui-subtle space-y-3 p-4">
                                {additionalMaterials.map((mat, idx) => (
                                    <div key={idx} className="flex items-start gap-2">
                                        <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-3">
                                            <Input
                                                value={mat.label}
                                                onChange={(e) => handleMaterialChange(idx, 'label', e.target.value)}
                                                placeholder="Nhãn (ví dụ: Báo cáo)"
                                                aria-label={`Nhãn tài liệu ${idx + 1}`}
                                            />
                                            <Input
                                                value={mat.url}
                                                onChange={(e) => handleMaterialChange(idx, 'url', e.target.value)}
                                                placeholder="URL"
                                                aria-label={`URL tài liệu ${idx + 1}`}
                                                className="sm:col-span-2"
                                            />
                                        </div>
                                        <Button
                                            type="button" variant="ghost" size="icon"
                                            onClick={() => removeMaterial(idx)}
                                            className="shrink-0 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                            aria-label={`Gỡ tài liệu ${idx + 1}`}
                                            title="Gỡ"
                                        >
                                            <X />
                                        </Button>
                                    </div>
                                ))}
                                <Button type="button" variant="outline" size="sm" onClick={addMaterial} className="w-full border-dashed text-slate-600 hover:text-slate-900">
                                    <Plus /> Thêm mục
                                </Button>
                            </div>
                        </section>
                    )}
                </div>



            </div>

            {/* Footer Actions */}
            <div className="flex flex-col gap-3 border-t border-slate-200/70 bg-white/40 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
                <p className="text-xs text-slate-500">
                    <span className="text-red-500">*</span> Trường bắt buộc
                </p>
                <Button type="submit" size="lg" disabled={submitting} className="w-full sm:w-auto">
                    {submitting
                        ? <><Loader2 className="animate-spin" /> Đang lưu…</>
                        : (existingSubmission ? 'Cập nhật bài nộp' : 'Nộp bài')}
                </Button>
            </div>
        </form>
    );
}
