'use client';

import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { ROLE_LABELS, dashboardPath } from '@/lib/roles';

/**
 * For people with more than one role (an admin who also teaches, see src/lib/roles.js). Switching
 * asks the server for the other role, which it grants only from the database, then opens that
 * role's dashboard with a full page load so nothing fetched under the old role is reused.
 */
export function useRoleSwitch() {
  const { data: session, update } = useSession();
  const [busy, setBusy] = useState(false);
  const roles = session?.user?.roles || [];
  const current = session?.user?.role;

  /** `to` opens another page of that role than its dashboard (e.g. the topic form). */
  async function choose(role, to) {
    if (busy) return;
    setBusy(true);
    try {
      if (role !== current) {
        const next = await update({ switchRole: role });
        if (next?.user?.role !== role) return; // no longer granted: the session now shows what is
      }
      window.location.assign(to || dashboardPath(role));
    } finally {
      setBusy(false);
    }
  }

  return { roles, current, busy, choose };
}

/**
 * `glass` is the app's look; the plain default stays for the legacy navbar of the presenter
 * screen and the student's live view.
 */
export function RoleSwitch({ glass = false, labels = ROLE_LABELS }) {
  const { roles, current, busy, choose } = useRoleSwitch();
  if (roles.length < 2) return null;

  return (
    <div
      role="group"
      aria-label={glass ? 'Đổi vai trò' : 'Switch role'}
      className={
        glass
          ? 'inline-flex whitespace-nowrap rounded-full border border-white/70 bg-white/50 p-0.5 text-xs shadow-sm sm:text-sm'
          : 'inline-flex overflow-hidden rounded-md border border-gray-200 text-sm'
      }
    >
      {roles.map((r) => (
        <button
          key={r}
          type="button"
          disabled={busy}
          aria-pressed={r === current}
          onClick={() => choose(r)}
          className={
            glass
              ? `rounded-full px-2 py-1 font-semibold transition-colors disabled:opacity-60 sm:px-3 ${
                  r === current ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`
              : `px-3 py-1 font-medium transition-colors disabled:opacity-60 ${
                  r === current ? 'bg-indigo-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
                }`
          }
        >
          {labels[r] || r}
        </button>
      ))}
    </div>
  );
}
