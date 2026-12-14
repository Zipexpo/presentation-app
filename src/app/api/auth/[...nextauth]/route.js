import NextAuth from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';
import AzureADProvider from 'next-auth/providers/azure-ad';
import { connectToDB } from '@/lib/db';
import User from '@/models/User';
import DomainRole from '@/models/DomainRole';
import { checkPassword } from '@/lib/passwordLogin';
import { STUDENT_DOMAINS } from '@/lib/registration';
import { TICKET_COOKIE, verifyTicket, activationStatus, pushLog } from '@/lib/activation';
import { rolesFor, asksForPassword } from '@/lib/roles';
import { withReturn } from '@/lib/returnTo';
import { claimPendingReviews } from '@/lib/paperProxy';

/** Emails are matched case-insensitively ("An@x.com" signed up, "an@x.com" typed). */
function findUserByEmail(email) {
  const escaped = String(email).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return User.findOne({ email: new RegExp(`^${escaped}$`, 'i') });
}

/**
 * False sends the person to /complete-profile to choose a password. Only students get that step.
 * Teachers and admins never need a password here, even when their row still says false: created
 * before this rule, or by a partner app (the schema default is false).
 */
const profileDone = (u) => u.profileCompleted !== false || !asksForPassword(u.role);

/** The fields the session carries, always taken from the database row. */
function sessionFields(u) {
  return {
    id: u._id,
    role: u.role,
    mustChangePassword: !!u.mustChangePassword,
    profileCompleted: profileDone(u),
    sessionVersion: u.sessionVersion || 0,
  };
}

/**
 * Signing in hands the account the paper sheets its topic's teacher entered for it before it had
 * an account (src/lib/paperProxy.js), whichever of its addresses the sheets were printed with.
 * Never in the way of signing in.
 */
async function claimEnteredReviews(user) {
  const id = String(user?.id ?? '');
  if (!/^[0-9a-f]{24}$/i.test(id)) return;
  try {
    await connectToDB();
    const row = await User.findById(id).select('name email accounts.email').lean();
    if (!row) return;
    await claimPendingReviews(row, [user.email, row.email, ...(row.accounts || []).map((a) => a?.email)]);
  } catch (err) {
    console.error('[auth] entered reviews not handed over:', err?.message || err);
  }
}

const sameProviderAccount = (account) => ({
  accounts: { $elemMatch: { provider: account.provider, providerAccountId: account.providerAccountId } },
});

/**
 * A teacher or admin who signs in with Google/Microsoft has no use for the temporary password an
 * import or a partner app emailed them. Drop it, as /activate does for students, instead of
 * stopping them on the forced "change password" screen. Whoever signs in with that temporary
 * password still has to replace it first.
 */
async function dropUnusedTempPassword(u) {
  if (!u.mustChangePassword || asksForPassword(u.role)) return u;
  const fresh = await User.findByIdAndUpdate(
    u._id,
    { $set: { mustChangePassword: false }, $unset: { password: 1 } },
    { new: true }
  );
  return fresh || u;
}

/**
 * The last step of /activate. MSSV + code were accepted there and left a signed ticket cookie
 * naming one account; the Google account just used becomes that student's sign-in.
 * Returns undefined when there is no ticket (an ordinary sign-in), true once linked, or an error URL.
 */
/** The callbackUrl NextAuth keeps in a cookie while Google/Microsoft has the person, parsed. */
function pendingCallback(jar) {
  const raw =
    jar.get('__Secure-next-auth.callback-url')?.value ?? jar.get('next-auth.callback-url')?.value;
  if (!raw) return null;
  try {
    // Next hands cookie values over decoded. Decoding again would split a ?next= holding "&".
    const value = /^(https?%3A|%2F)/i.test(raw) ? decodeURIComponent(raw) : raw;
    return new URL(value, 'http://localhost');
  } catch {
    return null;
  }
}

const isActivateReturn = (url) =>
  url?.pathname === '/profile' && url.searchParams.get('activated') === '1';

// Only a Google round trip started by /activate's own button may spend the ticket: NextAuth keeps
// that button's callbackUrl (/profile?activated=1) in a cookie until Google sends the person back.
// Otherwise a ticket left on a shared computer (MSSV + birthday typed, Google never pressed) would
// bind whoever next presses "Google" on /login, within its 15 minutes, to that student.
function startedFromActivate(jar) {
  return isActivateReturn(pendingCallback(jar));
}

/**
 * An error stop on /login or /activate that keeps the page the person was opening: the
 * callbackUrl of this sign-in, or for /activate's button the ?next= it carries.
 */
