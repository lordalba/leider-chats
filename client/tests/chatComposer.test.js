import { describe, it, expect } from "vitest";
import {
  messageTypeForFile,
  shouldEmitTyping,
  typingLabel,
  canSend,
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
