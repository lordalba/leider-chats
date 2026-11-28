import { Socket as ClientSocket } from "socket.io-client";
import { startTestServer, connectAs } from "../helpers/socketHarness";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../helpers/db";
import { makeUser, makeChat } from "../helpers/fixtures";
import chatRoomHandler from "../../src/socketHandlers/chatRoomHandler";
import messageHandler from "../../src/socketHandlers/messageHandler";
import connectionHandler from "../../src/socketHandlers/connectionHandler";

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

async function connect(userId: string): Promise<ClientSocket> {
  const c = await connectAs(server.url, userId);
  clients.push(c);
  return c;
}

describe("newChatMessage payload", () => {
  it("carries a lastMessage preview built from the saved message", async () => {
    const a = await makeUser("alice");
    const b = await makeUser("bob");
    const chat = await makeChat([a, b], [a]);
    const id = String(chat._id);
    const sa = await connect(String(a._id));
    const sb = await connect(String(b._id));
    sb.emit("userOnline", String(b._id));
    sa.emit("joinRoom", null, id, String(a._id));
    await settle();
    const got = waitFor(sb, "newChatMessage");
    sa.emit("sendMessage", { chatRoomId: id, senderId: String(a._id), content: "hi", type: "text" });
    const payload = await got;
    expect(payload).toMatchObject({
      chatRoomId: id,
      senderId: String(a._id),
      lastMessage: { content: "hi", type: "text", senderName: "alice" },
    });
    expect(payload.lastMessage.timestamp).toBeTruthy();
  });
});