async function stopAt(page, code) {
  let back = null;
  try {
    const { cookies } = await import('next/headers');
    const url = pendingCallback(await cookies());
    back = isActivateReturn(url) ? url.searchParams.get('next') : url && url.pathname + url.search;
  } catch {
    // No request cookies here: stop without a way back.
  }
  return withReturn(`${page}?error=${code}`, back);
}

async function finishActivation(account, profile, user) {
  const { cookies } = await import('next/headers');
  const jar = await cookies();
  const raw = jar.get(TICKET_COOKIE)?.value;
  // An ignored ticket stays: the student can still come back and press the button.
  if (!raw || !startedFromActivate(jar)) return undefined;
  try {
    jar.delete(TICKET_COOKIE);
  } catch {
    // Not writable here: harmless, the nonce below still makes the ticket single-use.
  }

  const ticket = verifyTicket(raw);
  if (!ticket) return stopAt('/activate', 'expired');
  const target = await User.findById(ticket.uid);
  if (!target || target.activation?.ticketNonce !== ticket.nonce) return stopAt('/activate', 'expired');
  if (target.active === false) return stopAt('/login', 'disabled');
  if (activationStatus(target) === 'locked') return stopAt('/activate', 'locked');

  const owner = await User.findOne(sameProviderAccount(account));
  if (owner && !owner._id.equals(target._id)) return stopAt('/activate', 'google_taken');

  const providerEmail = profile?.email || user?.email || '';
  const update = {
    $set: { 'activation.claimedAt': target.activation?.claimedAt || new Date(), 'activation.failedAttempts': 0 },
    $unset: {
      'activation.ticketNonce': 1,
      'activation.codeHash': 1,
      'activation.codeExpires': 1,
      'activation.blockedUntil': 1,
    },
  };
  // The emailed temporary password never reached them. Drop it instead of keeping a password
  // nobody knows, which would also put them on the forced "change password" screen.
  if (target.mustChangePassword) {
    update.$set.mustChangePassword = false;
    update.$unset.password = 1;
  }
  pushLog(update, 'claimed', {
    detail: `${account.provider} ${providerEmail} (${ticket.m === 'code' ? 'mã giảng viên' : 'ngày sinh'})`,
  });
  if (!owner) {
    update.$push.accounts = {
      provider: account.provider,
      providerAccountId: account.providerAccountId,
      email: providerEmail,
    };
  }

  // Conditional on the nonce: two tabs racing with one ticket link at most once.
  const done = await User.findOneAndUpdate(
    { _id: target._id, 'activation.ticketNonce': ticket.nonce },
    update,
    { new: true }
  );
  if (!done) return stopAt('/activate', 'expired');
  Object.assign(user, sessionFields(done));
  return true;
}

