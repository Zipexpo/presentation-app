// Roles and their dashboards, shared by the session callbacks (server) and the role switch (client).
//
// An admin can also work as a teacher, on their own classes and topics, without a second account.
// The session carries the role in use (session.user.role) and every check reads that one;
// session.user.roles lists the roles the person may switch to. The jwt callback only ever sets a
// role that rolesFor() grants from the database row.

/** The roles a database role grants, the role itself first. */
export function rolesFor(role) {
  if (role === 'admin') return ['admin', 'teacher'];
  return role ? [role] : [];
}

export const ROLE_LABELS = { admin: 'Admin', teacher: 'Teacher', student: 'Student' };

export function dashboardPath(role) {
  if (role === 'admin') return '/admin/management';
  if (role === 'teacher') return '/teacher';
  return '/student';
}

/**
 * Whether the app asks this database role to choose a password of its own. Teachers and admins
 * sign in with their school Google account, so they never have to. Students keep the step they
 * had after a first Google/Microsoft sign-in: Teamwo signs them in with that password.
 */
export function asksForPassword(role) {
  return role === 'student';
}
