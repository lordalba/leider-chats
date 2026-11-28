import { differenceInCalendarDays, format, isToday, isYesterday } from "date-fns";

export function dayLabel(date, now) {
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";
  const diff = differenceInCalendarDays(now, date);
  if (diff >= 2 && diff <= 6) return format(date, "EEEE");
  return format(date, "d MMM yyyy");
}

export function listTime(date, now) {
  if (differenceInCalendarDays(now, date) === 0) return format(date, "HH:mm");
  const diff = differenceInCalendarDays(now, date);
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
