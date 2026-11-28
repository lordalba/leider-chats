# Auth UX Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix every problem in the login, sign-up and log-out audit. That means shared, accessible auth forms with inline errors, redirects that bring you back to where you were, sign-up that logs you in, 7-day sessions with a working expiry flow, and log-out synced across tabs.

**Architecture:** The decisions live in small pure modules under `client/src/auth/`: validation, redirect rules and the HTTP-expiry interceptor, all unit-tested with vitest. Three presentational components under `client/src/components/auth/` render both pages. `auth/session.js` becomes the only place that starts and ends a session. The server changes are small: register returns a token, bad tokens get 401, tokens last 7 days, and a new availability endpoint.

**Tech Stack:** Vue 2 + vue-router 3 + Vuex, vitest (pure-module tests only, since the repo has no component test setup), Express + Mongoose + Jest with mongodb-memory-server, and the CDP screenshot harness in `client/scripts/ui-shots/`.

**Spec:** `docs/superpowers/specs/2026-11-28-auth-ux-audit.md`. Problem IDs (N1, S5, L3…) refer to it, and **its Copy table is the source for every user-visible string.**

## Global Constraints

- Work on branch `feat/auth-ux-overhaul`, created from the latest `origin/main`. Never commit to `main`. When done, push and open a PR to `main`.
- Rules shared with the server (`server/src/services/CredentialsService.ts`): username 3–30 chars after trim, no `@`. Password at least 6. Age an integer 1–120. Email `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`.
- Colors only via the tokens in `client/src/styles/theme.css` and `workspaces.css` (`--surface`, `--ink`, `--muted`, `--line`, `--brand-strong`, `--on-brand`, `--danger`, `--ws-focus`…). No hex values in components.
- Layout must work at 390px wide with 16px side gutters and no horizontal scroll.
- No SweetAlert (`Swal`) on the login or sign-up pages.
- Server: `cd server && npx jest` must keep passing, apart from the two failures already on `main` (`OnlineUserService.test.ts`, `ChatRoomService.test.ts`). Client: `cd client && npx vitest run` and `npx vue-cli-service lint --no-fix` must pass.

## Review Focus

1. **Open redirect:** `?redirect=//evil.com`, `?redirect=https://evil.com` or `?redirect=javascript:…` must fall back to `/chatrooms`. Test in Task 3.
2. **Redirect loop:** `?redirect=/login` or `?redirect=/register?redirect=/login` must resolve to `/chatrooms`, never to an auth page. Test in Task 3.
3. **A wrong password is not an "expired session":** a 401 from `/api/auth/login`, or from any request sent without a token, must not trigger the expiry flow. Test in Task 4.
4. **Two tabs:** logging out in tab A sends tab B to `/login`, and logging in in tab A moves tab B off `/login`. A token being *replaced* (a different user logged in) reloads tab B. Test in Task 4.
5. **Server unreachable:** both forms show the network-error copy inline, never "Failed to fetch" or a stuck "Logging in…" button. Test in Task 4 (`apiErrorMessage`), visually checked in Task 7.

---

### Task 1: Server auth API

Spec: S6, S7, O1, O2.

**Files:**
- Modify: `server/src/config/jwt.ts` (add `JWT_EXPIRES_IN`)
- Modify: `server/src/controllers/AuthController.ts` (register returns token; add `checkAvailability`; sign with `JWT_EXPIRES_IN`)
- Modify: `server/src/routes/Auth.ts` (`GET /availability`)
- Modify: `server/src/middlewares/AuthMiddleware.ts` (invalid or expired token → **401**, message `"Invalid or expired token"`, no error text in the response)
- Test: `server/tests/controllers/AuthController.test.ts` (extend), `server/tests/middlewares/AuthMiddleware.test.ts` (new)

**Interfaces:**
- Produces: `POST /api/auth/register` → `201 { message, token }`. `GET /api/auth/availability?username=&email=` → `200 { usernameTaken?: boolean, emailTaken?: boolean }`: only the keys asked for, and a key is omitted when its value fails validation. `export const JWT_EXPIRES_IN = "7d"`. `export function signToken(userId: string): string` in `AuthController.ts`, used by both login and register.

