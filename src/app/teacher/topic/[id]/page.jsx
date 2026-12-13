'use client'

import { useEffect, useState, useMemo } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import FeedbackModal from '@/components/ui/FeedbackModal'
import PresetManager from '@/components/teacher/PresetManager'
import EvaluationEditor from '@/components/teacher/EvaluationEditor'
import EmailPeople from '@/components/teacher/EmailPeople'
import { ExhibitionsPanel } from '@/components/teacher/ExhibitionsPanel'
import { showLabel } from '@/lib/submissionLabels'
import { scoreKeyClashes } from '@/lib/rubricScoring'
import { checkScoringEdit, formTitle, formUsage, scoringForm, specialSwitchMessage, specialSwitchReviews } from '@/lib/rubricGuard'
import { PageHeader } from '@/components/app/PageHeader'
import { Panel } from '@/components/app/Panel'
import { EmptyState } from '@/components/app/EmptyState'
import { LoadingState } from '@/components/app/LoadingState'
import { FileField } from '@/components/app/FileField'
import { ExternalLink, Video, FileText, ImageIcon, Calendar, Clock, Edit3, LayoutGrid, List, Search, Plus, X, AlertTriangle, Trash2, Share2, Download, Copy, Link2, Upload, FolderOpen, Users, Code2, MessageSquare, Printer } from 'lucide-react'
import { getGoogleDriveDirectLink, getGoogleDrivePreviewLink } from '@/lib/utils'

// Display labels only: the stored values (url, pdf, …) stay in English because code compares them.
const RESOURCE_TYPE_LABEL = {
  url: 'Liên kết',
  pdf: 'PDF',
  image: 'Hình ảnh',
  video: 'Video',
  presentation: 'Bài thuyết trình',
}

const selectClass =
  'h-9 w-full rounded-md border border-input bg-white/75 px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'

