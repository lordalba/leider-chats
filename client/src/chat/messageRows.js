import { format } from "date-fns";
import { dayLabel } from "./format";

const idOf = (v) => (v && typeof v === "object" ? String(v._id) : v == null ? "" : String(v));

export function buildRows(messages, { myId, now, groupGapMs = 300000 }) {
  const rows = [];
  let lastDay = null;
  let prev = null; // previous message row's { row, time, sender, day }
  for (const message of messages || []) {
    const date = new Date(message.createdAt || message.timestamp);
    const day = format(date, "yyyy-MM-dd");
    if (day !== lastDay) {
      rows.push({ kind: "day", key: `day-${day}`, label: dayLabel(date, now) });
      lastDay = day;
      prev = null;
    }
    if (message.type === "system") {
      rows.push({ kind: "system", key: String(message._id), message });
      prev = null;
      continue;
    }
    const sender = idOf(message.senderId);
    const time = date.getTime();
    const row = {
      kind: "message",
      key: String(message._id),
      message,
      mine: sender !== "" && sender === String(myId),
      showSender: true,
      lastInRun: true,
    };
    if (prev && prev.sender === sender && time - prev.time <= groupGapMs) {
      row.showSender = false;
      prev.row.lastInRun = false;
    }
    rows.push(row);
    prev = { row, time, sender };
  }
  return rows;
}

function seenIds(message) {
  return new Set(((message && message.seenBy) || []).map(idOf));
}

export function seenState(message, participantCount) {
  return seenIds(message).size >= participantCount ? "seen" : "sent";
}

export function markSeen(messages, user) {
  const uid = idOf(user._id);
  return (messages || []).map((m) => {
    if (seenIds(m).has(uid)) return m;
    return {
      ...m,
      seenBy: [...(m.seenBy || []), { _id: user._id, username: user.username, profilePictureUrl: user.profilePictureUrl }],
    };
  });
}
