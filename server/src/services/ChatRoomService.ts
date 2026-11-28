import ChatRoom from "../models/chatrooms/ChatRoom";
import Message from "../models/chatrooms/Message";
import IMessage from "../types/chatrooms/IMessage";
import IChatRoom from "../types/chatrooms/IChatRoom";
import mongoose from "mongoose";

export const directChatKey = (
  a: mongoose.Types.ObjectId | string,
  b: mongoose.Types.ObjectId | string
): string => [String(a), String(b)].sort().join(":");

const isDuplicateKeyError = (error: unknown): boolean =>
  !!error && (error as { code?: number }).code === 11000;

const findOrCreateDirectChat = async (
  a: mongoose.Types.ObjectId,
  b: mongoose.Types.ObjectId,
  chatCreatorId: mongoose.Types.ObjectId
): Promise<IChatRoom> => {
  // Also finds direct chats created before directKey existed.
  const existing = await ChatRoom.findOne({
    isGroupChat: false,
    participants: { $all: [a, b], $size: 2 },
  }).exec();
  if (existing) return existing;

  const directKey = directChatKey(a, b);
  const upsert = () =>
    ChatRoom.findOneAndUpdate(
      { directKey },
      {
        $setOnInsert: {
          participants: [a, b],
          isGroupChat: false,
          admins: [chatCreatorId],
          adminPermissions: false,
        },
      },
      { upsert: true, new: true }
    ).exec();
  try {
    return (await upsert()) as IChatRoom;
  } catch (error) {
    // Two upserts raced on the unique index: the other one inserted it.
    if (!isDuplicateKeyError(error)) throw error;
    const winner = await ChatRoom.findOne({ directKey }).exec();
    if (!winner) throw error;
    return winner;
  }
};

export const createChatRoom = async (
  participantIds: mongoose.Types.ObjectId[],
  name: string | null,
  imageUrl: string | null,
  chatCreatorId: mongoose.Types.ObjectId
): Promise<IChatRoom> => {
  const isGroupChat = participantIds.length > 2;

  // Two people only ever share one direct chat.
  if (!isGroupChat && participantIds.length === 2) {
    return findOrCreateDirectChat(participantIds[0], participantIds[1], chatCreatorId);
  }

  const chatRoom = new ChatRoom({
    participants: participantIds,
    ...(name && { name }),
    ...(imageUrl && { imageUrl }),
    isGroupChat: isGroupChat,
    admins: [chatCreatorId],
  });

  await chatRoom.save();

  return chatRoom;
};

export const fetchUserChats = async (
  userId: mongoose.Types.ObjectId
): Promise<IChatRoom[]> => {
  const userChatRooms = await ChatRoom.find({
    participants: userId,
  })
    .populate(
      "participants",
      "username profilePictureUrl lastConnected age profession location"
    )
    .sort({ updatedAt: -1 }) // Sort by most recent activity
    .exec();

  return userChatRooms;
};

export const fetchUsersRelatedChats = async (
  userId: mongoose.Types.ObjectId,
  otherId: mongoose.Types.ObjectId
): Promise<IChatRoom[]> => {
  const userChatRooms = await ChatRoom.find({
    participants: { $all: [userId, otherId] },
    $expr: { $gt: [{ $size: "$participants" }, 2] },
  })
    .select("name imageUrl")
    .exec();

  return userChatRooms;
};

export const fetchChatMessages = async (
  chatRoomId: mongoose.Types.ObjectId,
  opts: { before?: Date; limit?: number } = {}
): Promise<{ messages: IMessage[]; hasMore: boolean }> => {
  const limit = opts.limit ?? 50;
  const filter: Record<string, unknown> = { chatRoomId };
  if (opts.before) filter.createdAt = { $lt: opts.before };

  // Fetch one extra row to learn whether older messages remain.
  const rows = await Message.find(filter)
    .populate("senderId", "username profilePictureUrl")
    .populate("seenBy", "username profilePictureUrl")
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .exec();

  const hasMore = rows.length > limit;
  const messages = rows.slice(0, limit).reverse();
  // A deleted message keeps its place in the history but never its payload.
  messages.forEach((m) => {
    if (m.deletedAt) m.set({ content: null, mediaUrl: null, fileName: null });
  });

  return { messages, hasMore };
};

