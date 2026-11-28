import { describe, it, expect } from "vitest";
import { isNearBottom, restoredScrollTop } from "../src/chat/scroll";

describe("isNearBottom", () => {
  it("is true at exactly 120px from the bottom", () => {
    expect(isNearBottom({ scrollTop: 780, scrollHeight: 1000, clientHeight: 100 })).toBe(true);
  });
  it("is false at 121px from the bottom", () => {
    expect(isNearBottom({ scrollTop: 779, scrollHeight: 1000, clientHeight: 100 })).toBe(false);
  });
  it("respects a custom threshold", () => {
    expect(isNearBottom({ scrollTop: 0, scrollHeight: 150, clientHeight: 100 }, 50)).toBe(true);
  });
});

describe("restoredScrollTop", () => {
  it("keeps the view anchored after prepending", () => {
    expect(restoredScrollTop(1000, 1600, 0)).toBe(600);
    expect(restoredScrollTop(1000, 1600, 40)).toBe(640);
  });
});
