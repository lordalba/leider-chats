import { connectTestDb, clearTestDb, disconnectTestDb } from "../helpers/db";
import { makeUser, makeChat } from "../helpers/fixtures";
import Message from "../../src/models/chatrooms/Message";
import ChatRoom from "../../src/models/chatrooms/ChatRoom";
import {
  createChatRoom,
  fetchChatMessages,
  saveChatMessage,
} from "../../src/services/ChatRoomService";

beforeAll(connectTestDb);
afterEach(clearTestDb);
afterAll(disconnectTestDb);

async function seed120() {
  const a = await makeUser("alice");
  const b = await makeUser("bob");
  const chat = await makeChat([a, b], [a]);
  const base = Date.UTC(2026, 0, 1);
  await Message.insertMany(
    Array.from({ length: 120 }, (_, i) => ({
      chatRoomId: chat._id,
      senderId: a._id,
      content: `m${i + 1}`,
      createdAt: new Date(base + i * 1000),
    })),
    { timestamps: false } as any
  );
  return chat;
}

describe("fetchChatMessages", () => {
  it("returns the newest 50, oldest first", async () => {
    const chat = await seed120();
    const { messages, hasMore } = await fetchChatMessages(chat._id as any);
    expect(messages).toHaveLength(50);
    expect(messages[49].content).toBe("m120");
    expect(messages[0].content).toBe("m71");
    expect(hasMore).toBe(true);
  });

  it("pages backwards with before", async () => {
    const chat = await seed120();
    const first = await fetchChatMessages(chat._id as any);
    const second = await fetchChatMessages(chat._id as any, {
      before: (first.messages[0] as any).createdAt,
    });
    expect(second.messages.map((m) => m.content)).toEqual(
      Array.from({ length: 50 }, (_, i) => `m${i + 21}`)
    );
    expect(second.hasMore).toBe(true);
    const third = await fetchChatMessages(chat._id as any, {
      before: (second.messages[0] as any).createdAt,
    });
    expect(third.messages).toHaveLength(20);
    expect(third.messages[0].content).toBe("m1");
    expect(third.messages[19].content).toBe("m20");
    expect(third.hasMore).toBe(false);
  });
});

describe("saveChatMessage", () => {
  it("stores the message and updates lastMessage", async () => {
    const a = await makeUser("alice");
    const chat = await makeChat([a], [a]);
    const saved = await saveChatMessage(
      chat._id as any,
      a._id as any,
      "hello",
      "text",
      "",
      ""
    );
    expect(await Message.countDocuments({ chatRoomId: chat._id })).toBe(1);
    expect(saved.content).toBe("hello");
    const room = await ChatRoom.findById(chat._id);
    expect(room!.lastMessage!.content).toBe("hello");
  });

  it("stores type and senderName in lastMessage for an image", async () => {
    const a = await makeUser("alice");
    const chat = await makeChat([a], [a]);
    await saveChatMessage(chat._id as any, a._id as any, "", "image", "p.png", "/u/p.png");
    const room = await ChatRoom.findById(chat._id);
    expect(room!.lastMessage!.type).toBe("image");
    expect(room!.lastMessage!.senderName).toBe("alice");
    expect(room!.lastMessage!.timestamp).toBeInstanceOf(Date);
  });
});

describe("createChatRoom", () => {
  it("returns the existing direct chat instead of creating a duplicate", async () => {
    const a = await makeUser("alice");
    const b = await makeUser("bob");
    const first = await createChatRoom([a._id, b._id] as any, null, null, a._id as any);
    const second = await createChatRoom([b._id, a._id] as any, null, null, b._id as any);
    expect(String(second._id)).toBe(String(first._id));
    expect(await ChatRoom.countDocuments({})).toBe(1);
  });

  it("does not treat a group with the same two people as their direct chat", async () => {
    const a = await makeUser("alice");
    const b = await makeUser("bob");
    const c = await makeUser("carol");
    const group = await createChatRoom([a._id, b._id, c._id] as any, "Band", null, a._id as any);
    expect(group.isGroupChat).toBe(true);
    const direct = await createChatRoom([a._id, b._id] as any, null, null, a._id as any);
    expect(String(direct._id)).not.toBe(String(group._id));
    expect(direct.isGroupChat).toBe(false);
  });

  it("returns one direct chat for two concurrent creates of the same pair", async () => {
    await ChatRoom.init(); // the unique directKey index must exist
    const a = await makeUser("alice");
    const b = await makeUser("bob");
    const [x, y] = await Promise.all([
      createChatRoom([a._id, b._id] as any, null, null, a._id as any),
      createChatRoom([b._id, a._id] as any, null, null, b._id as any),
    ]);
    expect(String(x._id)).toBe(String(y._id));
    expect(await ChatRoom.countDocuments({})).toBe(1);
  });

  it("resolves a direct chat created before directKey existed", async () => {
    const a = await makeUser("alice");
    const b = await makeUser("bob");
    const legacy = await ChatRoom.create({
      participants: [a._id, b._id],
      isGroupChat: false,
      admins: [a._id],
    });
    const found = await createChatRoom([b._id, a._id] as any, null, null, b._id as any);
    expect(String(found._id)).toBe(String(legacy._id));
    expect(await ChatRoom.countDocuments({})).toBe(1);
  });

  it("creates a new group every time", async () => {
    const a = await makeUser("alice");
    const b = await makeUser("bob");
    const c = await makeUser("carol");
    const g1 = await createChatRoom([a._id, b._id, c._id] as any, "One", null, a._id as any);
    const g2 = await createChatRoom([a._id, b._id, c._id] as any, "Two", null, a._id as any);
    expect(String(g1._id)).not.toBe(String(g2._id));
  });
});
