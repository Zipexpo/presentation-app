'use client'

import { useEffect, useState, useRef, useMemo, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Star, MessageSquare, Check, RefreshCw, Loader2, Video, FileText, Code, ExternalLink, X, ArrowDown, Link as LinkIcon, Pencil, Trash2, Pause } from 'lucide-react'
import { useSession } from 'next-auth/react'
import StudentTimer from '@/components/student/StudentTimer'
import { getEmbedUrl, isEmbeddable } from '@/lib/utils'
import { subscribeTopic, startHeartbeat } from '@/lib/realtime'
import RubricMatrix from '@/components/live/RubricMatrix'
import MaterialViewer from '@/components/live/MaterialViewer'
import { rubricTable, surveyMaxScore, formatScore, scoreKeys } from '@/lib/rubricScoring'
import { withReturn } from '@/lib/returnTo'

/** The sign-in page, coming back to this live session afterwards. */
const loginHere = () => withReturn('/login', window.location.pathname + window.location.search)

export default function StudentLivePage() {
    const { topicId } = useParams()
    const router = useRouter()
    const { data: session, status } = useSession()

    const [loading, setLoading] = useState(true)
    const [liveState, setLiveState] = useState(null)
    const [submittingScores, setSubmittingScores] = useState(false)
    const [submittingComment, setSubmittingComment] = useState(false)
    const [scoreSuccess, setScoreSuccess] = useState(false)
    const [commentSuccess, setCommentSuccess] = useState(false)

    // Viewer State: the material open in the viewer, by url. Wide screens show it beside the
    // form; narrower ones inside the Materials card.
    const [viewing, setViewing] = useState(null);
    const [isWide, setIsWide] = useState(false);
    // "Next unscored" and a send with criteria left: the rubric criterion to bring into view.
    const [reveal, setReveal] = useState(null); // { key, n }

    // Form State
    const [scores, setScores] = useState({}) // { [label]: number }
    const [comment, setComment] = useState('')
    const [reviews, setReviews] = useState([]) // unused?
    const [feedbackType, setFeedbackType] = useState('comment')
    const [showMissing, setShowMissing] = useState(false) // after sending with rubric criteria unscored

    // Reviews State
    const [myReviews, setMyReviews] = useState([])
    const [editingReview, setEditingReview] = useState(null) // { id: string, text: string }

    // Guest Identity State
    const [guestName, setGuestName] = useState('')
    const [guestId, setGuestId] = useState('')
    const [nameMissing, setNameMissing] = useState(false) // a guest tried to send scores without a name
    const guestNameRef = useRef(null)

    // Load/Create Guest Identity
    useEffect(() => {
        if (typeof window !== 'undefined') {
            let gid = localStorage.getItem('presentation_guest_id');
            if (!gid) {
                gid = 'guest_' + Math.random().toString(36).substr(2, 9) + Date.now().toString(36);
                localStorage.setItem('presentation_guest_id', gid);
            }
            setGuestId(gid);

            const savedName = localStorage.getItem('presentation_guest_name');
            if (savedName) setGuestName(savedName);
        }
    }, []);

    // Refs to track previous project ID to reset state
    const prevProjectIdRef = useRef(null)
    // Re-reads the live state at once (the form, when the server says it has changed)
    const pollRef = useRef(null)

    // Fetch My Reviews
    const fetchMyReviews = useCallback(async () => {
        if (!liveState?.currentProject?._id) return;
        const pid = liveState.currentProject._id;

        // Only fetch if we have a way to identify (session or guestId)
        if (status === 'unauthenticated' && !guestId) return;

        let url = `/api/student/topics/${topicId}/review?projectId=${pid}`;
        if (status === 'unauthenticated' && guestId) url += `&guestId=${guestId}`;

        try {
            const res = await fetch(url);
            if (res.ok) {
                const data = await res.json();
                setMyReviews(data);
            }
        } catch (err) { console.error("Error fetching reviews", err); }
    }, [liveState?.currentProject?._id, guestId, status, topicId]);

    // Poll for State
    useEffect(() => {
        // Relaxed Auth Check: Allow if guest mode is enabled for the topic

        const poll = async () => {
            try {
                const res = await fetch(`/api/student/topics/${topicId}/live`);
                if (res.ok) {
                    const data = await res.json();
                    setLiveState(data);

                    // Strict Auth Check if NOT guest mode
                    if (status === 'unauthenticated' && !data.config?.allowGuest) {
                        router.push(loginHere());
                        return;
                    }

                    // Reset if project changed
                    const pid = data.currentProject?._id;
                    if (pid && pid !== prevProjectIdRef.current) {
                        setScores({});
                        setShowMissing(false);
                        setComment('');
                        setViewing(null); // Close the viewer
                        setReveal(null);
                        prevProjectIdRef.current = pid;
                        setMyReviews([]); // Clear reviews for new project
                    }
                } else if (res.status === 401) {
                    if (status === 'unauthenticated') router.push(loginHere());
                }
            } catch (err) {
                console.error("Polling error", err);
            } finally {
                setLoading(false);
            }
        };

        poll(); // Initial
        pollRef.current = poll;

        // Realtime is the primary trigger: re-fetch the instant the teacher moves on.
        const unsubscribe = subscribeTopic(topicId, {
            state_changed: () => poll(),
        });

        // Safety net, not a polling strategy. If realtime is unreachable the view
        // still catches up every 45s instead of freezing the way it did when the
        // Supabase project got paused. Pauses itself while the tab is hidden.
        const stopHeartbeat = startHeartbeat(poll, 45000);

        return () => {
            unsubscribe();
            stopHeartbeat();
        };
    }, [topicId, status, router]);

    // Fetch reviews when project or identity changes
    useEffect(() => {
        fetchMyReviews();
    }, [liveState?.currentProject?._id, guestId, status, fetchMyReviews]);

    // Wide screens (lg and up) open materials in a panel beside the form.
    useEffect(() => {
        const query = window.matchMedia('(min-width: 1024px)');
        const update = () => setIsWide(query.matches);
        update();
        query.addEventListener('change', update);
        return () => query.removeEventListener('change', update);
    }, []);

    // Where the sticky header ends on screen, as --live-top on the page: the viewer panel and the
    // rubric's level names sit just below it. The site's navigation bar above the header scrolls
    // away, so this changes while scrolling until the header sticks. Set on the element directly,
    // not through state, so scrolling does not re-render the page.
    const stopHeaderWatch = useRef(null);
    const headerRef = useCallback((el) => {
        stopHeaderWatch.current?.();
        stopHeaderWatch.current = null;
        if (!el) return;
        const root = el.parentElement;
        let frame = 0;
        let last = '';
        const update = () => {
            frame = 0;
            const top = `${Math.max(0, Math.round(el.getBoundingClientRect().bottom))}px`;
            if (top !== last) root.style.setProperty('--live-top', (last = top));
        };
        const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
        update();
        const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
        resize?.observe(el);
        window.addEventListener('scroll', schedule, { passive: true });
        window.addEventListener('resize', schedule);
        stopHeaderWatch.current = () => {
            resize?.disconnect();
            window.removeEventListener('scroll', schedule);
            window.removeEventListener('resize', schedule);
            if (frame) cancelAnimationFrame(frame);
        };
    }, []);

    // PRE-CALCULATE CONFIG & GROUPS (Must be before early returns)
    let config = liveState?.config;
    let currentProject = liveState?.currentProject;

    // Targeted Evaluation Override logic
    if (config?.specialEvaluationConfig?.enabled && session?.user?.email) {
        const isEvaluator = config.specialEvaluationConfig.evaluatorEmails?.some(e => e.trim().toLowerCase() === session.user.email.toLowerCase());
        if (isEvaluator) {
            config = {
                ...config,
                gradingType: 'survey',
                surveyQuestions: config.specialEvaluationConfig.surveyQuestions
            };
        }
    }

    // The project's materials, and the ones that open in the viewer.
    const materials = useMemo(() => {
        const p = currentProject;
        if (!p) return [];
        return [
            { url: p.videoLink, label: 'Video Submission', icon: Video, color: 'text-red-500', bg: 'bg-red-50' },
            { url: p.presentationLink, label: 'Presentation Slides', icon: FileText, color: 'text-orange-500', bg: 'bg-orange-50' },
            { url: p.sourceCodeLink, label: 'Source Code', icon: Code, color: 'text-slate-600', bg: 'bg-slate-100' },
            ...(p.resources?.map(r => ({ ...r, label: r.label || r.name, icon: LinkIcon, color: 'text-blue-500', bg: 'bg-blue-50' })) || []),
            ...(p.additionalMaterials?.map(m => ({ url: m.url, label: m.label, icon: LinkIcon, color: 'text-yellow-500', bg: 'bg-yellow-50' })) || [])
        ].filter(r => r.url).map(r => {
            let viewable = false;
            try { viewable = isEmbeddable(r.url, r.type); } catch { /* a malformed link: open it in a new tab instead */ }
            return { ...r, viewable };
        });
    }, [currentProject]);
    const viewable = useMemo(() => materials.filter(m => m.viewable), [materials]);
    const viewingMaterial = viewable.find(m => m.url === viewing) || null;
    const sideOpen = isWide && !!viewingMaterial; // the panel beside the form is open

    const groupedQuestions = useMemo(() => {
        const qs = config?.surveyQuestions || [];
        const res = [];
        let currentGroup = null;

        qs.forEach(q => {
            if (q.type === 'rubric') {
                if (!currentGroup) {
                    currentGroup = { type: 'rubric-group', questions: [q] };
                    res.push(currentGroup);
                } else {
                    currentGroup.questions.push(q);
                }
            } else {
                currentGroup = null;
                res.push(q);
            }
        });
        return res;
    }, [config?.surveyQuestions]);

    // Rubric criteria on this form: every one needs a score before sending (a missing one
    // counts as zero in the export). The total is out of 10, as the teacher sees it.
    // Only survey grading shows them; a topic on the old criteria form may still carry survey questions.
    const rubricKeys = useMemo(() => (config?.gradingType !== 'survey' ? [] : groupedQuestions
        .filter(item => item.type === 'rubric-group' || item.type === 'matrix')
        .flatMap(item => rubricTable(item).rows.map(row => row.key))), [groupedQuestions, config?.gradingType]);
    const rubricLeft = rubricKeys.filter(key => typeof scores[key] !== 'number').length;
    const maxScore = useMemo(() => surveyMaxScore(config?.surveyQuestions), [config?.surveyQuestions]);
    // Names this form stores answers under. If the teacher renames or removes one while the page
    // is open, an answer under the old name stays in `scores`: it is neither counted nor sent.
    const formNames = useMemo(() => new Set(config?.gradingType === 'survey'
        ? scoreKeys(config?.surveyQuestions)
        : (config?.gradingRubric || []).map(c => c.label)), [config?.gradingType, config?.surveyQuestions, config?.gradingRubric]);
    const scoreSum = Object.entries(scores).reduce((sum, [key, v]) => sum + (formNames.has(key) && typeof v === 'number' ? v : 0), 0);
    const scoreOutOf10 = maxScore > 0 ? formatScore((scoreSum / maxScore) * 10) : formatScore(0);
    const missingNow = showMissing && rubricLeft > 0;
    const nameNeeded = nameMissing && status === 'unauthenticated' && !guestName.trim();

    const showCriterion = (key) => setReveal(prev => ({ key, n: (prev?.n || 0) + 1 }));
    // The next unscored criterion after the one shown last, wrapping round to the first.
    const revealNext = () => {
        const n = rubricKeys.length;
        const from = reveal ? rubricKeys.indexOf(reveal.key) : -1;
        for (let step = 1; step <= n; step++) {
            const key = rubricKeys[(from + step + n) % n];
            if (typeof scores[key] !== 'number') return showCriterion(key);
        }
    };

    const submitScores = async (e) => {
        e.preventDefault();
        if (!liveState?.currentProject?._id) return;

        const firstUnscored = rubricKeys.find(key => typeof scores[key] !== 'number');
        if (firstUnscored !== undefined) {
            setShowMissing(true);
            showCriterion(firstUnscored);
            return;
        }
        setShowMissing(false);

        // Guests sign with a name. The send button on phones is far from the field, so point at it.
        if (status === 'unauthenticated' && !guestName.trim()) {
            setNameMissing(true);
            guestNameRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            guestNameRef.current?.focus({ preventScroll: true });
            return;
        }

        setSubmittingScores(true);
        try {
            // Transform scores object to array, handling text values
            const scoresArray = Object.entries(scores).filter(([label]) => formNames.has(label)).map(([label, value]) => {
                const isText = typeof value === 'string';
                return {
                    label,
                    score: isText ? 0 : value,
                    textValue: isText ? value : undefined
                };
            });

            const res = await fetch(`/api/student/topics/${topicId}/review`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    projectId: liveState.currentProject._id,
                    scores: scoresArray,
                    guestId: status === 'unauthenticated' ? guestId : undefined,
                    reviewerName: status === 'unauthenticated' ? guestName : undefined
                    // comment is omitted
                })
            });

            if (res.ok) {
                setScoreSuccess(true);
                setTimeout(() => setScoreSuccess(false), 2000);
            } else {
                const data = await res.json().catch(() => ({}));
                // The teacher has just changed the form: load it now, so the grader sees what changed.
                if (res.status === 409) pollRef.current?.();
                alert(data.error || 'Failed to save scores.');
            }
        } catch (err) {
            console.error(err);
            alert('Error submitting scores');
        } finally {
            setSubmittingScores(false);
        }
    };

    const submitComment = async () => {
        if (!liveState?.currentProject?._id || !comment.trim()) return;

        // Guest Validation
        if (status === 'unauthenticated' && !guestName.trim()) {
            alert('Please enter your name to comment.');
            return;
        }

        setSubmittingComment(true);
        try {
            // Send ONLY comment
            const res = await fetch(`/api/student/topics/${topicId}/review`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    projectId: liveState.currentProject._id,
                    comment,
                    guestId: status === 'unauthenticated' ? guestId : undefined,
                    reviewerName: status === 'unauthenticated' ? guestName : undefined,
                    feedbackType
                })
            });

            if (res.ok) {
                setCommentSuccess(true);
                setComment(''); // Clear input
                fetchMyReviews(); // Refresh list
                setTimeout(() => setCommentSuccess(false), 2000);
            } else {
                alert('Failed to send comment.');
            }
        } catch (err) {
            console.error(err);
            alert('Error sending comment');
        } finally {
            setSubmittingComment(false);
        }
    };

    const handleDeleteReview = async (reviewId) => {
        if (!confirm('Are you sure you want to delete this comment?')) return;
        try {
            let url = `/api/student/topics/${topicId}/review?reviewId=${reviewId}`;
            if (status === 'unauthenticated') url += `&guestId=${guestId}`;

            const res = await fetch(url, { method: 'DELETE' });
            if (res.ok) fetchMyReviews();
            else alert('Failed to delete');
        } catch (e) { console.error(e); }
    };

    const handleUpdateReview = async (reviewId, newComment) => {
        if (!newComment.trim()) return;
        try {
            const res = await fetch(`/api/student/topics/${topicId}/review`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    reviewId,
                    comment: newComment,
                    guestId: status === 'unauthenticated' ? guestId : undefined
                })
            });
            if (res.ok) {
                setEditingReview(null);
                fetchMyReviews();
            } else alert('Failed to update');
        } catch (e) { console.error(e); }
    };

    if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-400">Loading...</div>;

    // Idle State
    if (!liveState?.session || liveState.session.status === 'idle' || !liveState.currentProject) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
                <div className="glass-card p-8 max-w-md w-full">
                    <Loader2 className="w-12 h-12 text-blue-500 animate-spin mx-auto mb-4" />
                    <h2 className="text-xl font-bold text-slate-800 mb-2">Waiting for Presentation</h2>
                    <p className="text-slate-500">The teacher hasn&apos;t started a project yet. Sit tight!</p>
                </div>
            </div>
        );
    }

    // Paused State
    if (liveState?.session?.status === 'paused') {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
                <div className="glass-card p-8 max-w-md w-full border-yellow-200 bg-yellow-50/50">
                    <div className="w-16 h-16 bg-yellow-100 rounded-full flex items-center justify-center mx-auto mb-4">
                        <Pause className="w-8 h-8 text-yellow-600 fill-yellow-600" />
                    </div>
                    <h2 className="text-xl font-bold text-slate-800 mb-2">Presentation Paused</h2>
                    <p className="text-slate-500">The presenter has paused the session.<br />Hang tight, we&apos;ll be back shortly!</p>
                </div>
            </div>
        );
    }

    // (State is already derived at the top of the component)

    return (
        <div className="min-h-screen pb-20 bg-slate-50/50">
            {/* Header */}
            <div ref={headerRef} className="bg-white/80 backdrop-blur-md border-b border-white/60 sticky top-0 z-20 px-4 py-3 shadow-sm transition-all">
                <div className="max-w-7xl mx-auto flex items-center justify-between">
                    <div>
                        <div className="text-xs text-blue-600 font-bold uppercase tracking-wider flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" /> Now Presenting
                        </div>
                        <h1 className="font-bold text-slate-900 text-lg md:text-xl leading-tight truncate max-w-[200px] md:max-w-md">{currentProject.projectName}</h1>
                        {status === 'unauthenticated' && <span className="text-[10px] bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full border border-amber-200 font-bold uppercase tracking-wider ml-0 mt-1 inline-block">Guest Mode</span>}
                    </div>
                    <div className="text-right flex items-center gap-3">
                        <div className="bg-blue-100/80 text-blue-700 font-bold px-3 py-1 rounded-full text-sm shadow-sm whitespace-nowrap">
                            Grp {currentProject.groupNumber}
                        </div>
                        {liveState.session.startTime && (
                            <div className="font-mono text-xl font-bold text-slate-700 hidden sm:block">
                                <StudentTimer activeSession={liveState.session} config={config} />
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Wide screens: the open material fills the left half, the form scrolls beside it */}
            {sideOpen && (
                <MaterialViewer
                    material={viewingMaterial}
                    materials={viewable}
                    onPick={setViewing}
                    onClose={() => setViewing(null)}
                />
            )}

            <main className={`max-w-7xl mx-auto p-4 md:p-6 lg:p-8 mt-4 ${sideOpen ? 'lg:ml-[50vw]' : ''}`}>
                <div className="space-y-6 lg:space-y-8">

                    {/* CONTEXT: presenters and materials. Wide screens set the two side by side above the
                        form, so the grading form gets the page's full width. */}
                    <div className={`grid grid-cols-1 gap-6 ${sideOpen ? '' : 'lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)]'}`}>
                        {/* Timer Mobile */}
                        {liveState.session.startTime && (
                            <div className="font-mono text-2xl font-bold text-slate-700 sm:hidden text-center glass-card p-2 mb-4">
                                <StudentTimer activeSession={liveState.session} config={config} />
                            </div>
                        )}

                        {/* Team Info */}
                        <div className="glass-card p-5">
                            <h3 className="text-xs text-slate-500 uppercase font-bold mb-3 flex items-center gap-2">
                                <div className="p-1 bg-slate-100 rounded text-slate-500"><Check className="w-3 h-3" /></div> Presenters
                            </h3>
                            <div className="flex flex-wrap gap-2">
                                {currentProject.members?.map((m, i) => (
                                    <span key={i} className="bg-white/80 text-slate-700 border border-slate-100 px-3 py-1.5 rounded-full text-sm font-medium shadow-sm">{m.name}</span>
                                ))}
                            </div>
                        </div>

                        {/* Project Materials */}
                        <div className="glass-card p-5">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-xs text-slate-500 uppercase font-bold flex items-center gap-2">
                                    <div className="p-1 bg-slate-100 rounded text-slate-500"><FileText className="w-3 h-3" /></div> Materials
                                </h3>
                            </div>

                            {/* Resource Viewer: narrower screens play the material inside this card */}
                            {!isWide && viewingMaterial && (
                                <div className="mb-4 bg-slate-900 rounded-xl overflow-hidden relative group shadow-2xl ring-4 ring-slate-100/50">
                                    <div className="aspect-video w-full">
                                        <iframe
                                            src={getEmbedUrl(viewingMaterial.url, viewingMaterial.type)}
                                            className="w-full h-full"
                                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                            allowFullScreen
                                            referrerPolicy="no-referrer"
                                            title="Resource Viewer"
                                        />
                                    </div>
                                    <div className="bg-slate-900/90 text-white text-xs p-2 flex justify-between items-center absolute top-0 w-full opacity-0 group-hover:opacity-100 transition-opacity">
                                        <span className="truncate font-medium px-2">{viewingMaterial.label}</span>
                                        <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-6 w-6 text-white hover:bg-white/20 rounded-full"
                                            onClick={() => setViewing(null)}
                                        >
                                            <X className="w-3 h-3" />
                                        </Button>
                                    </div>
                                </div>
                            )}

                            <div className={`space-y-2 ${sideOpen ? '' : 'lg:grid lg:grid-cols-2 lg:gap-2 lg:space-y-0'}`}>
                                {materials.map((res, i) => {
                                    const open = viewing === res.url;
                                    return (
                                        <div key={i} className={`flex items-center justify-between gap-2 p-3 rounded-xl border transition-all ${open ? 'bg-blue-50/80 border-blue-200 shadow-inner' : 'bg-white/60 border-transparent hover:bg-white hover:border-slate-200 hover:shadow-sm'}`}>
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className={`p-2 rounded-lg ${res.bg} ${res.color} shadow-sm`}>
                                                    <res.icon className="w-4 h-4" />
                                                </div>
                                                <span className="text-sm font-semibold text-slate-700 truncate" title={res.label || 'Resource'}>{res.label || 'Resource'}</span>
                                            </div>
                                            <div className="flex shrink-0 gap-1">
                                                {res.viewable && (
                                                    <Button
                                                        size="sm"
                                                        variant="secondary"
                                                        className={`h-8 text-xs font-medium rounded-lg ${open ? 'bg-blue-200/50 text-blue-700' : ''}`}
                                                        onClick={() => setViewing(open ? null : res.url)}
                                                    >
                                                        {open ? 'Close' : 'View'}
                                                    </Button>
                                                )}
                                                <a href={res.url} target="_blank" rel="noopener noreferrer" title="Open in new tab" className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-white text-slate-400 hover:text-blue-600 transition-colors border border-transparent hover:border-slate-100 hover:shadow-sm">
                                                    <ExternalLink className="w-4 h-4" />
                                                </a>
                                            </div>
                                        </div>
                                    );
                                })}
                                {materials.length === 0 && (
                                    <div className="text-center py-8 text-slate-400 text-sm italic border-dashed border-2 border-slate-200 rounded-xl bg-slate-50/50 lg:col-span-2">
                                        No materials available for this project.
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* GRADING FORM & COMMENTS */}
                    <div className="space-y-8">

                        {/* 1. GRADING FORM */}
                        <form id="grading-form" onSubmit={submitScores} className="space-y-6">
                            <div className="flex items-center gap-2 mb-2 lg:hidden">
                                <div className="h-px bg-slate-200 flex-1"></div>
                                <span className="text-xs uppercase font-bold text-slate-400">Grading Form</span>
                                <div className="h-px bg-slate-200 flex-1"></div>
                            </div>

                            {/* Survey / Rubric Container */}
                            <div className="space-y-6">
                                {config?.gradingType === 'survey' ? (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {groupedQuestions.map((item, idx) => {
                                            // Rubric (matrix, or a run of old-style rubric rows)
                                            if (item.type === 'rubric-group' || item.type === 'matrix') {
                                                return (
                                                    <RubricMatrix
                                                        key={`${currentProject._id}-${idx}`}
                                                        item={item}
                                                        scores={scores}
                                                        onScore={(key, value) => setScores(prev => ({ ...prev, [key]: value }))}
                                                        showMissing={showMissing}
                                                        reveal={reveal}
                                                        className="md:col-span-2"
                                                        style={{ animationDelay: `${idx * 50}ms` }}
                                                    />
                                                );
                                            }

                                            // -------------------------
                                            // REGULAR ITEMS
                                            // -------------------------
                                            const q = item;
                                            return (
                                                <div key={idx} className={`glass-card p-5 animate-in slide-in-from-bottom-2 duration-500 border border-white/60 shadow-sm hover:shadow-md transition-shadow ${q.type === 'section' ? 'md:col-span-2 bg-slate-100/50 !border-none !shadow-none !p-0 mt-4' : ''} ${q.type === 'text' || q.type === 'scale' ? 'md:col-span-2' : ''}`} style={{ animationDelay: `${idx * 50}ms` }}>

                                                    {/* SECTION HEADER */}
                                                    {q.type === 'section' ? (
                                                        <div className="flex items-center gap-4 py-2">
                                                            <div className="h-px bg-slate-300 flex-1"></div>
                                                            <h3 className="text-lg font-bold text-slate-700 uppercase tracking-wide">{q.title || q.question}</h3>
                                                            <div className="h-px bg-slate-300 flex-1"></div>
                                                        </div>
                                                    ) : (
                                                        // STANDARD QUESTION HEADER
                                                        <div className="flex justify-between items-start gap-4 mb-3">
                                                            <Label className="text-base font-bold text-slate-800 leading-snug">{q.question}</Label>
                                                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50 px-2 py-1 rounded border border-slate-100 shrink-0">
                                                                {q.type || 'choice'}
                                                            </span>
                                                        </div>
                                                    )}

                                                    {/* Choice */}
                                                    {(!q.type || q.type === 'choice') && (
                                                        <div className="space-y-2">
                                                            {q.options?.map((opt, oIdx) => (
                                                                <button
                                                                    type="button"
                                                                    key={oIdx}
                                                                    onClick={() => setScores({ ...scores, [q.question]: opt.score })}
                                                                    className={`w-full relative p-3 pl-4 pr-12 rounded-xl border text-left transition-all duration-200 group flex items-center justify-between ${scores[q.question] === opt.score ? 'bg-blue-600 text-white border-blue-600 shadow-md transform scale-[1.01]' : 'bg-white/50 border-slate-200 hover:bg-white hover:border-blue-300 text-slate-700 hover:shadow-sm'}`}
                                                                >
                                                                    <div className="font-semibold text-sm">{opt.label}</div>
                                                                    {scores[q.question] === opt.score && <Check className="w-5 h-5 text-white/90" />}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    )}

                                                    {/* Rating */}
                                                    {q.type === 'rating' && (
                                                        <div className="flex justify-center gap-3 py-4 bg-white/30 rounded-xl">
                                                            {[1, 2, 3, 4, 5].map((val) => (
                                                                <button
                                                                    key={val}
                                                                    type="button"
                                                                    onClick={() => setScores({ ...scores, [q.question]: val })}
                                                                    className="transition-transform hover:scale-110 focus:outline-none group"
                                                                >
                                                                    <Star
                                                                        className={`w-8 h-8 md:w-10 md:h-10 transition-colors ${scores[q.question] >= val ? 'fill-yellow-400 text-yellow-400 drop-shadow-sm' : 'text-slate-200 group-hover:text-slate-300'}`}
                                                                        strokeWidth={scores[q.question] >= val ? 0 : 2}
                                                                    />
                                                                </button>
                                                            ))}
                                                        </div>
                                                    )}

                                                    {/* Scale */}
                                                    {q.type === 'scale' && (
                                                        <div className="py-2 px-2">
                                                            <div className="relative mb-6">
                                                                <div className="absolute top-1/2 left-0 w-full h-2 bg-slate-100 rounded-full -z-10"></div>
                                                                <input
                                                                    type="range"
                                                                    min={q.scaleConfig?.min || 1}
                                                                    max={q.scaleConfig?.max || 5}
                                                                    step="1"
                                                                    value={scores[q.question] || (q.scaleConfig?.min || 1)}
                                                                    onChange={(e) => setScores({ ...scores, [q.question]: Number(e.target.value) })}
                                                                    className="w-full h-2 bg-transparent appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-blue-600 [&::-webkit-slider-thumb]:shadow-lg [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:transition-transform [&::-webkit-slider-thumb]:active:scale-110"
                                                                />
                                                            </div>
                                                            <div className="flex justify-between items-end">
                                                                <div className="text-xs font-semibold text-slate-400 uppercase">{q.scaleConfig?.minLabel || 'Low'}</div>
                                                                <div className="text-2xl font-bold text-blue-600 font-mono bg-blue-50 px-3 py-1 rounded-lg border border-blue-100">
                                                                    {scores[q.question] || (q.scaleConfig?.min || 1)}
                                                                </div>
                                                                <div className="text-xs font-semibold text-slate-400 uppercase">{q.scaleConfig?.maxLabel || 'High'}</div>
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* Text */}
                                                    {q.type === 'text' && (
                                                        <textarea
                                                            className="w-full p-4 rounded-xl border border-slate-200 bg-white text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition min-h-[100px] shadow-inner font-medium"
                                                            placeholder="Type your answer here..."
                                                            value={scores[q.question] || ''}
                                                            onChange={(e) => setScores({ ...scores, [q.question]: e.target.value })}
                                                        />
                                                    )}
                                                </div>
                                            );
                                        })}
                                        {(!groupedQuestions || groupedQuestions.length === 0) && (
                                            <div className="md:col-span-2 text-center text-slate-500 italic p-8 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">No survey questions configured.</div>
                                        )}
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {config?.gradingRubric?.map((criteria, idx) => (
                                            <div key={idx} className="glass-card p-5 border border-white/60 shadow-sm">
                                                <div className="flex justify-between items-center mb-4">
                                                    <Label className="text-base font-semibold text-slate-700">{criteria.label || `Question ${idx + 1}`}</Label>
                                                    <span className="text-2xl font-bold text-blue-600 w-16 text-right font-mono bg-blue-50 rounded px-1">
                                                        {scores[criteria.label] || 0}<span className="text-sm text-slate-400 font-normal">/{criteria.maxScore}</span>
                                                    </span>
                                                </div>
                                                <input
                                                    type="range"
                                                    min="0"
                                                    max={criteria.maxScore}
                                                    step="1"
                                                    value={scores[criteria.label] || 0}
                                                    onChange={(e) => setScores({ ...scores, [criteria.label]: Number(e.target.value) })}
                                                    className="w-full h-2 bg-slate-200/80 rounded-lg appearance-none cursor-pointer accent-blue-600"
                                                />
                                                <div className="flex justify-between text-xs text-slate-400 mt-2 font-medium uppercase tracking-wider">
                                                    <span>Poor</span>
                                                    <span>Excellent</span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Wider screens: rubric progress and the total stay in view while scrolling the form */}
                            {rubricKeys.length > 0 && (
                                <div className="sticky bottom-4 z-20 hidden md:block">
                                    <div className={`flex items-center gap-4 rounded-2xl border px-4 py-3 shadow-lg backdrop-blur-md ${missingNow ? 'border-red-200 bg-red-50/95' : 'border-slate-200 bg-white/95'}`}>
                                        <div className="min-w-0 flex-1">
                                            <div className={`text-sm ${missingNow ? 'font-semibold text-red-700' : rubricLeft > 0 ? 'text-slate-600' : 'font-semibold text-emerald-700'}`}>
                                                {missingNow
                                                    ? `Score every rubric criterion first (${rubricLeft} left).`
                                                    : rubricLeft > 0
                                                        ? `Rubric: ${rubricKeys.length - rubricLeft} of ${rubricKeys.length} criteria scored`
                                                        : `Rubric: all ${rubricKeys.length} criteria scored`}
                                            </div>
                                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200/80" aria-hidden="true">
                                                <div
                                                    className={`h-full rounded-full transition-all duration-300 ${rubricLeft === 0 ? 'bg-emerald-500' : missingNow ? 'bg-red-400' : 'bg-amber-400'}`}
                                                    style={{ width: `${((rubricKeys.length - rubricLeft) / rubricKeys.length) * 100}%` }}
                                                />
                                            </div>
                                        </div>
                                        {rubricLeft > 0 && (
                                            <Button type="button" variant="outline" size="sm" onClick={revealNext} className="h-9 shrink-0 rounded-lg font-semibold">
                                                Next unscored <ArrowDown className="ml-1 h-4 w-4" />
                                            </Button>
                                        )}
                                        <div className="shrink-0 text-right">
                                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total</div>
                                            <div className="font-mono text-lg font-bold leading-tight text-slate-900">{scoreOutOf10} / 10</div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Score Submit Button */}
                            <div className="pt-4 border-t border-slate-200">
                                {rubricKeys.length > 0 && (
                                    <div className={`mb-4 flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm md:hidden ${missingNow ? 'bg-red-50 text-red-700' : 'bg-slate-100/80 text-slate-600'}`}>
                                        <span>{missingNow ? `Score every rubric criterion first (${rubricLeft} left).` : `Rubric: ${rubricKeys.length - rubricLeft} of ${rubricKeys.length} criteria scored`}</span>
                                        <span className="shrink-0 font-mono font-bold text-slate-800">{scoreOutOf10} / 10</span>
                                    </div>
                                )}
                                <div className="mb-4">
                                    {status === 'authenticated' ? (
                                        <div className="text-xs text-center text-slate-500 font-medium">
                                            Submitting as <span className="font-bold text-blue-600">{session?.user?.name}</span>
                                        </div>
                                    ) : (
                                        <div className={`p-3 rounded-lg border ${nameNeeded ? 'bg-red-50 border-red-300 ring-2 ring-red-100' : 'bg-amber-50 border-amber-200'}`}>
                                            <Label htmlFor="guest-name" className={`text-xs font-bold uppercase mb-1 block ${nameNeeded ? 'text-red-700' : 'text-amber-800'}`}>Your Name (Required)</Label>
                                            <Input
                                                id="guest-name"
                                                ref={guestNameRef}
                                                placeholder="Enter your name..."
                                                value={guestName}
                                                onChange={(e) => {
                                                    setGuestName(e.target.value);
                                                    localStorage.setItem('presentation_guest_name', e.target.value);
                                                }}
                                                aria-invalid={nameNeeded || undefined}
                                                className="bg-white border-amber-300 focus:ring-amber-500/20 text-amber-900 placeholder:text-amber-400/70"
                                            />
                                            {nameNeeded && <p className="mt-1.5 text-xs font-semibold text-red-600">Enter your name before submitting.</p>}
                                        </div>
                                    )}
                                </div>
                                <Button
                                    type="submit"
                                    size="lg"
                                    disabled={submittingScores}
                                    className={`w-full font-bold h-14 text-lg shadow-lg rounded-xl transition-all hover:scale-[1.01] active:scale-[0.99] flex items-center justify-center gap-2 ${scoreSuccess ? 'bg-green-600 hover:bg-green-700 text-white' : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white'}`}
                                >
                                    {submittingScores ? <Loader2 className="animate-spin w-5 h-5" /> : (scoreSuccess ? <Check className="w-6 h-6" /> : <RefreshCw className="w-5 h-5" />)}
                                    {submittingScores ? 'Submitting Scores...' : (scoreSuccess ? 'Scores Saved!' : 'Update Evaluation')}
                                </Button>
                            </div>
                        </form>

                        {/* Phones: progress, total and sending stay in reach while scrolling the rubric */}
                        {rubricKeys.length > 0 && (
                            <div className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur-md">
                                <div className="flex items-center gap-3">
                                    <div className="min-w-0 flex-1">
                                        <div className={`text-xs ${missingNow || nameNeeded ? 'font-semibold text-red-600' : 'text-slate-500'}`}>
                                            {missingNow ? `${rubricLeft} not scored yet` : nameNeeded ? 'Enter your name to submit' : `Scored ${rubricKeys.length - rubricLeft} of ${rubricKeys.length}`}
                                        </div>
                                        <div className="font-mono text-lg font-bold leading-tight text-slate-900">{scoreOutOf10} / 10</div>
                                    </div>
                                    <Button type="submit" form="grading-form" disabled={submittingScores} className="h-11 shrink-0 rounded-xl px-5 font-bold">
                                        {submittingScores ? 'Saving…' : (scoreSuccess ? 'Saved' : 'Submit scores')}
                                    </Button>
                                </div>
                            </div>
                        )}


                        {/* 2. COMMENT / QUESTION SECTION */}
                        {(config?.allowComments !== false) && (
                            <div className="glass-card p-6 border-t-4 border-t-purple-500 shadow-md">
                                <div className="flex items-center justify-between mb-4">
                                    <Label className="flex items-center gap-2 text-base font-bold text-slate-800">
                                        <div className="p-1.5 bg-purple-100 text-purple-600 rounded-lg"><MessageSquare className="w-4 h-4" /></div>
                                        Feedback
                                    </Label>
                                    <div className="flex bg-slate-100 p-1 rounded-lg">
                                        <button
                                            type="button"
                                            className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all ${feedbackType === 'comment' ? 'bg-white shadow text-purple-600' : 'text-slate-500 hover:text-slate-700'}`}
                                            onClick={() => setFeedbackType('comment')}
                                        >
                                            Comment
                                        </button>
                                        <button
                                            type="button"
                                            className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all ${feedbackType === 'question' ? 'bg-white shadow text-amber-600' : 'text-slate-500 hover:text-slate-700'}`}
                                            onClick={() => setFeedbackType('question')}
                                        >
                                            Question
                                        </button>
                                    </div>
                                </div>
                                <textarea
                                    className="w-full p-4 rounded-xl border border-slate-200 bg-white/80 text-slate-800 focus:bg-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition min-h-[100px] placeholder:text-slate-400 shadow-sm mb-4"
                                    placeholder={feedbackType === 'question' ? "What's your question for the team?" : "Share your thoughts or feedback..."}
                                    value={comment}
                                    onChange={(e) => setComment(e.target.value)}
                                />
                                <div className="flex justify-end">
                                    <Button
                                        onClick={submitComment}
                                        disabled={submittingComment || !comment.trim()}
                                        className={`bg-purple-600 hover:bg-purple-700 text-white font-bold shadow-md shadow-purple-200 transition-all ${commentSuccess ? 'bg-green-600 hover:bg-green-700' : ''}`}
                                    >
                                        {submittingComment ? <Loader2 className="animate-spin w-4 h-4 mr-2" /> : (commentSuccess ? <Check className="w-4 h-4 mr-2" /> : <MessageSquare className="w-4 h-4 mr-2" />)}
                                        {submittingComment ? 'Sending...' : (commentSuccess ? 'Sent!' : 'Send Comment')}
                                    </Button>
                                </div>

                                {/* My Comments List */}
                                {myReviews.length > 0 && (
                                    <div className="mt-8 pt-6 border-t border-purple-100">
                                        <h4 className="text-xs font-bold text-purple-800 uppercase tracking-wider mb-4 flex items-center gap-2">
                                            <span className="w-1.5 h-1.5 rounded-full bg-purple-400"></span> Your History
                                        </h4>
                                        <div className="space-y-3">
                                            {myReviews.map(r => (
                                                <div key={r._id} className="bg-white/80 p-4 rounded-xl border border-purple-100 shadow-sm transition-all hover:shadow-md hover:border-purple-200 group">
                                                    {editingReview?.id === r._id ? (
                                                        <div className="space-y-2">
                                                            <textarea
                                                                value={editingReview.text}
                                                                onChange={e => setEditingReview({ ...editingReview, text: e.target.value })}
                                                                className="w-full p-2 text-sm border border-purple-200 rounded-lg focus:ring-2 focus:ring-purple-500/20"
                                                                rows={2}
                                                            />
                                                            <div className="flex gap-2 justify-end">
                                                                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditingReview(null)}>Cancel</Button>
                                                                <Button size="sm" className="h-7 text-xs bg-purple-600 hover:bg-purple-700 text-white" onClick={() => handleUpdateReview(r._id, editingReview.text)}>Save</Button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <>
                                                            <div className="text-slate-700 text-sm whitespace-pre-wrap leading-relaxed">
                                                                {r.feedbackType === 'question' && (
                                                                    <span className="inline-block bg-amber-100 text-amber-700 text-[10px] font-bold px-1.5 py-0.5 rounded mr-2 align-middle border border-amber-200">
                                                                        QUESTION
                                                                    </span>
                                                                )}
                                                                {r.comment}
                                                            </div>
                                                            <div className="flex justify-between items-center mt-3 pt-2 border-t border-slate-100/50">
                                                                <span className="text-[10px] text-slate-400 font-medium">
                                                                    {new Date(r.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                                </span>
                                                                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                                    <button
                                                                        onClick={() => setEditingReview({ id: r._id, text: r.comment })}
                                                                        className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                                                        title="Edit"
                                                                    >
                                                                        <Pencil className="w-3 h-3" />
                                                                    </button>
                                                                    <button
                                                                        onClick={() => handleDeleteReview(r._id)}
                                                                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                                                        title="Delete"
                                                                    >
                                                                        <Trash2 className="w-3 h-3" />
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        </>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </main>
        </div>
    )
}
