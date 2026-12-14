'use client'

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import QRCode from 'qrcode'
import { Camera, FileText, Loader2, Printer, ScanLine, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { PageHeader } from '@/components/app/PageHeader'
import { Panel } from '@/components/app/Panel'
import { LoadingState } from '@/components/app/LoadingState'
import { EmptyState } from '@/components/app/EmptyState'
import { ScanPageQr } from '@/components/paper/ScanPageQr'
import { EmailPeopleList, useEmailPeople } from '@/components/teacher/EmailPeople'
import { cleanEmails, windowState } from '@/lib/exhibitions'
import { looksLikeEmail } from '@/lib/people'
import { GRAINS, encodePayload, graderHash, scanPath } from '@/lib/paper/sheet'
import { renderPageSvg } from '@/lib/paper/render'
import { groupLine, paperForms, sheetLayout } from '@/lib/paper/forms'

// In phiếu chấm giấy: A4 scoring sheets for one session of a topic, one sheet per group and grader.
// Graders fill in bubbles by hand, then photograph each page at /paper, which reads it, shows it
// back for checking and saves it as scoring on screen would (src/app/paper/page.jsx).

const WINDOW_LABEL = { before: 'Chưa đến giờ chấm', open: 'Đang mở chấm', after: 'Đã hết giờ chấm' }
const MAX_COPIES = 20

function qrModules(bytes) {
  const { modules } = QRCode.create([{ data: bytes, mode: 'byte' }], { errorCorrectionLevel: 'M' })
  return { size: modules.size, data: modules.data }
}

const byGroup = (a, b) =>
  (a.groupNumber ?? Infinity) - (b.groupNumber ?? Infinity) || String(a.projectName || '').localeCompare(String(b.projectName || ''), 'vi')

function hasRubric(forms) {
  return forms.some((f) => (f.source.questions || []).some((q) => q?.type === 'matrix' || q?.type === 'rubric'))
}

const PRINT_CSS = `
@media screen { .paper-print-root { display: none; } }
@media print {
  @page { size: A4 portrait; margin: 0; }
  html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; }
  body > *:not(.paper-print-root) { display: none !important; }
  .paper-print-root { display: block !important; }
  .paper-print-page { width: 210mm; height: 297mm; overflow: hidden; break-after: page; page-break-after: always; }
  .paper-print-page:last-child { break-after: auto; page-break-after: auto; }
  .paper-print-page > svg { display: block; width: 210mm; height: 297mm; }
}
`

/** A designated grader: the account's name above the email once known, or why there is none. */
function GraderName({ email, person }) {
  if (person?.found && person.name && person.role !== 'student') {
    return (
      <>
        <span className="block truncate font-medium text-slate-900" title={person.name}>{person.name}</span>
        <span className="block truncate text-xs text-slate-500" title={email}>{email}</span>
      </>
    )
  }
  const note = person?.found ? 'tài khoản sinh viên' : person && !person.error ? 'chưa có tài khoản trong app' : ''
  return (
    <>
      <span className="block truncate" title={email}>{email}</span>
      {note && <span className="block truncate text-xs text-amber-700">{note}</span>}
    </>
  )
}

function Check({ checked, onChange, children }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-sm text-slate-700 hover:bg-slate-50">
      <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0 truncate">{children}</span>
    </label>
  )
}

