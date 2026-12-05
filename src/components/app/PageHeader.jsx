import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Title row of a page: optional back link, title, one-line description and actions on the right.
 * The actions move under the title when they would leave it less than 36rem, so a long title
 * with several buttons is not squeezed into a narrow column. `back` is { href, label }.
 */
export function PageHeader({ title, description, actions, back, className }) {
  return (
    <div className={cn('mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4', className)}>
      <div className="min-w-0 grow basis-[36rem]">
        {back && (
          <Link
            href={back.href}
            className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-slate-500 transition-colors hover:text-blue-700"
          >
            <ChevronLeft className="h-4 w-4" />
            {back.label}
          </Link>
        )}
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-3xl text-sm text-slate-600 sm:text-base">{description}</p>}
      </div>
      {/* On a phone the buttons stretch to fill each row instead of leaving ragged gaps. */}
      {actions && <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>a]:grow max-sm:[&>button]:grow">{actions}</div>}
    </div>
  );
}
