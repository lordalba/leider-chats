import { Response } from "express";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../helpers/db";
import { makeUser, makeChat } from "../helpers/fixtures";
import Message from "../../src/models/chatrooms/Message";
import ChatRoom from "../../src/models/chatrooms/ChatRoom";
import {
  getChatMessages,
  createChatroom,
} from "../../src/controllers/chatrooms/ChatRoomsController";

type Captured = { status: number; body: any };

async function call(
  handler: (req: any, res: Response) => Promise<unknown>,
  extra: Record<string, unknown>
): Promise<Captured> {
  const captured: Captured = { status: 0, body: undefined };
  const res = {
    status(code: number) {
      captured.status = code;
      return this;
    },
    json(payload: unknown) {
      captured.body = payload;
      return this;
    },
  } as unknown as Response;
  await handler(extra, res);
  return captured;
}

beforeAll(async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  await connectTestDb();
});
afterEach(clearTestDb);
afterAll(async () => {
  await disconnectTestDb();
  jest.restoreAllMocks();
});

async function setup(count = 3) {
  const member = await makeUser("alice");
  const outsider = await makeUser("mallory");
  const chat = await makeChat([member], [member]);
  const base = Date.UTC(2026, 0, 1);
  await Message.insertMany(
    Array.from({ length: count }, (_, i) => ({
      chatRoomId: chat._id,
      senderId: member._id,
      content: `m${i + 1}`,
      createdAt: new Date(base + i * 1000),
    })),
    { timestamps: false } as any
  );
  return { member, outsider, chat };
}

describe("getChatMessages", () => {
  it("returns messages and hasMore to a participant", async () => {
    const { member, chat } = await setup();
    const r = await call(getChatMessages, {
      userId: String(member._id),
      params: { chatRoomId: String(chat._id) },
      query: {},
    });
    expect(r.status).toBe(200);
    expect(r.body.messages).toHaveLength(3);
    expect(r.body.hasMore).toBe(false);
  });

  it("rejects non-participants with 403", async () => {
    const { outsider, chat } = await setup();
    const r = await call(getChatMessages, {
      userId: String(outsider._id),
      params: { chatRoomId: String(chat._id) },
      query: {},
    });
    expect(r.status).toBe(403);
    expect(r.body).toEqual({ message: "You are not a member of this chat." });
  });

  it("rejects an invalid before with 400", async () => {
    const { member, chat } = await setup();
    const r = await call(getChatMessages, {
      userId: String(member._id),
      params: { chatRoomId: String(chat._id) },
      query: { before: "garbage" },
    });
    expect(r.status).toBe(400);
  });

  it("rejects an invalid chat id with 400", async () => {
    const { member } = await setup();
    const r = await call(getChatMessages, {
      userId: String(member._id),
      params: { chatRoomId: "nope" },
      query: {},
    });
    expect(r.status).toBe(400);
  });

  it("clamps limit to 100", async () => {
    const { member, chat } = await setup(120);
    const r = await call(getChatMessages, {
      userId: String(member._id),
      params: { chatRoomId: String(chat._id) },
      query: { limit: "1000" },
    });
    expect(r.status).toBe(200);
    expect(r.body.messages).toHaveLength(100);
    expect(r.body.hasMore).toBe(true);
  });
});

