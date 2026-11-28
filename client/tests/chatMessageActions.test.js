import { describe, it, expect } from "vitest";
import {
  isDeleted,
  canEdit,
  canDelete,
  replaceMessage,
  editErrorMessage,
} from "../src/chat/messageActions";

const me = "u1";
const text = { _id: "m1", senderId: { _id: "u1" }, type: "text", content: "hi" };

describe("isDeleted", () => {
  it("is true only when deletedAt is set", () => {
    expect(isDeleted(text)).toBe(false);
    expect(isDeleted({ ...text, deletedAt: "2026-11-28T10:00:00Z" })).toBe(true);
    expect(isDeleted(null)).toBe(false);
  });
});

describe("canEdit", () => {
  it("allows my own text message", () => {
    expect(canEdit(text, me)).toBe(true);
    expect(canEdit({ ...text, senderId: "u1" }, me)).toBe(true);
  });
  it("refuses someone else's, a non-text or a deleted message", () => {
    expect(canEdit({ ...text, senderId: { _id: "u2" } }, me)).toBe(false);
    expect(canEdit({ ...text, type: "image" }, me)).toBe(false);
    expect(canEdit({ ...text, deletedAt: "2026-11-28T10:00:00Z" }, me)).toBe(false);
    expect(canEdit(text, null)).toBe(false);
  });
});

describe("canDelete", () => {
  it("allows any of my messages that are not deleted", () => {
    expect(canDelete(text, me)).toBe(true);
    expect(canDelete({ ...text, type: "image" }, me)).toBe(true);
  });
  it("refuses someone else's or a deleted message", () => {
    expect(canDelete({ ...text, senderId: { _id: "u2" } }, me)).toBe(false);
    expect(canDelete({ ...text, deletedAt: "2026-11-28T10:00:00Z" }, me)).toBe(false);
  });
});

describe("replaceMessage", () => {
  const list = [text, { ...text, _id: "m2", content: "two" }];
  it("replaces the message with the same _id and keeps the order", () => {
    const out = replaceMessage(list, { ...text, _id: "m2", content: "edited" });
    expect(out.map((m) => m.content)).toEqual(["hi", "edited"]);
    expect(out).not.toBe(list);
  });
  it("returns the same array when the id is unknown", () => {
    expect(replaceMessage(list, { _id: "m9" })).toBe(list);
  });
});

describe("editErrorMessage", () => {
  it("maps the server codes to copy", () => {
    expect(editErrorMessage("forbidden")).toBe("You can only edit your own text messages.");
    expect(editErrorMessage("invalid")).toBe(
      "A message can't be empty or longer than 4,000 characters."
    );
    expect(editErrorMessage("timeout")).toBe("Couldn't save the edit. Try again.");
  });
});
