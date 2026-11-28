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

// Same cap as the server (sendMessage and editMessage), counted after trim.
export const MAX_MESSAGE_LENGTH = 4000;

export function isTooLong(text) {
  return String(text || "").trim().length > MAX_MESSAGE_LENGTH;
}

export function canSend(text, hasFile) {
  if (isTooLong(text)) return false;
  return String(text || "").trim() !== "" || !!hasFile;
}

// True only for a plain Enter that is not confirming an IME composition. On
// touch devices (coarse pointer) Enter adds a newline; only the button sends.
export function isSendKey(e, { coarsePointer = false } = {}) {
  if (!e || e.key !== "Enter") return false;
  if (coarsePointer) return false;
  if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return false;
  return !e.isComposing && e.keyCode !== 229;
}
