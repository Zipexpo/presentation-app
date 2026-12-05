import { cn } from '@/lib/utils';

/**
 * Glass card. With `title` it gets a header row (title, description, actions) above the body.
 * `padded={false}` drops the body padding, for tables and lists that run edge to edge.
 */
export function Panel({ title, description, actions, icon: Icon, padded = true, className, bodyClassName, children, ...props }) {
  return (
    <section className={cn('ui-panel', className)} {...props}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/60 px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-start gap-3">
            {Icon && (
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                <Icon className="h-[18px] w-[18px]" />
              </span>
            )}
            <div className="min-w-0">
              {title && <h2 className="text-base font-semibold text-slate-900">{title}</h2>}
              {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn(padded && 'p-5 sm:p-6', bodyClassName)}>{children}</div>
    </section>
  );
}