- [ ] **Step 1: Write the failing tests**

In `AuthController.test.ts`:
```ts
it("returns a token for the new user on register", async () => {
  const r = await call(registerUser, valid);
  expect(r.status).toBe(201);
  const user = await User.findOne({ username: "maya" });
  expect((jwt.verify(r.body.token, JWT_SECRET) as any).userId).toBe(String(user!._id));
});
it("issues 7-day tokens", async () => {
  await seedUser();
  const r = await call(loginUser, { identifier: "maya", password: "secret123" });
  const { iat, exp } = jwt.decode(r.body.token) as any;
  expect(exp - iat).toBe(7 * 24 * 3600);
});
describe("checkAvailability", () => {
  // call() puts `body`; pass the query through `extra`: call(checkAvailability, {}, { query: {...} })
  it("reports taken username and email case-insensitively", ...)   // seedUser(); query {username:"MAYA", email:"Maya@Example.com"} → {usernameTaken:true, emailTaken:true}
  it("reports free values", ...)                                   // → {usernameTaken:false, emailTaken:false}
  it("omits keys that were not asked or are invalid", ...)         // query {username:"a@"} → {}
});
```
In `AuthMiddleware.test.ts`, three cases calling `authenticate` with a mock `req.headers.authorization`: no header → 401; `Bearer garbage` → 401; an expired token (`jwt.sign({userId:"x"}, JWT_SECRET, {expiresIn: -10})`) → 401; a valid token → `next()` called and `req.userId === "x"`.

- [ ] **Step 2: Run, expect failures**

