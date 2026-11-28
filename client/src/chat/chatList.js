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