// A local datetime-local value ("2026-12-05T14:30") for a stored date.
const toLocalInput = (value) => {
  if (!value) return ''
  const d = new Date(value)
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

/**
 * The edit form for a topic as it was saved. It works on a deep copy: the editors change some
 * nested objects in place, which used to change the read-only panels while typing, and
 * "Hủy chỉnh sửa" rebuilds the form from here so a cancelled edit is really dropped.
 */
function editFormFrom(savedTopic) {
  const topic = JSON.parse(JSON.stringify(savedTopic))

  // Auto-migrate Logic
  let presConfig = topic.presentationConfig || { durationPerProject: 10, gradingRubric: [], gradingType: 'survey', surveyQuestions: [], surveyWeight: 1, specialEvaluationConfig: { weight: 1 } };

  if ((!presConfig.gradingType || presConfig.gradingType === 'rubric') && presConfig.gradingRubric?.length > 0 && (!presConfig.surveyQuestions || presConfig.surveyQuestions.length === 0)) {
    // Migrate Rubric to Survey
    const newSurvey = presConfig.gradingRubric.map(r => ({
      type: 'scale',
      question: r.label,
      scaleConfig: { min: 1, max: r.maxScore || 10, minLabel: 'Kém', maxLabel: 'Xuất sắc' }
    }));
    presConfig = { ...presConfig, gradingType: 'survey', surveyQuestions: newSurvey };
  } else if (!presConfig.gradingType) {
    presConfig.gradingType = 'survey';
  }

  return {
    title: topic.title,
    description: topic.description,
    submissionDeadline: toLocalInput(topic.submissionDeadline),
    presentationDate: toLocalInput(topic.presentationDate),
    submissionConfig: {
      ...{
        includeSourceCode: false, includeThumbnail: false, includeMaterials: false, includeGroupName: false, includeVideo: true, includePresentation: true,
        labels: { sourceCode: 'Source Code', thumbnail: 'Thumbnail', materials: 'Additional Materials', groupName: 'Group Name', video: 'Demo Video', presentation: 'Presentation Slides' }
      },
      ...(topic.submissionConfig || {})
    },
    resourceRequirements: topic.resourceRequirements || [],
    presentationConfig: presConfig,
    classId: topic.classId || ''
  }
}

export default function TopicDetailPage() {
  const { id } = useParams()
  const { data: session, status } = useSession()
  const router = useRouter()

  const [topic, setTopic] = useState(null)
  const [classes, setClasses] = useState([])
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // UI Feedback State
  const [feedback, setFeedback] = useState({ isOpen: false, type: 'info', title: '', message: '' });
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, message: '', onConfirm: null });
  // The project CSV waiting to be confirmed. Clearing it clears the file picker too, so the same
  // (corrected) file can be chosen again.
  const [csvName, setCsvName] = useState('');
  // Closing the confirmation without confirming also lets go of that CSV.
  const dismissConfirm = () => {
    setConfirmModal(p => ({ ...p, isOpen: false }));
    setCsvName('');
  };

  const [form, setForm] = useState({
    projectName: '',
    groupNumber: '',
  })

  // View & Filter State
  const [viewMode, setViewMode] = useState('grid') // 'grid' | 'table'
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState('newest') // 'newest' | 'oldest' | 'name' | 'group'

  // Edit State
  const [showEdit, setShowEdit] = useState(false);
  const [editForm, setEditForm] = useState({
    title: '', description: '', submissionDeadline: '', presentationDate: '',
    submissionConfig: {
      includeSourceCode: false, includeThumbnail: false, includeMaterials: false, includeGroupName: false, includeVideo: true, includePresentation: true,
      labels: { sourceCode: 'Source Code', thumbnail: 'Thumbnail', materials: 'Additional Materials', groupName: 'Group Name', video: 'Demo Video', presentation: 'Presentation Slides' }
    },
    resourceRequirements: [],
    presentationConfig: { durationPerProject: 10, questionDuration: 5, breakDuration: 2, gradingRubric: [], completionMessage: '', defaultResource: 'presentation', gradingType: 'rubric', surveyQuestions: [] },
    classId: ''
  });

  const [selectedProject, setSelectedProject] = useState(null);
  const [showAddProject, setShowAddProject] = useState(false);

  // Sharing State
  const [isOwner, setIsOwner] = useState(false);
  const [invitedTeachers, setInvitedTeachers] = useState([]);
  const [showShareDialog, setShowShareDialog] = useState(false);

  // Reviews already scored with the topic's forms (src/lib/rubricGuard.js), read each time the
  // settings open, and again when the server refuses a save because reviews came in meanwhile:
  // the editors lock what would move those scores and list what a rename carries.
  const [usage, setUsage] = useState(null);
  const [usageReload, setUsageReload] = useState(0);
  useEffect(() => {
    if (!showEdit || !isOwner || !id) { setUsage(null); return; }
    let live = true;
    fetch(`/api/teacher/topics/${id}/score-usage`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (live && data) setUsage(data); })
      .catch(() => {});
    return () => { live = false; };
  }, [showEdit, isOwner, id, usageReload]);
  const scoredForms = useMemo(() => (usage && topic ? formUsage(topic.presentationConfig, usage) : null), [usage, topic]);
  const savedForms = useMemo(() => (topic ? {
    survey: scoringForm(topic.presentationConfig, 'survey'),
    special: scoringForm(topic.presentationConfig, 'special'),
  } : null), [topic]);
  // Reviews that switching the special evaluation would read with another form: it stays as saved.
  const lockingReviews = usage && topic ? specialSwitchReviews(topic.presentationConfig, usage) : 0;

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login')
      return
    }
    if (status === 'authenticated' && session?.user.role !== 'teacher') {
      router.replace('/')
      return
    }
  }, [status, session, router])

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [resTopic, resClasses] = await Promise.all([
          fetch(`/api/teacher/topics/${id}`),
          fetch('/api/teacher/classes')
        ]);

        const dataTopic = await resTopic.json();

        if (resClasses.ok) {
          setClasses(await resClasses.json());
        }

        if (resTopic.ok) {
          console.log('Topic Permissions:', { isOwner: dataTopic.isOwner, invited: dataTopic.topic.invitedTeachers });
          setTopic(dataTopic.topic)
          setProjects(dataTopic.projects)
          setIsOwner(dataTopic.isOwner !== false);
          setInvitedTeachers(dataTopic.topic.invitedTeachers || []);

          // Populate edit form
          setEditForm(editFormFrom(dataTopic.topic));
        } else {
          setError(dataTopic.error || 'Không tải được chủ đề. Vui lòng thử lại.')
        }
      } finally {
        setLoading(false)
      }
    }
    if (id) fetchData()
  }, [id])

  // Filter & Sort Logic
  const filteredProjects = useMemo(() => {
    let result = [...projects];

    // Search
    if (searchQuery) {
      const lowerQ = searchQuery.toLowerCase();
      result = result.filter(p =>
        p.projectName?.toLowerCase().includes(lowerQ) ||
        p.groupNumber?.toString().includes(lowerQ) ||
        p.members?.some(m => m.name.toLowerCase().includes(lowerQ) || m.email.toLowerCase().includes(lowerQ))
      );
    }

    // Sort
    result.sort((a, b) => {
      if (sortBy === 'newest') return new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0);
      if (sortBy === 'oldest') return new Date(a.submittedAt || 0) - new Date(b.submittedAt || 0);
      if (sortBy === 'name') return (a.projectName || '').localeCompare(b.projectName || '');
      if (sortBy === 'group') return (a.groupNumber || 999) - (b.groupNumber || 999);
      return 0;
    });

    return result;
  }, [projects, searchQuery, sortBy]);

  // The teacher's own items (poster, báo cáo…) in the edit form.
  const addRequirement = () => setEditForm(p => ({ ...p, resourceRequirements: [...(p.resourceRequirements || []), { label: '', type: 'url', optional: false }] }));
  const updateRequirement = (idx, patch) => setEditForm(p => ({ ...p, resourceRequirements: p.resourceRequirements.map((r, i) => (i === idx ? { ...r, ...patch } : r)) }));
  const removeRequirement = (idx) => setEditForm(p => ({ ...p, resourceRequirements: p.resourceRequirements.filter((_, i) => i !== idx) }));

  const handleUpdateTopic = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      // Rows left without a name are dropped. Two items may not share a name: a student's answer is
      // stored under the name, so both rows would show and overwrite the same answer.
      const resourceRequirements = (editForm.resourceRequirements || []).filter(r => r.label?.trim());
      const names = resourceRequirements.map(r => r.label.trim().toLocaleLowerCase('vi'));
      const repeated = resourceRequirements.find((r, i) => names.indexOf(names[i]) !== i);
      if (repeated) {
        setFeedback({ isOpen: true, type: 'error', title: 'Trùng tên mục', message: `Có hai mục tự thêm cùng tên “${repeated.label.trim()}”. Đổi tên một mục rồi lưu lại.` });
        return;
      }
      // Same rule for grading criteria: a review stores each score under the criterion's name.
      const clash = scoreKeyClashes(editForm.presentationConfig?.surveyQuestions)[0]
        ?? scoreKeyClashes(editForm.presentationConfig?.specialEvaluationConfig?.surveyQuestions)[0];
      if (clash !== undefined) {
        setFeedback({ isOpen: true, type: 'error', title: 'Trùng tên tiêu chí', message: `Có hai tiêu chí cùng tên “${clash}”. Điểm được lưu theo tên tiêu chí nên chúng sẽ ghi đè điểm của nhau. Đổi tên một tiêu chí rồi lưu lại.` });
        return;
      }
      const payload = {
        ...editForm,
        resourceRequirements,
        submissionDeadline: editForm.submissionDeadline ? new Date(editForm.submissionDeadline).toISOString() : '',
        presentationDate: editForm.presentationDate ? new Date(editForm.presentationDate).toISOString() : ''
      };
      // Scores already given (src/lib/rubricGuard.js): the server has the last word, this only
      // says so before sending, and asks before stored scores are renamed.
      if (usage && topic) {
        const check = checkScoringEdit(topic.presentationConfig, editForm.presentationConfig, usage);
        if (check.refused.length) {
          setFeedback({ isOpen: true, type: 'error', title: 'Không lưu được', message: check.refused.join(' ') });
          return;
        }
        if (check.renames.length) {
          const list = check.renames.map(r => `“${r.from}” → “${r.to}” (${r.reviews} lượt chấm)`).join('; ');
          setConfirmModal({
            isOpen: true,
            message: `Lưu sẽ đổi tên tiêu chí trong các lượt chấm đã có, điểm giữ nguyên: ${list}.`,
            onConfirm: () => {
              setConfirmModal({ isOpen: false, message: '', onConfirm: null });
              saveTopic(payload, check.renames.length);
            },
          });
          return;
        }
      }
      await saveTopic(payload, 0);
    } catch (err) {
      console.error(err);
      setFeedback({ isOpen: true, type: 'error', title: 'Lỗi', message: 'Đã có lỗi xảy ra. Vui lòng thử lại.' });
    } finally {
      setSaving(false);
    }
  };

  const saveTopic = async (payload, renamedCount) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/teacher/topics/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok) {
        setTopic(data);
        setEditForm(editFormFrom(data));
        setShowEdit(false);
        setFeedback({
          isOpen: true, type: 'success', title: 'Đã lưu',
          message: renamedCount ? `Đã cập nhật cài đặt chủ đề và đổi tên ${renamedCount} tiêu chí trong các lượt chấm đã có.` : 'Đã cập nhật cài đặt chủ đề.',
        });
      } else {
        // 409: the forms got reviews since the settings opened; reload the counts so the editors lock.
        if (res.status === 409) setUsageReload((n) => n + 1);
        setFeedback({ isOpen: true, type: 'error', title: 'Không lưu được', message: data.error || 'Không cập nhật được chủ đề. Vui lòng thử lại.' });
      }
    } catch (err) {
      console.error(err);
      setFeedback({ isOpen: true, type: 'error', title: 'Lỗi', message: 'Đã có lỗi xảy ra. Vui lòng thử lại.' });
    } finally {
      setSaving(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const payload = {
        projectName: form.projectName,
        groupNumber: form.groupNumber ? Number(form.groupNumber) : undefined,
      }
      const res = await fetch(`/api/teacher/topics/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Không thêm được dự án. Vui lòng thử lại.')
      }
      setProjects((prev) => [...prev, data])
      setForm({ projectName: '', groupNumber: '' })
      setShowAddProject(false); // Close modal
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  // Countdown Logic
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const getCountdown = (targetDate) => {
    if (!targetDate) return null;
    const end = new Date(targetDate);
    const diff = end - now;
    if (diff <= 0) return null;

    const d = Math.floor(diff / (1000 * 60 * 60 * 24));
    const h = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const m = Math.floor((diff / 1000 / 60) % 60);
    const s = Math.floor((diff / 1000) % 60);

    if (d > 0) {
      return <span className="text-4xl font-bold tabular-nums text-slate-400">{d}<span className="ml-1 text-base font-semibold">ngày</span></span>;
    }
    if (h > 0) {
      return <span className="text-4xl font-bold tabular-nums text-amber-500">{h}<span className="ml-1 text-base font-semibold">giờ</span></span>;
    }
    return <span className="text-3xl font-bold tabular-nums text-red-500">{m}<span className="ml-1 text-base font-semibold">phút</span> {s}<span className="ml-1 text-base font-semibold">giây</span></span>;
  };

  // Invite Handlers
  const handleUpdateInvites = async (newInvites) => {
    try {
      const res = await fetch(`/api/teacher/topics/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invitedTeachers: newInvites }),
      });
      if (res.ok) {
        setInvitedTeachers(newInvites);
        setFeedback({ isOpen: true, type: 'success', title: 'Đã cập nhật', message: 'Đã lưu danh sách giảng viên được mời.' });
        setShowShareDialog(false);
      } else {
        throw new Error('Không cập nhật được danh sách mời. Vui lòng thử lại.');
      }
    } catch (err) {
      setFeedback({ isOpen: true, type: 'error', title: 'Lỗi', message: err.message });
    }
  };

  if (loading) return <LoadingState fullPage label="Đang tải chủ đề…" />
  if (!topic) return (
    <>
      <PageHeader title="Không mở được chủ đề" back={{ href: '/teacher/topics', label: 'Chủ đề' }} />
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">
        {error || 'Không tìm thấy chủ đề.'}
      </div>
    </>
  )

  return (
    <div className="space-y-6">
      {/* Header Section */}
      <PageHeader
        className="mb-0"
        title={topic.title}
        description={topic.description}
        back={{ href: '/teacher/topics', label: 'Chủ đề' }}
        actions={
          <>
            {isOwner ? (
              <>
                <Button variant="outline" onClick={() => setShowShareDialog(true)}>
                  <Share2 />
                  Chia sẻ chủ đề
                </Button>
                <Button
                  variant={showEdit ? 'secondary' : 'outline'}
                  onClick={() => {
                    // Cancelling drops what was typed; it used to stay and could be saved later.
                    if (showEdit) setEditForm(editFormFrom(topic));
                    setShowEdit(!showEdit);
                  }}
                  aria-expanded={showEdit}
                >
                  <Edit3 />
                  {showEdit ? 'Hủy chỉnh sửa' : 'Sửa chủ đề'}
                </Button>
              </>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-200">
                <AlertTriangle className="h-3.5 w-3.5" /> Chỉ xem
              </span>
            )}
            <Button variant="outline" onClick={() => window.open(`/api/topic/${id}/export-scores`, '_blank')}>
              <Download /> Xuất điểm
            </Button>
            <Button variant="outline" onClick={() => router.push(`/teacher/topic/${id}/paper`)}>
              <Printer /> In phiếu chấm
            </Button>
            <Button onClick={() => router.push(`/presentation/${id}`)}>
              <Video /> Trình chiếu
            </Button>
          </>
        }
      />

      {/* Edit Form (Collapsible) */}
      {
        showEdit && (
          <Panel
            title="Cài đặt chủ đề"
            description="Thông tin chung, cách chấm điểm và đánh giá riêng của người chấm được chỉ định."
            icon={Edit3}
          >
            <form onSubmit={handleUpdateTopic} className="space-y-4">
              <Tabs defaultValue="general" className="w-full">
                <TabsList className="mb-4 grid h-auto w-full grid-cols-3 bg-white/60 ring-1 ring-white/70">
                  <TabsTrigger value="general" className="whitespace-normal">Thông tin chung</TabsTrigger>
                  <TabsTrigger value="scoring" className="whitespace-normal">Chấm điểm</TabsTrigger>
                  <TabsTrigger value="targeted" className="whitespace-normal">Đánh giá riêng</TabsTrigger>
                </TabsList>

                <TabsContent value="general" className="space-y-4">
                  {/* Row 1: Basic Info */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div className="space-y-1.5 md:col-span-2">
                      <Label htmlFor="edit-title">Tên chủ đề</Label>
                      <Input id="edit-title" value={editForm.title} onChange={e => setEditForm({ ...editForm, title: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-class">Lớp học liên kết</Label>
                      <select id="edit-class" value={editForm.classId} onChange={e => setEditForm({ ...editForm, classId: e.target.value })} className={selectClass}>
                        <option value="">— Không giới hạn lớp —</option>
                        {classes.map(cls => (<option key={cls._id} value={cls._id}>{cls.name}</option>))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="edit-description">Mô tả</Label>
                    <Input id="edit-description" value={editForm.description} onChange={e => setEditForm({ ...editForm, description: e.target.value })} />
                  </div>

                  {/* Row 2: Dates */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-deadline">Hạn nộp</Label>
                      <Input id="edit-deadline" type="datetime-local" value={editForm.submissionDeadline} onChange={e => setEditForm({ ...editForm, submissionDeadline: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-presentation-date">Ngày thuyết trình</Label>
                      <Input id="edit-presentation-date" type="datetime-local" value={editForm.presentationDate} onChange={e => setEditForm({ ...editForm, presentationDate: e.target.value })} />
                    </div>
                  </div>

                  {/* Row 3: comments and guest scoring | timings */}
                  <div className="grid grid-cols-1 gap-4 pt-2 lg:grid-cols-2">
                    <div className="ui-subtle space-y-4 p-4">
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <MessageSquare className="h-4 w-4 text-blue-600" /> Bình luận và chấm điểm
                      </h3>
                      <div className="flex flex-wrap gap-x-5 gap-y-2">
                        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                          <input type="checkbox" className="rounded text-blue-600 focus:ring-blue-500" checked={editForm.presentationConfig?.allowComments ?? true} onChange={(e) => setEditForm(p => ({ ...p, presentationConfig: { ...p.presentationConfig, allowComments: e.target.checked } }))} />
                          <span>Cho phép bình luận</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                          <input type="checkbox" className="rounded text-blue-600 focus:ring-blue-500" checked={editForm.presentationConfig?.allowGuest ?? false} onChange={(e) => setEditForm(p => ({ ...p, presentationConfig: { ...p.presentationConfig, allowGuest: e.target.checked } }))} />
                          <span>Cho phép khách chấm điểm</span>
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Label htmlFor="edit-max-comments" className="font-normal text-slate-700">Số bình luận tối đa mỗi dự án</Label>
                        <Input id="edit-max-comments" type="number" min="0" value={editForm.presentationConfig?.maxCommentsPerProject ?? 0} onChange={(e) => setEditForm(p => ({ ...p, presentationConfig: { ...p.presentationConfig, maxCommentsPerProject: Number(e.target.value) } }))} className="h-8 w-20 text-sm" placeholder="0" />
                        <span className="text-xs text-slate-500">0 = không giới hạn</span>
                      </div>
                    </div>

                    <div className="ui-subtle p-4">
                      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <Clock className="h-4 w-4 text-blue-600" /> Thời lượng (phút)
                      </h3>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="edit-duration" className="text-xs text-slate-500">Mỗi dự án</Label>
                          <Input id="edit-duration" type="number" min="1" value={editForm.presentationConfig?.durationPerProject || 10} onChange={(e) => setEditForm(p => ({ ...p, presentationConfig: { ...p.presentationConfig, durationPerProject: Number(e.target.value) } }))} className="h-8" />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="edit-question-duration" className="text-xs text-slate-500">Hỏi đáp</Label>
                          <Input id="edit-question-duration" type="number" min="0" value={editForm.presentationConfig?.questionDuration || 5} onChange={(e) => setEditForm(p => ({ ...p, presentationConfig: { ...p.presentationConfig, questionDuration: Number(e.target.value) } }))} className="h-8" />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="edit-break-duration" className="text-xs text-slate-500">Nghỉ giữa lượt</Label>
                          <Input id="edit-break-duration" type="number" min="0" value={editForm.presentationConfig?.breakDuration || 2} onChange={(e) => setEditForm(p => ({ ...p, presentationConfig: { ...p.presentationConfig, breakDuration: Number(e.target.value) } }))} className="h-8" />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Row 4: what students hand in. The built-in items, then the teacher's own (poster, báo cáo…). */}
                  <div className="ui-subtle space-y-4 p-4">
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <FileText className="h-4 w-4 text-blue-600" /> Mục sinh viên cần nộp
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">Đánh dấu mục cần nộp; ô bên cạnh là nhãn sinh viên nhìn thấy.</p>
                    </div>

                    <div className="grid gap-x-8 gap-y-2 xl:grid-cols-2">
                      {/* Source Code */}
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex min-w-[150px] cursor-pointer items-center gap-1.5 text-sm text-slate-700">
                          <input type="checkbox" checked={editForm.submissionConfig.includeSourceCode} onChange={(e) => setEditForm(p => ({ ...p, submissionConfig: { ...p.submissionConfig, includeSourceCode: e.target.checked } }))} className="rounded" />
                          Mã nguồn
                        </label>
                        <Input aria-label="Nhãn hiển thị cho mục mã nguồn" className="h-8 w-48 text-xs" placeholder="Nhãn hiển thị" value={showLabel(editForm.submissionConfig.labels?.sourceCode, 'Mã nguồn')} onChange={(e) => setEditForm(p => ({ ...p, submissionConfig: { ...p.submissionConfig, labels: { ...p.submissionConfig.labels, sourceCode: e.target.value } } }))} />
                      </div>

                      {/* Thumbnail */}
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex min-w-[150px] cursor-pointer items-center gap-1.5 text-sm text-slate-700">
                          <input type="checkbox" checked={editForm.submissionConfig.includeThumbnail} onChange={(e) => setEditForm(p => ({ ...p, submissionConfig: { ...p.submissionConfig, includeThumbnail: e.target.checked } }))} className="rounded" />
                          Ảnh bìa
                        </label>
                        <Input aria-label="Nhãn hiển thị cho mục ảnh bìa" className="h-8 w-48 text-xs" placeholder="Nhãn hiển thị" value={showLabel(editForm.submissionConfig.labels?.thumbnail, 'Ảnh bìa')} onChange={(e) => setEditForm(p => ({ ...p, submissionConfig: { ...p.submissionConfig, labels: { ...p.submissionConfig.labels, thumbnail: e.target.value } } }))} />
                      </div>

                      {/* Materials */}
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex min-w-[150px] cursor-pointer items-center gap-1.5 text-sm text-slate-700">
                          <input type="checkbox" checked={editForm.submissionConfig.includeMaterials} onChange={(e) => setEditForm(p => ({ ...p, submissionConfig: { ...p.submissionConfig, includeMaterials: e.target.checked } }))} className="rounded" />
                          Tài liệu bổ sung
                        </label>
                        <Input aria-label="Nhãn hiển thị cho mục tài liệu bổ sung" className="h-8 w-48 text-xs" placeholder="Nhãn hiển thị" value={showLabel(editForm.submissionConfig.labels?.materials, 'Tài liệu bổ sung')} onChange={(e) => setEditForm(p => ({ ...p, submissionConfig: { ...p.submissionConfig, labels: { ...p.submissionConfig.labels, materials: e.target.value } } }))} />
                      </div>

                      {/* Group Name */}
                      <div className="-ml-2 flex w-fit flex-wrap items-center gap-2 rounded-lg bg-blue-50 px-2 py-1">
                        <label className="flex min-w-[142px] cursor-pointer items-center gap-1.5 text-sm font-medium text-blue-700">
                          <input type="checkbox" checked={editForm.submissionConfig.includeGroupName} onChange={(e) => setEditForm(p => ({ ...p, submissionConfig: { ...p.submissionConfig, includeGroupName: e.target.checked } }))} className="rounded" />
                          Tên nhóm
                        </label>
                        <Input aria-label="Nhãn hiển thị cho mục tên nhóm" className="h-8 w-48 border-blue-200 bg-white text-xs text-blue-800" placeholder="Nhãn hiển thị" value={showLabel(editForm.submissionConfig.labels?.groupName, 'Nhóm')} onChange={(e) => setEditForm(p => ({ ...p, submissionConfig: { ...p.submissionConfig, labels: { ...p.submissionConfig.labels, groupName: e.target.value } } }))} />
                      </div>

                      {/* Video */}
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex min-w-[150px] cursor-pointer items-center gap-1.5 text-sm text-slate-700">
                          <input type="checkbox" checked={editForm.submissionConfig.includeVideo !== false} onChange={(e) => setEditForm(p => ({ ...p, submissionConfig: { ...p.submissionConfig, includeVideo: e.target.checked } }))} className="rounded" />
                          Video demo
                        </label>
                        <Input aria-label="Nhãn hiển thị cho mục video demo" className="h-8 w-48 text-xs" placeholder="Nhãn hiển thị" value={showLabel(editForm.submissionConfig.labels?.video, 'Video demo')} onChange={(e) => setEditForm(p => ({ ...p, submissionConfig: { ...p.submissionConfig, labels: { ...p.submissionConfig.labels, video: e.target.value } } }))} />
                      </div>

                      {/* Presentation */}
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex min-w-[150px] cursor-pointer items-center gap-1.5 text-sm text-slate-700">
                          <input type="checkbox" checked={editForm.submissionConfig.includePresentation !== false} onChange={(e) => setEditForm(p => ({ ...p, submissionConfig: { ...p.submissionConfig, includePresentation: e.target.checked } }))} className="rounded" />
                          Slide thuyết trình
                        </label>
                        <Input aria-label="Nhãn hiển thị cho mục slide thuyết trình" className="h-8 w-48 text-xs" placeholder="Nhãn hiển thị" value={showLabel(editForm.submissionConfig.labels?.presentation, 'Slide thuyết trình')} onChange={(e) => setEditForm(p => ({ ...p, submissionConfig: { ...p.submissionConfig, labels: { ...p.submissionConfig.labels, presentation: e.target.value } } }))} />
                      </div>
                    </div>

                    <div className="h-px bg-slate-200/70" />

                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Mục tự thêm</h4>
                          <p className="text-xs text-slate-500">Ví dụ: poster, cuốn báo cáo. Đặt tên mục và chọn loại tài liệu sinh viên nộp.</p>
                        </div>
                        <Button type="button" size="sm" variant="outline" onClick={addRequirement}>
                          <Plus /> Thêm mục
                        </Button>
                      </div>

                      {editForm.resourceRequirements?.map((req, idx) => (
                        <div key={idx} className="flex flex-wrap items-center gap-2">
                          <Input
                            aria-label={`Tên mục tự thêm ${idx + 1}`}
                            // A row just added has no name yet: put the cursor in it.
                            autoFocus={!req.label}
                            value={req.label}
                            onChange={(e) => updateRequirement(idx, { label: e.target.value })}
                            className="h-9 min-w-[10rem] flex-1"
                            placeholder="Tên mục, ví dụ: Poster"
                          />
                          <select
                            aria-label={`Loại tài liệu của mục ${idx + 1}`}
                            value={req.type || 'url'}
                            onChange={(e) => updateRequirement(idx, { type: e.target.value })}
                            className="h-9 w-44 rounded-md border border-input bg-white/75 px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                          >
                            {Object.entries(RESOURCE_TYPE_LABEL).map(([value, label]) => (
                              <option key={value} value={value}>{label}</option>
                            ))}
                          </select>
                          <label className="flex cursor-pointer items-center gap-1.5 text-sm text-slate-600">
                            <input type="checkbox" checked={req.optional || false} onChange={(e) => updateRequirement(idx, { optional: e.target.checked })} className="rounded" />
                            Không bắt buộc
                          </label>
                          <Button type="button" size="icon" variant="ghost" className="h-9 w-9 text-red-500 hover:bg-red-50 hover:text-red-600" aria-label={`Xóa mục ${idx + 1}`} title="Xóa mục" onClick={() => removeRequirement(idx)}>
                            <X />
                          </Button>
                        </div>
                      ))}
                      {!editForm.resourceRequirements?.length && <p className="text-xs italic text-slate-500">Chưa có mục tự thêm.</p>}
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="scoring" className="space-y-4">
                  <div className="space-y-6 pt-2">
                    <EvaluationEditor
                      title="Phương thức chấm điểm (khảo sát)"
                      questions={editForm.presentationConfig?.surveyQuestions || []}
                      onChange={(newQs) => setEditForm(p => ({ ...p, presentationConfig: { ...p.presentationConfig, surveyQuestions: newQs, gradingType: 'survey' } }))}
                      scored={scoredForms?.survey}
                      savedForm={savedForms?.survey}
                      formTitle={formTitle(topic.presentationConfig, 'survey')}
                    />
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-survey-weight">Trọng số khảo sát thông thường</Label>
                      <Input
                        id="edit-survey-weight"
                        type="number"
                        min="0"
                        step="0.1"
                        value={editForm.presentationConfig?.surveyWeight ?? 1}
                        onChange={(e) => setEditForm(p => ({ ...p, presentationConfig: { ...p.presentationConfig, surveyWeight: Number(e.target.value) } }))}
                        className="w-32"
                      />
                      <p className="text-xs text-slate-500">Trọng số của phiếu chấm từ khán giả thông thường trong điểm cuối cùng.</p>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="targeted" className="space-y-4">
                  <div className="space-y-4 pt-2">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="font-semibold text-slate-900">Đánh giá riêng (tài khoản chỉ định)</h3>
                        <p className="text-sm text-slate-500">Bật một bảng khảo sát riêng cho những người chấm được chỉ định (giám khảo, giảng viên).</p>
                      </div>
                      <label className={`relative inline-flex shrink-0 items-center ${lockingReviews ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
                        <input
                          type="checkbox"
                          className="peer sr-only"
                          checked={editForm.presentationConfig?.specialEvaluationConfig?.enabled || false}
                          disabled={lockingReviews > 0}
                          aria-describedby={lockingReviews ? 'special-locked' : undefined}
                          onChange={(e) => setEditForm(p => ({ ...p, presentationConfig: { ...p.presentationConfig, specialEvaluationConfig: { ...(p.presentationConfig?.specialEvaluationConfig || {}), enabled: e.target.checked } } }))}
                        />
                        <span className="sr-only">Bật đánh giá riêng</span>
                        <div className="peer h-6 w-11 rounded-full bg-slate-200 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-slate-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-blue-600 peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400 peer-focus-visible:ring-offset-2"></div>
                      </label>
                    </div>
                    {lockingReviews > 0 && (
                      <p id="special-locked" className="text-xs text-amber-800">
                        {specialSwitchMessage(!!topic?.presentationConfig?.specialEvaluationConfig?.enabled, lockingReviews)}
                      </p>
                    )}

                    {editForm.presentationConfig?.specialEvaluationConfig?.enabled && (
                      <div className="space-y-5 rounded-xl border border-blue-100 bg-blue-50/50 p-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="edit-evaluator-emails">Người chấm được chỉ định</Label>
                          <p className="text-xs text-slate-500">Nhập địa chỉ email, cách nhau bằng dấu phẩy.</p>
                          <Textarea
                            id="edit-evaluator-emails"
                            className="font-mono"
                            rows={3}
                            placeholder="judge1@university.edu, teacher2@school.com"
                            value={editForm.presentationConfig?.specialEvaluationConfig?.evaluatorEmails?.join(', ') || ''}
                            onChange={(e) => {
                              const emails = e.target.value.split(',').map(s => s.trim());
                              setEditForm(p => ({ ...p, presentationConfig: { ...p.presentationConfig, specialEvaluationConfig: { ...(p.presentationConfig?.specialEvaluationConfig || {}), evaluatorEmails: emails } } }))
                            }}
                          />
                          <EmailPeople emails={editForm.presentationConfig?.specialEvaluationConfig?.evaluatorEmails} className="pt-1" />
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="edit-evaluator-weight">Trọng số của người chấm</Label>
                          <Input
                            id="edit-evaluator-weight"
                            type="number"
                            min="0"
                            step="0.1"
                            value={editForm.presentationConfig?.specialEvaluationConfig?.weight ?? 1}
                            onChange={(e) => setEditForm(p => ({ ...p, presentationConfig: { ...p.presentationConfig, specialEvaluationConfig: { ...(p.presentationConfig?.specialEvaluationConfig || {}), weight: Number(e.target.value) } } }))}
                            className="w-32 bg-white"
                          />
                          <p className="text-xs text-slate-500">Trọng số của nhóm người chấm này trong điểm cuối cùng.</p>
                        </div>

                        <div>
                          <EvaluationEditor
                            title="Câu hỏi khảo sát riêng"
                            questions={editForm.presentationConfig?.specialEvaluationConfig?.surveyQuestions || []}
                            onChange={(newQs) => setEditForm(p => ({ ...p, presentationConfig: { ...p.presentationConfig, specialEvaluationConfig: { ...(p.presentationConfig?.specialEvaluationConfig || {}), surveyQuestions: newQs } } }))}
                            scored={scoredForms?.special}
                            savedForm={savedForms?.special}
                            formTitle={formTitle(topic.presentationConfig, 'special')}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </TabsContent>
              </Tabs>
              <Button type="submit" disabled={saving} className="mt-4 w-full sm:w-auto">Lưu thay đổi</Button>
            </form>
          </Panel>
        )
      }

      {/* Info Grid */}
      <div className="grid gap-5 md:grid-cols-2">
        <Panel>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100"><Clock className="h-5 w-5" /></span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Hạn nộp</p>
                <p className="mt-0.5 font-semibold text-slate-900">{topic.submissionDeadline ? new Date(topic.submissionDeadline).toLocaleString('vi-VN') : 'Chưa đặt'}</p>
              </div>
            </div>
            <div>
              {getCountdown(topic.submissionDeadline)}
            </div>
          </div>
        </Panel>
        <Panel>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600 ring-1 ring-cyan-100"><Calendar className="h-5 w-5" /></span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Ngày thuyết trình</p>
                <p className="mt-0.5 font-semibold text-slate-900">{topic.presentationDate ? new Date(topic.presentationDate).toLocaleString('vi-VN') : 'Chưa đặt'}</p>
              </div>
            </div>
            <div>
              {getCountdown(topic.presentationDate)}
            </div>
          </div>
        </Panel>
      </div>

      {/* Resources Info */}
      <Panel title="Tài liệu yêu cầu" description="Các tài liệu sinh viên cần nộp kèm bài." icon={FileText}>
        <div className="flex flex-wrap gap-3">
          {topic.resourceRequirements?.length > 0 ? (
            topic.resourceRequirements.map((req, i) => (
              <div key={i} className="ui-subtle flex items-center gap-2 px-3 py-1.5 text-sm text-slate-700">
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${req.type === 'video' ? 'bg-red-50 text-red-700 ring-red-200' : req.type === 'image' ? 'bg-cyan-50 text-cyan-700 ring-cyan-200' : 'bg-blue-50 text-blue-700 ring-blue-200'}`}>
                  {RESOURCE_TYPE_LABEL[req.type] ?? req.type}
                </span>
                <span className="font-medium">{req.label}</span>
                {req.optional && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">Không bắt buộc</span>}
              </div>
            ))
          ) : (
            <p className="text-sm text-slate-500">Chủ đề này không yêu cầu tài liệu riêng.</p>
          )}
        </div>
      </Panel>

      {/* Share & Import */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Liên kết nộp bài" description="Gửi liên kết này cho sinh viên để nộp bài cho chủ đề." icon={Link2}>
          <div className="flex gap-2">
            <Input readOnly aria-label="Liên kết nộp bài" value={`${window.location.origin}/student/submit-project/${id}`} />
            <Button variant="outline" onClick={() => {
              navigator.clipboard.writeText(`${window.location.origin}/student/submit-project/${id}`);
              setFeedback({ isOpen: true, type: 'success', title: 'Đã sao chép', message: 'Đã sao chép liên kết nộp bài.' });
            }}><Copy /> Sao chép</Button>
          </div>
        </Panel>

        <Panel title="Nhập dự án từ CSV" description="Thêm nhiều dự án cùng lúc từ một tệp CSV." icon={Upload}>
          <div className="mb-4 space-y-1 text-xs text-slate-500">
            <p>Thứ tự cột (dòng đầu tiên là dòng tiêu đề, như trong tệp mẫu):</p>
            <p className="break-words font-mono text-slate-700">
              Group #, Group Name, Project Name, Members (emails separated by ;)
              {editForm.submissionConfig?.includeVideo ? ', Video Link' : ''}
              {editForm.submissionConfig?.includePresentation ? ', Presentation Link' : ''}
              {editForm.submissionConfig?.includeSourceCode ? ', Source Code' : ''}
              {editForm.submissionConfig?.includeThumbnail ? ', Thumbnail URL' : ''}
              {editForm.resourceRequirements?.length > 0 ? ', ' + editForm.resourceRequirements.map(r => r.label).join(', ') : ''}
            </p>
            <p className="text-amber-700">Không dùng dấu phẩy trong tên. Dùng dấu chấm phẩy (;) để ngăn cách nhiều email.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor="csvFile">Chọn tệp CSV</Label>
              <FileField id="csvFile" accept=".csv" fileName={csvName} onChange={(e) => {
                const file = e.target.files[0]; if (!file) return;
                setCsvName(file.name);
                const reader = new FileReader();
                reader.onload = async (evt) => {
                  let content = evt.target.result;
                  if (content.charCodeAt(0) === 0xFEFF) { content = content.slice(1); }
                  const lines = content.split('\n').filter(l => l.trim());
                  // The first line is a header when it names the columns: the template's English names
                  // ("…Name…"), or the teacher's own ("Nhóm", "STT", …). A project line starts with its
                  // group number, or with nothing.
                  const firstCell = (lines[0] || '').split(',')[0].trim().replace(/^"|"$/g, '');
                  const hasHeader = lines.length > 0 && (
                    lines[0].toLowerCase().includes('name') || (firstCell !== '' && isNaN(parseInt(firstCell, 10)))
                  );
                  const startIdx = hasHeader ? 1 : 0;

                  const projectsToImport = lines.slice(startIdx).map(line => {
                    const parts = line.split(',');
                    let colIdx = 4; // Start after Group#, GroupName, ProjName, Members

                    const project = {
                      groupNumber: parseInt(parts[0]?.trim()) || undefined,
                      groupName: parts[1]?.trim(),
                      projectName: parts[2]?.trim(),
                      members: parts[3]?.trim()?.split(';').map(e => ({ email: e.trim() })) || []
                    };

                    if (editForm.submissionConfig?.includeVideo) {
                      project.videoLink = parts[colIdx++]?.trim();
                    }
                    if (editForm.submissionConfig?.includePresentation) {
                      const val = parts[colIdx++]?.trim();
                      project.presentationLink = val ? getGoogleDrivePreviewLink(val) : undefined;
                    }
                    if (editForm.submissionConfig?.includeSourceCode) {
                      project.sourceCodeLink = parts[colIdx++]?.trim();
                    }
                    if (editForm.submissionConfig?.includeThumbnail) {
                      const val = parts[colIdx++]?.trim();
                      project.thumbnailUrl = val ? getGoogleDriveDirectLink(val) : undefined;
                    }

                    // Parse Dynamic Resources
                    const dynamicResources = [];
                    if (editForm.resourceRequirements && editForm.resourceRequirements.length > 0) {
                      editForm.resourceRequirements.forEach((req) => {
                        const val = parts[colIdx++]?.trim();
                        if (val) {
                          let finalUrl = val;
                          if (req.type === 'image') finalUrl = getGoogleDriveDirectLink(val);
                          else if (req.type === 'presentation') finalUrl = getGoogleDrivePreviewLink(val);
                          else if (req.type === 'url') finalUrl = getGoogleDriveDirectLink(val);  // Keep as is for generic URLs or use Direct if beneficial

                          dynamicResources.push({
                            label: req.label,
                            type: req.type || 'url',
                            url: finalUrl
                          });
                        }
                      });
                    }
                    project.resources = dynamicResources;

                    return project;
                  }).filter(p => p.projectName);

                  // An empty file used to throw here; a file with no project lines asked to import 0.
                  if (projectsToImport.length === 0) {
                    setCsvName('');
                    setFeedback({ isOpen: true, type: 'warning', title: 'Không có dự án để nhập', message: 'Tệp không có dòng dự án nào. Kiểm tra lại thứ tự cột theo tệp mẫu.' });
                    return;
                  }

                  setConfirmModal({
                    isOpen: true,
                    message: `Nhập ${projectsToImport.length} dự án từ tệp CSV?`,
                    onConfirm: async () => {
                      setSaving(true);
                      try {
                        const res = await fetch(`/api/teacher/topics/${id}/import`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projects: projectsToImport }) });
                        if (res.ok) {
                          const d = await res.json();
                          setProjects(p => [...p, ...d.projects]);
                          setFeedback({ isOpen: true, type: 'success', title: 'Đã nhập', message: `Đã nhập ${d.projects.length} dự án.` });
                        } else {
                          const err = await res.json().catch(() => ({}));
                          setFeedback({ isOpen: true, type: 'error', title: 'Không nhập được', message: err.error || 'Không nhập được dự án. Vui lòng thử lại.' });
                        }
                      } catch {
                        setFeedback({ isOpen: true, type: 'error', title: 'Không nhập được', message: 'Không nhập được dự án. Vui lòng thử lại.' });
                      } finally {
                        setSaving(false);
                        setConfirmModal({ isOpen: false, message: '', onConfirm: null });
                        setCsvName('');
                      }
                    }
                  });
                }; reader.readAsText(file);
              }} />
            </div>
            <Button variant="outline" onClick={() => {
              let headers = "Group Number,Group Name,Project Name,Members (emails separated by ;)";
              let example = `1,Alpha Team,Solar System VR,alice@school.edu;bob@school.edu`;

              if (editForm.submissionConfig?.includeVideo) {
                headers += ",Video Link";
                example += ",https://youtu.be/...";
              }
              if (editForm.submissionConfig?.includePresentation) {
                headers += ",Presentation Link";
                example += ",https://docs.google.com/...";
              }
              if (editForm.submissionConfig?.includeSourceCode) {
                headers += ",Source Code Link";
                example += ",https://github.com/...";
              }
              if (editForm.submissionConfig?.includeThumbnail) {
                headers += ",Thumbnail URL";
                example += ",https://example.com/image.jpg";
              }

              if (editForm.resourceRequirements && editForm.resourceRequirements.length > 0) {
                headers += "," + editForm.resourceRequirements.map(r => r.label).join(",");
                example += "," + editForm.resourceRequirements.map(() => "https://example.com/resource").join(",");
              }

              const csvContent = "data:text/csv;charset=utf-8,%EF%BB%BF" + encodeURIComponent(headers + "\n" + example);
              const link = document.createElement("a");
              link.setAttribute("href", csvContent);
              link.setAttribute("download", "projects_dynamic_template.csv");
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
            }}>
              <FileText /> Tải CSV mẫu
            </Button>
          </div>
        </Panel>
      </div>

      {/* Exhibition sessions: public pages of one material of every group, scored apart from the live session (src/lib/exhibitions.js). */}
      <ExhibitionsPanel
        topicId={id}
        topic={topic}
        projects={projects}
        isOwner={isOwner}
        notify={(type, title, message) => setFeedback({ isOpen: true, type, title, message })}
      />

      {/* Projects List Section */}
      <section className="space-y-4">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Dự án của sinh viên</h2>
            <p className="mt-0.5 text-sm text-slate-500">{projects.length} dự án</p>
          </div>

          {/* Control Bar */}
          <div className="ui-panel flex w-full flex-col items-center gap-3 px-4 py-3 md:flex-row xl:w-auto">
            <div className="relative w-full md:flex-1 xl:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                aria-label="Tìm kiếm dự án"
                placeholder="Tìm dự án, nhóm, thành viên…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9"
              />
            </div>

            <div className="flex w-full flex-wrap items-center justify-between gap-2 md:w-auto md:justify-end">
              <div className="flex flex-1 gap-2 md:flex-none">
                <select
                  aria-label="Sắp xếp dự án"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="h-9 flex-1 rounded-md border border-input bg-white/75 px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring md:w-36"
                >
                  <option value="newest">Mới nhất</option>
                  <option value="oldest">Cũ nhất</option>
                  <option value="name">Tên dự án</option>
                  <option value="group">Số nhóm</option>
                </select>

                <div className="flex shrink-0 rounded-lg bg-white/60 p-1 ring-1 ring-slate-200/70">
                  <button
                    onClick={() => setViewMode('grid')}
                    className={`rounded-md p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${viewMode === 'grid' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
                    title="Dạng lưới"
                    aria-label="Dạng lưới"
                    aria-pressed={viewMode === 'grid'}
                  >
                    <LayoutGrid className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setViewMode('table')}
                    className={`rounded-md p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${viewMode === 'table' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
                    title="Dạng bảng"
                    aria-label="Dạng bảng"
                    aria-pressed={viewMode === 'table'}
                  >
                    <List className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {isOwner && (
                <Button onClick={() => { setError(''); setShowAddProject(true); }} className="shrink-0">
                  <Plus /> <span className="hidden sm:inline">Thêm dự án</span><span className="sm:hidden">Thêm</span>
                </Button>
              )}
            </div>
          </div>
        </div>

        {!filteredProjects.length ? (
          <EmptyState
            icon={searchQuery ? Search : FolderOpen}
            title={searchQuery ? 'Không có dự án nào khớp với tìm kiếm' : 'Chưa có dự án nào được nộp'}
            description={searchQuery ? 'Thử từ khóa khác hoặc xóa nội dung ô tìm kiếm.' : 'Gửi liên kết nộp bài cho sinh viên hoặc nhập danh sách dự án từ tệp CSV.'}
          />
        ) : (
          <>
            {viewMode === 'table' ? (
              /* TABLE VIEW */
              <Panel padded={false}>
                <div className="overflow-x-auto">
                  <table className="ui-table">
                    <thead>
                      <tr>
                        <th>Dự án</th>
                        <th>Nhóm</th>
                        <th>Thành viên</th>
                        <th>Ngày nộp</th>
                        <th>Liên kết</th>
                        <th className="text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredProjects.map((p) => (
                        <tr key={p._id}>
                          <td className="font-medium text-slate-900">
                            <div className="flex items-center gap-3">
                              <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-400" title={p.thumbnailUrl ? undefined : 'Chưa có ảnh bìa'}>
                                <ImageIcon className="h-4 w-4" />
                                {p.thumbnailUrl && (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img src={getGoogleDriveDirectLink(p.thumbnailUrl)} alt={p.projectName || "Ảnh bìa dự án"} className="absolute inset-0 h-full w-full rounded-md bg-white object-cover shadow-sm" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true; }} />
                                )}
                              </div>
                              {p.projectName}
                            </div>
                          </td>
                          <td>{p.groupNumber ?? '-'}</td>
                          <td>
                            <div className="flex flex-col gap-0.5">
                              {p.members?.map((m, i) => <span key={i} className="text-xs text-slate-600" title={m.email}>{m.name}</span>)}
                            </div>
                          </td>
                          <td className="whitespace-nowrap text-slate-500">{p.submittedAt ? new Date(p.submittedAt).toLocaleDateString('vi-VN') : '-'}</td>
                          <td>
                            <div className="flex gap-2">
                              {p.videoLink && <span title="Có video demo"><Video className="h-4 w-4 text-red-500" /><span className="sr-only">Có video demo</span></span>}
                              {p.presentationLink && <span title="Có slide thuyết trình"><FileText className="h-4 w-4 text-amber-600" /><span className="sr-only">Có slide thuyết trình</span></span>}
                            </div>
                          </td>
                          <td>
                            <div className="flex items-center justify-end gap-1">
                              <Button size="sm" variant="ghost" className="text-blue-700" onClick={() => setSelectedProject(p)}>Xem</Button>
                              {isOwner && (
                                <Button size="icon" variant="ghost" className="h-8 w-8 text-red-500 hover:bg-red-50 hover:text-red-600" aria-label={`Xóa dự án ${p.projectName || ''}`.trim()} title="Xóa dự án" onClick={() => {
                                  setConfirmModal({
                                    isOpen: true,
                                    message: `Bạn có chắc muốn xóa dự án "${p.projectName}"?`,
                                    onConfirm: async () => {
                                      const res = await fetch(`/api/teacher/topics/${id}/projects/${p._id}`, { method: 'DELETE' });
                                      if (res.ok) {
                                        setProjects(prev => prev.filter(proj => proj._id !== p._id));
                                        setFeedback({ isOpen: true, type: 'success', title: 'Đã xóa', message: 'Đã xóa dự án.' });
                                      } else {
                                        setFeedback({ isOpen: true, type: 'error', title: 'Lỗi', message: 'Không xóa được dự án. Vui lòng thử lại.' });
                                      }
                                      setConfirmModal({ isOpen: false, message: '', onConfirm: null });
                                    }
                                  });
                                }}>
                                  <Trash2 />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            ) : (
              /* GRID VIEW */
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {filteredProjects.map((p) => (
                  <div key={p._id} className="ui-panel group relative flex flex-col overflow-hidden">
                    {/* Thumbnail */}
                    <div className="relative h-40 bg-slate-100">
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-blue-50 to-cyan-50">
                        <ImageIcon className="h-12 w-12 text-blue-200" />
                      </div>
                      {p.thumbnailUrl && (
                        // A dead link hides itself and leaves the placeholder, not a broken-image icon.
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={getGoogleDriveDirectLink(p.thumbnailUrl)} alt={p.projectName} className="absolute inset-0 h-full w-full bg-white object-cover" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true; }} />
                      )}
                      {p.groupNumber && (
                        <div className="absolute right-2 top-2 rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-blue-700 shadow-sm backdrop-blur">
                          Nhóm {p.groupNumber}
                        </div>
                      )}
                    </div>

                    {/* Content */}
                    <div className="flex flex-1 flex-col p-4">
                      <h3 className="mb-1 truncate text-lg font-semibold text-slate-900" title={p.projectName}>{p.projectName}</h3>
                      <p className="mb-3 flex items-center gap-1 text-xs text-slate-500">
                        <Clock className="h-3 w-3" /> {new Date(p.submittedAt).toLocaleDateString('vi-VN')}
                      </p>

                      {/* Members Stack */}
                      <div className="mb-4 mt-auto">
                        <div className="flex -space-x-2 overflow-hidden py-1">
                          {p.members && p.members.length > 0 ? (
                            p.members.slice(0, 4).map((m, i) => (
                              <div key={i} className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700 ring-2 ring-white" title={m.name}>
                                {m.name.charAt(0)}
                              </div>
                            ))
                          ) : <span className="text-xs italic text-slate-500">Chưa có thành viên</span>}
                          {p.members && p.members.length > 4 && (
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-medium text-slate-500 ring-2 ring-white">
                              +{p.members.length - 4}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center justify-between gap-2 border-t border-slate-200/60 pt-3">
                        <div className="flex gap-2">
                          {p.videoLink && <span title="Có video demo"><Video className="h-4 w-4 text-red-400" /><span className="sr-only">Có video demo</span></span>}
                          {p.presentationLink && <span title="Có slide thuyết trình"><FileText className="h-4 w-4 text-amber-500" /><span className="sr-only">Có slide thuyết trình</span></span>}
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" onClick={() => setSelectedProject(p)}>
                            Xem chi tiết
                          </Button>
                          {isOwner && (
                            <Button size="icon" variant="ghost" className="h-8 w-8 text-red-500 hover:bg-red-50 hover:text-red-600" aria-label={`Xóa dự án ${p.projectName || ''}`.trim()} title="Xóa dự án" onClick={() => {
                              setConfirmModal({
                                isOpen: true,
                                message: `Bạn có chắc muốn xóa dự án "${p.projectName}"?`,
                                onConfirm: async () => {
                                  const res = await fetch(`/api/teacher/topics/${id}/projects/${p._id}`, { method: 'DELETE' });
                                  if (res.ok) {
                                    setProjects(prev => prev.filter(proj => proj._id !== p._id));
                                    setFeedback({ isOpen: true, type: 'success', title: 'Đã xóa', message: 'Đã xóa dự án.' });
                                  } else {
                                    setFeedback({ isOpen: true, type: 'error', title: 'Lỗi', message: 'Không xóa được dự án. Vui lòng thử lại.' });
                                  }
                                  setConfirmModal({ isOpen: false, message: '', onConfirm: null });
                                }
                              });
                            }}>
                              <Trash2 />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* Manual Add Project Modal */}
      <Dialog open={showAddProject} onOpenChange={setShowAddProject}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-slate-900">Thêm dự án thủ công</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="add-project-name">Tên dự án</Label>
              <Input
                id="add-project-name"
                value={form.projectName}
                onChange={handleChange}
                name="projectName"
                required
                placeholder="Ví dụ: Mô phỏng hệ Mặt Trời bằng VR"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="add-project-group">Số nhóm (không bắt buộc)</Label>
              <Input
                id="add-project-group"
                value={form.groupNumber}
                onChange={handleChange}
                name="groupNumber"
                type="number"
                placeholder="Ví dụ: 5"
              />
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowAddProject(false)}>Hủy</Button>
              <Button type="submit" disabled={saving}>Thêm dự án</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Detail Modal Re-use */}
      <Dialog open={!!selectedProject} onOpenChange={(open) => !open && setSelectedProject(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2 pr-6 text-xl font-bold text-slate-900">
              {selectedProject?.projectName}
              {(selectedProject?.groupNumber || selectedProject?.groupName) && (
                <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-200">
                  {[selectedProject.groupNumber && `Nhóm ${selectedProject.groupNumber}`, selectedProject.groupName].filter(Boolean).join(' · ')}
                </span>
              )}
            </DialogTitle>
          </DialogHeader>

          {selectedProject && (
            <div className="space-y-6">
              {/* Hero / Thumbnail */}
              {selectedProject.thumbnailUrl && (
                <div className="h-48 w-full overflow-hidden rounded-xl bg-slate-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={getGoogleDriveDirectLink(selectedProject.thumbnailUrl)} alt="Ảnh bìa dự án" className="h-full w-full object-cover" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.parentElement.hidden = true; }} />
                </div>
              )}

              {/* Team Members */}
              <div>
                <h3 className="mb-3 flex items-center gap-2 border-b border-slate-200 pb-2 font-semibold text-slate-900">
                  <Users className="h-4 w-4 text-blue-600" /> Thành viên nhóm
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {selectedProject.members && selectedProject.members.length > 0 ? selectedProject.members.map((m, i) => (
                    <div key={i} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-lg font-bold text-blue-700">
                        {m.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900">{m.name}</div>
                        <div className="truncate text-xs text-slate-500">{m.email}</div>
                      </div>
                    </div>
                  )) : <p className="text-sm italic text-slate-500">Chưa có thành viên nào.</p>}
                </div>
              </div>

              {/* Primary Links */}
              <div>
                <h3 className="mb-3 flex items-center gap-2 border-b border-slate-200 pb-2 font-semibold text-slate-900">
                  <Link2 className="h-4 w-4 text-blue-600" /> Liên kết chính
                </h3>
                <div className="flex flex-wrap gap-3">
                  {selectedProject.videoLink && (
                    <a href={selectedProject.videoLink} target="_blank" className="flex items-center gap-2 rounded-xl border border-red-100 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-100">
                      <Video className="h-5 w-5" /> Video demo
                      <ExternalLink className="h-3 w-3 opacity-50" />
                    </a>
                  )}
                  {selectedProject.presentationLink && (
                    <a href={selectedProject.presentationLink} target="_blank" className="flex items-center gap-2 rounded-xl border border-amber-100 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 transition-colors hover:bg-amber-100">
                      <FileText className="h-5 w-5" /> Slide
                      <ExternalLink className="h-3 w-3 opacity-50" />
                    </a>
                  )}
                  {selectedProject.sourceCodeLink && (
                    <a href={selectedProject.sourceCodeLink} target="_blank" className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-200">
                      <Code2 className="h-5 w-5" /> Mã nguồn
                      <ExternalLink className="h-3 w-3 opacity-50" />
                    </a>
                  )}
                  {!selectedProject.videoLink && !selectedProject.presentationLink && !selectedProject.sourceCodeLink && (
                    <p className="text-sm italic text-slate-500">Chưa có liên kết nào.</p>
                  )}
                </div>
              </div>

              {/* Resources & Materials (Simplified Rendering) */}
              {(selectedProject.resources?.length > 0 || selectedProject.additionalMaterials?.length > 0) && (
                <div>
                  <h3 className="mb-3 flex items-center gap-2 border-b border-slate-200 pb-2 font-semibold text-slate-900">
                    <FileText className="h-4 w-4 text-blue-600" /> Tài liệu
                  </h3>
                  <div className="grid gap-2">
                    {[...(selectedProject.resources || []), ...(selectedProject.additionalMaterials || [])].map((res, i) => (
                      <a key={i} href={res.url} target="_blank" className="group flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 p-3 transition-colors hover:bg-white">
                        <span className="flex items-center gap-2 font-medium text-slate-700">
                          <ExternalLink className="h-4 w-4 text-blue-500" /> {res.label || 'Tài liệu'}
                        </span>
                        <ExternalLink className="h-4 w-4 text-slate-400 group-hover:text-blue-500" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* FEEDBACK & CONFIRM MODALS */}
      <FeedbackModal
        isOpen={feedback.isOpen}
        type={feedback.type}
        title={feedback.title}
        message={feedback.message}
        onClose={() => setFeedback(p => ({ ...p, isOpen: false }))}
      />

      <Dialog open={confirmModal.isOpen} onOpenChange={(open) => !open && dismissConfirm()}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <AlertTriangle className="h-5 w-5 text-amber-500" /> Xác nhận
            </DialogTitle>
          </DialogHeader>
          <div className="text-sm text-slate-600">
            {confirmModal.message}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={dismissConfirm}>Hủy</Button>
            <Button onClick={confirmModal.onConfirm}>Xác nhận</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Share / Invite Dialog */}
      <Dialog open={showShareDialog} onOpenChange={setShowShareDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-slate-900">Chia sẻ chủ đề</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Mời giảng viên khác xem chủ đề này ở chế độ chỉ xem. Chủ đề sẽ xuất hiện trong danh sách chủ đề của họ nhưng họ không thể chỉnh sửa.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="invite-email">Email giảng viên được mời</Label>
              {/* The Add button reads the input as its previous sibling: keep them adjacent. */}
              <div className="flex gap-2">
                <Input
                  id="invite-email"
                  placeholder="teacher@example.com"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const val = e.currentTarget.value.trim();
                      if (val && !invitedTeachers.includes(val)) {
                        handleUpdateInvites([...invitedTeachers, val]);
                        e.currentTarget.value = '';
                      }
                    }
                  }}
                />
                <Button onClick={(e) => {
                  const input = e.currentTarget.previousElementSibling;
                  const val = input.value.trim();
                  if (val && !invitedTeachers.includes(val)) {
                    handleUpdateInvites([...invitedTeachers, val]);
                    input.value = '';
                  }
                }}>Thêm</Button>
              </div>
            </div>
            <div className="space-y-1.5">
              {invitedTeachers.map(email => (
                <div key={email} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-700">
                  <span className="truncate">{email}</span>
                  <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-red-500 hover:bg-red-50 hover:text-red-600" aria-label={`Gỡ ${email} khỏi danh sách mời`} title="Gỡ khỏi danh sách" onClick={() => handleUpdateInvites(invitedTeachers.filter(t => t !== email))}>
                    <X />
                  </Button>
                </div>
              ))}
              {invitedTeachers.length === 0 && <p className="text-xs italic text-slate-500">Chưa mời giảng viên nào.</p>}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
