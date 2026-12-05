import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Spinner with a label. `fullPage` centres it in the viewport for a page that is still loading. */
export function LoadingState({ label = 'Đang tải…', fullPage = false, className }) {
  return (
    <div
      role="status"
      className={cn(
        'flex items-center justify-center gap-2 py-16 text-sm font-medium text-slate-500',
        fullPage && 'min-h-[60vh]',
        className
      )}
    >
      <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
      {label}
    </div>
  );
}
