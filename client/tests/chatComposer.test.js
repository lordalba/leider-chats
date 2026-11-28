import { describe, it, expect } from "vitest";
import {
  messageTypeForFile,
  shouldEmitTyping,
  typingLabel,
  canSend,
  isSendKey,
  isTooLong,
  MAX_MESSAGE_LENGTH,
  TYPING_TTL_MS,
} from "../src/chat/composer";

describe("messageTypeForFile", () => {
  it("maps images, audio and everything else", () => {
    expect(messageTypeForFile({ type: "image/png" })).toBe("image");
    expect(messageTypeForFile({ type: "audio/ogg" })).toBe("voice");
    expect(messageTypeForFile({ type: "application/zip" })).toBe("file");
    expect(messageTypeForFile({ type: "" })).toBe("file");
    expect(messageTypeForFile({})).toBe("file");
  });
});

describe("shouldEmitTyping", () => {
  it("throttles by interval", () => {
    expect(shouldEmitTyping(1000, 0)).toBe(false);
    expect(shouldEmitTyping(2500, 0)).toBe(true);
    expect(shouldEmitTyping(1000, 0, 500)).toBe(true);
  });
});

describe("typingLabel", () => {
  it("formats names", () => {
    expect(typingLabel([])).toBe("");
    expect(typingLabel(["alice"])).toBe("alice is typing…");
    expect(typingLabel(["alice", "bob"])).toBe("alice and bob are typing…");
    expect(typingLabel(["a", "b", "c"])).toBe("3 people are typing…");
  });
});

describe("canSend", () => {
  it("needs text or a file", () => {
    expect(canSend("  ", false)).toBe(false);
    expect(canSend(" hi ", false)).toBe(true);
    expect(canSend("", true)).toBe(true);
  });
  it("exports the typing ttl", () => expect(TYPING_TTL_MS).toBe(3000));
});

describe("isSendKey", () => {
  const ev = (o) => ({ key: "Enter", shiftKey: false, isComposing: false, keyCode: 13, ...o });
  it("accepts plain Enter only", () => {
    expect(isSendKey(ev({}))).toBe(true);
    expect(isSendKey(ev({ shiftKey: true }))).toBe(false);
    expect(isSendKey(ev({ ctrlKey: true }))).toBe(false);
    expect(isSendKey(ev({ isComposing: true }))).toBe(false);
    expect(isSendKey(ev({ keyCode: 229 }))).toBe(false);
    expect(isSendKey(ev({ key: "a" }))).toBe(false);
  });
});

describe("isSendKey on touch devices", () => {
  const ev = (o) => ({ key: "Enter", shiftKey: false, isComposing: false, keyCode: 13, ...o });
  it("never sends on Enter with a coarse pointer (Enter adds a newline)", () => {
    expect(isSendKey(ev({}), { coarsePointer: true })).toBe(false);
  });
  it("sends on plain Enter with a fine pointer", () => {
    expect(isSendKey(ev({}), { coarsePointer: false })).toBe(true);
    expect(isSendKey(ev({ shiftKey: true }), { coarsePointer: false })).toBe(false);
  });
});

describe("message length limit", () => {
  it("is 4,000 characters after trim", () => {
    expect(MAX_MESSAGE_LENGTH).toBe(4000);
    expect(isTooLong("x".repeat(4000))).toBe(false);
    expect(isTooLong(`  ${"x".repeat(4000)}  `)).toBe(false);
    expect(isTooLong("x".repeat(4001))).toBe(true);
    expect(isTooLong(null)).toBe(false);
  });
  it("canSend is false when the text is too long, even with a file", () => {
    expect(canSend("x".repeat(4001), false)).toBe(false);
    expect(canSend("x".repeat(4001), true)).toBe(false);
    expect(canSend("x".repeat(4000), false)).toBe(true);
  });
});
