import { Response } from "express";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../helpers/db";
import { makeUser, makeChat } from "../helpers/fixtures";
import Message from "../../src/models/chatrooms/Message";
import { getChatMessages } from "../../src/controllers/chatrooms/ChatRoomsController";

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
