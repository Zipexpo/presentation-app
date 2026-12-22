// The order groups present in during a session (/presentation/[id]). The teacher can shuffle the
// playlist or drag groups into place; the topic keeps that order as project ids
// (Topic.presentationOrder). The presentation page and the server's "next group" step
// (src/app/api/teacher/topics/[id]/presentation) both read it through orderProjects, so they agree
// on which group comes next.

const groupKey = (p) => {
  const n = Number(p?.groupNumber);
  return Number.isFinite(n) && n > 0 ? n : Infinity;
};

/** Group 1, 2, 3…; groups without a number last; then by when they were added. */
export function byGroupNumber(a, b) {
  const d = groupKey(a) - groupKey(b);
  if (d) return d; // Two groups without a number give NaN, which falls through.
  const t = new Date(a?.submittedAt || 0) - new Date(b?.submittedAt || 0);
  if (t) return t;
  return String(a?._id).localeCompare(String(b?._id));
}

/**
 * The saved order first, then any group it does not name (added after the order was saved) by
 * group number. Ids that are not one of these projects are skipped. No saved order: by group number.
 */
export function orderProjects(projects, order) {
  const list = [...(projects || [])].sort(byGroupNumber);
  if (!Array.isArray(order) || order.length === 0) return list;
  const rank = new Map();
  order.forEach((id, i) => {
    const key = String(id);
    if (!rank.has(key)) rank.set(key, i);
  });
  const placed = list
    .filter((p) => rank.has(String(p._id)))
    .sort((a, b) => rank.get(String(a._id)) - rank.get(String(b._id)));
  return [...placed, ...list.filter((p) => !rank.has(String(p._id)))];
}

/** A fair shuffle (Fisher–Yates). `random` returns a number in [0, 1). */
export function shuffle(items, random = Math.random) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The list with the item at index `from` moved to index `to`. */
export function moveItem(items, from, to) {
  const out = [...items];
  const [item] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, item);
  return out;
}
