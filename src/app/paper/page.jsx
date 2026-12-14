'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { AlertTriangle, Camera, CheckCircle2, ImagePlus, Loader2, LogIn, ScanLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/app/LoadingState';
import { SheetReview } from '@/components/paper/SheetReview';
import { loadPhoto, pagePreview, pixelsAt } from '@/components/paper/photo';
import { readPage, toGray } from '@/lib/paper/reader';
import { findSheetQr } from '@/lib/paper/qr';
import { graderHash, sheetKey } from '@/lib/paper/sheet';
import { pageAnswers } from '@/lib/paper/answers';
import {
  PAPER_FORM_TITLES,
  exhibitionGraderForm,
  groupLine,
  liveFormEntry,
  liveGraderForm,
  requiredNames,
  scoresBody,
  sheetLayout,
  totalOutOf10,
} from '@/lib/paper/forms';
import { looksLikeEmail } from '@/lib/people';

// Chụp phiếu chấm: a grader photographs the paper sheets they filled in (printed from
// /teacher/topic/[id]/paper). Each photo is read here in the browser; the page shows what it read
// for the grader to check and correct, and saves only when the grader confirms, through the same
// route and with the same answers as scoring on screen (live session or exhibition session).
//
// A sheet printed with a grader's name is that grader's to save. The topic's teacher may also enter
// it for them (src/lib/paperProxy.js): the page asks /api/paper/graders whose sheet it is, which
// answers the topic's teacher only, and the save then names that grader (`onBehalfOf`).

/** Long side of the photo the page is read from; a larger copy is tried when the code is not found. */
const WORK_SIDE = 2000;
const BIG_SIDE = 3200;

class SheetProblem extends Error {}
const problem = (message) => new SheetProblem(message);

const LIVE_SESSION = 'Buổi thuyết trình trực tiếp';
const CLOSED = {
  // The topic's teacher may still enter paper sheets outside the scoring time.
  before: 'Phiên triển lãm này chưa đến giờ chấm, nên chưa lưu được điểm. Giảng viên phụ trách chủ đề vẫn nhập được phiếu này.',
  after: 'Phiên triển lãm này đã hết giờ chấm, nên bạn không lưu được điểm nữa. Đưa phiếu cho giảng viên phụ trách chủ đề nhập thay, hoặc nhờ họ mở lại giờ chấm.',
};

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 16));

/** What a sheet's session says about this grader and this group: the form they score with here. */
async function loadContext(payload, email) {
  if (payload.kind === 'live') {
    const res = await fetch(`/api/student/topics/${payload.topicId}/live?projectId=${payload.projectId}`, { cache: 'no-store' });
    if (res.status === 401) throw problem('Phiên đăng nhập đã hết. Đăng nhập lại rồi chụp lại phiếu.');
    if (!res.ok) throw problem('Không mở được chủ đề ghi trên phiếu (có thể chủ đề đã bị xóa).');
    const body = await res.json();
    if (!body.project) throw problem('Nhóm ghi trên phiếu không còn trong chủ đề này.');
    return {
      kind: 'live',
      config: body.config,
      entry: liveGraderForm(body.config, email),
      project: body.project,
      projectId: payload.projectId,
      topicTitle: body.topicTitle || '',
      sessionName: LIVE_SESSION,
      saveUrl: `/api/student/topics/${payload.topicId}/review`,
      existing: null,
    };
  }
  const base = `/api/gallery/${encodeURIComponent(payload.token)}`;
  const [g, s] = await Promise.all([fetch(base, { cache: 'no-store' }), fetch(`${base}/scores`, { cache: 'no-store' })]);
  if (g.status === 404 || s.status === 404) {
    throw problem('Phiên triển lãm ghi trên phiếu không còn mở: trang triển lãm đã tắt hoặc giảng viên đã đổi liên kết.');
  }
  if (!g.ok || !s.ok) throw problem('Không tải được phiên triển lãm. Kiểm tra mạng rồi thử lại.');
  const gallery = await g.json();
  const scores = await s.json();
  const project = (gallery.projects || []).find((p) => p.id === payload.projectId);
  if (!project) throw problem('Nhóm ghi trên phiếu không còn trong phiên triển lãm này.');
  if (!scores.form && scores.reason === 'signin') throw problem('Phiên đăng nhập đã hết. Đăng nhập lại rồi chụp lại phiếu.');
  return {
    kind: 'exhibition',
    // None when this account has nothing to score here: it may still enter other graders' sheets.
    entry: scores.form ? exhibitionGraderForm(scores.form, scores.questions) : null,
    owner: scores.owner === true,
    project,
    projectId: payload.projectId,
    topicTitle: gallery.topic?.title || '',
    sessionName: `Phiên triển lãm: ${gallery.exhibition?.name || ''}`,
    saveUrl: `${base}/scores`,
    state: scores.state,
    existing: scores.mine?.[payload.projectId] || null,
  };
}

