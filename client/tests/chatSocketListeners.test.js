import { describe, it, expect } from "vitest";
import { listen } from "../src/chat/socketListeners";

function fakeSocket() {
  const s = { onCalls: [], offCalls: [] };
  s.on = (e, fn) => s.onCalls.push([e, fn]);
  s.off = (e, fn) => s.offCalls.push([e, fn]);
  return s;
}

describe("listen", () => {
  it("registers every handler", () => {
    const s = fakeSocket();
    const a = () => {};
    const b = () => {};
    listen(s, { a, b });
    expect(s.onCalls).toEqual([["a", a], ["b", b]]);
  });

  it("unbind removes exactly the registered functions", () => {
    const s = fakeSocket();
    const a = () => {};
    const b = () => {};
    const unbind = listen(s, { a, b });
    unbind();
    expect(s.offCalls).toHaveLength(2);
    s.onCalls.forEach(([e, fn], i) => {
      expect(s.offCalls[i][0]).toBe(e);
      expect(s.offCalls[i][1]).toBe(fn);
    });
  });

  it("null socket is a no-op", () => {
    let unbind;
    expect(() => { unbind = listen(null, { a() {} }); }).not.toThrow();
    expect(() => unbind()).not.toThrow();
  });
});
