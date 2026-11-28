import { describe, it, expect } from "vitest";
import { safeRedirect, guardDecision, logoutTarget } from "../src/auth/redirect";

describe("safeRedirect", () => {
  it("keeps safe in-app paths", () => {
    expect(safeRedirect("/workspaces/1/tasks")).toBe("/workspaces/1/tasks");
    expect(safeRedirect("/chatrooms?x=1")).toBe("/chatrooms?x=1");
  });
  it("falls back for unsafe or auth targets", () => {
    for (const t of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", undefined, ["/a"], "/login", "/login?redirect=/x", "/register"]) {
      expect(safeRedirect(t)).toBe("/chatrooms");
    }
  });
});

describe("guardDecision", () => {
  const to = (fullPath, query = {}) => ({ path: fullPath.split("?")[0], fullPath, query });
  it("sends logged-out users to login with redirect", () => {
    expect(guardDecision(to("/profile"), false)).toEqual({ path: "/login", query: { redirect: "/profile" } });
  });
  it("lets logged-out users see public pages", () => {
    expect(guardDecision(to("/about"), false)).toBeNull();
    expect(guardDecision(to("/register"), false)).toBeNull();
  });
  it("keeps logged-in users off auth pages", () => {
    expect(guardDecision(to("/login?redirect=/friends", { redirect: "/friends" }), true)).toBe("/friends");
    expect(guardDecision(to("/register?redirect=/login", { redirect: "/login" }), true)).toBe("/chatrooms");
    expect(guardDecision(to("/profile"), true)).toBeNull();
  });
});

describe("logoutTarget", () => {
  it("adds redirect only when safe", () => {
    expect(logoutTarget("/workspaces/1")).toEqual({ path: "/login", query: { redirect: "/workspaces/1" } });
    expect(logoutTarget("/login")).toEqual({ path: "/login" });
  });
});
