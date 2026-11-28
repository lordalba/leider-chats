/*
 * Screenshots of the workspace UI against the seeded demo data.
 *
 *   node server/scripts/seed-demo.js        (once; writes demo.json)
 *   node client/scripts/ui-shots/shots.js [--only <prefix>]
 *
 * Flags: --only <prefix>, --as bob, --slow (delays workspace API responses 4s
 *        and shoots the loading state as 00-loading)
 * Env: CHROME (browser binary; default Edge), APP (default http://localhost:8080/#).
 * Output: client/ui-shots-out/*.png — each line prints PAGE SCROLL / H-OVERFLOW.
 */
const fs = require("fs");
const { execFileSync } = require("child_process");
const path = require("path");
const { launch } = require("./cdp");

const CHROME =
  process.env.CHROME || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const APP = process.env.APP || "http://localhost:8080/#";
const OUT = path.join(__dirname, "..", "..", "ui-shots-out");
const demoFile = path.join(__dirname, "demo.json");
if (!fs.existsSync(demoFile)) {
  console.error("demo.json missing: run `node server/scripts/seed-demo.js` first");
  process.exit(1);
}
const demo = JSON.parse(fs.readFileSync(demoFile, "utf8"));

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : "";
// --as bob: log in as the seeded second user instead of alice.
const asBob = args.includes("--as") && args[args.indexOf("--as") + 1] === "bob";
const slow = args.includes("--slow");

const ws = (rest = "") => `${APP}/workspaces/${demo.workspaceId}${rest}`;

// Opens a chat from the list. Chats are picked by card text for now; once
// /chatrooms/:chatId routing exists, switch this one helper to
// b.nav(APP + "/chatrooms/" + id, 3000).
async function openChat(b, text) {
  await b.nav(`${APP}/chatrooms`, 3000);
  await b.click(".friend-item", text, 2500);
}
const sendAs = (who, chatId, text) =>
  execFileSync(process.execPath, [path.join(__dirname, "send-as.js"), who, chatId, text], { stdio: "inherit" });

// Each scene ends on the screen to capture. Names get a "-mobile" suffix at 390px.
const scenes = [
  ["01-list", async (b) => b.nav(`${APP}/workspaces`, 2500)],
  ["02-tasks", async (b) => {
    await b.nav(ws(), 3000);
    await b.waitFor(".task-card");
  }],
  ["03-task-modal", async (b) => {
    await b.nav(ws(), 3000);
    await b.waitFor(".task-card");
    await b.click(".task-card", "Make a packing list", 1200);
  }],
  ["04-documents", async (b) => {
    await b.nav(ws(), 3000);
    await b.click("[role=tab], .tabs button", "Documents", 1200);
  }],
  ["05-document", async (b) => {
    await b.nav(ws(), 3000);
    await b.click("[role=tab], .tabs button", "Documents", 1000);
    await b.click(".item-row", "Itinerary", 2500);
  }],
  ["06-whiteboard", async (b) => {
    await b.nav(ws(), 3000);
    await b.click("[role=tab], .tabs button", "Whiteboards", 1000);
    await b.click(".item-row", "Route sketch", 2500);
  }],
  ["08-confirm-delete", async (b) => {
    await b.nav(ws(), 3000);
    await b.click("[role=tab], .tabs button", "Documents", 1000);
    await b.click(".item-menu-toggle", null, 500);
    await b.click(".item-menu .dropdown-menu.show .dropdown-item", "Delete", 1000);
  }],
  ["09-rename-whiteboard", async (b) => {
    // Rename from the list menu: the input must keep focus once the menu closes.
    await b.nav(ws("/whiteboards"), 3000);
    await b.waitFor(".item-row");
    await b.click(".item-menu-toggle", null, 500);
    await b.click(".item-menu .dropdown-menu.show .dropdown-item", "Rename", 800);
    const focused = await b.eval(`document.activeElement === document.querySelector('.item-rename input')`);
    if (!focused) console.log("  ! rename input lost focus");
  }],
  ["c01-list", async (b) => b.nav(`${APP}/chatrooms`, 3000)],
  ["c02-group", async (b) => openChat(b, "Road trip crew")],
  ["c03-direct", async (b) => openChat(b, "bob")],
  ["c04-details", async (b) => {
    await openChat(b, "Road trip crew");
    await b.click(".chatroom-top-bar", null, 2000);
  }],
  ["c05-new-chat", async (b) => {
    await b.nav(`${APP}/chatrooms`, 3000);
    await b.click(".create-chat", null, 1500);
  }],
  ["c06-long-scrolled-up", async (b) => {
    await openChat(b, "Weekly sync");
    await b.eval(`(() => { const el = document.querySelector(".message-list"); if (el) el.scrollTop = 0; })()`);
    await b.sleep(800);
    sendAs("bob", demo.longChatId, "New message while scrolled up");
    await b.sleep(1500);
  }],
  ["c07-attach-menu", async (b) => {
    await openChat(b, "Road trip crew");
    await b.click(".upload-trigger", null, 1000);
  }],
  ["07-chat-details", async (b) => {
    await b.nav(`${APP}/chatrooms`, 3000);
    await b.click(".friend-item", "Road trip crew", 2500);
    await b.click(".chatroom-top-bar", null, 2000);
  }],
];

async function login(b) {
  // The login form changed; get a token from the API and restore the session
  // with a reload (the app reads the token only at startup).
  const res = await fetch("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: asBob ? demo.bobEmail : demo.email, password: demo.password }),
  });
  const { token } = await res.json();
  if (!token) throw new Error(`login failed: ${res.status}`);
  await b.nav(`${APP}/login`, 2000);
  await b.eval(`localStorage.setItem("token", ${JSON.stringify(token)})`);
  await b.eval("location.reload()").catch(() => {});
  await b.sleep(3000);
}

async function main() {
  const b = await launch({ chrome: CHROME, outDir: OUT });
  try {
    await b.size(1440, 900);
    await login(b);
    if (slow) {
      await b.slowRequests("*/api/workspaces/*", 4000);
      for (const [width, height, suffix] of [[1440, 900, ""], [390, 844, "-mobile"]]) {
        await b.size(width, height);
        await b.nav(ws(), 1200);
        await b.shot("00-loading" + suffix);
      }
      return;
    }
    for (const [width, height, suffix] of [[1440, 900, ""], [390, 844, "-mobile"]]) {
      await b.size(width, height);
      for (const [name, run] of scenes) {
        const full = name + suffix;
        if (only && !full.startsWith(only)) continue;
        await run(b);
        await b.shot(full);
      }
    }
  } finally {
    if (b.errors.length) {
      console.log("console errors:\n  " + [...new Set(b.errors)].slice(0, 15).join("\n  "));
    }
    await b.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
