import { describe, it, expect } from "vitest";
import { chatPartner, chatTitle, filterChats, sortByActivity, applyIncoming, applyPreviewUpdate, previewText, unreadLabel } from "../src/chat/chatList";

const me = { _id: "me", username: "Me" };
const bob = { _id: "bob", username: "Bob" };

describe("chatPartner", () => {
  it("returns the participant who is not me", () => {
    expect(chatPartner({ isGroupChat: false, participants: [me, bob] }, "me")).toBe(bob);
  });
  it("returns null for a group", () => {
    expect(chatPartner({ isGroupChat: true, participants: [me, bob] }, "me")).toBeNull();
  });
});

describe("chatTitle", () => {
  it("uses the group name", () => {
    expect(chatTitle({ isGroupChat: true, name: "Crew", participants: [] }, "me")).toBe("Crew");
  });
  it("uses the partner's username", () => {
    expect(chatTitle({ isGroupChat: false, participants: [me, bob] }, "me")).toBe("Bob");
  });
  it("falls back when the partner left", () => {
    expect(chatTitle({ isGroupChat: false, participants: [me] }, "me")).toBe("Unknown chat");
  });
});

const mk = (id, extra = {}) => ({ _id: id, isGroupChat: true, name: id, participants: [], unreadMessages: 0, createdAt: "2026-01-01T00:00:00Z", ...extra });

describe("filterChats", () => {
  const direct = { _id: "d", isGroupChat: false, participants: [me, bob] };
  const chats = [direct, mk("Crew"), mk("Café")];
  it("returns everything for a blank query", () => {
    expect(filterChats(chats, "  ", "me")).toEqual(chats);
  });
  it("matches a direct chat by the partner's name, case-insensitively", () => {
    expect(filterChats(chats, "BOB", "me")).toEqual([direct]);
  });
  it("is accent-insensitive", () => {
    expect(filterChats(chats, "cafe", "me").map((c) => c._id)).toEqual(["Café"]);
    expect(filterChats(chats, "CAFÉ", "me").map((c) => c._id)).toEqual(["Café"]);
  });
});

describe("sortByActivity", () => {
  it("sorts newest first by lastMessage, falling back to createdAt, without mutating", () => {
    const a = mk("a", { lastMessage: { timestamp: "2026-02-01T00:00:00Z" } });
    const b = mk("b", { createdAt: "2026-03-01T00:00:00Z" });
    const c = mk("c", { lastMessage: { timestamp: "2026-01-15T00:00:00Z" } });
    const input = [a, c, b];
    expect(sortByActivity(input).map((x) => x._id)).toEqual(["b", "a", "c"]);
    expect(input.map((x) => x._id)).toEqual(["a", "c", "b"]);
  });
});

describe("applyIncoming", () => {
  const old = mk("old", { lastMessage: { content: "x", timestamp: "2026-01-02T00:00:00Z" } });
  const other = mk("other", { lastMessage: { content: "y", timestamp: "2026-01-03T00:00:00Z" } });
  const lastMessage = { content: "hi", type: "text", senderName: "Bob", timestamp: "2026-02-01T00:00:00Z" };
  const ev = { chatRoomId: "old", senderId: "bob", lastMessage };
  it("sets lastMessage, adds unread and moves the chat to the top", () => {
    const out = applyIncoming([other, old], ev, { myId: "me", openChatId: null });
    expect(out.map((c) => c._id)).toEqual(["old", "other"]);
    expect(out[0].lastMessage).toBe(lastMessage);
    expect(out[0].unreadMessages).toBe(1);
    expect(old.unreadMessages).toBe(0);
  });
  it("does not add unread for my own message", () => {
    const out = applyIncoming([old], { ...ev, senderId: "me" }, { myId: "me", openChatId: null });
    expect(out[0].unreadMessages).toBe(0);
    expect(out[0].lastMessage).toBe(lastMessage);
  });
  it("does not add unread for the open chat", () => {
    const out = applyIncoming([old], ev, { myId: "me", openChatId: "old" });
    expect(out[0].unreadMessages).toBe(0);
  });
  it("returns the same reference for an unknown id", () => {
    const chats = [old];
    expect(applyIncoming(chats, { ...ev, chatRoomId: "nope" }, { myId: "me", openChatId: null })).toBe(chats);
  });
});

describe("previewText", () => {
  const opts = { isGroup: false, myName: "Me" };
  it("prefixes mine with You:", () => {
    expect(previewText({ content: "hi", type: "text", senderName: "Me" }, opts)).toBe("You: hi");
  });
  it("prefixes others with their name in groups only", () => {
    const m = { content: "hi", type: "text", senderName: "bob" };
    expect(previewText(m, { isGroup: true, myName: "Me" })).toBe("bob: hi");
    expect(previewText(m, opts)).toBe("hi");
  });
  it("labels media", () => {
    const t = (type) => previewText({ content: null, type }, opts);
    expect(t("image")).toBe("Photo");
    expect(t("voice")).toBe("Voice message");
    expect(t("location")).toBe("Location");
    expect(t("file")).toBe("File");
    expect(previewText({ content: null, type: "image", senderName: "Me" }, opts)).toBe("You: Photo");
  });
  it("tolerates the legacy shape and missing messages", () => {
    expect(previewText({ content: "old", timestamp: "t" }, { isGroup: true, myName: "Me" })).toBe("old");
    expect(previewText(null, opts)).toBe("");
    expect(previewText(undefined, opts)).toBe("");
  });
});

describe("unreadLabel", () => {
  it("formats counts", () => {
    expect(unreadLabel(0)).toBe("");
    expect(unreadLabel(undefined)).toBe("");
    expect(unreadLabel(1)).toBe("1");
    expect(unreadLabel(99)).toBe("99");
    expect(unreadLabel(100)).toBe("99+");
  });
});

describe("previewText for a deleted message", () => {
  const deleted = (senderName) => ({ content: null, type: "image", senderName, timestamp: "t", deleted: true });
  it("says Message deleted with the usual prefixes", () => {
    expect(previewText(deleted("bob"), { isGroup: false, myName: "Me" })).toBe("Message deleted");
    expect(previewText(deleted("bob"), { isGroup: true, myName: "Me" })).toBe("bob: Message deleted");
    expect(previewText(deleted("Me"), { isGroup: false, myName: "Me" })).toBe("You: Message deleted");
  });
});

describe("applyPreviewUpdate", () => {
  const a = mk("a", { unreadMessages: 2, lastMessage: { content: "x", timestamp: "2026-01-01T00:00:00Z" } });
  const b = mk("b", { lastMessage: { content: "y", timestamp: "2026-01-03T00:00:00Z" } });
  const lastMessage = { content: null, type: "text", senderName: "bob", timestamp: "2026-01-01T00:00:00Z", deleted: true };
  it("replaces only that chat's lastMessage, keeping unread and order", () => {
    const out = applyPreviewUpdate([a, b], { chatRoomId: "a", lastMessage });
    expect(out.map((c) => c._id)).toEqual(["a", "b"]);
    expect(out[0].lastMessage).toBe(lastMessage);
    expect(out[0].unreadMessages).toBe(2);
    expect(out[1]).toBe(b);
    expect(a.lastMessage.content).toBe("x");
  });
  it("returns the same reference for an unknown id", () => {
    const chats = [a, b];
    expect(applyPreviewUpdate(chats, { chatRoomId: "nope", lastMessage })).toBe(chats);
  });
});