Run: `cd server && npx jest tests/controllers tests/middlewares`
Expected: the new cases FAIL (no `token` on register, `exp - iat` is 3600, `checkAvailability` doesn't exist, middleware returns 403).

- [ ] **Step 3: Implement**

`checkAvailability(req, res)` uses `normalizeUsername`/`usernameError` and `normalizeEmail` plus the email regex. Export `isValidEmail(email: string): boolean` from `CredentialsService.ts` rather than duplicating the regex. Then use `isUsernameTaken`/`isEmailTaken`. Before changing 403→401, run `grep -rn "403" client/src` and confirm no client code treats 403 as "token invalid", except `restoreSession.js`, which accepts both.

- [ ] **Step 4: Run, expect pass**

Run: `cd server && npx tsc --noEmit -p . && npx jest`
Expected: tsc clean. Every suite passes except the two failures already on `main`.

- [ ] **Step 5: Commit** `feat(auth): sign-up returns a token, 7-day sessions, 401 for bad tokens, availability check`

---

### Task 2: Client validation rules

Spec: S5, S6, S9, and the field errors in the Copy table.

**Files:**
- Create: `client/src/auth/validation.js`
- Test: `client/tests/authValidation.test.js`

**Interfaces:**
- Produces:
  - `RULES = { USERNAME_MIN: 3, USERNAME_MAX: 30, PASSWORD_MIN: 6, AGE_MIN: 1, AGE_MAX: 120 }`
  - `fieldError(field, value): string | null`, where `field` is one of `"identifier" | "loginPassword" | "username" | "email" | "password" | "age"`, and `value` is the raw string from the input (trimmed internally, except passwords).
  - `formErrors(fields: string[], values: Record<string,string>): Record<string,string>`, which contains only the fields that have errors.
  - `isEmpty(errors) : boolean`

- [ ] **Step 1: Write the failing test.** Use `it.each` over every field with its valid and invalid samples, and assert the exact Copy-table strings. For example: `fieldError("username", "  ab ")` → `"Username must be 3–30 characters."`; `fieldError("username", "a@bc")` → `'Username can\'t contain "@".'`; `fieldError("age", "12.5")` → `"Enter your age (1–120)."`; `fieldError("age", " 30 ")` → `null`; `fieldError("password", "12345")` → `"Use at least 6 characters."`; `fieldError("loginPassword", "1")` → `null` (login never enforces the length rule; old accounts may have short passwords); `fieldError("identifier", "   ")` → `"Enter your username or email."`. Finally, `formErrors(["username","email"], {username:"maya", email:"x"})` deep-equals `{ email: "Enter a valid email address." }`.
- [ ] **Step 2: Run** `cd client && npx vitest run tests/authValidation.test.js`. Expected: FAIL, the module is missing.
- [ ] **Step 3: Implement** `client/src/auth/validation.js` with the signatures above.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(auth): client-side field validation matching the server rules`

---

### Task 3: Redirect rules, router guard, header action, titles

Spec: N1–N4.

**Files:**
- Create: `client/src/auth/redirect.js`
- Modify: `client/src/router.js` (guard and titles; remove the `PUBLIC_PATHS` logic in favor of `guardDecision`)
- Modify: `client/src/components/Header.vue` (logged-out action depends on the route)
- Test: `client/tests/authRedirect.test.js`

**Interfaces:**
- Produces:
  - `AUTH_PATHS = ["/login", "/register"]`; `PUBLIC_PATHS = [...AUTH_PATHS, "/about"]`; `DEFAULT_AFTER_LOGIN = "/chatrooms"`
  - `safeRedirect(target: unknown): string`. Returns `target` only if it is a string that starts with `/`, doesn't start with `//` or `/\`, and whose path part (before `?` or `#`) isn't in `AUTH_PATHS`. Otherwise returns `DEFAULT_AFTER_LOGIN`.
  - `guardDecision(to: { path, fullPath, query }, loggedIn: boolean): null | string | { path: string, query: { redirect: string } }`. Rules: logged out on a non-public path → `{ path: "/login", query: { redirect: to.fullPath } }`. Logged in on an auth path → `safeRedirect(to.query.redirect)`. Otherwise `null`.
  - `logoutTarget(currentFullPath: string): { path: "/login", query?: { redirect } }`, used by session expiry in Task 4 (adds `redirect` only when `safeRedirect(currentFullPath) === currentFullPath`).

- [ ] **Step 1: Write the failing test.** Cover these cases:
  - `safeRedirect`: `"/workspaces/1/tasks"` → itself; `"/chatrooms?x=1"` → itself; `"//evil.com"`, `"/\\evil.com"`, `"https://evil.com"`, `"javascript:alert(1)"`, `undefined`, `["/a"]`, `"/login"`, `"/login?redirect=/x"`, `"/register"` → `"/chatrooms"`.
  - `guardDecision`: logged out on `/profile` → `{path:"/login", query:{redirect:"/profile"}}`; logged out on `/about` and `/register` → `null`; logged in on `/login?redirect=/friends` → `"/friends"`; logged in on `/register?redirect=/login` → `"/chatrooms"`; logged in on `/profile` → `null`.
  - `logoutTarget("/workspaces/1")` → `{path:"/login", query:{redirect:"/workspaces/1"}}`; `logoutTarget("/login")` → `{path:"/login"}`.
- [ ] **Step 2: Run** `npx vitest run tests/authRedirect.test.js`. Expected: FAIL, the module is missing.
- [ ] **Step 3: Implement** `redirect.js`. In `router.beforeEach`, set the title, then `const d = guardDecision(to, Boolean(store.state.connectedUser)); d ? next(d) : next();`. Route titles: `/login` → "Log in", `/register` → "Sign up". The `/` redirect stays `entryPath`. In `Header.vue`, the logged-out action is `{ to: "/register", label: "Sign up", icon: "fa-user-plus" }` when `$route.path === "/login"`, and `{ to: "/login", label: "Log in", icon: "fa-right-to-bracket" }` otherwise. Make the link carry the current `redirect` query along so it survives switching between the two pages.
- [ ] **Step 4: Run** `npx vitest run && npx vue-cli-service lint --no-fix`. Expected: PASS, no lint errors.
- [ ] **Step 5: Commit** `feat(auth): return to the requested page after login; keep logged-in users off auth pages`

---

### Task 4: Session lifecycle (start, logout, expiry, tabs, network errors)

Spec: L5, O2, O3, O5, S7.

**Files:**
- Modify: `client/src/auth/session.js`
- Create: `client/src/auth/httpAuth.js`
- Modify: `client/src/api/AuthService.js` (`apiErrorMessage`, `checkAvailability`; `registerUser` returns `{ message, token }`)
- Modify: `client/src/main.js` (install the interceptor and `watchOtherTabs` once, before mount)
- Modify: `client/src/components/Header.vue` (`disconnect()` → `logout({ reason: "user" })`)
- Test: `client/tests/authSession.test.js`, `client/tests/httpAuth.test.js`

**Interfaces:**
- Consumes: `logoutTarget`, `safeRedirect` (Task 3).
- Produces:
  - `startSession(token: string, { fetchUser = fetchUserData } = {}): Promise<User>`. Stores the token, fetches the user, dispatches `setConnectedUser`, then `socket/initializeSocket`. If the fetch fails, it removes the token and throws `Error(apiErrorMessage(err))`.
  - `logout({ reason }: { reason: "user" | "expired" | "other-tab" }): Promise<void>`. Runs `clearSession()`, then routes with `router.replace` (lazy import, as now): `"user"` and `"other-tab"` → `/login`; `"expired"` → `logoutTarget(router.currentRoute.fullPath)`. Toasts: `"user"` → "You're logged out."; `"expired"` → `SESSION_EXPIRED_MESSAGE`; `"other-tab"` → "You logged out in another tab." `handleSessionExpired()` stays as the deduplicated wrapper around `logout({ reason: "expired" })`.
  - `watchOtherTabs(win = window): () => void`. Listens for `storage` events with `key === "token"`: `newValue` empty and a user in the store → `logout({reason:"other-tab"})`; `oldValue` empty and `newValue` set while on an auth path → `win.location.reload()` (restoreSession then runs); `oldValue` and `newValue` both set and different → `win.location.reload()`. Returns the unsubscribe function.
  - `installAuthInterceptor(axiosInstance, onExpired: () => void): number`. A response-error interceptor that calls `onExpired()` only when `error.response.status === 401`, the request config had an `Authorization` header with a usable token (`hasUsableToken`), and the URL doesn't contain `/api/auth/`. It always re-rejects. Returns the interceptor id.
  - `apiErrorMessage(error): string`. Returns the server's `message` when there is one (`error.response.data.message` for axios, or `error.message` for the errors `AuthService` throws itself). A `TypeError` from fetch, or an axios error without a response, → the Copy-table network string.
  - `checkAvailability({ username?, email? }): Promise<{ usernameTaken?: boolean, emailTaken?: boolean }>`. Resolves `{}` on any failure, because the availability check must never block sign-up.

- [ ] **Step 1: Write the failing tests.** Use `vi.mock` for `@/store/store`, `@/router.js` and `@/api/PersonalService`, following the module-injection style of `client/tests/restoreSession.test.js` where it fits. Cases:
  - `startSession` success: token stored, `setConnectedUser` dispatched before `socket/initializeSocket`, returns the user.
  - `startSession` failing fetch: token removed, rejects with the server message.
  - `logout({reason:"expired"})` on `/workspaces/1`: `router.replace` called with `{path:"/login", query:{redirect:"/workspaces/1"}}` and the toast is `SESSION_EXPIRED_MESSAGE`.
  - `watchOtherTabs` with a fake `win` (an `addEventListener` spy, plus a `location.reload` spy): the three storage transitions above, plus a non-`token` key, which is ignored.
  - `installAuthInterceptor` with a fake axios (`{ interceptors: { response: { use: vi.fn() } } }`). Capture the rejection handler and assert `onExpired` is called for a 401 with `Authorization: "Bearer a.b.c"`, and **not** called for: a 401 on `/api/auth/login`, a 401 with `Authorization: "Bearer null"`, a 403, or a network error with no `response`. Every case re-rejects.
  - `apiErrorMessage(new TypeError("Failed to fetch"))` → network copy; `apiErrorMessage({ response: { data: { message: "That username is already taken." } } })` → that message.
- [ ] **Step 2: Run** `npx vitest run tests/authSession.test.js tests/httpAuth.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `main.js`, call `installAuthInterceptor(axios, handleSessionExpired)` and `watchOtherTabs()` before `restoreSession`. `AuthService` stays on `fetch`, but every thrown error goes through `apiErrorMessage`.
- [ ] **Step 4: Run** `npx vitest run && npx vue-cli-service lint --no-fix`. Expected: PASS, including the existing `restoreSession.test.js`.
- [ ] **Step 5: Commit** `feat(auth): one session lifecycle: start, logout, expiry redirect, cross-tab sync`

---

### Task 5: Shared auth components and the Login page

Spec: L1–L8, S2, S11, N1 (login side).

**Files:**
- Create: `client/src/components/auth/AuthCard.vue`, `client/src/components/auth/AuthField.vue`, `client/src/components/auth/PasswordField.vue`
- Modify: `client/src/views/Login.vue` (full rewrite on these components; no Swal)

**Interfaces:**
- Consumes: `fieldError`, `formErrors` (Task 2), `safeRedirect` (Task 3), `startSession`, `apiErrorMessage` (Task 4), `loginUser` (existing; it sends `{ identifier, password }`).
- Produces:
  - `AuthCard` props `{ title: String, subtitle: String, error: String }` with slots `default` and `footer`. It renders `<h1>`, the subtitle, `<div role="alert" class="auth-alert">` when `error` is set, the default slot, and the footer. Width: `min(440px, 100%)`, centered, `--surface` background, 1px `--line` border, 12px radius, 32px padding (20px under 480px).
  - `AuthField` props `{ id, label, value, type="text", error, hint, optional:Boolean, autocomplete, inputmode, autofocus:Boolean }`. It emits `input` (Vue 2 `v-model`) and `blur`, and exposes a `focus()` method. It renders `<label :for="id">`, the input with `aria-invalid` and `aria-describedby` (pointing at the error id, or the hint id when there's no error), then the error text in `--danger` or the hint in `--muted`. Focus style: `border-color: var(--brand-strong); box-shadow: var(--ws-focus)`.
  - `PasswordField` has the same props and events as `AuthField` (it wraps it). It adds the show/hide toggle (`aria-pressed`, a real focusable button with focus ring) and a "Caps Lock is on" hint driven by `event.getModifierState("CapsLock")` on keydown and keyup.

- [ ] **Step 1: Build the three components** to the interfaces above, styled only with tokens. Give consecutive fields a 16px vertical rhythm (spec S3) and a `.auth-optional` group style for Task 6.
- [ ] **Step 2: Rewrite `Login.vue`.** Use `AuthCard` with the Copy-table texts and fields `identifier` and `loginPassword`, wrapped in `<fieldset :disabled="loading">`. On submit, run `formErrors(["identifier","loginPassword"], …)`; if there are errors, show them inline and focus the first invalid field. Otherwise call `loginUser`, then `startSession(token)`, then the toast "Welcome back, {username}", then `this.$router.replace(safeRedirect(this.$route.query.redirect))`. On failure, set the card's `error` from `apiErrorMessage`, clear `password` and focus the password field (L3). The footer link to `/register` keeps `query.redirect`. Autofocus the identifier field.
- [ ] **Step 3: Verify** `cd client && npx vue-cli-service lint --no-fix && npx vitest run`. Expected: clean, all tests pass. Then run `npx vue-cli-service build --dest "$TEMP/auth-build"` and expect `Build complete`. Delete that folder afterwards.
- [ ] **Step 4: Commit** `feat(auth): accessible, themed login built on shared auth components`

---

### Task 6: Sign-up page

Spec: S1–S11, N1 (sign-up side).

**Files:**
- Modify: `client/src/views/Register.vue` (full rewrite; no Swal)

**Interfaces:**
- Consumes: `AuthCard`, `AuthField`, `PasswordField` (Task 5); `fieldError`, `formErrors`, `RULES` (Task 2); `safeRedirect` (Task 3); `startSession`, `apiErrorMessage`, `checkAvailability`, `registerUser` (Task 4).

- [ ] **Step 1: Rewrite `Register.vue`.**
  - Field order and attributes:

    | Field | Attributes |
    |---|---|
    | Username | `autocomplete=username`, `autocapitalize=none`, `spellcheck=false`, `maxlength=30` |
    | Email | `type=email`, `autocomplete=email` |
    | Password | `PasswordField`, `autocomplete=new-password`, hint "At least 6 characters." |
    | Age | `type=text`, `inputmode=numeric`, `maxlength=3` |

    Then a `<fieldset class="auth-optional">` with `<legend>Optional</legend>`, holding Profession and Location with the Copy-table labels.
  - Validation: each field is checked with `fieldError` on `blur`, and re-checked on `input` once it has shown an error. On submit, run `formErrors` over all required fields and focus the first invalid one.
  - Availability: on `blur` of a valid Username or Email, call `checkAvailability` with just that field. If taken, show the Copy-table taken error. For email, show it with a "Log in instead" `router-link` to `/login` that carries `query.redirect`. Ignore responses that come back for a value the user has since changed (compare to the current trimmed value).
  - Submit: inside `<fieldset :disabled="loading">`, call `registerUser`, then `startSession(token)`, then the toast "Welcome to Leider chats, {username}!", then `$router.replace(safeRedirect($route.query.redirect))`. A server error goes in the card's `error`. If the server message mentions "username" or "email", attach it to that field instead.
- [ ] **Step 2: Verify** lint, vitest and build, the same as Task 5 Step 3. Expected: clean.
- [ ] **Step 3: Commit** `feat(auth): sign-up with labels, inline validation, availability check and auto-login`

---

### Task 7: Toast theming, screenshot scenes, final check

Spec: O4, plus visual verification of S1, L1, N2, N3 and Review Focus 5.

**Files:**
- Modify: `client/src/styles/theme.css` (toast overrides: `.Vue-Toastification__toast--success` → `--brand-strong`/`--on-brand`; `--info` → `--cocoa`/`--on-brand`; `--error` → `--danger`/`--on-brand`)
- Create: `client/scripts/ui-shots/auth-shots.js` (reuses `cdp.js` and `demo.json`)

- [ ] **Step 1: Add the toast overrides.**
- [ ] **Step 2: Write `auth-shots.js`.** It captures at 1440×900 and 390×844: `auth-01-login`, `auth-02-login-error` (wrong password), `auth-03-register`, `auth-04-register-errors` (submit empty), `auth-05-register-taken` (blur on the demo email), `auth-06-redirect-back` (open `/workspaces/<demo.workspaceId>` logged out, log in, assert `location.hash` starts with `#/workspaces/`), `auth-07-logged-in-visits-login` (assert it lands on `#/chatrooms`), and `auth-08-logout`. Fail with a non-zero exit if any assertion fails or if the H-OVERFLOW probe is `yes`.
- [ ] **Step 3: Run it.** **Restart the backend first** (`cd server && npm run dev`). The process running on :3000 during the audit was older than the username-login change and rejects `{ identifier }`. Then run `cd client && npx vue-cli-service serve` (if :8080 isn't already up) and `node scripts/ui-shots/auth-shots.js`. Expected: every assertion passes with no H-OVERFLOW. Look at each PNG and check: the 390px sign-up form fills the width minus 16px gutters; a visible focus ring on the inputs; inline errors under fields; no purple or blue chrome. Also stop the backend and submit the login form once, and confirm the inline network-error copy.
- [ ] **Step 4: Run the full suites.** `cd server && npx jest`: everything passes except the two failures already on `main`. `cd client && npx vitest run && npx vue-cli-service lint --no-fix`: clean.
- [ ] **Step 5: Commit** `chore(auth): themed toasts and auth screenshot scenes`, then push `feat/auth-ux-overhaul` and open a PR to `main` whose description lists the spec's problem IDs and how each was resolved.