describe("createChatroom", () => {
  async function people() {
    const a = await makeUser("alice");
    const b = await makeUser("bob");
    const c = await makeUser("carol");
    return { a, b, c };
  }
  const ids = (...us: any[]) => JSON.stringify(us.map((u) => String(u._id)));

  it("returns the same direct chat when created twice", async () => {
    const { a, b } = await people();
    const first = await call(createChatroom, {
      userId: String(a._id),
      body: { participants: ids(a, b), name: "null" },
    });
    const second = await call(createChatroom, {
      userId: String(a._id),
      body: { participants: ids(a, b), name: "null" },
    });
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(String(second.body._id)).toBe(String(first.body._id));
    expect(first.body.name).toBeUndefined();
    expect(await ChatRoom.countDocuments({})).toBe(1);
  });

  it("rejects a group whose name is only spaces with 400", async () => {
    const { a, b, c } = await people();
    const r = await call(createChatroom, {
      userId: String(a._id),
      body: { participants: ids(a, b, c), name: "   " },
    });
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ message: "Give the group a name." });
    expect(await ChatRoom.countDocuments({})).toBe(0);
  });

  it("rejects a group with a 51-char name with 400", async () => {
    const { a, b, c } = await people();
    const r = await call(createChatroom, {
      userId: String(a._id),
      body: { participants: ids(a, b, c), name: "x".repeat(51) },
    });
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ message: "Give the group a name." });
  });

  it("rejects a group with the literal name \"null\" from an empty field", async () => {
    const { a, b, c } = await people();
    const r = await call(createChatroom, {
      userId: String(a._id),
      body: { participants: ids(a, b, c), name: "null" },
    });
    expect(r.status).toBe(400);
  });

  it("creates a group with a trimmed 50-char name", async () => {
    const { a, b, c } = await people();
    const name = "y".repeat(50);
    const r = await call(createChatroom, {
      userId: String(a._id),
      body: { participants: ids(a, b, c), name: `  ${name}  ` },
    });
    expect(r.status).toBe(200);
    expect(r.body.name).toBe(name);
    expect(r.body.isGroupChat).toBe(true);
  });

  const INVALID = { message: "That chat request isn't valid. Refresh and try again." };
  const TOO_FEW = { message: "Choose at least one friend to chat with." };

  it("rejects a request that leaves the creator out with 400 and leaks nothing", async () => {
    const { a, b, c } = await people();
    const existing = await call(createChatroom, {
      userId: String(b._id),
      body: { participants: ids(b, c) },
    });
    expect(existing.status).toBe(200);
    const r = await call(createChatroom, {
      userId: String(a._id),
      body: { participants: ids(b, c) },
    });
    expect(r.status).toBe(400);
    expect(r.body).toEqual(INVALID);
  });

  it("dedupes ids: [me, me, bob] is a direct chat", async () => {
    const { a, b } = await people();
    const r = await call(createChatroom, {
      userId: String(a._id),
      body: { participants: ids(a, a, b), name: "null" },
    });
    expect(r.status).toBe(200);
    expect(r.body.isGroupChat).toBe(false);
    expect(r.body.participants).toHaveLength(2);
  });

  it("rejects a chat with only yourself with 400", async () => {
    const { a } = await people();
    for (const list of [ids(a), ids(a, a), "[]"]) {
      const r = await call(createChatroom, {
        userId: String(a._id),
        body: { participants: list },
      });
      expect(r.status).toBe(400);
      expect(r.body).toEqual(TOO_FEW);
    }
    expect(await ChatRoom.countDocuments({})).toBe(0);
  });

  it("rejects malformed participants JSON with 400", async () => {
    const { a } = await people();
    const r = await call(createChatroom, {
      userId: String(a._id),
      body: { participants: "[not json" },
    });
    expect(r.status).toBe(400);
    expect(r.body).toEqual(INVALID);
  });

  it("rejects non-array participants with 400", async () => {
    const { a } = await people();
    for (const value of ["5", "{}", "null", undefined]) {
      const r = await call(createChatroom, {
        userId: String(a._id),
        body: { participants: value },
      });
      expect(r.status).toBe(400);
      expect(r.body).toEqual(INVALID);
    }
  });

  it("rejects an invalid participant id with 400", async () => {
    const { a } = await people();
    const r = await call(createChatroom, {
      userId: String(a._id),
      body: { participants: JSON.stringify([String(a._id), "nope"]) },
    });
    expect(r.status).toBe(400);
    expect(r.body).toEqual(INVALID);
  });
});
