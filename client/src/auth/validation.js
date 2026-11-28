// Client-side field rules mirroring server/src/services/CredentialsService.ts.
export const RULES = {
  USERNAME_MIN: 3,
  USERNAME_MAX: 30,
  PASSWORD_MIN: 6,
  AGE_MIN: 1,
  AGE_MAX: 120,
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const checks = {
  identifier: (v) => (v.trim() ? null : "Enter your username or email."),
  loginPassword: (v) => (v ? null : "Enter your password."),
  username: (v) => {
    const t = v.trim();
    if (t.length < RULES.USERNAME_MIN || t.length > RULES.USERNAME_MAX) {
      return `Username must be ${RULES.USERNAME_MIN}–${RULES.USERNAME_MAX} characters.`;
    }
    if (t.includes("@")) return 'Username can\'t contain "@".';
    return null;
  },
  email: (v) => (EMAIL_RE.test(v.trim()) ? null : "Enter a valid email address."),
  password: (v) =>
    v.length >= RULES.PASSWORD_MIN
      ? null
      : `Use at least ${RULES.PASSWORD_MIN} characters.`,
  age: (v) => {
    const t = v.trim();
    const n = Number(t);
    return /^\d+$/.test(t) && n >= RULES.AGE_MIN && n <= RULES.AGE_MAX
      ? null
      : `Enter your age (${RULES.AGE_MIN}–${RULES.AGE_MAX}).`;
  },
};

export function fieldError(field, value) {
  const check = checks[field];
  if (!check) return null;
  return check(value == null ? "" : String(value));
}

export function formErrors(fields, values) {
  const errors = {};
  for (const f of fields) {
    const e = fieldError(f, values[f]);
    if (e) errors[f] = e;
  }
  return errors;
}

export function isEmpty(errors) {
  return Object.keys(errors).length === 0;
}

/**
 * Which sign-up field a server "taken" message is about, e.g.
 * "That username is already taken." -> "username". Other messages that merely
 * mention a field (e.g. "Username must be 3-30 characters") -> null.
 */
export function takenFieldFrom(message) {
  const text = String(message || "").toLowerCase();
  if (!/taken|already/.test(text)) return null;
  if (text.includes("username")) return "username";
  if (text.includes("email")) return "email";
  return null;
}
