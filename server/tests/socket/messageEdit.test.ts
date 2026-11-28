import { Socket as ClientSocket } from "socket.io-client";
import { startTestServer, connectAs } from "../helpers/socketHarness";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../helpers/db";
import { makeUser, makeChat } from "../helpers/fixtures";
import chatRoomHandler from "../../src/socketHandlers/chatRoomHandler";
import messageHandler from "../../src/socketHandlers/messageHandler";
import connectionHandler from "../../src/socketHandlers/connectionHandler";
import Message from "../../src/models/chatrooms/Message";
import ChatRoom from "../../src/models/chatrooms/ChatRoom";
import { fetchChatMessages } from "../../src/services/ChatRoomService";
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

const settle = (ms = 250) => new Promise((r) => setTimeout(r, ms));

async function connect(userId: string | null): Promise<ClientSocket> {
  const c = await connectAs(server.url, userId);
  clients.push(c);
  return c;
}

function ack(socket: ClientSocket, event: string, ...args: unknown[]): Promise<any> {
  return new Promise((resolve) => socket.emit(event, ...args, resolve));
}

async function setup(type = "text") {
  const a = await makeUser("alice");
  const b = await makeUser("bob");
  const chat = await makeChat([a, b], [a]);
  const msg = await Message.create({
    chatRoomId: chat._id,
    senderId: a._id,
    content: type === "text" ? "hello" : undefined,
    type,
    mediaUrl: type === "text" ? undefined : "/uploads/pic.png",
    fileName: type === "text" ? undefined : "pic.png",
    seenBy: [a._id],
  });
  return { a, b, chat, msg, id: String(chat._id), msgId: String(msg._id) };
}

async function joinBoth(a: IUser, b: IUser, chatId: string) {
  const sa = await connect(String(a._id));
  const sb = await connect(String(b._id));
  sa.emit("joinRoom", null, chatId, String(a._id));
  sb.emit("joinRoom", null, chatId, String(b._id));
  await settle();
  return { sa, sb };
}

