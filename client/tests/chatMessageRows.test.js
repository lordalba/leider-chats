import { describe, it, expect } from "vitest";
import { buildRows, seenState, markSeen } from "../src/chat/messageRows";

const now = new Date("2026-11-28T12:00:00");
const msg = (id, sender, at, extra = {}) => ({
  _id: id,
  senderId: typeof sender === "string" ? { _id: sender } : sender,
  content: id,
  type: "text",
  createdAt: at,
  ...extra,
});
const msgs = (rows) => rows.filter((r) => r.kind === "message");

describe("buildRows", () => {
  it("groups same sender within 5 minutes", () => {
    const rows = buildRows(
      [msg("a", "u1", "2026-11-28T10:00:00"), msg("b", "u1", "2026-11-28T10:05:00"), msg("c", "u1", "2026-11-28T10:09:00")],
      { myId: "me", now }
    );
    expect(rows[0]).toEqual({ kind: "day", key: "day-2026-11-28", label: "Today" });
    const m = msgs(rows);
    expect(m.map((r) => [r.showSender, r.lastInRun])).toEqual([[true, false], [false, false], [false, true]]);
  });
  it("splits a run on a 6 minute gap", () => {
    const m = msgs(buildRows([msg("a", "u1", "2026-11-28T10:00:00"), msg("b", "u1", "2026-11-28T10:06:00")], { myId: "me", now }));
    expect(m.map((r) => [r.showSender, r.lastInRun])).toEqual([[true, true], [true, true]]);
  });
  it("splits on sender change", () => {
    const m = msgs(buildRows([msg("a", "u1", "2026-11-28T10:00:00"), msg("b", "u2", "2026-11-28T10:01:00")], { myId: "me", now }));
    expect(m.map((r) => [r.showSender, r.lastInRun])).toEqual([[true, true], [true, true]]);
  });
  it("splits at midnight and adds day rows", () => {
    const rows = buildRows([msg("a", "u1", "2026-11-27T23:59:00"), msg("b", "u1", "2026-11-28T00:01:00")], { myId: "me", now });
    expect(rows.map((r) => r.kind)).toEqual(["day", "message", "day", "message"]);
    expect(rows[0].label).toBe("Yesterday");
    expect(rows[2].label).toBe("Today");
    expect(msgs(rows).map((r) => [r.showSender, r.lastInRun])).toEqual([[true, true], [true, true]]);
  });
  it("system message breaks a run", () => {
    const rows = buildRows(
      [msg("a", "u1", "2026-11-28T10:00:00"), { _id: "s", type: "system", content: "x", createdAt: "2026-11-28T10:01:00" }, msg("b", "u1", "2026-11-28T10:02:00")],
      { myId: "me", now }
    );
    expect(rows.map((r) => r.kind)).toEqual(["day", "message", "system", "message"]);
    expect(rows[2].key).toBe("s");
    expect(msgs(rows).map((r) => [r.showSender, r.lastInRun])).toEqual([[true, true], [true, true]]);
  });
  it("mine compares string and populated ids", () => {
    const m = msgs(buildRows([msg("a", "me", "2026-11-28T10:00:00"), msg("b", "other", "2026-11-28T10:10:00"), { ...msg("c", "x", "2026-11-28T10:20:00"), senderId: "me" }], { myId: "me", now }));
    expect(m.map((r) => r.mine)).toEqual([true, false, true]);
    expect(m[0].key).toBe("a");
  });
  it("respects groupGapMs and empty input", () => {
    expect(buildRows([], { myId: "me", now })).toEqual([]);
    const m = msgs(buildRows([msg("a", "u1", "2026-11-28T10:00:00"), msg("b", "u1", "2026-11-28T10:02:00")], { myId: "me", now, groupGapMs: 60000 }));
    expect(m.map((r) => r.showSender)).toEqual([true, true]);
  });
});

describe("seenState", () => {
  it("counts distinct ids across strings and objects", () => {
    expect(seenState({ seenBy: ["a", { _id: "a" }, "a"] }, 2)).toBe("sent");
    expect(seenState({ seenBy: ["a", { _id: "b" }] }, 2)).toBe("seen");
  });
  it("handles missing seenBy", () => expect(seenState({}, 2)).toBe("sent"));
});

describe("markSeen", () => {
  it("pushes an entry carrying username and picture", () => {
    const out = markSeen([{ _id: "1", seenBy: [] }], { _id: "u2", username: "bob", profilePictureUrl: "/b.png" });
    expect(out[0].seenBy).toEqual([{ _id: "u2", username: "bob", profilePictureUrl: "/b.png" }]);
  });

  it("is idempotent", () => {
    const list = [{ _id: "1", seenBy: ["a"] }, { _id: "2" }, { _id: "3", seenBy: [{ _id: "me" }] }];
    const once = markSeen(list, { _id: "me" });
    const twice = markSeen(once, { _id: "me" });
    expect(twice).toEqual(once);
    expect(once[0].seenBy).toEqual(["a", { _id: "me", username: undefined, profilePictureUrl: undefined }]);
    expect(once[1].seenBy).toHaveLength(1);
    expect(once[2].seenBy).toEqual([{ _id: "me" }]);
  });
});

describe("buildRows with a now unrelated to the system clock", () => {
  it("labels days relative to the passed now", () => {
    const later = new Date("2030-03-15T12:00:00");
    const rows = buildRows(
      [msg("a", "u1", "2030-03-14T10:00:00"), msg("b", "u1", "2030-03-15T10:00:00")],
      { myId: "me", now: later }
    );
    expect(rows.filter((r) => r.kind === "day").map((r) => r.label)).toEqual(["Yesterday", "Today"]);
  });
});
