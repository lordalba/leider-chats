/*
 * Seeds a demo workspace for UI work and screenshots. LOCAL DATABASES ONLY.
 *
 *   MONGO_URI=mongodb://127.0.0.1:27017/leider-chats-dev node scripts/seed-demo.js
 *
 * Needs the server running (API_URL, default http://localhost:3000) against
 * the same database. Re-running replaces the previous demo chat and its
 * workspaces. Writes client/scripts/ui-shots/demo.json for shots.js.
 */
const fs = require("fs");
const zlib = require("zlib");
const path = require("path");
const mongoose = require("mongoose");
const { io } = require("socket.io-client");

const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/leider-chats-dev";
const API_URL = process.env.API_URL || "http://localhost:3000";
const PASSWORD = "Passw0rd!";
const CHAT_NAME = "Road trip crew";
const LONG_NAME = "Weekly sync: planning, retrospectives, snacks and the rest of the very long name";
const MEDIA_DIR = path.join(__dirname, "..", "uploads", "chatrooms", "media");
const OUT = path.join(__dirname, "..", "..", "client", "scripts", "ui-shots", "demo.json");

const host = new URL(MONGO_URI.replace(/^mongodb(\+srv)?:/, "http:")).hostname;
if (!["127.0.0.1", "localhost"].includes(host)) {
  console.error(`Refusing to seed a non-local database (${host}).`);
  process.exit(1);
}

