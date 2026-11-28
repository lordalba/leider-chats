// The other person in a direct chat; null for groups (or when they left).
export function chatPartner(chat, myId) {
  if (!chat || chat.isGroupChat) return null;
  return (chat.participants || []).find((p) => p._id !== myId) || null;
}

export function chatTitle(chat, myId) {
  if (!chat) return "Unknown chat";
  if (chat.isGroupChat) return chat.name || "Unknown chat";
  const partner = chatPartner(chat, myId);
  return partner ? partner.username : "Unknown chat";
}

export const fold = (s) =>
  String(s == null ? "" : s).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

// Case- and accent-insensitive match on the chat title; blank query = all.
export function filterChats(chats, query, myId) {
  const q = fold(query).trim();
  if (!q) return chats;
  return chats.filter((c) => fold(chatTitle(c, myId)).includes(q));
}

const activityOf = (chat) => {
  const t = new Date((chat.lastMessage && chat.lastMessage.timestamp) || chat.createdAt).getTime();
  return isNaN(t) ? 0 : t;
};

// New array, newest activity first (stable for ties).
export function sortByActivity(chats) {
  return chats
    .map((chat, i) => ({ chat, i, t: activityOf(chat) }))
    .sort((a, b) => b.t - a.t || a.i - b.i)
    .map((x) => x.chat);
}

// Applies a `newChatMessage` event. Unknown chat id: returns `chats` itself.
export function applyIncoming(chats, event, { myId, openChatId }) {
  if (!chats.some((c) => c._id === event.chatRoomId)) return chats;
  const bump = event.senderId !== myId && event.chatRoomId !== openChatId ? 1 : 0;
  const next = chats.map((c) =>
    c._id === event.chatRoomId
      ? { ...c, lastMessage: event.lastMessage, unreadMessages: (c.unreadMessages || 0) + bump }
      : c
  );
  return sortByActivity(next);
}

// Applies a `chatPreviewUpdated` event (the newest message was edited or
// deleted): swaps lastMessage only, no unread bump, no re-sort. Unknown chat
// id: returns `chats` itself.
export function applyPreviewUpdate(chats, event) {
  if (!event || !chats.some((c) => c._id === event.chatRoomId)) return chats;
  return chats.map((c) => (c._id === event.chatRoomId ? { ...c, lastMessage: event.lastMessage } : c));
}

const MEDIA_LABELS = { image: "Photo", voice: "Voice message", location: "Location", file: "File" };

// "Mine" is decided by lastMessage.senderName === myName (works for the list
// fetch and the live event alike). Legacy messages (no type / senderName) are
// plain text with no prefix.
export function previewText(lastMessage, { isGroup, myName } = {}) {
  if (!lastMessage) return "";
  const type = lastMessage.type || "text";
  const body = lastMessage.deleted ? "Message deleted" : MEDIA_LABELS[type] || lastMessage.content || "";
  if (!body) return "";
  if (type === "system") return body;
  const sender = lastMessage.senderName;
  if (sender && myName && sender === myName) return `You: ${body}`;
  if (isGroup && sender) return `${sender}: ${body}`;
  return body;
}

export function unreadLabel(n) {
  if (!n || n < 1) return "";
  return n > 99 ? "99+" : String(n);
}
