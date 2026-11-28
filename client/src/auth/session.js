import Vue from "vue";
import store from "@/store/store";
import { SESSION_EXPIRED_MESSAGE } from "@/workspaces/taskBoard";
import { hasUsableToken } from "@/workspaces/socketCall";
import { logoutTarget } from "@/auth/redirect";
import { fetchUserData } from "@/api/PersonalService";
import { apiErrorMessage } from "@/api/AuthService";

/**
 * Log the current user out locally: drop the token and user, and tear down
 * the socket so the next login creates a fresh one with the new token
 * (initializeSocket only creates a socket when none is set).
 */
export function clearSession() {
  localStorage.removeItem("token");
  store.dispatch("setConnectedUser", undefined);
  const socket = store.getters["socket/socket"];
  if (socket) socket.disconnect();
  store.commit("socket/SET_SOCKET", null);
}

/**
 * Begin a session: store the token, load the user, then connect the socket
 * (which emits the user id, so the user must be set first). On failure the
 * token is removed and the error carries a user-facing message.
 */
export async function startSession(token, { fetchUser = fetchUserData } = {}) {
  localStorage.setItem("token", token);
  let user;
  try {
    const response = await fetchUser();
    user = response.data;
  } catch (error) {
    localStorage.removeItem("token");
    throw new Error(apiErrorMessage(error));
  }
  await store.dispatch("setConnectedUser", user);
  await store.dispatch("socket/initializeSocket");
  return user;
}

const LOGOUT_TOASTS = {
  user: ["info", "You're logged out."],
  expired: ["error", SESSION_EXPIRED_MESSAGE],
  "other-tab": ["info", "You logged out in another tab."],
};

/**
 * End the session locally and send the user to /login.
 * reason: "user" | "expired" | "other-tab".
 */
export async function logout({ reason }) {
  clearSession();
  const [level, message] = LOGOUT_TOASTS[reason] || LOGOUT_TOASTS.user;
  if (Vue.$toast) Vue.$toast[level](message);
  // Imported lazily: router.js pulls in every view, and views import the store.
  const { default: router } = await import("@/router.js");
  const target = reason === "expired" ? logoutTarget(router.currentRoute.fullPath) : "/login";
  try {
    await router.replace(target);
  } catch (error) {
    // Navigation duplicated/aborted (already on /login): nothing to do.
  }
}

let handlingExpiry = false;

/**
 * The server refused a request or event because the token is no longer
 * valid. Concurrent triggers collapse into one logout.
 */
export async function handleSessionExpired() {
  // Nothing to expire without a loaded session (a stale token on page load is
  // cleared quietly by restoreSession; later 401s after logout are no-ops).
  if (!store.state.connectedUser) return;
  if (handlingExpiry) return;
  handlingExpiry = true;
  try {
    await logout({ reason: "expired" });
  } catch (error) {
    console.error("session expiry handling failed:", error);
  } finally {
    handlingExpiry = false;
  }
}

/**
 * Keep tabs in sync through the "token" storage event (fires only in the
 * other tabs). Returns the unsubscribe function.
 */
export function watchOtherTabs(win = window) {
  const handler = (event) => {
    if (event.key !== "token") return;
    const oldUsable = hasUsableToken(event.oldValue);
    const newUsable = hasUsableToken(event.newValue);
    if (!newUsable) {
      if (store.state.connectedUser) {
        logout({ reason: "other-tab" }).catch((error) => console.error("logout failed:", error));
      }
    } else if (!oldUsable) {
      if (!store.state.connectedUser) win.location.reload();
    } else if (event.oldValue !== event.newValue) {
      win.location.reload();
    }
  };
  win.addEventListener("storage", handler);
  return () => win.removeEventListener("storage", handler);
}
