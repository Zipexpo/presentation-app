import { cn } from '@/lib/utils';

/**
 * Centred glass card for sign-in style pages (login, activation, password reset, errors).
 * `wide` gives forms with more fields some room.
 */
export function AuthCard({ icon: Icon, title, description, footer, wide = false, className, children }) {
  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-start justify-center px-4 py-10 sm:items-center">
      <div className={cn('ui-panel w-full p-6 sm:p-8', wide ? 'max-w-xl' : 'max-w-md', className)}>
        {(Icon || title) && (
          <div className="mb-6 text-center">
            {Icon && (
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-lg shadow-blue-500/25">
                <Icon className="h-6 w-6" />
              </div>
            )}
            {title && <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>}
            {description && <p className="mt-1.5 text-sm text-slate-600">{description}</p>}
          </div>
        )}
        {children}
        {footer && (
          <div className="mt-6 border-t border-slate-200/70 pt-4 text-center text-sm text-slate-600">{footer}</div>
        )}
      </div>
    </div>
  );
}
