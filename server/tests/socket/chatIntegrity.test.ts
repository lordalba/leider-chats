import { Socket as ClientSocket } from "socket.io-client";
import { startTestServer, connectAs } from "../helpers/socketHarness";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../helpers/db";
import { makeUser, makeChat } from "../helpers/fixtures";
import chatRoomHandler from "../../src/socketHandlers/chatRoomHandler";
import messageHandler from "../../src/socketHandlers/messageHandler";
import connectionHandler from "../../src/socketHandlers/connectionHandler";
import Message from "../../src/models/chatrooms/Message";
import ChatRoom from "../../src/models/chatrooms/ChatRoom";
import IUser from "../../src/types/IUser";

let server: Awaited<ReturnType<typeof startTestServer>>;
let clients: ClientSocket[] = [];

beforeAll(async () => {
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
  await connectTestDb();
  server = await startTestServer((io, socket) => {
    connectionHandler(io, socket);
    chatRoomHandler(io, socket);
    messageHandler(io, socket);
  });
});

afterEach(async () => {
  clients.splice(0).forEach((c) => c.close());
  await new Promise((r) => setTimeout(r, 50));
  await clearTestDb();
});

afterAll(async () => {
  await server.close();
  await disconnectTestDb();
  jest.restoreAllMocks();
});

function waitFor<T = any>(socket: ClientSocket, event: string, timeout = 2000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`timed out waiting for ${event}`));
    }, timeout);
    const handler = (data: T) => {
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(data);
    };
    socket.on(event, handler);
  });
}

function expectNoEvent(socket: ClientSocket, event: string, ms = 400): Promise<void> {
  return new Promise((resolve, reject) => {
    const handler = (data: unknown) => {
      clearTimeout(timer);
      socket.off(event, handler);
      reject(new Error(`unexpected ${event}: ${JSON.stringify(data)}`));
    };
    const timer = setTimeout(() => {
      socket.off(event, handler);
      resolve();
    }, ms);
    socket.on(event, handler);
  });
}

const settle = (ms = 250) => new Promise((r) => setTimeout(r, ms));

async function connect(userId: string): Promise<ClientSocket> {
  const c = await connectAs(server.url, userId);
  clients.push(c);
  return c;
}

function ack(socket: ClientSocket, event: string, ...args: unknown[]): Promise<any> {
  return new Promise((resolve) => socket.emit(event, ...args, resolve));
}

// Two text messages from alice: `older` then `newest` (lastMessage points at newest).
async function setupPreview() {
  const a = await makeUser("alice");
  const b = await makeUser("bob");
  const chat = await makeChat([a, b], [a]);
  const older = await Message.create({ chatRoomId: chat._id, senderId: a._id, content: "first", type: "text" });
  await settle(10);
  const newest = await Message.create({ chatRoomId: chat._id, senderId: a._id, content: "second", type: "text" });
  await ChatRoom.updateOne(
    { _id: chat._id },
    { lastMessage: { content: "second", type: "text", senderName: "alice", timestamp: newest.timestamp } }
  );
  const sa = await connect(String(a._id));
  const sb = await connect(String(b._id));
  sa.emit("userOnline", String(a._id));
  sb.emit("userOnline", String(b._id));
  sa.emit("joinRoom", null, String(chat._id), String(a._id));
  await settle();
  return { a, b, chat, id: String(chat._id), older, newest, sa, sb };
}

describe("chat preview follows edits and deletes of the newest message", () => {
  it("deleting the newest message stores a deleted lastMessage and emits chatPreviewUpdated", async () => {
    const { id, newest, sa, sb } = await setupPreview();
    const got = waitFor(sb, "chatPreviewUpdated");
    expect((await ack(sa, "deleteMessage", String(newest._id))).ok).toBe(true);
    const payload = await got;
    expect(payload.chatRoomId).toBe(id);
    expect(payload.lastMessage).toMatchObject({ content: null, type: "text", senderName: "alice", deleted: true });
    const stored = await ChatRoom.findById(id);
    expect(stored!.lastMessage.content).toBeNull();
    expect(stored!.lastMessage.deleted).toBe(true);
    expect(stored!.lastMessage.senderName).toBe("alice");
  });

  it("editing the newest message rewrites lastMessage content and emits chatPreviewUpdated", async () => {
    const { id, newest, sa, sb } = await setupPreview();
    const got = waitFor(sb, "chatPreviewUpdated");
    expect((await ack(sa, "editMessage", String(newest._id), "second, fixed")).ok).toBe(true);
    const payload = await got;
    expect(payload).toMatchObject({ chatRoomId: id, lastMessage: { content: "second, fixed", type: "text" } });
    expect((await ChatRoom.findById(id))!.lastMessage.content).toBe("second, fixed");
  });

  it("deleting an older message leaves lastMessage alone and emits nothing", async () => {
    const { id, older, sa, sb } = await setupPreview();
    const none = expectNoEvent(sb, "chatPreviewUpdated");
    expect((await ack(sa, "deleteMessage", String(older._id))).ok).toBe(true);
    await none;
    const stored = await ChatRoom.findById(id);
    expect(stored!.lastMessage.content).toBe("second");
    expect(stored!.lastMessage.deleted).toBeFalsy();
  });
});

