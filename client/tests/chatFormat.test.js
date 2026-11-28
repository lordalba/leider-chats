import { describe, it, expect } from "vitest";
import { dayLabel, listTime, linkify, middleTruncate, fileExtension, parseLatLon } from "../src/chat/format";

const now = new Date("2026-11-28T12:00:00");

describe("dayLabel", () => {
  it("Today", () => expect(dayLabel(new Date("2026-11-28T00:01:00"), now)).toBe("Today"));
  it("Yesterday", () => expect(dayLabel(new Date("2026-11-27T23:59:00"), now)).toBe("Yesterday"));
  it("weekday within last 6 days", () => {
    expect(dayLabel(new Date("2026-11-23T10:00:00"), now)).toBe("Monday");
    expect(dayLabel(new Date("2026-11-22T10:00:00"), now)).toBe("Sunday");
  });
  it("full date beyond 6 days", () => {
    expect(dayLabel(new Date("2026-11-21T10:00:00"), now)).toBe("21 Nov 2026");
    expect(dayLabel(new Date("2026-10-12T10:00:00"), now)).toBe("12 Oct 2026");
  });
});

describe("listTime", () => {
  it("time today", () => expect(listTime(new Date("2026-11-28T14:05:00"), now)).toBe("14:05"));
  it("Yesterday", () => expect(listTime(new Date("2026-11-27T09:00:00"), now)).toBe("Yesterday"));
  it("short weekday within 6 days", () => expect(listTime(new Date("2026-11-23T09:00:00"), now)).toBe("Mon"));
  it("dd/MM/yy otherwise", () => expect(listTime(new Date("2026-10-12T09:00:00"), now)).toBe("12/10/26"));
});

describe("linkify", () => {
  it("keeps trailing comma out of link", () => {
    expect(linkify("see https://x.io/a, ok")).toEqual([
      { kind: "text", value: "see " },
      { kind: "link", value: "https://x.io/a", href: "https://x.io/a" },
      { kind: "text", value: ", ok" },
    ]);
  });
  it("prepends https for www", () => {
    expect(linkify("www.a.com!")).toEqual([
      { kind: "link", value: "www.a.com", href: "https://www.a.com" },
      { kind: "text", value: "!" },
    ]);
  });
  it("strips trailing paren", () => {
    expect(linkify("(http://a.com/x)")[1]).toEqual({ kind: "link", value: "http://a.com/x", href: "http://a.com/x" });
  });
  it("plain text and html stay text", () => {
    expect(linkify("<b>hi</b>")).toEqual([{ kind: "text", value: "<b>hi</b>" }]);
    expect(linkify("")).toEqual([]);
  });
});

describe("independent of the system clock", () => {
  const later = new Date("2030-03-15T12:00:00");
  it("dayLabel uses the passed now", () => {
    expect(dayLabel(new Date("2030-03-15T01:00:00"), later)).toBe("Today");
    expect(dayLabel(new Date("2030-03-14T23:00:00"), later)).toBe("Yesterday");
    expect(dayLabel(new Date("2030-03-11T10:00:00"), later)).toBe("Monday");
    expect(dayLabel(new Date("2026-11-28T10:00:00"), later)).toBe("28 Nov 2026");
  });
  it("listTime uses the passed now", () => {
    expect(listTime(new Date("2030-03-15T14:05:00"), later)).toBe("14:05");
    expect(listTime(new Date("2030-03-14T14:05:00"), later)).toBe("Yesterday");
    expect(listTime(new Date("2026-11-28T10:00:00"), later)).toBe("28/11/26");
  });
});

describe("fileExtension", () => {
  it("uses the last dot", () => expect(fileExtension("a.b.c.tar.gz")).toBe("GZ"));
  it("no dot gives FILE", () => expect(fileExtension("README")).toBe("FILE"));
  it("trailing dot or empty gives FILE", () => {
    expect(fileExtension("name.")).toBe("FILE");
    expect(fileExtension(undefined)).toBe("FILE");
  });
});

describe("middleTruncate", () => {
  it("keeps short names", () => expect(middleTruncate("a.txt", 20)).toBe("a.txt"));
  it("truncates in the middle keeping the end", () => {
    const out = middleTruncate("a.b.c.tar.gz.very-long-name-here.tar.gz", 20);
    expect(out.length).toBeLessThanOrEqual(20);
    expect(out).toContain("\u2026");
    expect(out.endsWith("tar.gz")).toBe(true);
    expect(out.startsWith("a.b.")).toBe(true);
  });
  it("handles empty", () => expect(middleTruncate(undefined, 10)).toBe(""));
});

describe("parseLatLon", () => {
  it("parses valid", () => expect(parseLatLon("32.08, 34.78")).toEqual({ lat: 32.08, lon: 34.78 }));
  it("rejects invalid", () => {
    expect(parseLatLon("abc")).toBeNull();
    expect(parseLatLon("")).toBeNull();
    expect(parseLatLon(undefined)).toBeNull();
    expect(parseLatLon("91,0")).toBeNull();
    expect(parseLatLon("0,181")).toBeNull();
  });
});
