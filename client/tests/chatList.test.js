import { describe, it, expect } from "vitest";
import { chatPartner, chatTitle } from "../src/chat/chatList";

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
