import mongoose from 'mongoose';

const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
  },
  username: {
    type: String,
    unique: true,
    sparse: true,
  },
  studentId: {
    type: String,
    unique: true,
    sparse: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
  },
  password: {
    type: String,
    // Optional to support social logins that don't have a local password
    required: false,
  },
  emailVerified: {
    type: Boolean,
    default: false,
  },
  accounts: [{
    provider: String, // 'credentials', 'google', 'azure-ad'
    providerAccountId: String,
    email: String, // the provider account's address (sign-in callbacks set it; strict mode dropped it)
    accessToken: String,
    refreshToken: String
  }],
  // sha256 of the emailed token (lib/registration.js), never the token itself.
  verificationToken: String,
  verificationTokenExpires: Date,
  // Where to send the person after they confirm, when they registered from a partner app such as
  // Teamwo. Only an API-key caller can set it, so the verify page never follows a URL a visitor typed.
  verificationReturnTo: String,
  // The last used verification link (sha256) and until when it still answers "done": mail
  // scanners open links before the person does.
  verificationUsedHash: String,
  verificationUsedUntil: Date,
  // Password reset (lib/registration.js): sha256 of the emailed token and its expiry.
  resetToken: String,
  resetTokenExpires: Date,
  role: {
    type: String,
    enum: ['student', 'teacher', 'admin'],
    required: true,
  },
  // Institution fields — this app is the source of truth for identity, so external apps
  // (e.g. Teamwo) read these instead of keeping their own copy.
  school: {
    type: String, // e.g. 'HCMUS'
    trim: true,
  },
  faculty: {
    type: String, // khoa/bộ môn
    trim: true,
  },
  cohort: {
    type: String, // khóa, e.g. 'K2024'
    trim: true,
  },
  profileCompleted: {
    type: Boolean,
    default: false,
  },
  accountCreationEmailSent: {
    type: Boolean,
    default: false,
  },
  active: {
    type: Boolean,
    default: true,
  },
  mustChangePassword: {
    type: Boolean,
    default: false,
  },
  // First sign-in without email (lib/activation.js): MSSV + an activation code, then a linked
  // Google account. Emailed passwords never reached students (school mail filters them).
  activation: {
    // bcrypt of the date of birth as ddmmyyyy, from the class roster. Accepted only until the
    // account is first claimed: classmates can know a birthday.
    dobHash: String,
    // sha256 of a one-time code a teacher/admin generated and handed to the student in person.
    codeHash: String,
    codeExpires: Date,
    // Set by a teacher/admin when the wrong person claimed the account: no sign-in, no activation.
    locked: { type: Boolean, default: false },
    claimedAt: Date,
    failedAttempts: { type: Number, default: 0 },
    blockedUntil: Date,
    // The step-1 ticket must carry this; linking clears it, so a ticket works once.
    ticketNonce: String,
  },
  // Wrong passwords on email + password sign-in (lib/passwordLogin.js). Kept apart from
  // activation's counter: they guard different secrets.
  login: {
    failedAttempts: Number,
    blockedUntil: Date,
  },
  // Who claimed, linked, unlinked or locked this account's sign-in, and when. Capped at 50.
  accessLog: [{
    at: { type: Date, default: Date.now },
    action: String, // claimed | unlinked | locked | code_issued
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    detail: String,
  }],
  // Raising it ends every open session of this account (the jwt callback compares it).
  sessionVersion: { type: Number, default: 0 },
}, { timestamps: true });

export default mongoose.models.User || mongoose.model('User', UserSchema);