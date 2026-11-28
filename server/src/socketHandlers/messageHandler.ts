import { Server, Socket } from "socket.io";
import mongoose from "mongoose";
import { saveChatMessage } from "../services/ChatRoomService";
import { usersInChatRooms } from "./chatRoomHandler";
import { OnlineUserService } from "../services/OnlineUserService";
import ChatRoom from "../models/chatrooms/ChatRoom";
import Message from "../models/chatrooms/Message";
import {
  canSendMessage,
  isAuthenticatedChatParticipant,
  refuseUnauthenticated,
} from "./chatAuth";

const CLIENT_MESSAGE_TYPES: unknown[] = ["text", "voice", "image", "location", "file"];
export const MAX_MESSAGE_LENGTH = 4000;

type Ack = (response: { ok: true; data: unknown } | { ok: false; error: string }) => void;

// Load a message the authenticated socket user sent, or answer the ack with
// the reason it can't be changed. Returns null when an error was sent.
const loadOwnMessage = async (socket: Socket, event: string, messageId: unknown, ack: Ack) => {
  if (refuseUnauthenticated(socket, event)) {
    ack({ ok: false, error: "forbidden" });
    return null;
  }
  if (typeof messageId !== "string" || !mongoose.isValidObjectId(messageId)) {
    ack({ ok: false, error: "not_found" });
    return null;
  }
  const message = await Message.findById(messageId);
  if (!message) {
    ack({ ok: false, error: "not_found" });
    return null;
  }
  if (String(message.senderId) !== String(socket.data.userId)) {
    console.warn(`${event} refused for socket ${socket.id}: not the sender`);
    ack({ ok: false, error: "forbidden" });
    return null;
  }
  return message;
};

const broadcastUpdated = async (io: Server, message: InstanceType<typeof Message>) => {
  await message.populate("senderId", "username profilePictureUrl");
  await message.populate("seenBy", "username profilePictureUrl");
  io.to(String(message.chatRoomId)).emit("messageUpdated", message);
  return message;
};

const messageHandler = (io: Server, socket: Socket) => {
  socket.on("sendMessage", async (message) => {
    const { chatRoomId, senderId, content, type, fileName, mediaUrl } = message || {};

    if (refuseUnauthenticated(socket, "sendMessage")) return;
    // "system" lines are server-generated only; clients may not forge them.
    if (!CLIENT_MESSAGE_TYPES.includes(type)) {
      console.warn(`sendMessage refused for socket ${socket.id}: invalid message type ${JSON.stringify(type)}`);
      return;
    }
    if (
      String(socket.data.userId) !== String(senderId) ||
      !(await canSendMessage(socket, chatRoomId))
    ) {
      console.warn(`sendMessage refused for socket ${socket.id}: not allowed to post in this chat`);
      return;
    }

    const messageToSend = await saveChatMessage(
      chatRoomId,
      senderId,
      content,
      type,
      fileName,
      mediaUrl
    );

    if (messageToSend) {
      const currentUsersInRoom = usersInChatRooms[chatRoomId] || new Set();
      const objectIdArray = Array.from(
        currentUsersInRoom,
        (userId) => new mongoose.Types.ObjectId(userId)
      );

      messageToSend.seenBy = Array.from(objectIdArray);
      await messageToSend.save();
      await messageToSend.populate("seenBy", "username profilePictureUrl");

      io.to(chatRoomId).emit("newMessage", messageToSend);

      await handleUpdatingAllOnlineUsers(chatRoomId, senderId, io, {
        content: messageToSend.content ?? null,
        type: messageToSend.type,
        senderName: (messageToSend.senderId as any)?.username ?? "",
        timestamp: messageToSend.timestamp,
      });
    }
  });

  socket.on("editMessage", async (messageId: unknown, content: unknown, ack: unknown) => {
    if (typeof ack !== "function") return;
    const reply = ack as Ack;
    try {
      const message = await loadOwnMessage(socket, "editMessage", messageId, reply);
      if (!message) return;
      // Editing is posting: a current participant, and an admin in admin-only chats.
      if (!(await canSendMessage(socket, message.chatRoomId))) {
        console.warn(`editMessage refused for socket ${socket.id}: not allowed to post in this chat`);
        reply({ ok: false, error: "forbidden" });
        return;
      }
      if (message.type !== ("text" as unknown) || message.deletedAt) {
        reply({ ok: false, error: "forbidden" });
        return;
      }
      const text = typeof content === "string" ? content.trim() : "";
      if (text === "" || text.length > MAX_MESSAGE_LENGTH) {
        reply({ ok: false, error: "invalid" });
        return;
      }
      message.content = text;
      message.editedAt = new Date();
      await message.save();
      reply({ ok: true, data: await broadcastUpdated(io, message) });
    } catch (error) {
      console.error("editMessage failed:", error);
      reply({ ok: false, error: "server_error" });
    }
  });

  socket.on("deleteMessage", async (messageId: unknown, ack: unknown) => {
    if (typeof ack !== "function") return;
    const reply = ack as Ack;
    try {
      const message = await loadOwnMessage(socket, "deleteMessage", messageId, reply);
      if (!message) return;
      // Only current participants; admin-only mode doesn't block deleting your own message.
      if (!(await isAuthenticatedChatParticipant(socket, message.chatRoomId))) {
        console.warn(`deleteMessage refused for socket ${socket.id}: not a participant`);
        reply({ ok: false, error: "forbidden" });
        return;
      }
      if (!message.deletedAt) {
        message.deletedAt = new Date();
        message.set({ content: null, mediaUrl: null, fileName: null });
        await message.save();
      }
      reply({ ok: true, data: await broadcastUpdated(io, message) });
    } catch (error) {
      console.error("deleteMessage failed:", error);
      reply({ ok: false, error: "server_error" });
    }
  });

  socket.on("typing", (data) => {
    const { chatroomId, userId, username } = data || {};
    if (refuseUnauthenticated(socket, "typing")) return;
    if (String(socket.data.userId) !== String(userId)) {
      console.warn(`typing refused for socket ${socket.id}: userId does not match the authenticated user`);
      return;
    }
    io.to(chatroomId).emit("friendTyping", { chatroomId, userId, username });
  });
};

const handleUpdatingAllOnlineUsers = async (
  chatroomId: string,
  senderId: string,
  io: Server,
  lastMessage: unknown
) => {
  const allChatroomUsers = await ChatRoom.findById(chatroomId);

  if (allChatroomUsers) {
    const onlineUsers = allChatroomUsers.participants.filter((userId) =>
      OnlineUserService.isUserOnline(String(userId))
    );

    if (onlineUsers) {
      onlineUsers.forEach((userId) => {
        const socketIds = OnlineUserService.getUserSockets(String(userId));
        if (socketIds) {
          socketIds.forEach((socketId) => {
            io.to(socketId).emit("newChatMessage", {
              chatRoomId: chatroomId,
              senderId,
              lastMessage,
            });
          });
        }
      });
    }
  }
};

export default messageHandler;
