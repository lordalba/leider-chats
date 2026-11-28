import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  store: {
    state: { connectedUser: null },
    dispatch: vi.fn(),
    commit: vi.fn(),
    getters: { "socket/socket": null },
  },
  router: { replace: vi.fn(() => Promise.resolve()), currentRoute: { fullPath: "/", path: "/" } },
  toast: { error: vi.fn(), info: vi.fn() },
}));

vi.mock("@/store/store", () => ({ default: mocks.store }));
vi.mock("@/router.js", () => ({ default: mocks.router }));
vi.mock("@/api/PersonalService", () => ({ fetchUserData: vi.fn() }));
vi.mock("vue", () => ({ default: { $toast: mocks.toast } }));

import { startSession, logout, watchOtherTabs, handleSessionExpired } from "../src/auth/session";
import { SESSION_EXPIRED_MESSAGE } from "../src/workspaces/taskBoard";
import { NETWORK_ERROR_MESSAGE } from "../src/api/AuthService";

let storage;
const calls = [];
beforeEach(() => {
  storage = {};
  vi.stubGlobal("localStorage", {
    getItem: (k) => (k in storage ? storage[k] : null),
    setItem: (k, v) => { storage[k] = String(v); },
    removeItem: (k) => { delete storage[k]; },
  });
  vi.clearAllMocks();
  mocks.store.state.connectedUser = null;
  mocks.router.currentRoute = { fullPath: "/", path: "/" };
  calls.length = 0;
});

describe("startSession", () => {
  it("loads the user with the token, then stores it, sets the user and connects", async () => {
    const fetchUser = vi.fn((token) => {
      calls.push(`fetch:${token}:stored=${storage.token === undefined ? "no" : "yes"}`);
      return Promise.resolve({ data: { _id: "u1" } });
    });
    mocks.store.dispatch.mockImplementation((name) => {
      calls.push(`${name}:stored=${storage.token === undefined ? "no" : "yes"}`);
    });
    const user = await startSession("a.b.c", { fetchUser });
    expect(fetchUser).toHaveBeenCalledWith("a.b.c");
    expect(storage.token).toBe("a.b.c");
    expect(user).toEqual({ _id: "u1" });
    expect(calls).toEqual([
      "fetch:a.b.c:stored=no",
      "setConnectedUser:stored=yes",
      "socket/initializeSocket:stored=yes",
    ]);
    expect(mocks.store.dispatch).toHaveBeenCalledWith("setConnectedUser", { _id: "u1" });
  });

  it("never touches localStorage and throws the server message when the fetch fails", async () => {
    const setItem = vi.spyOn(localStorage, "setItem");
    const removeItem = vi.spyOn(localStorage, "removeItem");
    const fetchUser = vi.fn().mockRejectedValue({ response: { data: { message: "Nope" } } });
    await expect(startSession("a.b.c", { fetchUser })).rejects.toThrow("Nope");
    expect(storage.token).toBeUndefined();
    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
    expect(mocks.store.dispatch).not.toHaveBeenCalled();
  });

  it("keeps an existing stored token when the fetch fails", async () => {
    storage.token = "old.tok.en";
    const fetchUser = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(startSession("a.b.c", { fetchUser })).rejects.toThrow(NETWORK_ERROR_MESSAGE);
    expect(storage.token).toBe("old.tok.en");
  });

  it.each([undefined, null, "", "null", 42])(
    "rejects an unusable token (%j) without fetching or storing",
    async (token) => {
      const fetchUser = vi.fn();
      await expect(startSession(token, { fetchUser })).rejects.toThrow(NETWORK_ERROR_MESSAGE);
      expect(fetchUser).not.toHaveBeenCalled();
      expect(storage.token).toBeUndefined();
      expect(mocks.store.dispatch).not.toHaveBeenCalled();
    }
  );
});