/** The sheet's layout as the form stands now, if the sheet still matches it. */
function layoutFor(payload, entry) {
  const layout = sheetLayout(entry, payload.grain);
  if (layout.fingerprint !== payload.fingerprint || layout.pages.length !== payload.pages) {
    throw problem(`${PAPER_FORM_TITLES[payload.form]} đã được sửa sau khi in phiếu này, nên các ô không còn khớp. In phiếu mới để chấm.`);
  }
  return layout;
}

/** Whether this grader may save this sheet (blank, or printed with their name) here, and its layout if so. */
function checkSheet(payload, ctx, email) {
  const printed = PAPER_FORM_TITLES[payload.form];
  if (!ctx.entry) throw problem('Phiên triển lãm này không có chấm điểm.');
  if (ctx.entry.form !== payload.form) {
    if (payload.form === 'special') {
      throw problem(`Phiếu này là ${printed}, chỉ người chấm được chỉ định lưu được. Tài khoản ${email} không có trong danh sách đó.`);
    }
    if (ctx.entry.form === 'special') {
      throw problem(`Tài khoản ${email} là người chấm được chỉ định nên chấm bằng Bảng đánh giá riêng, còn phiếu này là ${printed}. Dùng phiếu Bảng đánh giá riêng.`);
    }
    throw problem('Cách chấm của chủ đề đã đổi sau khi in phiếu này. In phiếu mới để chấm.');
  }
  const layout = layoutFor(payload, ctx.entry);
  // The scoring time binds graders; the topic's teacher may enter paper sheets after it.
  if (ctx.kind === 'exhibition' && ctx.state !== 'open' && !ctx.owner) throw problem(CLOSED[ctx.state] || CLOSED.after);
  return layout;
}

// Emails this device has entered sheets for, so their sheets are known again without asking.
const KNOWN = 'paper.enteredFor';

function knownGraders() {
  try {
    const list = JSON.parse(window.localStorage.getItem(KNOWN) || '[]');
    return Array.isArray(list) ? list.filter((e) => typeof e === 'string') : [];
  } catch {
    return [];
  }
}

function rememberGrader(email) {
  try {
    window.localStorage.setItem(KNOWN, JSON.stringify([email, ...knownGraders().filter((e) => e !== email)].slice(0, 100)));
  } catch {
    // Private mode or full storage: the teacher is asked again next time.
  }
}

/** Whose a sheet printed for another grader is, from /api/paper/graders: { res, body }. */
async function askGraders(payload, email) {
  const res = await fetch('/api/paper/graders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: payload.kind,
      ...(payload.kind === 'live' ? { topicId: payload.topicId } : { token: payload.token }),
      projectId: payload.projectId,
      form: payload.form,
      code: payload.grader,
      ...(email ? { email } : {}),
    }),
  });
  return { res, body: await res.json().catch(() => ({})) };
}

/**
 * A sheet printed for another grader, which only the topic's teacher may enter: the form it is read
 * with and who it can be ({ entry, enter }), or the reason it cannot be saved here.
 */
async function entryFor(payload, ctx, email) {
  const known = knownGraders().filter((e) => graderHash(e) === payload.grader);
  const { res, body } = await askGraders(payload, known.length === 1 ? known[0] : null);
  if (res.status === 401) throw problem('Phiên đăng nhập đã hết. Đăng nhập lại rồi chụp lại phiếu.');
  if (res.status === 403 && body.code === 'not_owner') {
    throw problem(`Phiếu này in tên một người chấm khác, không phải ${email}. Chỉ người có tên trên phiếu, hoặc giảng viên phụ trách chủ đề, lưu được phiếu này.`);
  }
  if (!res.ok) throw problem(body.error || 'Không kiểm tra được người chấm của phiếu. Thử lại.');
  const entry = ctx.kind === 'live'
    ? liveFormEntry(ctx.config, payload.form)
    : Array.isArray(body.questions) ? exhibitionGraderForm(payload.form, body.questions) : null;
  if (!entry) throw problem('Cách chấm của chủ đề đã đổi sau khi in phiếu này. In phiếu mới để chấm.');
  const graders = Array.isArray(body.graders) ? body.graders : [];
  return { entry, enter: { graders, chosen: graders.length === 1 ? graders[0] : null, error: '', checking: false } };
}

