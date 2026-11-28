// models/Message.ts
import mongoose, { Schema } from "mongoose";
import IChatRoom from "../../types/chatrooms/IChatRoom";

const chatRoomSchema = new Schema<IChatRoom>(
  {
    participants: [
      {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
    ],
    lastMessage: {
      content: { type: String, default: null },
      type: {
        type: String,
        enum: ["text", "voice", "image", "location", "file", "system"],
        default: "text",
      },
      senderName: { type: String },
      timestamp: { type: Date },
      // Set when the message this preview describes was deleted.
      deleted: { type: Boolean, required: false },
    },
    imageUrl: {
      type: String,
      required: false,
    },
    name: {
      type: String,
      required: false,
    },
    isGroupChat: {
      type: Boolean,
      required: true
    },
    // Direct chats only: the two sorted participant ids joined by ":". The
    // unique index makes concurrent "open our direct chat" requests resolve
    // to one document. Groups never set it (sparse).
    directKey: {
      type: String,
      required: false,
      unique: true,
      sparse: true,
    },
    admins: [
      {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
    ],
    adminPermissions: {
      type: Boolean,
      required: true,
      default: false
    },
  },
  { timestamps: true }
);

export default mongoose.model<IChatRoom>("ChatRoom", chatRoomSchema);
