import { MyUserRequest } from "../../types/express";
import { Response } from "express";
import mongoose from "mongoose";
import {
  fetchUserChats,
  fetchChatMessages,
  fetchUsersRelatedChats,
  fetchUnreadMessagesCount,
  patchAdminPermissions
} from "../../services/ChatRoomService";
import { createChatRoom } from "../../services/ChatRoomService";
import ChatRoom from "../../models/chatrooms/ChatRoom";
import path from "path";
import fs from "fs";

export const getUserChats = async (
  req: MyUserRequest,
  res: Response
): Promise<Response> => {
  try {
    const userId = new mongoose.Types.ObjectId(req.userId);
    const userChatRooms = await fetchUserChats(userId);

    const chatroomsWithUnreadMessagesCount = await Promise.all(
      userChatRooms.map(async (chatroom: any) => ({
        ...chatroom.toObject(),
        unreadMessages: await fetchUnreadMessagesCount(chatroom._id, userId),
      }))
    );

    return res.status(200).json(chatroomsWithUnreadMessagesCount);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Server error." });
  }
};

export const getChatMessages = async (
  req: MyUserRequest,
  res: Response
): Promise<Response> => {
  try {
    if (!mongoose.isValidObjectId(req.params.chatRoomId)) {
      return res.status(400).json({ message: "Invalid chat id." });
    }
    const chatRoomId = new mongoose.Types.ObjectId(req.params.chatRoomId);

    const isMember = await ChatRoom.exists({
      _id: chatRoomId,
      participants: req.userId,
    });
    if (!isMember) {
      return res
        .status(403)
        .json({ message: "You are not a member of this chat." });
    }

    let before: Date | undefined;
    if (req.query.before !== undefined) {
      before = new Date(String(req.query.before));
      if (isNaN(before.getTime())) {
        return res.status(400).json({ message: "Invalid before date." });
      }
    }

    const parsedLimit = parseInt(String(req.query.limit), 10);
    const limit = Number.isNaN(parsedLimit)
      ? undefined
      : Math.min(100, Math.max(1, parsedLimit));

    const result = await fetchChatMessages(chatRoomId, { before, limit });

    return res.status(200).json(result);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Server error." });
  }
};

export const getRelatedChatroomsWithFriend = async (
  req: MyUserRequest,
  res: Response
) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.userId);
    const friendId = new mongoose.Types.ObjectId(req.params.friendId);
    console.log("in ze related when userId iz: " + JSON.stringify(userId)  + " and friend " + JSON.stringify(friendId));
    const relatedChats = await fetchUsersRelatedChats(userId, friendId);

    return res.status(200).json(relatedChats);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Server error." });
  }
};

const INVALID_CHAT_REQUEST = "That chat request isn't valid. Refresh and try again.";
const OBJECT_ID = /^[a-f0-9]{24}$/i;

// `participants` is a JSON string of user ids (multipart field). Returns the
// unique, lower-cased ids, or null when it isn't a JSON array of valid ids.
const parseParticipants = (raw: unknown): string[] | null => {
  if (typeof raw !== "string") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  if (!parsed.every((id) => typeof id === "string" && OBJECT_ID.test(id))) return null;
  return [...new Set((parsed as string[]).map((id) => id.toLowerCase()))];
};

export const createChatroom = async (
  req: MyUserRequest,
  res: Response
): Promise<Response> => {
  try {
    const { participants, name } = req.body;
    const participantIds = parseParticipants(participants);
    if (!participantIds) {
      return res.status(400).json({ message: INVALID_CHAT_REQUEST });
    }
    const me = String(req.userId).toLowerCase();
    if (!participantIds.some((id) => id !== me)) {
      return res.status(400).json({ message: "Choose at least one friend to chat with." });
    }
    // Never hand out (or create) a chat the requester isn't part of.
    if (!participantIds.includes(me)) {
      return res.status(400).json({ message: INVALID_CHAT_REQUEST });
    }
    const isGroupChat = participantIds.length > 2;

    // The client sends the literal "null" for an empty name field.
    const rawName = typeof name === "string" && name !== "null" ? name.trim() : "";
    if (isGroupChat && (rawName.length < 1 || rawName.length > 50)) {
      return res.status(400).json({ message: "Give the group a name." });
    }

    const objectIds = participantIds.map((id) => new mongoose.Types.ObjectId(id));
    const imageUrl = isGroupChat ? handleFileSaving(req) : null;
    const chat = await createChatRoom(
      objectIds,
      isGroupChat ? rawName : null,
      imageUrl,
      new mongoose.Types.ObjectId(req.userId)
    );
    return res.status(200).json(chat);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Server error." });
  }
};

export const updateAdminPermissions = async (
  req: MyUserRequest,
  res: Response
): Promise<Response> => {
  try {
    const { chatRoomId, newAdminPermissions } = req.body;
    await patchAdminPermissions(new mongoose.Types.ObjectId(chatRoomId), newAdminPermissions);
    return res.status(200).json("admin permissions updated in chatroom: " + chatRoomId + "are set to " + newAdminPermissions);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Server error." });
  }
};

const handleFileSaving = (req: MyUserRequest) => {
  if (req.file) {
    const fileExtension = path.extname(req.file.originalname);
    const newFileName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${fileExtension}`;
    const uploadPath = path.join(
      __dirname,
      `../../uploads/chatrooms`,
      newFileName
    );

    // Rename and move the uploaded file
    fs.rename(req.file.path, uploadPath, (err) => {
      if (err) throw err;
    });

    let chatroomImageUrl = `${process.env.SERVER_BASE_URL}${process.env.PORT}/uploads/chatrooms/${newFileName}`;

    return chatroomImageUrl;
  }

  return null;
};
