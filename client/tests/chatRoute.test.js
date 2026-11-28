import { describe, it, expect } from "vitest";
import { chatPath, resolveOpenChat } from "../src/chat/chatRoute";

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
