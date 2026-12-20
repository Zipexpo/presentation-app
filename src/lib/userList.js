// Search and sort for the admin's user table (app/admin/users). The page loads every account at
// once, so both run in the browser. Plain functions, so a Node script can check them too.

const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });

/** Lower case without accents: "nguyen" finds "Nguyễn", "dung" finds "Dũng". */
export const fold = (s) =>
  String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();

// Anything that is not a letter or a digit: the dots, @ and dashes inside an address.
const SEPARATORS = /[^\p{L}\p{N}]+/u;
const EDGES = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/**
 * The words a search can find one account by: its name, MSSV, email and linked sign-in addresses,
 * each address whole and in parts ("an.nguyen@gmail.com", "an", "nguyen", "gmail", "com").
 * Each word follows a space, so a match can be pinned to the start of a word.
 */
export function searchText(user) {
  const emails = [user?.email, ...(user?.activation?.linked || []).map((l) => l?.email)].filter(Boolean).map(fold);
  const words = [
    ...fold(user?.name).split(/\s+/),
    fold(user?.studentId),
    ...emails,
    ...emails.flatMap((e) => e.split(SEPARATORS)),
  ].filter(Boolean);
  return ` ${words.join(' ')}`;
}

/**
 * Each word typed has to start some word of the account, in any order: "an nguyen" finds
 * "Nguyễn Văn An" but not "Nguyễn Văn Thanh", "2213" finds the MSSVs that begin with it, and a
 * whole email finds its owner.
 */
export function matcher(query) {
  const words = fold(query)
    .split(/\s+/)
    .map((w) => w.replace(EDGES, ''))
    .filter(Boolean);
  return (text) => words.every((w) => text.includes(` ${w}`));
}

/**
 * Vietnamese lists go by given name, the last word, then the rest:
 * "Trần Thị Hà" comes before "Lê Văn Long". Null when there is no name.
 */
export function nameKey(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return [words[words.length - 1], words.slice(0, -1).join(' ')];
}

const ROLE_RANK = { admin: 0, teacher: 1, student: 2 };
// Accounts that need someone to act come first: locked, nothing to activate with, a code not used yet.
const ACTIVATION_RANK = { locked: 0, no_secret: 1, code: 2, dob: 3, active: 4 };

const VALUE = {
  name: (u) => nameKey(u.name),
  studentId: (u) => (u.studentId ? String(u.studentId) : null),
  activation: (u) => ACTIVATION_RANK[u.activation?.status] ?? null,
  role: (u) => ROLE_RANK[u.role] ?? null,
  // Disabled accounts first: there are few of them, and those are the ones to look at.
  active: (u) => (u.active === false ? 0 : 1),
  createdAt: (u) => {
    const t = Date.parse(u.createdAt);
    return Number.isNaN(t) ? null : t;
  },
};

export const SORT_COLUMNS = Object.keys(VALUE);

/** The direction a column sorts in on its first click: names A → Z, dates newest first. */
export const FIRST_DIR = { name: 'asc', studentId: 'asc', activation: 'asc', role: 'asc', active: 'asc', createdAt: 'desc' };

/** The order the page opens with: newest accounts first, as before. */
export const DEFAULT_SORT = { column: 'createdAt', dir: 'desc' };

function compareValues(a, b) {
  if (Array.isArray(a)) {
    for (let i = 0; i < a.length; i++) {
      const c = compareValues(a[i], b[i]);
      if (c) return c;
    }
    return 0;
  }
  if (typeof a === 'number') return a - b;
  return collator.compare(a, b);
}

/**
 * A sorted copy of `users`. Empty values (no MSSV, no name) stay at the bottom in both directions.
 * Ties go by name, then email. `valuesOf(user)` gives the record whose values decide the order;
 * the page passes a row's values from before an edit, so the row stays where it was.
 */
export function sortUsers(users, { column, dir } = DEFAULT_SORT, valuesOf = (u) => u) {
  const value = VALUE[column] || VALUE[DEFAULT_SORT.column];
  const sign = dir === 'desc' ? -1 : 1;
  return users
    .map((user) => {
      const v = valuesOf(user);
      return { user, key: value(v), name: VALUE.name(v), email: String(v.email || '') };
    })
    .sort((a, b) => {
      if ((a.key == null) !== (b.key == null)) return a.key == null ? 1 : -1;
      const c = a.key == null ? 0 : sign * compareValues(a.key, b.key);
      if (c) return c;
      if ((a.name == null) !== (b.name == null)) return a.name == null ? 1 : -1;
      return (a.name ? compareValues(a.name, b.name) : 0) || collator.compare(a.email, b.email);
    })
    .map((x) => x.user);
}