export default function PaperSheetsPage() {
  const { id } = useParams()
  const [data, setData] = useState(null) // { topic, projects, exhibitions }
  const [error, setError] = useState('')
  const [sessionKey, setSessionKey] = useState('live')
  const [grain, setGrain] = useState('form')
  const [copies, setCopies] = useState(null) // null: the session's default, below
  const [namedText, setNamedText] = useState('')
  const [evaluatorsOff, setEvaluatorsOff] = useState(() => new Set())
  const [groupsOff, setGroupsOff] = useState(() => new Set())
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    const wanted = new URLSearchParams(window.location.search).get('session')
    if (wanted) setSessionKey(wanted)
  }, [])

  useEffect(() => {
    let gone = false
    ;(async () => {
      try {
        const [t, e] = await Promise.all([
          fetch(`/api/teacher/topics/${id}`).then((r) => (r.ok ? r.json() : Promise.reject(r.status))),
          fetch(`/api/teacher/topics/${id}/exhibitions`).then((r) => (r.ok ? r.json() : { exhibitions: [] })),
        ])
        if (!gone) setData({ topic: t.topic, projects: (t.projects || []).slice().sort(byGroup), exhibitions: e.exhibitions || [] })
      } catch (status) {
        if (!gone) setError(status === 403 ? 'Bạn không có quyền với chủ đề này.' : 'Không tải được chủ đề. Vui lòng thử lại.')
      }
    })()
    return () => {
      gone = true
    }
  }, [id])

  // The sessions that score: the live session, and each exhibition session with a form, the one
  // moved from the old Phòng trưng bày too: it scores like any other once it has a form.
  const sessions = useMemo(() => {
    if (!data) return []
    const live = { key: 'live', kind: 'live', name: 'Buổi thuyết trình trực tiếp', forms: paperForms({ kind: 'live', config: data.topic.presentationConfig }) }
    const shows = data.exhibitions
      .map((x) => ({
        key: x.id,
        kind: 'exhibition',
        name: `Phiên triển lãm: ${x.name}`,
        token: x.token,
        note: x.enabled ? WINDOW_LABEL[windowState(x)] : 'Trang triển lãm đang tắt',
        open: x.enabled && windowState(x) !== 'after',
        forms: paperForms({ kind: 'exhibition', grading: x.grading }),
      }))
    return [live, ...shows].filter((s) => s.forms.length)
  }, [data])

  const session = sessions.find((s) => s.key === sessionKey) || sessions[0] || null
  const mainForm = session?.forms.find((f) => f.form !== 'special') || null
  const specialForm = session?.forms.find((f) => f.form === 'special') || null
  const evaluators = useMemo(() => specialForm?.evaluators || [], [specialForm])
  // Sheets with no name on them, per group. None unless asked when the session has designated
  // evaluators: their named sheets are what is printed, and a blank sheet of the other form among
  // them reads as a sheet that lost its grader.
  const blankCopies = copies ?? (specialForm && evaluators.length ? 0 : 1)
  // One entry per line (or comma), so a name typed by mistake is flagged as one line.
  const named = useMemo(() => cleanEmails(namedText.split(/[\n,;]+/)), [namedText])
  // Only lines that are addresses get a named sheet: the sheet is bound to the account of that address.
  const namedGraders = useMemo(() => named.filter(looksLikeEmail), [named])
  const namedEvaluators = namedGraders.filter((e) => evaluators.includes(e))
  // Whose account each printed address is, so the sheet carries the name too.
  const graderEmails = useMemo(() => [...evaluators, ...namedGraders], [evaluators, namedGraders])
  const { people, pending: lookingUp } = useEmailPeople(graderEmails)
  const groups = useMemo(() => (data?.projects || []).filter((p) => !groupsOff.has(String(p._id))), [data, groupsOff])

  // Every page to print: each grader's stack in group order, each sheet's pages together.
  const plan = useMemo(() => {
    if (!session || !mounted) return { sheets: 0, pages: [], previews: [] }
    const host = window.location.host
    const stacks = []
    if (specialForm) for (const email of evaluators) if (!evaluatorsOff.has(email)) stacks.push({ f: specialForm, grader: email })
    if (mainForm) {
      for (const email of namedGraders) if (!evaluators.includes(email)) stacks.push({ f: mainForm, grader: email })
      for (let i = 0; i < blankCopies; i++) stacks.push({ f: mainForm, grader: '' })
    }
    const layouts = new Map()
    const layoutOf = (f) => {
      if (!layouts.has(f.form)) layouts.set(f.form, sheetLayout(f, grain))
      return layouts.get(f.form)
    }
    const pages = []
    const previews = []
    let sheets = 0
    stacks.forEach((stack, si) => {
      const layout = layoutOf(stack.f)
      const who = stack.grader && people[stack.grader]?.found ? people[stack.grader] : null
      for (const project of groups) {
        sheets++
        for (let p = 0; p < layout.pages.length; p++) {
          const payload = encodePayload({
            kind: session.kind,
            topicId: id,
            token: session.token,
            projectId: String(project._id),
            form: stack.f.form,
            grain,
            page: p + 1,
            pages: layout.pages.length,
            fingerprint: layout.fingerprint,
            grader: graderHash(stack.grader),
          })
          const svg = renderPageSvg(layout, p, {
            // Which form, on every sheet: the two forms of a session are told apart on paper too.
            title: `PHIẾU CHẤM ĐIỂM · ${stack.f.title.toUpperCase()}`,
            topic: data.topic.title,
            session: session.name,
            group: groupLine(project),
            grader: stack.grader,
            graderName: who?.name || '',
            graderFaculty: who?.faculty || '',
            footer: `Chụp phiếu để lưu điểm: ${host}${scanPath} (đăng nhập bằng tài khoản người chấm)`,
          }, qrModules(payload))
          const key = `${si}-${project._id}-${p}`
          pages.push({ key, svg })
          // The first sheet of each form, every page of it, as a preview.
          if (!previews.some((x) => x.form === stack.f.form && x.index === p) && previews.length < 4) {
            const whose = stack.grader ? who?.name || stack.grader : 'để trống tên'
            previews.push({ key, svg, form: stack.f.form, index: p, label: `${stack.f.title} · ${whose} · trang ${p + 1}/${layout.pages.length}` })
          }
        }
      }
    })
    return { sheets, pages, previews }
  }, [session, mounted, specialForm, mainForm, evaluators, evaluatorsOff, namedGraders, people, blankCopies, grain, groups, id, data])

  if (error) {
    return (
      <>
        <PageHeader title="In phiếu chấm giấy" back={{ href: `/teacher/topic/${id}`, label: 'Chủ đề' }} />
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">{error}</div>
      </>
    )
  }
  if (!data) return <LoadingState fullPage label="Đang tải chủ đề…" />

  const toggle = (set, setter, key, on) => {
    const next = new Set(set)
    if (on) next.delete(key)
    else next.add(key)
    setter(next)
  }

  return (
    <div className="space-y-6">
      <style>{PRINT_CSS}</style>
      <PageHeader
        title="In phiếu chấm giấy"
        description={`${data.topic.title}: phiếu A4 để chấm bằng tay. Người chấm chụp lại phiếu trong app để lưu điểm như khi chấm trên màn hình.`}
        back={{ href: `/teacher/topic/${id}`, label: 'Chủ đề' }}
        actions={
          <>
            {/* A new tab, so what is set here for printing stays. */}
            <Button asChild variant="outline">
              <Link href={scanPath} target="_blank" rel="noopener noreferrer">
                <ScanLine /> Chụp phiếu chấm
              </Link>
            </Button>
            <Button onClick={() => window.print()} disabled={!plan.pages.length || lookingUp}>
              {lookingUp ? (
                <>
                  <Loader2 className="animate-spin" /> Đang tìm tên người chấm…
                </>
              ) : (
                <>
                  <Printer /> In {plan.pages.length ? `${plan.pages.length} trang` : 'phiếu'}
                </>
              )}
            </Button>
          </>
        }
      />

      {!sessions.length ? (
        <EmptyState
          icon={FileText}
          title="Chưa có bảng chấm để in"
          description="Thêm bảng chấm cho buổi thuyết trình (Sửa chủ đề) hoặc cho một phiên triển lãm rồi quay lại đây."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <div className="space-y-6">
            <Panel title="Phiên chấm" icon={FileText}>
              <div className="space-y-1.5">
                {sessions.map((s) => (
                  <label key={s.key} className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-white/70 px-3 py-2.5 text-sm has-[:checked]:border-blue-300 has-[:checked]:bg-blue-50/60">
                    <input type="radio" name="paper-session" className="mt-0.5 h-4 w-4 accent-blue-600" checked={session?.key === s.key} onChange={() => setSessionKey(s.key)} />
                    <span className="min-w-0">
                      <span className="block font-medium text-slate-900">{s.name}</span>
                      <span className="block text-xs text-slate-500">
                        {s.forms.map((f) => f.title).join(' và ')}
                        {s.note ? ` · ${s.note}` : ''}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              {session?.kind === 'exhibition' && !session.open && (
                <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-inset ring-amber-200">
                  Điểm chỉ lưu được khi trang triển lãm đang bật và còn trong giờ chấm của phiên, như khi chấm trên màn hình.
                </p>
              )}
            </Panel>

            <Panel title="Người chấm" icon={Users} description="Mỗi người chấm một phiếu cho mỗi nhóm. Khi chụp phiếu, người chấm đăng nhập bằng tài khoản của mình; điểm lưu dưới tài khoản đó. Giảng viên phụ trách chủ đề cũng chụp được phiếu của mọi người chấm, điểm vẫn lưu dưới tên người có tên trên phiếu.">
              <div className="space-y-5">
                {specialForm && (
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Bảng đánh giá riêng · in sẵn tên</p>
                    {evaluators.length ? (
                      <div className="mt-1.5 grid grid-cols-1 gap-0.5">
                        {evaluators.map((email) => (
                          <Check key={email} checked={!evaluatorsOff.has(email)} onChange={(on) => toggle(evaluatorsOff, setEvaluatorsOff, email, on)}>
                            <GraderName email={email} person={people[email]} />
                          </Check>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-1 text-sm text-slate-500">Chưa có người chấm được chỉ định.</p>
                    )}
                  </div>
                )}
                {mainForm && (
                  <div className="space-y-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{mainForm.title}</p>
                      {specialForm && <p className="text-xs text-slate-500">Cho người chấm không có trong danh sách chỉ định ở trên.</p>}
                    </div>
                    <div className="flex items-center gap-3">
                      <Label htmlFor="paper-copies" className="text-sm font-normal text-slate-700">Phiếu để trống tên, mỗi nhóm</Label>
                      <Input
                        id="paper-copies"
                        type="number"
                        min={0}
                        max={MAX_COPIES}
                        value={blankCopies}
                        onChange={(e) => setCopies(Math.max(0, Math.min(MAX_COPIES, Math.floor(Number(e.target.value) || 0))))}
                        className="h-9 w-20"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="paper-named" className="text-sm font-normal text-slate-700">In sẵn tên (email), mỗi dòng một người, không bắt buộc</Label>
                      <Textarea id="paper-named" rows={3} value={namedText} onChange={(e) => setNamedText(e.target.value)} placeholder="giangvien@truong.edu.vn" />
                      <EmailPeopleList emails={named} people={people} notEmail="không giống địa chỉ email nên không in phiếu cho dòng này." />
                      {namedEvaluators.length > 0 && (
                        <p className="text-xs text-amber-700">
                          {namedEvaluators.join(', ')} là người chấm được chỉ định nên chấm bằng bảng đánh giá riêng; không in {mainForm.title.toLowerCase()} cho họ.
                        </p>
                      )}
                    </div>
                  </div>
                )}
                {hasRubric(session?.forms || []) && (
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Ô tô cho mỗi tiêu chí rubric</p>
                    <div className="mt-1.5 space-y-0.5">
                      {Object.entries(GRAINS).map(([name, g]) => (
                        <label key={name} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-sm text-slate-700 hover:bg-slate-50">
                          <input type="radio" name="paper-grain" className="h-4 w-4 accent-blue-600" checked={grain === name} onChange={() => setGrain(name)} />
                          {g.label}
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </Panel>

            <Panel
              title={`Nhóm (${groups.length}/${data.projects.length})`}
              icon={Users}
              actions={
                <>
                  <Button variant="ghost" size="sm" onClick={() => setGroupsOff(new Set())}>Chọn tất cả</Button>
                  <Button variant="ghost" size="sm" onClick={() => setGroupsOff(new Set(data.projects.map((p) => String(p._id))))}>Bỏ chọn</Button>
                </>
              }
            >
              {data.projects.length ? (
                <div className="grid max-h-72 grid-cols-1 gap-0.5 overflow-y-auto sm:grid-cols-2">
                  {data.projects.map((p) => (
                    <Check key={String(p._id)} checked={!groupsOff.has(String(p._id))} onChange={(on) => toggle(groupsOff, setGroupsOff, String(p._id), on)}>
                      {groupLine(p)}
                    </Check>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">Chủ đề chưa có nhóm nào nộp bài.</p>
              )}
            </Panel>
          </div>

          <div className="space-y-6">
            <ScanPageQr />
            <Panel title="Xem trước" icon={Printer} description={plan.pages.length ? `${plan.sheets} phiếu, ${plan.pages.length} trang A4.` : 'Chọn ít nhất một người chấm và một nhóm.'}>
              <div className="space-y-4">
                {plan.previews.map((p) => (
                  <figure key={p.key}>
                    <figcaption className="mb-1.5 text-xs font-medium text-slate-500">{p.label}</figcaption>
                    <div className="overflow-hidden rounded-md shadow-sm ring-1 ring-slate-200 [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: p.svg }} />
                  </figure>
                ))}
              </div>
            </Panel>
            <Panel title="Cách dùng" icon={Camera}>
              <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-600">
                <li>In trên khổ A4, tỉ lệ 100% (mặc định). In hai mặt được: mỗi trang có mã riêng.</li>
                <li>Người chấm tô kín một ô cho mỗi mục bằng bút bi hoặc bút chì đậm. Tô nhầm thì gạch chéo hẳn ô đó và sửa lại trên điện thoại khi lưu.</li>
                <li>
                  Người chấm mở{' '}
                  <Link href={scanPath} target="_blank" rel="noopener noreferrer" className="font-medium text-blue-700 underline underline-offset-2 hover:text-blue-800">
                    {mounted ? `${window.location.host}${scanPath}` : scanPath}
                  </Link>{' '}
                  trên điện thoại (quét mã QR ở trên, hoặc chọn Chụp phiếu chấm trong menu), đăng nhập và chụp từng trang, thấy đủ 4 ô vuông đen ở góc.
                </li>
                <li>App đọc điểm, hiện lại để kiểm tra và sửa. Điểm chỉ được lưu khi người chấm bấm xác nhận.</li>
              </ol>
            </Panel>
          </div>
        </div>
      )}

      {mounted && createPortal(
        <div className="paper-print-root" aria-hidden="true">
          {plan.pages.map((p) => (
            <div key={p.key} className="paper-print-page" dangerouslySetInnerHTML={{ __html: p.svg }} />
          ))}
        </div>,
        document.body
      )}
    </div>
  )
}
