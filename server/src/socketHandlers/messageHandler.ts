import { Server, Socket } from "socket.io";
import mongoose from "mongoose";
import { saveChatMessage } from "../services/ChatRoomService";
import { usersInChatRooms } from "./chatRoomHandler";
import { OnlineUserService } from "../services/OnlineUserService";
import ChatRoom from "../models/chatrooms/ChatRoom";
import { canSendMessage, refuseUnauthenticated } from "./chatAuth";

const CLIENT_MESSAGE_TYPES: unknown[] = ["text", "voice", "image", "location", "file"];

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
