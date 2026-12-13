'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, CircleHelp, Loader2 } from 'lucide-react';
import { cleanEmails } from '@/lib/exhibitions';
import { looksLikeEmail, lookupEmails } from '@/lib/people';
import { cn } from '@/lib/utils';

// Next to the emails a teacher types (designated graders, named paper sheets): whose account each one
// is, from /api/teacher/people. Answers are kept for the visit, so every list on every page asks about
// an address once.

const known = new Map(); // email → { found, name, faculty, role, linked }, or { error: true }
const asking = new Set();
const listeners = new Set();

async function lookUp(emails) {
  for (const e of emails) asking.add(e);
  let people = null;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 8000);
  try {
    const res = await fetch('/api/teacher/people', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emails }),
      signal: stop.signal,
    });
    if (res.ok) people = (await res.json()).people || {};
  } catch {
    people = null;
  } finally {
    clearTimeout(timer);
  }
  for (const e of emails) {
    asking.delete(e);
    known.set(e, !people ? { error: true } : people[e] ? { found: true, ...people[e] } : { found: false });
  }
  listeners.forEach((changed) => changed());
}

/**
 * Who the emails of `list` (an array, or text with commas or new lines) belong to:
 * `{ people, pending }`, people[email] once known, pending while any is still being looked up.
 */
export function useEmailPeople(list) {
  const key = lookupEmails(list).join(' ');
  const [, setVersion] = useState(0);

  useEffect(() => {
    const changed = () => setVersion((v) => v + 1);
    listeners.add(changed);
    return () => {
      listeners.delete(changed);
    };
  }, []);

  useEffect(() => {
    if (!key) return undefined;
    // Wait for typing to pause. A lookup that failed is tried again on the next change.
    const timer = setTimeout(() => {
      const wanted = key.split(' ').filter((e) => !asking.has(e) && (!known.has(e) || known.get(e).error));
      if (wanted.length) lookUp(wanted);
    }, 400);
    return () => clearTimeout(timer);
  }, [key]);

  // The answers so far, one line per email (empty while unknown), so the result below keeps its
  // identity until an answer for these emails changes.
  const answers = key
    ? key.split(' ').map((e) => (known.has(e) && !asking.has(e) ? JSON.stringify(known.get(e)) : '')).join('\n')
    : '';
  return useMemo(() => {
    const emails = key ? key.split(' ') : [];
    const lines = answers.split('\n');
    const people = {};
    emails.forEach((e, i) => {
      if (lines[i]) people[e] = JSON.parse(lines[i]);
    });
    return { people, pending: emails.some((e) => !(e in people)) };
  }, [key, answers]);
}

function Line({ icon: Icon, tone, spin = false, children }) {
  return (
    <li className="flex min-w-0 items-start gap-1.5">
      <Icon className={cn('mt-px h-3.5 w-3.5 shrink-0', tone, spin && 'animate-spin')} aria-hidden="true" />
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}

/**
 * One line per email of `emails`: the account's name and faculty, or why there is none.
 * `people` comes from useEmailPeople; `notEmail` is what to say about an entry that is not an address.
 */
export function EmailPeopleList({ emails, people, notEmail = 'không giống địa chỉ email.', className }) {
  const list = cleanEmails(emails);
  if (!list.length) return null;
  return (
    <ul className={cn('space-y-1 text-xs text-slate-600', className)} aria-live="polite">
      {list.map((email) => {
        const mail = <span className="text-slate-500">{email}</span>;
        if (!looksLikeEmail(email)) {
          return <Line key={email} icon={AlertTriangle} tone="text-amber-600">{mail}: {notEmail}</Line>;
        }
        const p = people?.[email];
        if (!p) return <Line key={email} icon={Loader2} tone="text-slate-400" spin>{mail}: đang tìm tài khoản…</Line>;
        if (p.error) return <Line key={email} icon={CircleHelp} tone="text-slate-400">{mail}: chưa tìm được, thử lại sau.</Line>;
        if (!p.found) return <Line key={email} icon={CircleHelp} tone="text-amber-600">{mail}: chưa có tài khoản trong app.</Line>;
        const name = p.name || 'Chưa có họ tên';
        if (p.role === 'student') {
          return <Line key={email} icon={AlertTriangle} tone="text-amber-600">{mail}: tài khoản sinh viên ({name}).</Line>;
        }
        return (
          <Line key={email} icon={CheckCircle2} tone="text-emerald-600">
            <span className="font-medium text-slate-900">{name}</span>
            {p.faculty ? ` · ${p.faculty}` : ''} · {mail}
            {p.linked && (
              <span className="text-slate-500" title="Địa chỉ của tài khoản Google hoặc Microsoft người này đã liên kết. Họ cần đăng nhập bằng đúng tài khoản đó.">
                {' '}(email liên kết)
              </span>
            )}
          </Line>
        );
      })}
    </ul>
  );
}

/** EmailPeopleList that looks its emails up itself. */
export default function EmailPeople({ emails, notEmail, className }) {
  const { people } = useEmailPeople(emails);
  return <EmailPeopleList emails={emails} people={people} notEmail={notEmail} className={className} />;
}