describe("editMessage", () => {
  it("lets the sender edit and broadcasts messageUpdated with editedAt to both clients", async () => {
    const { a, b, id, msgId } = await setup();
    const { sa, sb } = await joinBoth(a, b, id);
    const gotA = waitFor(sa, "messageUpdated");
    const gotB = waitFor(sb, "messageUpdated");
    const res = await ack(sa, "editMessage", msgId, "  hello again  ");
    expect(res.ok).toBe(true);
    expect(res.data.content).toBe("hello again");
    expect(res.data.editedAt).toBeTruthy();
    const [ua, ub] = await Promise.all([gotA, gotB]);
    for (const u of [ua, ub]) {
      expect(u._id).toBe(msgId);
      expect(u.content).toBe("hello again");
      expect(u.editedAt).toBeTruthy();
      expect(u.senderId.username).toBe("alice");
    }
  });

  it("refuses a non-sender with forbidden", async () => {
    const { a, b, id, msgId } = await setup();
    const { sb } = await joinBoth(a, b, id);
    const res = await ack(sb, "editMessage", msgId, "hijack");
    expect(res).toEqual({ ok: false, error: "forbidden" });
    expect((await Message.findById(msgId))!.content).toBe("hello");
  });

  it("refuses blank content with invalid", async () => {
    const { a, b, id, msgId } = await setup();
    const { sa } = await joinBoth(a, b, id);
    expect(await ack(sa, "editMessage", msgId, "   ")).toEqual({ ok: false, error: "invalid" });
    expect(await ack(sa, "editMessage", msgId, "x".repeat(4001))).toEqual({ ok: false, error: "invalid" });
  });

  it("refuses editing an image with forbidden", async () => {
    const { a, b, id, msgId } = await setup("image");
    const { sa } = await joinBoth(a, b, id);
    expect(await ack(sa, "editMessage", msgId, "caption")).toEqual({ ok: false, error: "forbidden" });
  });

  it("returns not_found for an invalid or unknown id", async () => {
    const { a, b, id } = await setup();
    const { sa } = await joinBoth(a, b, id);
    expect(await ack(sa, "editMessage", "nope", "x")).toEqual({ ok: false, error: "not_found" });
    expect(await ack(sa, "editMessage", "64b000000000000000000000", "x")).toEqual({
      ok: false,
      error: "not_found",
    });
  });

  it("refuses an unauthenticated socket with forbidden", async () => {
    const { msgId } = await setup();
    const anon = await connect(null);
    expect(await ack(anon, "editMessage", msgId, "x")).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("deleteMessage", () => {
  it("nulls content and mediaUrl and broadcasts messageUpdated", async () => {
    const { a, b, id, msgId } = await setup("image");
    const { sa, sb } = await joinBoth(a, b, id);
    const gotB = waitFor(sb, "messageUpdated");
    const res = await ack(sa, "deleteMessage", msgId);
    expect(res.ok).toBe(true);
    const u = await gotB;
    expect(u._id).toBe(msgId);
    expect(u.content).toBeNull();
    expect(u.mediaUrl).toBeNull();
    expect(u.fileName).toBeNull();
    expect(u.deletedAt).toBeTruthy();
    const stored = await Message.findById(msgId);
    expect(stored!.content).toBeNull();
    expect(stored!.mediaUrl).toBeNull();
  });

  it("is ok when deleting twice", async () => {
    const { a, b, id, msgId } = await setup();
    const { sa } = await joinBoth(a, b, id);
    expect((await ack(sa, "deleteMessage", msgId)).ok).toBe(true);
    expect((await ack(sa, "deleteMessage", msgId)).ok).toBe(true);
  });

  it("refuses a non-sender with forbidden", async () => {
    const { a, b, id, msgId } = await setup();
    const { sb } = await joinBoth(a, b, id);
    expect(await ack(sb, "deleteMessage", msgId)).toEqual({ ok: false, error: "forbidden" });
  });

  it("refuses editing a deleted message with forbidden", async () => {
    const { a, b, id, msgId } = await setup();
    const { sa } = await joinBoth(a, b, id);
    await ack(sa, "deleteMessage", msgId);
    expect(await ack(sa, "editMessage", msgId, "back")).toEqual({ ok: false, error: "forbidden" });
  });

  it("fetchChatMessages returns the deleted message with content null", async () => {
    const { a, b, chat, id, msgId } = await setup();
    const { sa } = await joinBoth(a, b, id);
    await ack(sa, "deleteMessage", msgId);
    const { messages } = await fetchChatMessages(chat._id as any);
    const m = messages.find((x) => String(x._id) === msgId) as any;
    expect(m).toBeTruthy();
    expect(m.content).toBeNull();
    expect(m.mediaUrl).toBeNull();
    expect(m.fileName).toBeNull();
    expect(m.deletedAt).toBeTruthy();
  });
});

describe("membership and admin-only rules", () => {
  it("refuses edit and delete from a user removed from the chat, leaving the DB unchanged", async () => {
    const { a, b, chat, id, msgId } = await setup();
    const { sa } = await joinBoth(a, b, id);
    await ChatRoom.updateOne({ _id: chat._id }, { $pull: { participants: a._id, admins: a._id } });
    expect(await ack(sa, "editMessage", msgId, "rewrite")).toEqual({ ok: false, error: "forbidden" });
    expect(await ack(sa, "deleteMessage", msgId)).toEqual({ ok: false, error: "forbidden" });
    const stored = await Message.findById(msgId);
    expect(stored!.content).toBe("hello");
    expect(stored!.editedAt).toBeFalsy();
    expect(stored!.deletedAt).toBeFalsy();
  });

  it("in an admin-only chat a non-admin can't edit but can delete their own message", async () => {
    const { a, b, chat, id } = await setup();
    const own = await Message.create({ chatRoomId: chat._id, senderId: b._id, content: "mine", type: "text" });
    await ChatRoom.updateOne({ _id: chat._id }, { adminPermissions: true });
    const { sb } = await joinBoth(a, b, id);
    expect(await ack(sb, "editMessage", String(own._id), "changed")).toEqual({
      ok: false,
      error: "forbidden",
    });
    expect((await Message.findById(own._id))!.content).toBe("mine");
    expect((await ack(sb, "deleteMessage", String(own._id))).ok).toBe(true);
  });

  it("in an admin-only chat an admin can edit", async () => {
    const { a, b, chat, id, msgId } = await setup();
    await ChatRoom.updateOne({ _id: chat._id }, { adminPermissions: true });
    const { sa } = await joinBoth(a, b, id);
    const res = await ack(sa, "editMessage", msgId, "admin edit");
    expect(res.ok).toBe(true);
    expect(res.data.content).toBe("admin edit");
  });
});
