'use client';

import { useId, useState } from 'react';
import { Loader2, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

// On a sheet printed for another grader, which the topic's teacher enters for them
// (src/lib/paperProxy.js): whose sheet it is, or how to tell the app when it cannot work it out
// from the code on the sheet. `enter`: { graders, chosen, error, checking } (src/app/paper/page.jsx).

const label = (g) => g.name || g.email;

function when(at) {
  if (!at) return '';
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? '' : ` lúc ${d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })}`;
}

/** What saving would replace, as the grader's review of the group stands. */
function savedText(g) {
  const s = g.saved;
  if (!s) return '';
  if (s.by === 'grader') return `${label(g)} đã tự lưu điểm cho nhóm này${when(s.at)}. Lưu phiếu này sẽ thay điểm đó.`;
  if (s.by === 'you') return `Bạn đã nhập điểm của ${label(g)} cho nhóm này${when(s.at)}. Lưu phiếu này sẽ thay điểm đó.`;
  return `${s.byName || 'Giảng viên khác'} đã nhập điểm của ${label(g)} cho nhóm này${when(s.at)}. Lưu phiếu này sẽ thay điểm đó.`;
}

export function EnterFor({ enter, savedNow, onChoose, onCheck }) {
  const id = useId();
  const [typed, setTyped] = useState('');
  const who = enter.chosen;
  return (
    <div className="mt-2 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900 ring-1 ring-inset ring-blue-200">
      <p className="flex items-start gap-1.5 font-semibold">
        <UserCheck className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Phiếu in tên người chấm khác: bạn nhập thay với tư cách giảng viên phụ trách chủ đề.
      </p>

      {enter.graders.length > 1 && (
        <fieldset className="mt-1.5 space-y-1">
          <legend className="mb-1">Mã trên phiếu khớp với nhiều người. Chọn người có tên in trên phiếu:</legend>
          {enter.graders.map((g) => (
            <label key={g.email} className="flex items-center gap-2">
              <input type="radio" name={`${id}-who`} checked={who?.email === g.email} onChange={() => onChoose(g)} />
              <span className="min-w-0 break-words">{label(g)}{g.name ? ` · ${g.email}` : ''}</span>
            </label>
          ))}
        </fieldset>
      )}

      {!who && enter.graders.length === 0 && (
        <form
          className="mt-1.5 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onCheck(typed);
          }}
        >
          <label htmlFor={`${id}-email`} className="w-full">
            App chưa biết người này. Gõ email in ở dòng &ldquo;Người chấm&rdquo; trên phiếu:
          </label>
          <Input
            id={`${id}-email`}
            type="email"
            inputMode="email"
            autoComplete="off"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="ten@hcmus.edu.vn"
            className="h-8 min-w-0 flex-1 basis-48 bg-white text-sm"
          />
          <Button type="submit" size="sm" disabled={enter.checking || !typed.trim()}>
            {enter.checking && <Loader2 className="animate-spin" />} Kiểm tra
          </Button>
        </form>
      )}

      {who && (
        <p className="mt-1">
          Điểm lưu dưới tên <span className="font-semibold">{label(who)}</span>
          {who.name ? ` (${who.email})` : ''}, bảng điểm ghi bạn là người nhập thay.
          {!who.account && ' Người này chưa đăng nhập app lần nào: điểm sẽ thành của họ khi họ đăng nhập lần đầu bằng email này.'}
        </p>
      )}
      {who?.saved && !savedNow && <p className="mt-1 text-amber-800">{savedText(who)}</p>}
      {enter.error && <p role="alert" className="mt-1 font-medium text-red-700">{enter.error}</p>}
    </div>
  );
}