export const authOptions = {
  providers: [
    // 1. Keep your existing credentials provider
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" }
      },
      // Errors are thrown as codes; /login maps them to messages. Returning null for every case
      // showed the literal "CredentialsSignin", and a Google-only account (no password) crashed
      // bcrypt with "Illegal arguments".
      async authorize(credentials) {
        await connectToDB();
        const email = String(credentials?.email || '').trim();
        const user = email ? await findUserByEmail(email) : null;
        if (!user) throw new Error('invalid');
        if (!user.password) throw new Error('no_password');
        // Five wrong passwords in a row stop password sign-in for 15 minutes. Unknown emails
        // above still answer 'invalid', like a wrong password.
        const check = await checkPassword(user, credentials?.password);
        if (check === 'blocked') throw new Error('too_many');
        if (check !== 'ok') throw new Error('invalid');
        if (!user.emailVerified) throw new Error('unverified');
        if (user.active === false) throw new Error('disabled');
        if (user.activation?.locked) throw new Error('locked');

        // Same flags as a Google sign-in: a teacher whose row says profileCompleted false is not
        // sent to /complete-profile, only asked to replace a temporary password.
        return { email: user.email, name: user.name, ...sessionFields(user) };
      }
    }),

    // 2/3. Google and Microsoft only when configured: an unconfigured provider still showed a
    // button on /login that ended on /error?error=Configuration.
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? [GoogleProvider({
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          authorization: { params: { prompt: "consent", access_type: "offline", response_type: "code" } }
        })]
      : []),
    ...(process.env.AZURE_AD_CLIENT_ID && process.env.AZURE_AD_CLIENT_SECRET
      ? [AzureADProvider({
          clientId: process.env.AZURE_AD_CLIENT_ID,
          clientSecret: process.env.AZURE_AD_CLIENT_SECRET,
          tenantId: process.env.AZURE_AD_TENANT_ID
        })]
      : []),
  ],

  callbacks: {
    // 4. Add account linking logic
    async signIn({ user, account, profile }) {
      await connectToDB();

      // 0. Check if user is already logged in (Account Linking Flow)
      // We need to retrieve the session. Since we are in the route handler, 
      // we might face issues getting headers directly in callback, 
      // but getServerSession works in App Router if imported.
      // Note: We need to import getServerSession from 'next-auth' 
      // AND use the LOCAL authOptions object (not imported from self to avoid circular dep if possible, 
      // but here we are IN the file defining it).

      // We can try to get the session. 
      // However, commonly in NextAuth v4 callbacks, you don't get the request object.
      // A workaround is to use the `email` to find the user if they exist.
      // BUT the user wants to link DIfferent emails.

      // Use `cookies` from Next.js headers to check for session token existence if getServerSession fails?
      // Actually, let's try obtaining the session.
      const { getServerSession } = await import('next-auth');
      const currentSession = await getServerSession(authOptions);

      // Signing in with a password while signed in is switching accounts, not linking one.
      if (currentSession?.user && account.provider !== 'credentials') {
        // User is logged in. We are LINKING this new account to them.
        const currentUser = await User.findById(currentSession.user.id);

        if (!currentUser) return false;

        // Check if this provider account is already linked to ANY user
        const accountAlreadyLinked = await User.findOne(sameProviderAccount(account));

        // Linking keeps the person signed in as themselves: without this the new token took the
        // provider's account id as `id` and lost the role, so /profile crashed and teachers got 403.
        Object.assign(user, sessionFields(currentUser));

        if (accountAlreadyLinked) {
          if (accountAlreadyLinked._id.toString() === currentUser._id.toString()) {
            // Already linked to THIS user. Just allow signin.
            return true;
          } else {
            // Linked to ANOTHER user. block it.
            // We return false or throw an error. 
            // NextAuth will redirect to error page.
            // ideally return string URL or false.
            return '/profile?error=AccountAlreadyLinked';
          }
        }

        // If it's not linked to anyone, link it to the current user
        await User.findByIdAndUpdate(currentUser._id, {
          $push: {
            accounts: {
              provider: account.provider,
              providerAccountId: account.providerAccountId,
              email: profile?.email || user?.email, // Store email for reference
              accessToken: account.access_token,
              refreshToken: account.refresh_token
            }
          }
        });

        return true;
      }

      // --- Standard Login / Registration Flow (No active session) ---

      // Credentials were fully checked in authorize() (password, verified, active).
      if (account.provider === 'credentials') return true;

      // Finishing /activate: this Google account becomes the student's sign-in.
      const activated = await finishActivation(account, profile, user);
      if (activated !== undefined) return activated;

      // A Google/Microsoft account linked earlier signs in to the account it is linked to, whatever
      // its address. Without this a linked Gmail fell through to the email lookup below and was
      // refused as "not a student email", although the profile page promised it would work.
      const linkedOwner = await User.findOne(sameProviderAccount(account));
      if (linkedOwner) {
        if (linkedOwner.active === false) return stopAt('/login', 'disabled');
        if (linkedOwner.activation?.locked) return stopAt('/login', 'locked');
        Object.assign(user, sessionFields(await dropUnusedTempPassword(linkedOwner)));
        return true;
      }

      // For social providers (Google/Microsoft)
      const email = profile?.email || user?.email;
      const existingUser = await findUserByEmail(email);
      if (existingUser && existingUser.active === false) return stopAt('/login', 'disabled');
      if (existingUser?.activation?.locked) return stopAt('/login', 'locked');

      // If user exists (via email/password)
      if (existingUser) {
        // Check if this social account is already linked
        const isLinked = existingUser.accounts?.some(
          acc => acc.provider === account.provider &&
            acc.providerAccountId === account.providerAccountId
        );

        // If not linked, add the new provider
        if (!isLinked) {
          await User.findByIdAndUpdate(existingUser._id, {
            $push: {
              accounts: {
                provider: account.provider,
                providerAccountId: account.providerAccountId,
                email: email, // Store email
                accessToken: account.access_token,
                refreshToken: account.refresh_token
              }
            }
          });
        }

        // Google/Microsoft just proved this address belongs to the person. If the account was
        // still waiting for its emailed link, whoever registered it may not be them: drop that
        // password and pending link. A student then sets their own on /complete-profile; a
        // teacher or admin does not need one.
        if (!existingUser.emailVerified) {
          existingUser.emailVerified = true;
          existingUser.password = undefined;
          existingUser.verificationToken = undefined;
          existingUser.verificationTokenExpires = undefined;
          existingUser.verificationReturnTo = undefined;
          existingUser.profileCompleted = !asksForPassword(existingUser.role);
          await existingUser.save();
        }

        // Update user object for session (both flags too: a returning Google user skipped the
        // forced password change and the profile completion otherwise).
        Object.assign(user, sessionFields(await dropUnusedTempPassword(existingUser)));
        return true;
      }

      // New user. Signing in with Google/Microsoft for the first time creates an account, so it
      // follows the same rule as /register: a student address, or a domain an admin configured
      // (Admin → domains, e.g. lecturers' @hcmus.edu.vn). Any other address used to become a
      // student account here.
      const domain = String(email || '').split('@')[1]?.toLowerCase() || '';
      const domainRole = await DomainRole.findOne({ domain });
      if (!domainRole && !STUDENT_DOMAINS.includes(domain)) return stopAt('/login', 'not_student_email');
      const role = domainRole?.role || 'student';

      const newUser = new User({
        email,
        name: profile?.name || user?.name || '',
        role,
        emailVerified: true, // Social logins are verified
        accounts: [{
          provider: account.provider,
          providerAccountId: account.providerAccountId,
          email: email,
          accessToken: account.access_token,
          refreshToken: account.refresh_token
        }],
        // A student chooses a password next, on /complete-profile; a teacher or admin never has to.
        profileCompleted: !asksForPassword(role),
      });

      await newUser.save();
      user.id = newUser._id;
      user.role = newUser.role;
      user.profileCompleted = newUser.profileCompleted;
      return true;
    },

    // 5. Keep your existing JWT and session callbacks
    async jwt({ token, user, trigger, session }) {
      if (trigger === "update") {
        // Re-read from the database instead of trusting the client: update({ role: 'admin' })
        // from the browser console used to be merged straight into the token.
        await connectToDB();
        const fresh = token.id ? await User.findById(token.id).catch(() => null) : null;
        if (!fresh || fresh.active === false) return { ...token, role: undefined, roles: [] };
        if ((fresh.sessionVersion || 0) !== (token.sv || 0)) throw new Error('Session revoked');
        const f = sessionFields(fresh);
        // The role in use: the one the role switch asks for, else the current one, as long as the
        // database grants it; otherwise the account's own role.
        const roles = rolesFor(f.role);
        const role = [session?.switchRole, token.role].find((r) => roles.includes(r)) || f.role;
        return { ...token, role, roles, mustChangePassword: f.mustChangePassword, profileCompleted: f.profileCompleted };
      }

      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.roles = rolesFor(user.role);
        token.mustChangePassword = user.mustChangePassword;
        token.sv = user.sessionVersion || 0;
        if (typeof user.profileCompleted !== 'undefined') {
          token.profileCompleted = user.profileCompleted;
        }
        await claimEnteredReviews(user);
        return token;
      }

      // Every later read of the session. A teacher locking an account (or removing a linked
      // Google account) raises sessionVersion, and that has to end sessions already open:
      // whoever claimed the account by mistake would otherwise stay signed in for 30 days.
      // Throwing is how next-auth v4 drops a session (it clears the cookie and returns none).
      if (token.id && /^[a-f0-9]{24}$/i.test(String(token.id))) {
        let fresh;
        try {
          await connectToDB();
          fresh = await User.findById(token.id).select('sessionVersion active role').lean();
        } catch (err) {
          console.error('[auth] session check skipped:', err?.message || err);
          return token; // a database hiccup must not sign everyone out
        }
        if (!fresh || fresh.active === false || (fresh.sessionVersion || 0) !== (token.sv || 0)) {
          throw new Error('Session revoked');
        }
        // A role change by an admin applies now, not when this 30-day token expires: a role the
        // account no longer has falls back to its own, and the switch lists what it has today.
        const roles = rolesFor(fresh.role);
        const next = { ...token, roles, role: roles.includes(token.role) ? token.role : fresh.role };
        // A teacher or admin already held on /complete-profile gets through at once. A student's
        // flag stays what sign-in set: that page signs them out once they have chosen a password.
        if (!asksForPassword(fresh.role)) next.profileCompleted = true;
        return next;
      }
      return token;
    },
    async session({ session, token }) {
      session.user.id = token.id;
      session.user.role = token.role;
      session.user.roles = token.roles || rolesFor(token.role);
      session.user.mustChangePassword = token.mustChangePassword ?? false;
      session.user.profileCompleted = token.profileCompleted ?? true;
      return session;
    }
  },

  // 6. Keep your existing pages configuration
  pages: {
    signIn: '/login',
    verifyRequest: '/verify-email',
    error: '/error'
  },
  session: {
    strategy: 'jwt',
  },
  secret: process.env.NEXTAUTH_SECRET,
};

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };