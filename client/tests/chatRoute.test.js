import { describe, it, expect } from "vitest";
import { chatPath, resolveOpenChat, roomTransition } from "../src/chat/chatRoute";

describe("chatPath", () => {
  it("builds the list and chat paths", () => {
    expect(chatPath()).toBe("/chatrooms");
    expect(chatPath("abc")).toBe("/chatrooms/abc");
  });
});

describe("resolveOpenChat", () => {
  it("finds the open chat", () => {
    expect(resolveOpenChat([{ _id: "a" }], "a")).toEqual({ chat: { _id: "a" }, missing: false });
  });
  it("flags an unknown id as missing", () => {
    expect(resolveOpenChat([], "zz")).toEqual({ chat: null, missing: true });
  });
  it("is quiet without an id", () => {
    expect(resolveOpenChat([], undefined)).toEqual({ chat: null, missing: false });
  });
});

describe("roomTransition", () => {
  it("joins the first chat", () => {
    expect(roomTransition(null, "a")).toEqual({ leave: null, join: "a" });
  });
  it("leaves the previous chat when switching", () => {
    expect(roomTransition("a", "b")).toEqual({ leave: "a", join: "b" });
  });
  it("leaves when no chat is open anymore", () => {
    expect(roomTransition("a", null)).toEqual({ leave: "a", join: null });
  });
  it("does nothing for the same chat or nothing to nothing", () => {
    expect(roomTransition("a", "a")).toEqual({ leave: null, join: null });
    expect(roomTransition(null, null)).toEqual({ leave: null, join: null });
  });
});