describe("logout", () => {
  it("expired: replaces to login with the redirect and shows the expiry toast", async () => {
    mocks.router.currentRoute = { fullPath: "/workspaces/1", path: "/workspaces/1" };
    storage.token = "a.b.c";
    await logout({ reason: "expired" });
    expect(storage.token).toBeUndefined();
    expect(mocks.router.replace).toHaveBeenCalledWith({
      path: "/login",
      query: { redirect: "/workspaces/1" },
    });
    expect(mocks.toast.error).toHaveBeenCalledWith(SESSION_EXPIRED_MESSAGE);
  });

  it("user: goes to /login with the logged-out toast", async () => {
    await logout({ reason: "user" });
    expect(mocks.router.replace).toHaveBeenCalledWith("/login");
    expect(mocks.toast.info).toHaveBeenCalledWith("You're logged out.");
  });

  it("other-tab: goes to /login with the other-tab toast", async () => {
    await logout({ reason: "other-tab" });
    expect(mocks.router.replace).toHaveBeenCalledWith("/login");
    expect(mocks.toast.info).toHaveBeenCalledWith("You logged out in another tab.");
  });

  it("handleSessionExpired collapses concurrent calls", async () => {
    mocks.store.state.connectedUser = { _id: "u1" };
    await Promise.all([handleSessionExpired(), handleSessionExpired()]);
    expect(mocks.router.replace).toHaveBeenCalledTimes(1);
  });
});

describe("handleSessionExpired without a session", () => {
  it("does nothing when no user is loaded", async () => {
    await handleSessionExpired();
    expect(mocks.router.replace).not.toHaveBeenCalled();
    expect(mocks.toast.error).not.toHaveBeenCalled();
  });

  it("a second 401 after logout does not run a second logout", async () => {
    mocks.store.state.connectedUser = { _id: "u1" };
    mocks.store.dispatch.mockImplementation((name, v) => {
      if (name === "setConnectedUser") mocks.store.state.connectedUser = v;
    });
    await handleSessionExpired();
    await handleSessionExpired();
    expect(mocks.router.replace).toHaveBeenCalledTimes(1);
    expect(mocks.toast.error).toHaveBeenCalledTimes(1);
    mocks.store.dispatch.mockReset();
  });
});

describe("watchOtherTabs", () => {
  function fakeWin() {
    const win = { addEventListener: vi.fn(), removeEventListener: vi.fn(), location: { reload: vi.fn() } };
    const stop = watchOtherTabs(win);
    return { win, stop, fire: (e) => win.addEventListener.mock.calls[0][1](e) };
  }

  it("logs out (other-tab) when the token is removed and a user is loaded", async () => {
    mocks.store.state.connectedUser = { _id: "u1" };
    const { fire, win } = fakeWin();
    fire({ key: "token", oldValue: "a.b.c", newValue: null });
    await vi.waitFor(() => expect(mocks.router.replace).toHaveBeenCalledWith("/login"));
    expect(mocks.toast.info).toHaveBeenCalledWith("You logged out in another tab.");
    expect(win.location.reload).not.toHaveBeenCalled();
  });

  it("ignores token removal when no user is loaded", () => {
    const { fire } = fakeWin();
    fire({ key: "token", oldValue: "a.b.c", newValue: null });
    expect(mocks.router.replace).not.toHaveBeenCalled();
  });

  it.each([null, "", "null"])("reloads on login in another tab (old=%j) when logged out", (old) => {
    const { fire, win } = fakeWin();
    fire({ key: "token", oldValue: old, newValue: "a.b.c" });
    expect(win.location.reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload on a fresh login when this tab has a user", () => {
    mocks.store.state.connectedUser = { _id: "u1" };
    const { fire, win } = fakeWin();
    fire({ key: "token", oldValue: null, newValue: "a.b.c" });
    expect(win.location.reload).not.toHaveBeenCalled();
  });

  it("reloads when the token changes to a different one", () => {
    mocks.store.state.connectedUser = { _id: "u1" };
    const { fire, win } = fakeWin();
    fire({ key: "token", oldValue: "a.b.c", newValue: "d.e.f" });
    expect(win.location.reload).toHaveBeenCalledTimes(1);
  });

  it("ignores other keys", () => {
    const { fire, win } = fakeWin();
    fire({ key: "theme", oldValue: null, newValue: "dark" });
    expect(win.location.reload).not.toHaveBeenCalled();
    expect(mocks.router.replace).not.toHaveBeenCalled();
  });

  it("returns an unsubscribe function", () => {
    const { win, stop } = fakeWin();
    stop();
    expect(win.removeEventListener).toHaveBeenCalledWith("storage", win.addEventListener.mock.calls[0][1]);
  });
});
