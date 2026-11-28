import { describe, it, expect } from "vitest";
import { RULES, fieldError, formErrors, isEmpty, takenFieldFrom } from "../src/auth/validation";

describe("RULES", () => {
  it("exposes the server limits", () => {
    expect(RULES).toEqual({
      USERNAME_MIN: 3,
      USERNAME_MAX: 30,
      PASSWORD_MIN: 6,
      AGE_MIN: 1,
      AGE_MAX: 120,
    });
  });
});

describe("fieldError", () => {
  it.each([
    ["identifier", "   ", "Enter your username or email."],
    ["identifier", "", "Enter your username or email."],
    ["identifier", " maya ", null],
    ["loginPassword", "", "Enter your password."],
    ["loginPassword", "1", null],
    ["username", "  ab ", "Username must be 3–30 characters."],
    ["username", "a".repeat(31), "Username must be 3–30 characters."],
    ["username", "a@bc", 'Username can\'t contain "@".'],
    ["username", " abc ", null],
    ["username", "a".repeat(30), null],
    ["email", "x", "Enter a valid email address."],
    ["email", "a@b", "Enter a valid email address."],
    ["email", "a b@c.de", "Enter a valid email address."],
    ["email", " a@b.co ", null],
    ["password", "12345", "Use at least 6 characters."],
    ["password", "123456", null],
    ["age", "", "Enter your age (1–120)."],
    ["age", "12.5", "Enter your age (1–120)."],
    ["age", "1e2", "Enter your age (1–120)."],
    ["age", "0", "Enter your age (1–120)."],
    ["age", "121", "Enter your age (1–120)."],
    ["age", " 30 ", null],
    ["age", "120", null],
    ["age", "1", null],
  ])("%s %j -> %j", (field, value, expected) => {
    expect(fieldError(field, value)).toBe(expected);
  });

  it("does not trim passwords", () => {
    expect(fieldError("password", "      ")).toBeNull();
  });
});

describe("formErrors / isEmpty", () => {
  it("returns only fields with errors", () => {
    expect(
      formErrors(["username", "email"], { username: "maya", email: "x" })
    ).toEqual({ email: "Enter a valid email address." });
  });

  it("isEmpty", () => {
    expect(isEmpty({})).toBe(true);
    expect(isEmpty({ a: "x" })).toBe(false);
  });
});

describe("takenFieldFrom", () => {
  it.each([
    ["That username is already taken.", "username"],
    ["That email is already registered.", "email"],
    ["Email taken", "email"],
  ])("maps %j to %j", (message, field) => {
    expect(takenFieldFrom(message)).toBe(field);
  });

  it.each([
    "Username must be 3-30 characters.",
    "Please enter a valid email.",
    "Something already went wrong.",
    "",
    undefined,
    null,
  ])("returns null for %j", (message) => {
    expect(takenFieldFrom(message)).toBeNull();
  });
});
