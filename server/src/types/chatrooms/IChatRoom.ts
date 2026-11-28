import mongoose, { Document } from "mongoose";

export type MessageType =
  | "text"
  | "voice"
  | "image"
  | "location"
  | "file"
  | "system";

export default interface IChatRoom extends Document {
  participants: mongoose.Types.ObjectId[];
  name: string;
  imageUrl: string;
  isGroupChat: boolean;
  directKey?: string;
  lastMessage: {
    content: string | null;
    type: MessageType;
    senderName: string;
    timestamp: Date;
    deleted?: boolean;
  };
  admins: mongoose.Types.ObjectId[];
  adminPermissions: boolean;
}