describe("messagesMarkedAsRead payload", () => {
  it("carries only the public user fields", async () => {
    const a = await makeUser("alice");
    const b = await makeUser("bob");
    const chat = await makeChat([a, b], [a]);
    const id = String(chat._id);
    const sa = await connect(String(a._id));
    const sb = await connect(String(b._id));
    sa.emit("joinRoom", null, id, String(a._id));
    await settle();
    const got = waitFor(sa, "messagesMarkedAsRead");
    sb.emit("joinRoom", null, id, String(b._id));
    const payload = await got;
    expect(payload.chatroomId).toBe(id);
    expect(payload.user.username).toBe("bob");
    expect(String(payload.user._id)).toBe(String(b._id));
    expect(payload.user.password).toBeUndefined();
    expect(payload.user.email).toBeUndefined();
    expect(Object.keys(payload.user).sort()).toEqual(
      expect.arrayContaining(["_id", "username"])
    );
    for (const key of Object.keys(payload.user)) {
      expect(["_id", "username", "profilePictureUrl"]).toContain(key);
    }
  });
});

describe("sendMessage length cap", () => {
  it("refuses text longer than 4,000 characters after trim and accepts 4,000", async () => {
    const a = await makeUser("alice");
    const b = await makeUser("bob");
    const chat = await makeChat([a, b], [a]);
    const id = String(chat._id);
    const sa = await connect(String(a._id));
    sa.emit("joinRoom", null, id, String(a._id));
    await settle();
    sa.emit("sendMessage", { chatRoomId: id, senderId: String(a._id), content: "x".repeat(4001), type: "text" });
    await settle(400);
    expect(await Message.countDocuments({ chatRoomId: chat._id })).toBe(0);
    const got = waitFor(sa, "newMessage");
    sa.emit("sendMessage", {
      chatRoomId: id,
      senderId: String(a._id),
      content: `  ${"y".repeat(4000)}  `,
      type: "text",
    });
    await got;
    expect(await Message.countDocuments({ chatRoomId: chat._id })).toBe(1);
  });
});

async function makeDirectChat(a: IUser, b: IUser) {
  const ids = [String(a._id), String(b._id)].sort();
  return ChatRoom.create({
    isGroupChat: false,
    participants: [a._id, b._id],
    admins: [a._id, b._id],
    directKey: ids.join(":"),
  });
}

describe("direct chat integrity", () => {
  it("refuses exitRoom on a direct chat", async () => {
    const a = await makeUser("alice");
    const b = await makeUser("bob");
    const chat = await makeDirectChat(a, b);
    const sa = await connect(String(a._id));
    sa.emit("exitRoom", String(chat._id), String(a._id), "alice");
    await settle(400);
    const stored = await ChatRoom.findById(chat._id);
    expect(stored!.participants.map(String).sort()).toEqual([String(a._id), String(b._id)].sort());
    expect(await Message.countDocuments({ chatRoomId: chat._id, type: "system" })).toBe(0);
  });

  it("refuses removeParticipantFromChat on a direct chat", async () => {
    const a = await makeUser("alice");
    const b = await makeUser("bob");
    const chat = await makeDirectChat(a, b);
    const sa = await connect(String(a._id));
    sa.emit("removeParticipantFromChat", String(chat._id), String(b._id), "bob", "alice");
    await settle(400);
    const stored = await ChatRoom.findById(chat._id);
    expect(stored!.participants.map(String).sort()).toEqual([String(a._id), String(b._id)].sort());
    expect(await Message.countDocuments({ chatRoomId: chat._id, type: "system" })).toBe(0);
  });
});
