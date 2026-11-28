// The open chat lives in the URL: /chatrooms/<id>.
export function chatPath(chatId) {
  return chatId ? `/chatrooms/${chatId}` : "/chatrooms";
}

export function resolveOpenChat(chats, chatId) {
  if (!chatId) return { chat: null, missing: false };
  const chat = (chats || []).find((c) => c._id === chatId) || null;
  return { chat, missing: !chat };
}

// Which socket rooms to leave and join when the open chat changes from
// `joinedId` (the room I'm in, or null) to `nextId` (or null for none).
export function roomTransition(joinedId, nextId) {
  const joined = joinedId || null;
  const next = nextId || null;
  if (joined === next) return { leave: null, join: null };
  return { leave: joined, join: next };
}