/** Why a sheet entered for this grader cannot be saved with their form, if it cannot. */
function formProblem(who, payload) {
  if (who.form === payload.form) return '';
  const name = who.name || who.email;
  const printed = PAPER_FORM_TITLES[payload.form];
  if (!who.form) return `${name} không có bảng chấm trong phiên này nên không lưu được phiếu.`;
  if (who.form === 'special') return `${name} là người chấm được chỉ định, chấm bằng Bảng đánh giá riêng, còn phiếu này là ${printed}. In phiếu Bảng đánh giá riêng cho người này.`;
  if (payload.form === 'special') return `${name} không còn trong danh sách người chấm được chỉ định nên không lưu được phiếu ${printed}.`;
  return 'Cách chấm của chủ đề đã đổi sau khi in phiếu này. In phiếu mới để chấm.';
}

/** Page (0-based) of each item, from where the layout drew it. */
function itemPages(layout) {
  const out = new Map();
  layout.pages.forEach((page, p) => {
    for (const block of page.blocks) if (block.item != null && !out.has(block.item)) out.set(block.item, p);
  });
  return out;
}

const LOG_TONE = {
  reading: 'text-slate-600',
  ok: 'text-emerald-700',
  error: 'text-red-700',
};

export default function PaperScanPage() {
  const { data: auth, status } = useSession();
  const email = auth?.user?.email || '';
  const [sheets, setSheets] = useState([]);
  const [log, setLog] = useState([]);
  const [busy, setBusy] = useState(false);
  const contexts = useRef(new Map());
  const entering = useRef(new Map());
  const camera = useRef(null);
  const library = useRef(null);
  const logId = useRef(0);

  const note = useCallback((id, state, text) => setLog((list) => list.map((l) => (l.id === id ? { ...l, state, text } : l))), []);

  const contextFor = useCallback((payload) => {
    const key = [payload.kind, payload.topicId || payload.token, payload.projectId].join('|');
    if (!contexts.current.has(key)) {
      const pending = loadContext(payload, email).catch((err) => {
        contexts.current.delete(key);
        throw err;
      });
      contexts.current.set(key, pending);
    }
    return contexts.current.get(key);
  }, [email]);

  // Each sheet printed for another grader is looked up once, whichever of its pages comes first.
  const enterFor = useCallback((payload, ctx) => {
    const key = sheetKey(payload);
    if (!entering.current.has(key)) {
      const pending = entryFor(payload, ctx, email).catch((err) => {
        entering.current.delete(key);
        throw err;
      });
      entering.current.set(key, pending);
    }
    return entering.current.get(key);
  }, [email]);

  const readOne = useCallback(async (file, id) => {
    const img = await loadPhoto(file).catch(() => {
      throw problem('Không mở được ảnh này. Chụp lại hoặc chọn ảnh khác.');
    });
    await nextFrame();
    const jsQR = (await import('jsqr')).default;
    const work = pixelsAt(img, WORK_SIDE);
    let found = findSheetQr(jsQR, work);
    if (!found && Math.max(img.naturalWidth, img.naturalHeight) > WORK_SIDE * 1.2) {
      const big = pixelsAt(img, BIG_SIDE);
      const again = findSheetQr(jsQR, big);
      const k = work.width / big.width;
      if (again) found = { payload: again.payload, corners: again.corners.map(([x, y]) => [x * k, y * k]) };
    }
    if (!found) {
      throw problem('Không thấy mã QR của phiếu. Chụp lại: đủ sáng, thấy cả trang, giữ máy song song với tờ giấy.');
    }
    const { payload } = found;
    note(id, 'reading', `Trang ${payload.page}/${payload.pages}: đang tải bảng chấm…`);
    const shared = await contextFor(payload);
    let ctx = shared;
    let enter = null;
    let layout;
    if (payload.grader && payload.grader !== graderHash(email)) {
      const found = await enterFor(payload, shared);
      ctx = { ...shared, entry: found.entry, existing: null };
      enter = found.enter;
      layout = layoutFor(payload, found.entry);
    } else {
      layout = checkSheet(payload, ctx, email);
    }
    note(id, 'reading', `Trang ${payload.page}/${payload.pages} · ${groupLine(ctx.project)}: đang đọc các ô…`);
    await nextFrame();
    const page = payload.page - 1;
    const result = readPage(toGray(work), found.corners, layout.sets.filter((s) => s.page === page));
    if (!result.ok) {
      throw problem('Thấy mã QR nhưng không thấy đủ 4 ô vuông đen ở góc phiếu. Chụp lại sao cho cả trang nằm trong ảnh, không bị che hay gập góc.');
    }
    const image = pagePreview(result.flat, result.sets);
    const answers = pageAnswers(layout, page, result.sets);
    const key = sheetKey(payload);
    const pageOf = itemPages(layout);

    setSheets((list) => {
      const old = list.find((s) => s.key === key);
      const sheet = old
        ? { ...old, read: { ...old.read }, answers: { ...old.answers }, touched: { ...old.touched }, drafts: { ...old.drafts } }
        : { key, payload, ctx, layout, enter, pages: {}, read: {}, answers: {}, touched: {}, drafts: {}, saved: null, saving: false, error: '', notice: '' };
      // A page photographed again replaces what was read from it, and any change made to it.
      layout.items.forEach((item, index) => {
        if (pageOf.get(index) !== page || item.kind === 'text' || item.kind === 'section' || item.kind === 'title') return;
        delete sheet.read[item.key];
        delete sheet.answers[item.key];
        delete sheet.touched[item.key];
        delete sheet.drafts[item.key];
      });
      for (const [k, r] of answers) {
        sheet.read[k] = r;
        if (r.value !== undefined) sheet.answers[k] = r.value;
      }
      sheet.pages = { ...sheet.pages, [payload.page]: { image } };
      sheet.dirty = true;
      sheet.error = '';
      if (!old && ctx.existing?.updatedAt) {
        sheet.notice = `Bạn đã lưu điểm cho nhóm này lúc ${new Date(ctx.existing.updatedAt).toLocaleString('vi-VN')}. Lưu phiếu này sẽ thay điểm đó.`;
      }
      return [sheet, ...list.filter((s) => s.key !== key)];
    });
    const unsure = [...answers.values()].filter((r) => r.status !== 'ok').length;
    return `Trang ${payload.page}/${payload.pages} · ${groupLine(ctx.project)} · ${ctx.entry.title}: đã đọc${unsure ? `, ${unsure} mục cần xem lại` : ''}.`;
  }, [contextFor, enterFor, email, note]);

  const onFiles = async (event) => {
    const files = [...(event.target.files || [])];
    event.target.value = '';
    if (!files.length) return;
    setBusy(true);
    const ids = files.map(() => ++logId.current);
    setLog((list) => [...files.map((f, i) => ({ id: ids[i], name: f.name || 'Ảnh chụp', state: 'reading', text: 'Đang tìm mã QR…' })), ...list].slice(0, 30));
    for (let i = 0; i < files.length; i++) {
      try {
        note(ids[i], 'ok', await readOne(files[i], ids[i]));
      } catch (err) {
        note(ids[i], 'error', err instanceof SheetProblem ? err.message : 'Không đọc được ảnh này. Chụp lại rồi thử lần nữa.');
        if (!(err instanceof SheetProblem)) console.error(err);
      }
    }
    setBusy(false);
  };

  const update = (key, change) => setSheets((list) => list.map((s) => (s.key === key ? { ...s, ...change(s) } : s)));

  const setAnswer = (key, item, value, raw) =>
    update(key, (s) => {
      const answers = { ...s.answers };
      if (value === undefined) delete answers[item];
      else answers[item] = value;
      const drafts = { ...s.drafts };
      if (raw !== undefined) drafts[item] = raw;
      else delete drafts[item];
      return { answers, drafts, touched: { ...s.touched, [item]: true }, dirty: true, error: '' };
    });

  // What stops a sheet from being saved: pages not photographed, items to settle, required ones.
  const problemsOf = (sheet, required, pageOf) => {
    const out = [];
    if (sheet.enter) {
      const who = sheet.enter.chosen;
      if (!who) out.push(sheet.enter.graders.length > 1 ? 'Chọn người có tên in trên phiếu để lưu.' : 'Gõ email in ở dòng “Người chấm” trên phiếu để lưu.');
      else if (formProblem(who, sheet.payload)) out.push(formProblem(who, sheet.payload));
    }
    const missingPages = Array.from({ length: sheet.payload.pages }, (_, i) => i + 1).filter((p) => !sheet.pages[p]);
    if (missingPages.length) out.push(`Chụp thêm trang ${missingPages.join(', ')} của phiếu này để lưu.`);
    const unsettled = sheet.layout.items.filter((item, index) => {
      const r = sheet.read[item.key];
      return pageOf.has(index) && r && (r.status === 'multi' || r.status === 'range') && !sheet.touched[item.key];
    }).length;
    if (unsettled) out.push(`Còn ${unsettled} mục tô nhiều ô hoặc số không hợp lệ: chọn lại hoặc để trống.`);
    const left = [...required].filter((k) => typeof sheet.answers[k] !== 'number').length;
    if (left) out.push(`Còn ${left} mục bắt buộc chưa có điểm.`);
    return out;
  };

  const save = async (sheet) => {
    update(sheet.key, () => ({ saving: true, error: '' }));
    const scores = scoresBody(sheet.ctx.entry, sheet.answers);
    const forWhom = sheet.enter?.chosen?.email;
    let error = '';
    try {
      const res = await fetch(sheet.ctx.saveUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: sheet.ctx.projectId,
          scores,
          // The route checks the sheet's grader too, and lets the topic's teacher enter it for them.
          paper: true,
          sheetGrader: sheet.payload.grader || 0,
          ...(forWhom ? { onBehalfOf: forWhom } : {}),
        }),
      });
      const body = await res.json().catch(() => ({}));
      const ok = res.ok && (sheet.ctx.kind === 'live' || body.review);
      if (ok) {
        if (forWhom) rememberGrader(forWhom);
        const at = Date.now();
        // The grader's review of the group is now the one just entered here.
        const mark = (g) => (g?.email === forWhom ? { ...g, saved: { at, by: 'you', byName: '' } } : g);
        update(sheet.key, (s) => ({
          saving: false,
          dirty: false,
          saved: { at, total: totalOutOf10(s.ctx.entry, s.answers) },
          notice: '',
          ...(forWhom && s.enter ? { enter: { ...s.enter, graders: s.enter.graders.map(mark), chosen: mark(s.enter.chosen) } } : {}),
        }));
        return;
      }
      if (res.status === 409) error = 'Bảng chấm vừa được giảng viên thay đổi nên phiếu này không còn khớp. In phiếu mới để chấm.';
      else if (res.status === 401) error = 'Phiên đăng nhập đã hết. Đăng nhập lại rồi lưu.';
      else if ((sheet.ctx.kind === 'exhibition' || body.code) && body.error) error = body.error;
      else error = 'Không lưu được điểm. Vui lòng thử lại.';
    } catch {
      error = 'Không gửi được điểm. Kiểm tra kết nối mạng rồi thử lại.';
    }
    update(sheet.key, () => ({ saving: false, error }));
  };

  // Whose a sheet printed for another grader is, when the code on it matched several people.
  const choose = (key, who) => update(key, (s) => ({ enter: { ...s.enter, chosen: who, error: '' }, dirty: true }));

  // Whose it is, from the email the teacher reads off the sheet, when the app knows nobody with it.
  const checkTyped = async (sheet, typed) => {
    const value = String(typed ?? '').trim().toLowerCase();
    const setEnter = (change) => update(sheet.key, (s) => ({ enter: { ...s.enter, ...change } }));
    if (!looksLikeEmail(value)) return setEnter({ error: 'Gõ đủ email, ví dụ ten@hcmus.edu.vn.' });
    if (graderHash(value) !== sheet.payload.grader) {
      return setEnter({ error: 'Email này không phải email in trên phiếu. Gõ đúng email ở dòng “Người chấm”.' });
    }
    setEnter({ checking: true, error: '' });
    try {
      const { res, body } = await askGraders(sheet.payload, value);
      const who = res.ok && Array.isArray(body.graders) ? body.graders[0] : null;
      if (!who) return setEnter({ checking: false, error: body.error || 'Không kiểm tra được email này. Thử lại.' });
      update(sheet.key, (s) => ({ enter: { ...s.enter, graders: [who], chosen: who, checking: false, error: '' }, dirty: true }));
    } catch {
      setEnter({ checking: false, error: 'Không kiểm tra được email này. Kiểm tra kết nối mạng rồi thử lại.' });
    }
  };

  const views = useMemo(
    () => sheets.map((s) => ({ sheet: s, required: new Set(requiredNames(s.ctx.entry)), pageOf: itemPages(s.layout) })),
    [sheets]
  );

  if (status === 'loading') return <LoadingState fullPage label="Đang tải…" />;

  if (status !== 'authenticated') {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="ui-panel p-6 text-center">
          <ScanLine className="mx-auto h-10 w-10 text-blue-600" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-bold text-slate-900">Chụp phiếu chấm</h1>
          <p className="mt-2 text-sm text-slate-600">
            Đăng nhập bằng tài khoản người chấm để đọc phiếu và lưu điểm dưới tên của bạn, hoặc bằng tài khoản giảng viên phụ trách chủ đề để nhập thay phiếu của người chấm.
          </p>
          <Button asChild className="mt-5 w-full">
            <Link href={`/login?callbackUrl=${encodeURIComponent('/paper')}`}>
              <LogIn /> Đăng nhập
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  // Signed in, the page sits in the role's sidebar layout (src/components/layout/navigation.js),
  // which pads it; the column starts beside the sidebar, as other pages do.
  return (
    <div className="w-full max-w-3xl space-y-5 pb-4">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Chụp phiếu chấm</h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Chụp từng trang phiếu đã tô, thấy đủ 4 ô vuông đen ở góc. App đọc điểm và hiện lại để bạn kiểm tra; điểm chỉ được lưu khi bạn bấm xác nhận.
        </p>
        <p className="mt-1 text-sm text-slate-600">
          Phiếu in tên ai thì người đó lưu. Giảng viên phụ trách chủ đề chụp được phiếu của mọi người chấm trong chủ đề mình; điểm lưu dưới tên người có tên trên phiếu.
        </p>
      </header>

      <div className="ui-panel flex flex-wrap items-center gap-2 p-3 sm:p-4">
        <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFiles} />
        <input ref={library} type="file" accept="image/*" multiple className="hidden" onChange={onFiles} />
        <Button size="lg" className="grow px-5 sm:grow-0" onClick={() => camera.current?.click()} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Camera />} Chụp phiếu
        </Button>
        <Button size="lg" variant="outline" className="grow px-5 sm:grow-0" onClick={() => library.current?.click()} disabled={busy}>
          <ImagePlus /> Chọn ảnh có sẵn
        </Button>
        <p className="w-full text-xs text-slate-500">Đang đăng nhập: <span className="font-medium text-slate-700">{email}</span></p>
      </div>

      {log.length > 0 && (
        <ul className="space-y-1.5" aria-live="polite">
          {log.map((l) => (
            <li key={l.id} className="flex items-start gap-2 rounded-lg bg-white/70 px-3 py-2 text-sm ring-1 ring-slate-200/70">
              {l.state === 'reading' ? (
                <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-blue-600" aria-hidden="true" />
              ) : l.state === 'ok' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              )}
              <span className="min-w-0">
                <span className="block truncate text-xs text-slate-500">{l.name}</span>
                <span className={LOG_TONE[l.state]}>{l.text}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {views.map(({ sheet, required, pageOf }) => (
        <SheetReview
          key={sheet.key}
          sheet={sheet}
          email={email}
          itemPage={pageOf}
          required={required}
          problems={problemsOf(sheet, required, pageOf)}
          onSet={(item, value, raw) => setAnswer(sheet.key, item, value, raw)}
          onSave={() => save(sheet)}
          onRemove={() => setSheets((list) => list.filter((s) => s.key !== sheet.key))}
          onChoose={(who) => choose(sheet.key, who)}
          onCheck={(typed) => checkTyped(sheet, typed)}
        />
      ))}

      {!sheets.length && !log.length && (
        <div className="rounded-2xl border border-dashed border-slate-300/80 bg-white/40 px-6 py-10 text-center text-sm text-slate-500">
          Chưa có phiếu nào. Bấm <span className="font-semibold text-slate-700">Chụp phiếu</span> để chụp trang đầu tiên.
        </div>
      )}
    </div>
  );
}
