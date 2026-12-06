'use client';

import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, ExternalLink, GalleryHorizontalEnd, Info, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Panel } from '@/components/app/Panel';
import { galleryItems, galleryOptions, gallerySettings, materialKey } from '@/lib/gallery';
import { cn } from '@/lib/utils';

const selectClass =
  'h-9 w-full rounded-md border border-input bg-white/75 px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

/**
 * The topic page's settings for its Phòng trưng bày (src/lib/gallery.js): open or closed, which
 * material it shows, and its link. Each change is saved at once. Only the topic's owner changes
 * them; a teacher the topic is shared with sees the state, and the link while the gallery is open.
 *
 * `onSaved(gallery)` receives the saved settings; `notify(type, title, message)` shows a message.
 */
export function GalleryPanel({ topicId, topic, projects, isOwner, onSaved, notify }) {
  const settings = gallerySettings(topic);
  const options = useMemo(() => galleryOptions(topic), [topic]);
  // Groups that have handed in each material, counted the way the gallery shows them.
  const counts = useMemo(
    () => new Map(options.map((o) => [o.key, projects.filter((p) => galleryItems(p, o).length > 0).length])),
    [options, projects]
  );
  const [busy, setBusy] = useState(null); // 'enabled' | 'material' | 'link'
  const [copied, setCopied] = useState(false);
  const [confirmNewLink, setConfirmNewLink] = useState(false);
  const linkInput = useRef(null);

  const currentKey = materialKey(settings);
  const current = options.find((o) => o.key === currentKey);
  const own = options.filter((o) => o.group === 'own');
  const builtIn = options.filter((o) => o.group === 'builtIn');
  const total = projects.length;
  const link = settings.token && typeof window !== 'undefined' ? `${window.location.origin}/gallery/${settings.token}` : '';
  const showLink = link && (isOwner || settings.enabled);

  const send = async (what, method, body) => {
    setBusy(what);
    try {
      const res = await fetch(`/api/teacher/topics/${topicId}/gallery`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.gallery) throw new Error(data.error || 'Không lưu được. Vui lòng thử lại.');
      onSaved(data.gallery);
      return data.gallery;
    } catch (err) {
      notify('error', 'Không lưu được', err.message || 'Không lưu được. Vui lòng thử lại.');
      return null;
    } finally {
      setBusy(null);
    }
  };

  const pick = (key) => {
    const option = options.find((o) => o.key === key);
    if (!option) return;
    send('material', 'PUT', option.material === 'resource' ? { material: 'resource', resourceLabel: option.resourceLabel } : { material: option.material });
  };

  const makeNewLink = async () => {
    setConfirmNewLink(false);
    if (await send('link', 'POST')) {
      notify('success', 'Đã tạo liên kết mới', 'Liên kết cũ không mở được nữa. Gửi liên kết mới cho những người cần xem.');
    }
  };

  // The Clipboard API can be refused (no permission, a browser inside another app); copying the
  // selected link the old way still works there.
  const copy = async () => {
    let done = false;
    try {
      await navigator.clipboard.writeText(link);
      done = true;
    } catch {
      const input = linkInput.current;
      if (input) {
        input.focus();
        input.select();
        try {
          done = document.execCommand('copy');
        } catch {
          done = false;
        }
      }
    }
    if (done) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      notify('error', 'Không sao chép được', 'Trình duyệt không cho sao chép. Hãy chọn liên kết rồi sao chép thủ công.');
    }
  };

  const optionText = (o) => `${o.label}${o.missing ? ' (không còn trong mục cần nộp)' : ''} · ${counts.get(o.key) ?? 0}/${total} nhóm đã nộp`;

  return (
    <Panel
      title="Phòng trưng bày"
      description="Trưng bày một tài liệu của mọi nhóm trên một trang riêng, như một buổi triển lãm poster. Ai có liên kết đều xem được."
      icon={GalleryHorizontalEnd}
      actions={
        settings.enabled ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Đang mở
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 ring-1 ring-inset ring-slate-200">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-400" /> Đang đóng
          </span>
        )
      }
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p id="gallery-switch-label" className="text-sm font-medium text-slate-900">Mở phòng trưng bày</p>
              <p id="gallery-switch-state" className="mt-0.5 text-xs text-slate-500">
                {settings.enabled ? 'Ai có liên kết đều xem được.' : 'Đang đóng: liên kết chưa mở được.'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {busy === 'enabled' && <Loader2 className="h-4 w-4 animate-spin text-blue-600" aria-hidden="true" />}
              <label className={cn('relative inline-flex items-center', !isOwner || busy ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}>
                <input
                  type="checkbox"
                  className="peer sr-only"
                  checked={settings.enabled}
                  disabled={!isOwner || !!busy}
                  onChange={(e) => send('enabled', 'PUT', { enabled: e.target.checked })}
                  aria-labelledby="gallery-switch-label"
                  aria-describedby="gallery-switch-state"
                />
                <span className="block h-6 w-11 rounded-full bg-slate-200 transition-colors after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-slate-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-blue-600 peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400 peer-focus-visible:ring-offset-2" />
              </label>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="gallery-material">Tài liệu trưng bày</Label>
            <div className="flex items-center gap-2">
              <select id="gallery-material" value={currentKey} onChange={(e) => pick(e.target.value)} disabled={!isOwner || !!busy} className={selectClass}>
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
              {busy === 'material' && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-600" aria-hidden="true" />}
            </div>
            <p className="text-xs text-slate-500">
              {counts.get(currentKey) ?? 0}/{total} nhóm đã nộp {current ? `“${current.label}”` : 'mục này'}. Nhóm chưa nộp hiện “Chưa nộp”.
            </p>
            {current?.missing && (
              <p className="text-xs text-amber-700">Mục này đã bị đổi tên hoặc xóa khỏi “Mục sinh viên cần nộp”. Hãy chọn mục khác.</p>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="gallery-link">Liên kết phòng trưng bày</Label>
          {showLink ? (
            <>
              <div className="flex gap-2">
                <Input
                  ref={linkInput}
                  id="gallery-link"
                  readOnly
                  value={link}
                  onFocus={(e) => e.target.select()}
                  className={cn('min-w-0', !settings.enabled && 'text-slate-400')}
                />
                <Button variant="outline" onClick={copy} className="shrink-0">
                  {copied ? <Check /> : <Copy />}
                  {copied ? 'Đã sao chép' : 'Sao chép'}
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {settings.enabled ? (
                  <Button asChild variant="outline" size="sm">
                    <a href={link} target="_blank" rel="noopener noreferrer">
                      <ExternalLink /> Mở phòng trưng bày
                    </a>
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" disabled>
                    <ExternalLink /> Mở phòng trưng bày
                  </Button>
                )}
                {isOwner && (
                  <Button variant="outline" size="sm" onClick={() => setConfirmNewLink(true)} disabled={!!busy}>
                    {busy === 'link' ? <Loader2 className="animate-spin" /> : <RefreshCw />} Tạo liên kết mới
                  </Button>
                )}
              </div>
              {!settings.enabled && <p className="text-xs text-amber-700">Phòng đang đóng nên liên kết chưa mở được. Bật “Mở phòng trưng bày” để mọi người xem.</p>}
            </>
          ) : (
            <p className="ui-subtle px-3 py-2.5 text-sm text-slate-500">
              {isOwner ? 'Liên kết được tạo khi mở phòng trưng bày lần đầu.' : 'Phòng trưng bày đang đóng.'}
            </p>
          )}
        </div>
      </div>

      <p className="mt-5 flex items-start gap-2 border-t border-slate-200/60 pt-4 text-xs text-slate-500">
        <Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Trang trưng bày chỉ hiện tên dự án, số và tên nhóm, họ tên thành viên và tài liệu đã chọn; không hiện email, mã số sinh viên, điểm hay nhận xét.
          {!isOwner && ' Chỉ giảng viên tạo chủ đề mới thay đổi được phòng trưng bày.'}
        </span>
      </p>

      <Dialog open={confirmNewLink} onOpenChange={setConfirmNewLink}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <AlertTriangle className="h-5 w-5 text-amber-500" /> Tạo liên kết mới?
            </DialogTitle>
            <DialogDescription>Liên kết hiện tại sẽ không mở được nữa. Ai đang giữ liên kết cũ cần nhận liên kết mới.</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmNewLink(false)}>Hủy</Button>
            <Button onClick={makeNewLink}>Tạo liên kết mới</Button>
          </div>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
