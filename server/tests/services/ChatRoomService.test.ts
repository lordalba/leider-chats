import { connectTestDb, clearTestDb, disconnectTestDb } from "../helpers/db";
import { makeUser, makeChat } from "../helpers/fixtures";
import Message from "../../src/models/chatrooms/Message";
import ChatRoom from "../../src/models/chatrooms/ChatRoom";
import {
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
