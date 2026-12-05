'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Paperclip } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A file picker that reads Vietnamese whatever the browser's language: the native input says
 * "Choose File / No file chosen" in an English browser. The real input covers the whole field,
 * invisible, so clicking, the keyboard and a <Label htmlFor> work as before.
 *
 * Pass `fileName` to show the page's own state; when the page clears it, the picker is cleared too,
 * so choosing the same file again still fires onChange. Without it, the last file chosen is shown.
 */
export function FileField({
  id,
  accept,
  onChange,
  disabled,
  fileName,
  className,
  buttonLabel = 'Chọn tệp',
  emptyLabel = 'Chưa chọn tệp nào',
}) {
  const autoId = useId();
  const inputRef = useRef(null);
  const [picked, setPicked] = useState('');
  const controlled = fileName !== undefined;
  const shown = controlled ? fileName : picked;

  useEffect(() => {
    if (controlled && !fileName && inputRef.current) inputRef.current.value = '';
  }, [controlled, fileName]);

  return (
    <div
      className={cn(
        'relative flex h-9 w-full items-center gap-3 rounded-md border border-input bg-white/70 pl-1 pr-3 text-sm shadow-sm',
        disabled && 'opacity-50',
        className
      )}
    >
      <input
        ref={inputRef}
        id={id || autoId}
        type="file"
        accept={accept}
        disabled={disabled}
        className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        onChange={(e) => {
          setPicked(e.target.files?.[0]?.name || '');
          onChange?.(e);
        }}
      />
      <span
        aria-hidden="true"
        className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-slate-100 px-2.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200 peer-hover:bg-slate-200/70 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500"
      >
        <Paperclip className="h-3.5 w-3.5" />
        {buttonLabel}
      </span>
      <span aria-hidden="true" className={cn('min-w-0 truncate', shown ? 'text-slate-800' : 'text-slate-500')}>
        {shown || emptyLabel}
      </span>
    </div>
  );
}
