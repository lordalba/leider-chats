// What the current user may do with a message, and how updates are applied.
// Mirrors the server rules of editMessage / deleteMessage.

const idOf = (v) => (v && typeof v === "object" ? String(v._id) : v == null ? "" : String(v));

export function isDeleted(message) {
  return !!(message && message.deletedAt);
}

function isMine(message, myId) {
  return !!message && !!myId && idOf(message.senderId) === String(myId);
}

export function canEdit(message, myId) {
  return isMine(message, myId) && message.type === "text" && !isDeleted(message);
}

export function canDelete(message, myId) {
  return isMine(message, myId) && !isDeleted(message);
}

// Replace the message with the same _id; the same array when none matches.
export function replaceMessage(messages, updated) {
  const id = idOf(updated);
  const index = (messages || []).findIndex((m) => idOf(m) === id);
  if (index === -1) return messages;
  const next = messages.slice();
  next[index] = updated;
  return next;
}

export function editErrorMessage(code) {
  if (code === "forbidden") return "You can only edit your own text messages.";
  if (code === "invalid") return "A message can't be empty or longer than 4,000 characters.";
  return "Couldn't save the edit. Try again.";
}
