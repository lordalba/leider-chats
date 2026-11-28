/*
 * Screenshots and assertions for the auth screens (login, register, redirects).
 *
 *   node client/scripts/ui-shots/auth-shots.js
 *
 * Env: CHROME (browser binary; default Edge), APP (default http://localhost:8080/#),
 *      API (default http://localhost:3000).
 * Needs the backend from this branch for the full run. If the backend is
 * outdated (no /api/auth/availability) only the scenes that work on any
 * backend run, and the rest are reported as SKIPPED (exit 0).
 * Exit code is non-zero on any failed assertion or H-OVERFLOW: yes.
 * Output: client/ui-shots-out/auth-*.png
 */
const fs = require("fs");
const path = require("path");
const { launch } = require("./cdp");

const CHROME =
  process.env.CHROME || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const APP = process.env.APP || "http://localhost:8080/#";
const API = process.env.API || "http://localhost:3000";
const OUT = path.join(__dirname, "..", "..", "ui-shots-out");
const demoFile = path.join(__dirname, "demo.json");
if (!fs.existsSync(demoFile)) {
  console.error("demo.json missing: run `node server/scripts/seed-demo.js` first");
  process.exit(1);
}
const demo = JSON.parse(fs.readFileSync(demoFile, "utf8"));

let failures = 0;
function assert(ok, message) {
  console.log(`  ${ok ? "ok" : "FAIL"}: ${message}`);
  if (!ok) failures++;
}

async function backendIsCurrent() {
  try {
    const res = await fetch(`${API}/api/auth/availability?username=probe`);
    if (!res.ok) return false;
    await res.json();
    return true;
  } catch {
    return false;
  }
}

const hash = (b) => b.eval("location.hash");
const fill = async (b, id, value) => b.type(`#${id}`, value);

async function logIn(b, password = demo.password) {
  await b.nav(`${APP}/login`, 1500);
  await b.waitFor("#login-identifier");
  await fill(b, "login-identifier", demo.email);
  await fill(b, "login-password", password);
  await b.click('button[type="submit"]', null, 2000);
}

async function logOut(b) {
  await b.eval("localStorage.clear(); sessionStorage.clear()");
}

// needsBackend: scene needs a successful login or the availability route.
const scenes = [
  ["auth-01-login", false, async (b) => {
    await logOut(b);
    await b.nav(`${APP}/login`, 1500);
    await b.waitFor("#login-identifier");
    await b.eval(`document.getElementById("login-identifier").focus()`);
  }],
  ["auth-02-login-error", false, async (b) => {
    await logOut(b);
    await logIn(b, "definitely-wrong");
    assert((await hash(b)).includes("/login"), "wrong password stays on /login");
    assert(await b.waitFor(".auth-alert"), "form-level error shown");
  }],
  ["auth-03-register", false, async (b) => {
    await logOut(b);
    await b.nav(`${APP}/register`, 1500);
    await b.waitFor("#register-username");
    await b.eval(`document.getElementById("register-username").focus()`);
  }],
  ["auth-04-register-errors", false, async (b) => {
    await logOut(b);
    await b.nav(`${APP}/register`, 1500);
    await b.waitFor("#register-username");
    await b.click('button[type="submit"]', null, 800);
    assert(await b.waitFor(".auth-error"), "empty submit shows inline errors");
  }],
  ["auth-05-register-taken", true, async (b) => {
    await logOut(b);
    await b.nav(`${APP}/register`, 1500);
    await b.waitFor("#register-email");
    await fill(b, "register-email", demo.email);
    await b.eval(`document.getElementById("register-email").dispatchEvent(new Event("blur"))`);
    await b.sleep(1200);
    assert(await b.waitFor(".auth-error"), "taken email shows an inline error on blur");
  }],
  ["auth-06-redirect-back", true, async (b) => {
    await logOut(b);
    await b.nav(`${APP}/workspaces/${demo.workspaceId}`, 1500);
    assert((await hash(b)).includes("/login"), "logged-out workspace visit lands on /login");
    await fill(b, "login-identifier", demo.email);
    await fill(b, "login-password", demo.password);
    await b.click('button[type="submit"]', null, 2500);
    assert((await hash(b)).startsWith("#/workspaces/"), "login returns to #/workspaces/...");
  }],
  ["auth-07-logged-in-visits-login", true, async (b) => {
    await logIn(b);
    await b.nav(`${APP}/login`, 1500);
    assert((await hash(b)).startsWith("#/chatrooms"), "logged-in visit to /login lands on #/chatrooms");
  }],
  ["auth-08-logout", true, async (b) => {
    await logIn(b);
    await b.click(".header-action", "Log out", 1500);
    assert((await hash(b)).includes("/login"), "logout lands on /login");
    assert(
      await b.eval(`[...document.querySelectorAll(".header-action")].every(e => !e.textContent.includes("Log out"))`),
      "header no longer offers Log out"
    );
  }],
];

async function main() {
  const current = await backendIsCurrent();
  const skipped = [];
  if (!current) {
    console.log(`backend at ${API} is outdated — restart it to run login scenes`);
  }
  const b = await launch({ chrome: CHROME, outDir: OUT });
  let overflowed = false;
  await b.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  try {
    for (const [width, height, suffix] of [[1440, 900, ""], [390, 844, "-mobile"]]) {
      await b.size(width, height);
      for (const [name, needsBackend, run] of scenes) {
        const full = name + suffix;
        if (needsBackend && !current) {
          skipped.push(full);
          continue;
        }
        console.log(full);
        await b.nav(`${APP}/login`, 800);
        await run(b);
        await b.shot(full);
        if ((await b.overflow()).wide) overflowed = true;
      }
    }
  } finally {
    if (b.errors.length) {
      console.log("console errors:\n  " + [...new Set(b.errors)].slice(0, 15).join("\n  "));
    }
    await b.close();
  }
  if (skipped.length) console.log(`SKIPPED: ${skipped.join(", ")}`);
  if (overflowed) {
    console.log("FAIL: H-OVERFLOW yes");
    failures++;
  }
  if (failures) {
    console.log(`${failures} failure(s)`);
    process.exit(1);
  }
  console.log("all assertions passed");
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
