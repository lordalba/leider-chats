// The open chat lives in the URL: /chatrooms/<id>.
export function chatPath(chatId) {
  return chatId ? `/chatrooms/${chatId}` : "/chatrooms";
}

export function resolveOpenChat(chats, chatId) {
  if (!chatId) return { chat: null, missing: false };
  const chat = (chats || []).find((c) => c._id === chatId) || null;
  return { chat, missing: !chat };
}
