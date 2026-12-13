import { cleanEmails } from '@/lib/exhibitions';

// Whose account an email is. Teachers type colleagues' emails in several places (the designated
// graders of a topic or an exhibition session, named paper sheets). Showing the account's name next
// to each one catches a typo before the day, and a printed sheet can carry the grader's name.

/** The most emails one lookup answers. */
export const LOOKUP_MAX = 100;

/** Whether `email` has the shape of an address (the exhibition editor's test). */
export const looksLikeEmail = (email) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email ?? ''));

/**
 * The emails of `list` (an array, or text split at commas, semicolons and white space) worth looking
 * up: trimmed and lower-cased once each like a graders' list, address-shaped, at most LOOKUP_MAX.
 */
export function lookupEmails(list) {
  return cleanEmails(list).filter(looksLikeEmail).slice(0, LOOKUP_MAX);
}
