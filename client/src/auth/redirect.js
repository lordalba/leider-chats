// Where to send people around the login and sign-up pages. Pure (no store or
// router imports) so it can be unit tested.
export const AUTH_PATHS = ["/login", "/register"];
export const PUBLIC_PATHS = [...AUTH_PATHS, "/about"];
export const DEFAULT_AFTER_LOGIN = "/chatrooms";

// Accepts only in-app paths that are not auth pages; guards against open
// redirects ("//host", "/\host", full URLs) and redirect loops.
export function safeRedirect(target) {
  if (typeof target !== "string") return DEFAULT_AFTER_LOGIN;
  if (!target.startsWith("/")) return DEFAULT_AFTER_LOGIN;
  if (target.startsWith("//") || target.startsWith("/\\")) return DEFAULT_AFTER_LOGIN;
  const path = target.split(/[?#]/)[0];
  if (AUTH_PATHS.includes(path)) return DEFAULT_AFTER_LOGIN;
  return target;
}

export function guardDecision(to, loggedIn) {
  if (!loggedIn && !PUBLIC_PATHS.includes(to.path)) {
    return { path: "/login", query: { redirect: to.fullPath } };
  }
  if (loggedIn && AUTH_PATHS.includes(to.path)) {
    return safeRedirect(to.query && to.query.redirect);
  }
  return null;
}

export function logoutTarget(currentFullPath) {
  if (safeRedirect(currentFullPath) === currentFullPath) {
    return { path: "/login", query: { redirect: currentFullPath } };
  }
  return { path: "/login" };
}