export const patchAdminPermissions = async (
  chatRoomId: mongoose.Types.ObjectId,
  newAdminPerssions: boolean
) => {
  await ChatRoom.findByIdAndUpdate(chatRoomId, {
    adminPermissions: newAdminPerssions,
  });
};

export const updateUserAdminInChat = async (
  chatRoomId: mongoose.Types.ObjectId,
  participantId: mongoose.Types.ObjectId,
  updateToAdmin: boolean
) => {
  updateToAdmin
    ? await ChatRoom.findByIdAndUpdate(
        chatRoomId,
        { $addToSet: { admins: participantId } },
        { new: true }
      )
    : await ChatRoom.findByIdAndUpdate(
        chatRoomId,
        { $pull: { admins: participantId } },
        { new: true }
      );
};

export const removeUserFromChat = async (
  chatRoomId: mongoose.Types.ObjectId,
  participantId: mongoose.Types.ObjectId,
  removedUserName: string,
  removerName: string
) => {
  await ChatRoom.findByIdAndUpdate(
    chatRoomId,
    { $pull: { participants: participantId } },
    { new: true }
  );

  const message = new Message({
    chatRoomId,
    content: `${removedUserName} was removed by ${removerName}.`,
    type: "system",
  });

  await message.save();

  return message;
};

export const saveChatMessage = async (
  chatRoomId: mongoose.Types.ObjectId,
  senderId: mongoose.Types.ObjectId,
  content: string,
  type: string,
  fileName: string,
  mediaUrl: string
): Promise<IMessage> => {
  const message = new Message({
    chatRoomId: chatRoomId,
    senderId: senderId,
    content: content,
    seenBy: [senderId],
    type: type,
    fileName: fileName,
    mediaUrl: mediaUrl,
  });

  await message.save();

  const populated = await message.populate("senderId", "username profilePictureUrl");
  const sender = populated.senderId as unknown as { username?: string };

  await ChatRoom.findByIdAndUpdate(chatRoomId, {
    lastMessage: {
      content: content ?? null,
      type: message.type,
      senderName: sender?.username ?? "",
      timestamp: message.timestamp,
    },
  });

  return populated;
};

export const fetchUnreadMessagesCount = async (
  chatRoomId: mongoose.Types.ObjectId,
  userId: mongoose.Types.ObjectId
): Promise<Number> => {
  const unreadMessagesCount = await Message.countDocuments({
    chatRoomId,
    seenBy: { $ne: userId },
  });

  return unreadMessagesCount;
};

export const deleteChatRoom = async (chatRoomId: mongoose.Types.ObjectId) => {
  await ChatRoom.deleteOne({ _id: chatRoomId });
};

export const exitChatRoom = async (
  chatRoomId: mongoose.Types.ObjectId,
  participantId: mongoose.Types.ObjectId,
  participantName: string
) => {
  const updatedChatRoom = await ChatRoom.findByIdAndUpdate(
    chatRoomId,
    { $pull: { participants: participantId } },
    { new: true }
  );

  if (updatedChatRoom && updatedChatRoom.participants.length === 0) {
    await ChatRoom.findByIdAndDelete(chatRoomId);
  }

  const message = new Message({
    chatRoomId,
    content: `${participantName} has left the chatroom.`,
    type: "system",
  });

  await message.save();

  return message;
};

export const markUnreadMessagesAsSeen = async (
  unreadMessage: IMessage[],
  userId: mongoose.Types.ObjectId
): Promise<void> => {
  try {
    unreadMessage.forEach(async (unreadMessage: any) => {
      let message = await Message.findById(unreadMessage._id);

      if (message) {
        message.seenBy.push(userId);
        await message.save();
      }
    });
  } catch (error) {
    console.error("Error updating message seen status:", error);
  }
};
