export const TYPING_TTL_MS = 3000;

export function messageTypeForFile(file) {
  const type = (file && file.type) || "";
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("audio/")) return "voice";
  return "file";
}

export function shouldEmitTyping(now, lastSentAt, intervalMs = 2000) {
  return now - lastSentAt >= intervalMs;
}

export function typingLabel(names) {
  if (!names || names.length === 0) return "";
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return `${names.length} people are typing…`;
}

export function canSend(text, hasFile) {
  return String(text || "").trim() !== "" || !!hasFile;
}
