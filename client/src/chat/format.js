import { differenceInCalendarDays, format } from "date-fns";

export function dayLabel(date, now) {
  const diff = differenceInCalendarDays(now, date);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff >= 2 && diff <= 6) return format(date, "EEEE");
  return format(date, "d MMM yyyy");
}

export function listTime(date, now) {
  const diff = differenceInCalendarDays(now, date);
  if (diff === 0) return format(date, "HH:mm");
  if (diff === 1) return "Yesterday";
  if (diff >= 2 && diff <= 6) return format(date, "EEE");
  return format(date, "dd/MM/yy");
}

const URL_RE = /(?:https?:\/\/|www\.)\S+/gi;
const TRAILING = /[.,!?)]+$/;

// Returns plain parts only; callers must render values as text, never as HTML.
export function linkify(text) {
  const parts = [];
  const str = String(text == null ? "" : text);
  const pushText = (value) => {
    if (!value) return;
    const last = parts[parts.length - 1];
    if (last && last.kind === "text") last.value += value;
    else parts.push({ kind: "text", value });
  };
  let idx = 0;
  let m;
  URL_RE.lastIndex = 0;
  while ((m = URL_RE.exec(str))) {
    let url = m[0];
    const trail = url.match(TRAILING);
    if (trail) url = url.slice(0, url.length - trail[0].length);
    pushText(str.slice(idx, m.index));
    if (url && !/^(https?:\/\/|www\.)$/i.test(url)) {
      parts.push({ kind: "link", value: url, href: /^https?:\/\//i.test(url) ? url : `https://${url}` });
    } else {
      pushText(url);
    }
    idx = m.index + url.length;
    URL_RE.lastIndex = idx;
  }
  pushText(str.slice(idx));
  return parts;
}

export function fileExtension(name) {
  const str = String(name == null ? "" : name);
  const i = str.lastIndexOf(".");
  if (i < 0 || i === str.length - 1) return "FILE";
  return str.slice(i + 1).toUpperCase();
}

// Keeps the start and the end of a name (the end carries the extension).
export function middleTruncate(name, max) {
  const str = String(name == null ? "" : name);
  if (str.length <= max) return str;
  const keep = Math.max(max - 1, 2);
  const tail = Math.ceil(keep / 2);
  const head = keep - tail;
  return `${str.slice(0, head)}\u2026${str.slice(str.length - tail)}`;
}

export function parseLatLon(content) {
  const [a, b] = String(content == null ? "" : content).split(",");
  if (a == null || b == null || a.trim() === "" || b.trim() === "") return null;
  const lat = Number(a);
  const lon = Number(b);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}
