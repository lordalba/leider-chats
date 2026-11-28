import { describe, it, expect } from "vitest";
import {
  GROUP_NAME_MAX,
  filterFriends,
  primaryAction,
  groupNameValid,
  chatParticipants,
  personDetails,
  createErrorMessage,
} from "../src/chat/newChat";

const friends = [
  { _id: "b", username: "Bob" },
  { _id: "c", username: "Chloé" },
  { _id: "d", username: "dan" },
];

describe("filterFriends", () => {
  it("matches names case- and accent-insensitively", () => {
    expect(filterFriends(friends, "chloe").map((f) => f._id)).toEqual(["c"]);
    expect(filterFriends(friends, "  DAN ").map((f) => f._id)).toEqual(["d"]);
  });
  it("returns everyone for a blank query", () => {
    expect(filterFriends(friends, "")).toHaveLength(3);
  });
});

describe("primaryAction", () => {
  it("is disabled with nobody picked", () => {
    expect(primaryAction([], friends)).toEqual({ kind: "none", label: "Next" });
  });
  it("names the friend for one pick", () => {
    expect(primaryAction(["b"], friends)).toEqual({ kind: "direct", label: "Chat with Bob" });
  });
  it("reads Next for two or more", () => {
    expect(primaryAction(["b", "c"], friends)).toEqual({ kind: "next", label: "Next" });
  });
});

describe("groupNameValid", () => {
  it("needs 1 to 50 characters after trimming", () => {
    expect(groupNameValid("   ")).toBe(false);
    expect(groupNameValid("")).toBe(false);
    expect(groupNameValid(null)).toBe(false);
    expect(groupNameValid(" Band ")).toBe(true);
    expect(groupNameValid("x".repeat(GROUP_NAME_MAX))).toBe(true);
    expect(groupNameValid("x".repeat(GROUP_NAME_MAX + 1))).toBe(false);
  });
});

describe("chatParticipants", () => {
  it("adds me once, without mutating the picks", () => {
    const picked = ["b", "me"];
    expect(chatParticipants(picked, "me")).toEqual(["b", "me"]);
    expect(chatParticipants(["b"], "me")).toEqual(["b", "me"]);
    expect(picked).toEqual(["b", "me"]);
  });
});

describe("personDetails", () => {
  it("joins only the fields that exist", () => {
    expect(personDetails({ age: 30, profession: "Drummer", location: "Haifa" })).toBe(
      "30 • Drummer • Haifa"
    );
    expect(personDetails({ profession: "Drummer", location: undefined, age: null })).toBe("Drummer");
    expect(personDetails({ location: "  " })).toBe("");
    expect(personDetails(null)).toBe("");
  });
});

describe("createErrorMessage", () => {
  it("uses the server message when there is one", () => {
    expect(createErrorMessage({ response: { data: { message: "Give the group a name." } } })).toBe(
      "Give the group a name."
    );
  });
  it("falls back to a retry hint", () => {
    expect(createErrorMessage(new Error("Network Error"))).toBe("Couldn't create the chat. Try again.");
    expect(createErrorMessage({ response: { data: "oops" } })).toBe("Couldn't create the chat. Try again.");
  });
});