const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// A 320x200 gradient PNG, generated so no binary lives in the repo.
function makePng() {
  const w = 320, h = 200;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    for (let x = 0; x < w; x++) {
      raw[row + 1 + x * 3] = Math.round((x / w) * 255);
      raw[row + 2 + x * 3] = Math.round((y / h) * 255);
      raw[row + 3 + x * 3] = 160;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function api(route, body) {
  const res = await fetch(API_URL + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function ensureUser(username, email) {
  // "Already exists" is fine: login below proves the account works.
  await api("/api/auth/register", {
    username,
    email,
    password: PASSWORD,
    age: 30,
    profession: "Tester",
    location: "Tel Aviv",
  });
}

function connect(token) {
  const socket = io(API_URL, { auth: { token }, transports: ["websocket"] });
  const call = (event, ...args) =>
    new Promise((resolve, reject) =>
      socket.emit(event, ...args, (r) =>
        r && r.ok ? resolve(r.data) : reject(new Error(`${event}: ${r && r.error}`))
      )
    );
  return new Promise((resolve, reject) => {
    socket.on("connect", () => resolve({ socket, call }));
    socket.on("connect_error", reject);
  });
}

async function main() {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db;

  const people = [["alice", "alice@test.local"], ["bob", "bob@test.local"]];
  for (let i = 1; i <= 28; i++) {
    const n = String(i).padStart(2, "0");
    people.push([`demo${n}`, `demo${n}@test.local`]);
  }
  for (const [username, email] of people) await ensureUser(username, email);
  const users = await db
    .collection("users")
    .find({ email: { $in: people.map(([, email]) => email) } })
    .project({ username: 1, email: 1 })
    .toArray();
  if (users.length !== people.length) throw new Error(`expected ${people.length} users, found ${users.length}`);
  const byName = Object.fromEntries(users.map((u) => [u.username, u]));

  // Replace the previous demo chat and everything hanging off it.
  const old = await db.collection("chatrooms").find({ name: CHAT_NAME }).toArray();
  for (const chat of old) {
    const wsIds = (await db.collection("workspaces").find({ chatRoomId: chat._id }).toArray()).map((w) => w._id);
    for (const c of ["tasks", "documents", "whiteboards"]) {
      await db.collection(c).deleteMany({ workspace: { $in: wsIds } });
    }
    await db.collection("workspaces").deleteMany({ _id: { $in: wsIds } });
    await db.collection("messages").deleteMany({ chatRoomId: chat._id });
    await db.collection("chatrooms").deleteOne({ _id: chat._id });
  }

  // Same for the direct chat (alice and bob only) and the long chat.
  const oldDirect = await db
    .collection("chatrooms")
    .find({ isGroupChat: false, participants: { $all: [byName.alice._id, byName.bob._id], $size: 2 } })
    .toArray();
  const oldLong = await db.collection("chatrooms").find({ name: LONG_NAME }).toArray();
  for (const chat of [...oldDirect, ...oldLong]) {
    await db.collection("messages").deleteMany({ chatRoomId: chat._id });
    await db.collection("chatrooms").deleteOne({ _id: chat._id });
  }

  const alice = byName.alice;
  const { insertedId: chatId } = await db.collection("chatrooms").insertOne({
    participants: people.map(([username]) => byName[username]._id),
    name: CHAT_NAME,
    isGroupChat: true,
    admins: [alice._id],
    adminPermissions: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  // ---- Chat messages (inserted directly so they can be backdated) ----
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  fs.writeFileSync(path.join(MEDIA_DIR, "demo-photo.png"), makePng());
  fs.writeFileSync(path.join(MEDIA_DIR, "demo-a.b.c.tar.gz"), Buffer.from("demo archive placeholder\n"));
  const mediaBase = `${API_URL}/uploads/chatrooms/media/`;
  const id = (name) => byName[name]._id;
  const ago = (minutes) => new Date(Date.now() - minutes * 60000);
  const DAY = 1440;
  const insertMessages = async (chatRoomId, list) => {
    const docs = list.map((m) => ({
      chatRoomId,
      senderId: id(m.from),
      content: m.content,
      type: m.type || "text",
      ...(m.mediaUrl && { mediaUrl: m.mediaUrl }),
      ...(m.fileName && { fileName: m.fileName }),
      seenBy: [],
      createdAt: m.at,
      updatedAt: m.at,
      timestamp: m.at,
    }));
    await db.collection("messages").insertMany(docs);
    const last = docs[docs.length - 1];
    const sender = Object.values(byName).find((u) => String(u._id) === String(last.senderId));
    const lastMessage = {
      content: last.content ?? null,
      type: last.type,
      senderName: sender ? sender.username : "",
      timestamp: last.timestamp,
    };
    await db.collection("chatrooms").updateOne({ _id: chatRoomId }, { $set: { lastMessage } });
  };

  await insertMessages(chatId, [
    { from: "alice", at: ago(3 * DAY + 30), content: "Welcome to the crew chat!" },
    { from: "bob", at: ago(3 * DAY + 20), content: "Glad to be here. Who is driving?" },
    { from: "demo01", at: ago(3 * DAY + 10), content: "I can drive the first leg." },
    { from: "alice", at: ago(DAY + 90), content: "Did everyone see the route draft?" },
    { from: "bob", at: ago(DAY + 60), content: "Yes, looks good to me." },
    { from: "alice", at: ago(DAY + 59), content: "Great, I will book the first campsite tonight." },
    { from: "demo01", at: ago(DAY + 30), content: "Can we leave an hour earlier on Friday?" },
    { from: "alice", at: ago(300), content: "Morning all.\nHere is the plan for today:\n1. Pack the van  2. Pick up the tents  3. Meet at 6" },
    { from: "bob", at: ago(280), content: "Docs are here: https://example.com/road-trip/itinerary?day=1&utm_source=chat" },
    { from: "demo01", at: ago(260), content: "x".repeat(2000) },
    { from: "alice", at: ago(200), type: "image", content: "Route photo", fileName: "demo-photo.png", mediaUrl: mediaBase + "demo-photo.png" },
    { from: "bob", at: ago(180), type: "file", content: "a.b.c.tar.gz", fileName: "a.b.c.tar.gz", mediaUrl: mediaBase + "demo-a.b.c.tar.gz" },
    { from: "demo01", at: ago(160), type: "location", content: "32.0853,34.7818" },
    { from: "alice", at: ago(120), content: "Nice, see you at the pin." },
    { from: "alice", at: ago(117), content: "Bringing snacks too." },
    { from: "bob", at: ago(100), content: "Perfect." },
    ...Array.from({ length: 14 }, (_, i) => ({
      from: ["alice", "bob", "demo01"][i % 3],
      at: ago(90 - i * 5),
      content: `Quick update number ${i + 1}: still on track.`,
    })),
  ]);

  const { insertedId: directChatId } = await db.collection("chatrooms").insertOne({
    participants: [alice._id, byName.bob._id],
    name: "Direct chat",
    isGroupChat: false,
    admins: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await insertMessages(directChatId, [
    { from: "bob", at: ago(DAY + 5), content: "Hey Alice, are you in for the trip?" },
    { from: "alice", at: ago(40), content: "Absolutely. Booking things tonight." },
    { from: "bob", at: ago(35), content: "Awesome, talk later." },
  ]);

  const { insertedId: longChatId } = await db.collection("chatrooms").insertOne({
    participants: [alice._id, byName.bob._id],
    name: LONG_NAME,
    isGroupChat: true,
    admins: [alice._id],
    adminPermissions: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await insertMessages(
    longChatId,
    Array.from({ length: 180 }, (_, i) => ({
      from: i % 2 ? "bob" : "alice",
      at: ago((180 - i) * 7),
      content: `Message ${i + 1} of 180`,
    }))
  );

  const login = await api("/api/auth/login", { email: alice.email, password: PASSWORD });
  if (!login.body.token) throw new Error(`login failed: ${login.status}`);
  const { socket, call } = await connect(login.body.token);

  const ws = await call("workspace:create", String(chatId), {
    name: "Summer road trip",
    description: "Planning the August trip up the coast",
  });
  await call("workspace:create", String(chatId), {
    name: "Long-name workspace to check truncation everywhere it appears in the UI ok",
  });
  // Enough workspaces (> 5) for the sidebar's search box to appear.
  for (const [name, description] of [
    ["Budget", "Who owes what"],
    ["Camping gear", "Borrow, buy or rent"],
    ["Playlist", ""],
    ["Photos", "Shared album and best-of picks"],
  ]) {
    await call("workspace:create", String(chatId), { name, ...(description && { description }) });
  }
  const workspaceId = String(ws._id);
  await call("workspace:join", workspaceId);

  const me = String(alice._id);
  const bob = String(byName.bob._id);
  const tasks = [
    { title: "Book campsites", status: "todo", assignedTo: [me], dueDate: day(-2) },
    { title: "Rent the van", status: "todo", assignedTo: [me, bob], dueDate: day(0) },
    {
      title:
        "Figure out whether we can bring the dog, which campsites allow pets, what the rules are for leashes, " +
        "and whether anyone is allergic so we can plan seating in the van for the long drives",
      status: "todo",
    },
    {
      title: "Make a packing list",
      status: "inProgress",
      assignedTo: [bob],
      description: "Tents, stove, first aid kit, chargers.",
      dueDate: day(5),
    },
    { title: "Confirm the budget", status: "verify", dueDate: day(1) },
    { title: "Pick the route", status: "done", assignedTo: [me] },
  ];
  for (const task of tasks) await call("task:create", workspaceId, task);

  const doc = await call("doc:create", workspaceId, "Itinerary");
  await call(
    "doc:create",
    workspaceId,
    "A document whose title is long enough to test truncation in the list, the header, and on narrow phone screens!!"
  );
  const wb = await call("wb:create", workspaceId, "Route sketch");
  await call("wb:open", String(wb._id));
  await call("wb:stroke", String(wb._id), {
    id: "seed-1",
    color: "#e6194b",
    width: 4,
    points: [0.1, 0.2, 0.3, 0.4, 0.5, 0.3, 0.7, 0.6],
  });
  await call("wb:stroke", String(wb._id), {
    id: "seed-2",
    color: "#4363d8",
    width: 8,
    points: [0.2, 0.8, 0.4, 0.7, 0.6, 0.75, 0.85, 0.5],
  });
  socket.close();

  const demo = {
    workspaceId,
    chatId: String(chatId),
    directChatId: String(directChatId),
    longChatId: String(longChatId),
    docId: String(doc._id),
    whiteboardId: String(wb._id),
    email: alice.email,
    password: PASSWORD,
    bobEmail: byName.bob.email,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(demo, null, 2));
  console.log(`WORKSPACE=${workspaceId} CHAT=${chatId}`);
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
