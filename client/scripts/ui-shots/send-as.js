/*
 * Sends one chat message as a seeded user over Socket.IO (local dev server).
 *
 *   node client/scripts/ui-shots/send-as.js <alice|bob> <chatId> <text>
 *
 * Uses socket.io-client from server/node_modules (client/ does not depend on it).
 */
const path = require("path");
const { createRequire } = require("module");
const serverRequire = createRequire(path.join(__dirname, "..", "..", "..", "server", "package.json"));
const { io } = serverRequire("socket.io-client");

const API_URL = process.env.API_URL || "http://localhost:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(API_URL).hostname)) {
  console.error(`Refusing to send to a non-local API (${new URL(API_URL).hostname}).`);
  process.exit(1);
}
const [who, chatId, ...rest] = process.argv.slice(2);
const text = rest.join(" ");
if (!["alice", "bob"].includes(who) || !chatId || !text) {
  console.error("usage: send-as.js <alice|bob> <chatId> <text>");
  process.exit(1);
}

async function main() {
  const res = await fetch(API_URL + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: `${who}@test.local`, password: "Passw0rd!" }),
  });
  const body = await res.json().catch(() => ({}));
  if (!body.token) throw new Error(`login failed: ${res.status}`);
  const userId = JSON.parse(Buffer.from(body.token.split(".")[1], "base64url").toString()).userId;
  const socket = io(API_URL, { auth: { token: body.token }, transports: ["websocket"] });
  await new Promise((resolve, reject) => {
    socket.on("connect", resolve);
    socket.on("connect_error", reject);
  });
  socket.emit("sendMessage", { chatRoomId: chatId, senderId: userId, content: text, type: "text", fileName: null, mediaUrl: null });
  await new Promise((r) => setTimeout(r, 800));
  socket.close();
  console.log(`sent as ${who}: ${text}`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
