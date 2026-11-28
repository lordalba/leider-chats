# Chat UX Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix every finding in the chat UX/UI audit, so `/chatrooms` behaves like a modern messenger on desktop and phone. Work goes phase by phase, and each phase ships on its own.

**Architecture:** Chat behavior that can be a pure function lives in small modules under `client/src/chat/` and is unit-tested with vitest. Components stay thin and call those modules. Server changes are covered by jest against the in-memory test DB and the existing socket harness. Visual results are checked with the existing CDP screenshot harness, extended with chat scenes.

**Tech Stack:** Vue 2.7 (Options API), vue-router 3 (hash mode), Vuex 3, bootstrap-vue 2, Font Awesome 6, date-fns, Leaflet, Socket.IO 4; Express + Mongoose (TypeScript) on the server; vitest (client), jest + ts-jest (server).

**Spec:** `docs/superpowers/specs/2026-11-28-chat-ux-audit.md`. Finding IDs (D1, L2, C3, …) refer to it.

## Global Constraints

- No new npm dependencies. Use only bootstrap-vue (`b-modal`, `b-dropdown`, `b-sidebar`), Font Awesome, date-fns and Leaflet.
- Colors come only from `client/src/styles/theme.css` variables (`--brand`, `--brand-strong`, `--brand-soft`, `--surface`, `--raised`, `--sunken`, `--ink`, `--muted`, `--line`, `--danger`, `--plum`, `--overlay`, `--shadow`). No hex literals in chat components.
- The layout must work at 390px width: no horizontal page scroll, and every action is reachable.
- Every interactive element is a `<button>`, an `<a>`, or a bootstrap-vue control. Icon-only buttons have an `aria-label`. Nothing is reachable only on hover.
- Destructive actions (remove participant, exit, delete chat, delete message) go through `confirmDanger` (`client/src/workspaces/confirm.js`), and the message names the target.
- Avatars everywhere use `client/src/components/workspaces/UserAvatar.vue` (it has the initials fallback). No raw `<img>` for people or chats.
- Copy is sentence case, with no jokes in system UI. Errors say what happened and what to do, shown with `this.$toast.error`.
- Modules under `client/src/chat/` use relative imports only (vitest has no `@` alias) and must not import Vue, the store or the router.
- Every `socket.on` in a chat component goes through `listen()` (Task 2), and the component calls the returned unbind in `beforeDestroy`.
- Keep both suites green: `cd client && npx vitest run` and `cd server && npx jest`. The `OnlineUserService` failure is already there and stays as it is. The `ChatRoomService` suite failure is fixed in Task 1.
- From Task 3 on, each UI task ends with `node client/scripts/ui-shots/shots.js --only c`. Look at the PNGs it lists before committing.
- Branch `feat/chat-ux-overhaul`. Never commit to `main`.

## Review Focus

1. **A long chat (hundreds of messages) opened, scrolled up, then a new message arrives.** The newest 50 load first, scrolling up loads older ones without the view jumping, and the new message shows a "New messages" pill instead of yanking you down. Pinned in Tasks 1 and 9.
2. **Leaving `/chatrooms` and coming back several times, then receiving a message.** It appears exactly once, and the unread count goes up by exactly 1. Pinned in Tasks 2 and 12, checked in Task 3.
3. **Phone width with the keyboard open:** the composer stays visible, the list/conversation switch works with the browser's Back, and the details drawer covers the screen with a close button. Checked in Tasks 4 and 5 (`-mobile` shots).
4. **A deep link to a chat you're no longer in, or that was deleted:** it lands on `/chatrooms` (the URL is *replaced*, not pushed) with a toast. It never shows an empty conversation or someone else's messages. Pinned in Tasks 1 and 4.
5. **Names and content at the extremes:** an 80-character chat name, a 2,000-character message without spaces, and a file named `a.b.c.tar.gz` all truncate or wrap without breaking the 390px layout. Seeded in Task 3, checked in Tasks 8, 10 and 12.

---

## Phase 1 — Data and trust

### Task 1: Paginated, participant-only message history (D1, D2)

**Files:**
- Modify: `server/src/services/ChatRoomService.ts` (`fetchChatMessages`)
- Modify: `server/src/controllers/chatrooms/ChatRoomsController.ts` (`getChatMessages`)
- Modify: `client/src/api/ChatRoomService.js` (`fetchChatMessages`)
- Modify: `client/src/components/chatroom/MessageList.vue` (read `response.data.messages`)
- Rewrite: `server/tests/services/ChatRoomService.test.ts` (it's stale: wrong import path and an old signature)
- Create: `server/tests/controllers/ChatRoomsController.test.ts`

**Interfaces:**
- Produces: `fetchChatMessages(chatRoomId: ObjectId, opts?: { before?: Date; limit?: number }): Promise<{ messages: IMessage[]; hasMore: boolean }>`. `messages` is oldest→newest. It returns the newest `limit` messages (default 50) with `createdAt < before`, ordered by `{ createdAt: -1, _id: -1 }` and then reversed.
- Produces: `GET /api/chatrooms/messages/:chatRoomId?before=<ISO>&limit=<n>` → `200 { messages, hasMore }`. Not a participant → `403 { message: "You are not a member of this chat." }`. Invalid id or `before` → `400`. `limit` is clamped to 1..100.
- Produces (client): `fetchChatMessages(chatroomId: string, { before }?: { before?: string }) -> axios response`.

- [ ] **Step 1: Write the failing service tests** in `ChatRoomService.test.ts` (use `connectTestDb` / `clearTestDb` / `makeUser` / `makeChat`, and insert 120 messages with increasing `createdAt`):
  - `returns the newest 50, oldest first`: `messages.length === 50`, `messages[49]` is message #120, `messages[0]` is #71, `hasMore === true`.
  - `pages backwards with before`: `before = messages[0].createdAt` returns #21..#70 with `hasMore === true`. A third page returns #1..#20 with `hasMore === false`.
  - `saveChatMessage stores the message and updates lastMessage`: this replaces the stale test and uses the real 6-argument signature.
- [ ] **Step 2: Write the failing controller tests** in `ChatRoomsController.test.ts`, with the same `call()` helper pattern as `AuthController.test.ts`. A non-participant gets `403`. `before=garbage` gets `400`. `limit=1000` returns at most 100.
- [ ] **Step 3: Run** `cd server && npx jest tests/services/ChatRoomService.test.ts tests/controllers/ChatRoomsController.test.ts`. Expected: FAIL. The current function returns an array of the oldest messages.
- [ ] **Step 4: Implement the service and controller.** For the participant check, use `ChatRoom.exists({ _id, participants: req.userId })`.
- [ ] **Step 5: Update the client call** and `MessageList.loadMessages` to read `response.data.messages`. Store `hasMore` in data. Task 10 uses it.
- [ ] **Step 6: Run** both suites. Expected: server shows only the known `OnlineUserService` failure, and client is all green.
- [ ] **Step 7: Commit** `fix(chat): load the newest messages, page older ones, members only`.

### Task 2: Socket listeners that clean up (D3)

**Files:**
- Create: `client/src/chat/socketListeners.js`
- Test: `client/tests/chatSocketListeners.test.js`
- Modify: `client/src/views/ChatRoom.vue`, `client/src/components/chatroom/ChatsList.vue`, `MessageList.vue`, `ChatInput.vue`

**Interfaces:**
- Produces: `listen(socket: Socket | null, handlers: Record<string, Function>): () => void`. It calls `socket.on(event, fn)` for each handler. The returned function calls `socket.off(event, fn)` with the *same* function references. A `null` socket returns a no-op.

- [ ] **Step 1: Write the failing test** against a fake socket (`on`/`off` recorded in arrays):
  - `registers every handler`
  - `unbind removes exactly the registered functions`: `off` gets the same references as `on`
  - `null socket is a no-op`: no throw, and unbind is callable
- [ ] **Step 2: Run** `cd client && npx vitest run tests/chatSocketListeners.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `listen`.**
- [ ] **Step 4: Move every `socket.on` in the four components into one `listen()` call** in `mounted`, keeping the result as `this.unlisten`, and call it in `beforeDestroy`. Handlers become methods (no inline arrows), so they stay the same references. `ChatsList`'s `newChatMessage` and `roomDeleted` listeners move up into `ChatRoom.vue`: the list becomes presentational (it emits nothing socket-related).
- [ ] **Step 5: Run** the client suite. Expected: PASS.
- [ ] **Step 6: Commit** `fix(chat): remove socket listeners when chat views unmount`. (The live check for this task is in Task 3, which adds the script it needs.)

### Task 3: Chat demo data and screenshot scenes

**Files:**
- Modify: `server/scripts/seed-demo.js`
- Modify: `client/scripts/ui-shots/shots.js`
- Create: `client/scripts/ui-shots/send-as.js`

**Interfaces:**
- Produces: `demo.json` gains `directChatId` (a direct chat alice↔bob) and `longChatId`. The existing `chatId` ("Road trip crew") gets ~30 mixed messages from alice, bob and demo01. They include:
  - a 3-line text
  - a URL
  - a 2,000-char unbroken string
  - an image
  - a file `a.b.c.tar.gz`
  - a location
  - two messages less than 5 minutes apart (grouping)
  - messages from "yesterday" and from 3 days ago

  `longChatId` has 180 text messages. One chat has an 80-char name.
- Produces: shots.js logs in by **API token + reload** (the form changed in `a06b5f3`, and the old selectors fail). It adds scenes, each at 1440×900 and 390×844:
  - `c01-list`
  - `c02-group`
  - `c03-direct`
  - `c04-details`
  - `c05-new-chat`
  - `c06-long-scrolled-up` (scrolls up, then has bob send a message)
  - `c07-attach-menu`
- Produces: `node client/scripts/ui-shots/send-as.js <alice|bob> <chatId> <text>` sends one message over Socket.IO.

- [ ] **Step 1: Extend the seed** (keep its localhost-only guard). Media messages point at files the seed copies into `server/uploads/`.
- [ ] **Step 2: Switch the login to the token flow** (`POST /api/auth/login`, `localStorage.setItem("token")`, `location.reload()`) and add the scenes.
- [ ] **Step 3: Run** the seed, then `node client/scripts/ui-shots/shots.js --only c`. Expected: 14 PNGs. Record the "before" state: `PAGE SCROLL: yes` on `c02-group`, and the conversation covering the list in `c02-group-mobile`.
- [ ] **Step 4: Verify Task 2 live:** open `/chatrooms`, go to Friends and back three times, then run `node client/scripts/ui-shots/send-as.js bob <chatId> hi`. The message appears once.
- [ ] **Step 5: Commit** `chore(ui-shots): chat demo data and chat scenes`.

---

## Phase 2 — Layout

### Task 4: Open chat in the URL and a full-height page (L1, L3)

**Files:**
- Create: `client/src/chat/chatRoute.js`
- Test: `client/tests/chatRoute.test.js`
- Modify: `client/src/router.js` (route `/chatrooms/:chatId?`, `meta.fullHeight: true`)
- Modify: `client/src/views/ChatRoom.vue` (selection comes from `$route.params.chatId`; remove `selectedChatroomId` data, `height: 80vh`)
- Modify: `client/src/components/chatroom/ChatsList.vue` (remove `height: 85vh`)

**Interfaces:**
- Produces: `chatPath(chatId?: string): string` returns `"/chatrooms"` or `"/chatrooms/<id>"`.
- Produces: `resolveOpenChat(chats: Chat[], chatId?: string): { chat: Chat | null; missing: boolean }`. `missing` is true when an id is given but isn't in `chats`.
- Selecting a chat = `$router.push(chatPath(id))`. Closing (phone back button) = `$router.push(chatPath())`. A watcher on `$route.params.chatId` does the old `selectChatroom` work (joinRoom with the previous id, reset the drawer, load the workspace count).

- [ ] **Step 1: Write the failing tests:**
  - `chatPath()` → `"/chatrooms"`; `chatPath("abc")` → `"/chatrooms/abc"`
  - `resolveOpenChat([{_id:"a"}], "a")` → `{chat:{_id:"a"}, missing:false}`
  - `resolveOpenChat([], "zz")` → `{chat:null, missing:true}`
  - `resolveOpenChat([], undefined)` → `{chat:null, missing:false}`
- [ ] **Step 2: Run** `npx vitest run tests/chatRoute.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement both functions**, then wire the router and `ChatRoom.vue`. When `missing` is true after chats load, call `$router.replace(chatPath())` and toast "That chat isn't available anymore." Removing you from the open chat (`remove-user-from-chat`) or deleting it (`roomDeleted`) also calls `replace(chatPath())`.
- [ ] **Step 4: Run** the client suite (PASS) and the shots. Expected: `c02-group  PAGE SCROLL: no`, no footer, and reloading a chat URL reopens that chat.
- [ ] **Step 5: Commit** `feat(chat): open chat lives in the URL; full-height chat page`.

### Task 5: Phone layout, conversation header and details drawer (L2, L4, N6, CL1 in the header and drawer)

**Files:**
- Create: `client/src/components/chatroom/ConversationHeader.vue` (extracted from `ChatRoom.vue`'s top bar)
- Modify: `client/src/views/ChatRoom.vue`, `client/src/components/chatroom/ChatroomSidebar.vue`
- Create: `client/src/chat/chatList.js` (only `chatPartner` and `chatTitle` here; Task 12 adds the rest)
- Test: `client/tests/chatList.test.js`

**Interfaces:**
- Produces: `chatPartner(chat, myId): User | null` returns the other participant in a direct chat, or `null` for groups.
- Produces: `chatTitle(chat, myId): string` returns the group name, the partner's username, or `"Unknown chat"`.
- `ConversationHeader` props: `{ chat: Object, myId: String, subtitle: String, workspaceCount: Number }`. It emits `back`, `open-details` and `open-workspaces`. It contains:
  - a back button (`aria-label="Back to chats"`, shown below 768px only)
  - `UserAvatar` size 40
  - the title, truncated with ellipsis and `title=` full text
  - the subtitle
  - the Workspaces button (groups only, as today)
  - an info button (`aria-label="Chat details"`)

  Only the buttons are click targets.
- Subtitle: groups → `"<n> members"`. Direct → `"Last seen <listTime>"` using `partner.lastConnected` (Task 12's `listTime`; until Task 12 lands, use date-fns `format(…, "dd MMM, HH:mm")`). Task 6 swaps in the typing label.

- [ ] **Step 1: Write the failing tests:**
  - `chatPartner` returns the non-me participant
  - `chatPartner` returns `null` for a group
  - `chatTitle` covers the group name, the partner name, and a direct chat whose partner left (`"Unknown chat"`)
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.**
- [ ] **Step 4: Responsive shell in `ChatRoom.vue`:** CSS grid `320px 1fr` at ≥768px. Below that, show only the list when no chat is open, and only the conversation when one is.
- [ ] **Step 5: Drawer becomes a `b-sidebar`** (`right`, `backdrop`, `shadow`, width `380px`, `100%` below 768px, `no-header` off with title "Chat details"). Esc and backdrop close it, and focus returns to the info button. It sits under the app header (`top` offset via `sidebar-class`). Replace the drawer's raw images with `UserAvatar`.
- [ ] **Step 6: Run** the client suite (PASS) and the shots. Check `c02-group-mobile` (list hidden, back button visible, header on one line) and `c04-details` (backdrop, header not covered).
- [ ] **Step 7: Commit** `feat(chat): phone layout, conversation header, details drawer as sidebar`.

---

## Phase 3 — Composer

### Task 6: Composer rewrite (K1, K3, K4, K5, L5, D7, C8 in ChatInput)

**Files:**
- Create: `client/src/chat/composer.js`
- Test: `client/tests/chatComposer.test.js`
- Rewrite: `client/src/components/chatroom/ChatInput.vue`

**Interfaces:**
- Produces: `messageTypeForFile(file: { type: string }): "image" | "voice" | "file"`. Never `"text"`.
- Produces: `shouldEmitTyping(now: number, lastSentAt: number, intervalMs = 2000): boolean`.
- Produces: `typingLabel(names: string[]): string` returns:
  - `""` for no names
  - `"alice is typing…"` for one
  - `"alice and bob are typing…"` for two
  - `"3 people are typing…"` for three or more
- Produces: `TYPING_TTL_MS = 3000`. A typer is dropped 3s after their last `friendTyping`.
- Produces: `canSend(text: string, hasFile: boolean): boolean` returns `text.trim() !== "" || hasFile`.
- `ChatInput` emits `typing-names` (an array) for the header subtitle. It keeps `drafts: { [chatId]: string }` in memory and swaps the textarea value when `chatroomId` changes.

- [ ] **Step 1: Write the failing tests** for each function, using the exact strings above. Include:
  - `messageTypeForFile({type:"application/zip"}) === "file"`
  - `messageTypeForFile({type:""}) === "file"`
  - `messageTypeForFile({type:"audio/ogg"}) === "voice"`
  - `shouldEmitTyping(1000, 0) === false` (with interval 2000), `shouldEmitTyping(2500, 0) === true`
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement `composer.js`.**
- [ ] **Step 4: Rewrite the template:**
  - one row: attach `b-dropdown` (paperclip, `aria-label="Attach"`; items "Photo or file" and "Location"), then an auto-growing `<textarea>` (1–5 rows; Enter sends, Shift+Enter adds a newline; placeholder "Message"), then a send button (`aria-label="Send"`, disabled unless `canSend`)
  - remove the fixed FAB and the orange "Send Location" button
  - "Location" asks `confirmDanger`-style (non-danger variant: `msgBoxConfirm` with okTitle "Share location") with the message "Share your current location with <chat title>?"
  - admin-only state replaces the row with a muted bar: "Only admins can send messages in this group."
  - the typing indicator moves to the header subtitle via `typing-names`
  - remove every `console.log` watcher
- [ ] **Step 5: The file preview becomes a `b-modal`.** It has:
  - the preview, with an optional caption sent as `content`
  - Send with a spinner while uploading
  - `$toast.error("Couldn't upload <name>. Try again.")` on failure
  - `URL.revokeObjectURL` on close
- [ ] **Step 6: Run** the client suite (PASS) and the shots: `c07-attach-menu` and `c02-group-mobile`, where the composer stays inside the conversation at 390px.
- [ ] **Step 7: Commit** `feat(chat): composer with send button, multiline, attach menu, drafts`.

---

## Phase 4 — Messages

### Task 7: Message rows: grouping, day labels, read state (C1, C2, C6, C9, D5)

**Files:**
- Create: `client/src/chat/messageRows.js`, `client/src/chat/format.js`
- Test: `client/tests/chatMessageRows.test.js`, `client/tests/chatFormat.test.js`

**Interfaces:**
- Produces: `dayLabel(date: Date, now: Date): string`. It returns:
  - `"Today"` for today
  - `"Yesterday"` for yesterday
  - the weekday (`"Monday"`) within the last 6 days
  - otherwise `"12 Oct 2026"`
- Produces: `listTime(date: Date, now: Date): string`. It returns:
  - `"14:05"` for today
  - `"Yesterday"` for yesterday
  - `"Mon"` within the last 6 days
  - otherwise `"12/10/26"`
- Produces: `linkify(text: string): Array<{ kind: "text" | "link"; value: string; href?: string }>`. It matches `https?://…` and `www.…` (`href` gets `https://` prepended). Trailing `.,!?)` stays out of the link. It never returns HTML.
- Produces: `buildRows(messages, { myId, now, groupGapMs = 300000 }): Row[]`, where `Row` is one of:
  - `{ kind: "day", key, label }`
  - `{ kind: "system", key, message }`
  - `{ kind: "message", key, message, mine: boolean, showSender: boolean, lastInRun: boolean }`

  `showSender` is true on the first message of a run: same sender, same day, ≤5 min apart. `lastInRun` is true on the last one.
- Produces: `seenState(message, participantCount: number): "sent" | "seen"`. It counts **distinct** `seenBy` ids, whether they're strings or `{_id}` objects. It returns `"seen"` when that count ≥ `participantCount`.
- Produces: `markSeen(messages, user: { _id }): messages`. It's idempotent: it adds the user to each `seenBy` only if that id is absent.

- [ ] **Step 1: Write the failing tests.** Each function gets its boundary cases, with `now = new Date("2026-11-28T12:00:00")`:
  - a run split by a 6-minute gap
  - a run split by midnight
  - a system message breaking a run
  - `seenState` with duplicate ids
  - `markSeen` twice equals `markSeen` once
  - `linkify("see https://x.io/a, ok")` → link `https://x.io/a`, and the comma is text
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS. **Step 5: Commit** `feat(chat): message grouping, day labels, linkify, read state`.

### Task 8: Message list and bubbles (C1, C2, C5, C8, C9, D5)

**Files:**
- Rewrite: `client/src/components/chatroom/MessageList.vue` (renders `buildRows`), `client/src/components/chatroom/MessageItem.vue`
- Modify: `client/src/components/chatroom/MessageDetailsModal.vue` (a `b-modal` with a `UserAvatar` list; "Not seen yet" when empty)
- Delete: `client/src/components/chatroom/TopChatCard.vue`, `client/src/components/chatroom/try.vue`

**Interfaces:**
- Consumes: `buildRows`, `seenState`, `markSeen`, `linkify`, `dayLabel` (Task 7).
- `MessageList` props: `chatroomId: { type: String, default: null }`, `participantCount: Number`, `isGroupChat: Boolean`. The handler-less watchers are gone.
- `MessageItem` props: `{ row: Row, participantCount: Number, isGroupChat: Boolean }`. It emits `show-details`, `copy` and `delete`. Task 14 adds `edit`.
- Bubble rules:
  - mine: right-aligned, `--brand-soft`
  - others: left-aligned, `--surface`
  - max-width 75% (90% below 768px)
  - `white-space: pre-wrap; overflow-wrap: anywhere`
  - in groups, `showSender` shows a `UserAvatar` (size 28) and the sender name in `--plum` above the bubble
  - time and ticks sit inline at the bottom-right of the bubble: one check for `sent`, two `--plum` checks for `seen`; `title` reads "Seen by everyone" or "Sent"
- System rows: centered chip on `--raised`, `--ink` at full opacity, not italic, 0.85em.
- Message menu: a `b-dropdown` (no-caret, `aria-label="Message actions"`) that shows on bubble hover/focus *and* is always tappable on touch (`@media (hover: none)` keeps it visible). Items:
  - "Copy text" (text messages; `navigator.clipboard.writeText`, toast "Copied")
  - "Message info" (mine)
  - **No Edit/Delete until Task 14.**

- [ ] **Step 1: Rewrite both components** to render rows. `markSeen` replaces the buggy `messagesMarkedAsRead` code.
- [ ] **Step 2: Run** the client suite (PASS) and the shots. Check:
  - `c02-group`: own bubbles on the right, sender names on group runs, a "Yesterday" chip, a clickable link, the 3-line text keeping its lines, and the 2,000-char string wrapping
  - the console capture has no `[Vue warn]` lines
- [ ] **Step 3: Commit** `feat(chat): messenger-style bubbles, sender names, readable system lines`.

### Task 9: Scrolling, history paging and loading states (C4, D1 on the client)

**Files:**
- Create: `client/src/chat/scroll.js`
- Test: `client/tests/chatScroll.test.js`
- Modify: `client/src/components/chatroom/MessageList.vue`

**Interfaces:**
- Consumes: `fetchChatMessages(chatId, { before })` and `{ messages, hasMore }` (Task 1).
- Produces: `isNearBottom({ scrollTop, scrollHeight, clientHeight }, threshold = 120): boolean`.
- Produces: `restoredScrollTop(prevScrollHeight: number, newScrollHeight: number, prevScrollTop: number): number` returns `newScrollHeight - prevScrollHeight + prevScrollTop`.

- [ ] **Step 1: Write the failing tests:**
  - `isNearBottom` is true at exactly 120px from the bottom and false at 121px
  - `restoredScrollTop(1000, 1600, 0) === 600`
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.**
- [ ] **Step 4: Wire it into `MessageList`:**
  - on open: a skeleton (3 grey bubble placeholders) until the first page arrives, then jump to the bottom
  - stale guard: drop a response if `chatroomId` changed while it was in flight
  - a scroll-top sentinel (`IntersectionObserver`) loads the previous page when `hasMore`, keeping position with `restoredScrollTop`, and shows a small spinner chip while loading
  - an incoming message sticks to the bottom only if `isNearBottom` or it's mine; otherwise a "↓ N new messages" pill (`aria-live="polite"`) appears and scrolls down on click
- [ ] **Step 5: Run** the client suite (PASS) and the shots. Check `c06-long-scrolled-up`: the pill is visible and the view didn't jump. Manually, scrolling to the top of `longChatId` reaches message #1.
- [ ] **Step 6: Commit** `feat(chat): keep scroll position, new-messages pill, load older messages`.

### Task 10: Media messages (C7)

**Files:**
- Modify: `client/src/components/chatroom/MessageItem.vue`
- Create: `client/src/components/chatroom/ImageViewer.vue` (a `b-modal`, `size="xl"`, centered image, a download link, Esc to close)

**Interfaces:**
- Image: `<img loading="lazy">` with a fixed max of 280×320 and `object-fit: cover`. Click/Enter opens `ImageViewer` with `{ src, fileName }`.
- Location: the map container is `width: min(320px, 100%); aspect-ratio: 16/10`. `map.remove()` runs in `beforeDestroy`. An "Open in maps" link points to `https://www.openstreetmap.org/?mlat=<lat>&mlon=<lon>#map=16/<lat>/<lon>`.
- File: icon, `fileName` truncated in the middle with `title=` the full name, the extension label from the **last** dot (`a.b.c.tar.gz` → `GZ`), and a download `<a download>` with `aria-label="Download <name>"`.
- Voice: `<audio controls preload="metadata" :src>`, with no `type` forced.

- [ ] **Step 1: Implement** these behaviors.
- [ ] **Step 2: Run** the client suite (PASS) and the shots. Check `c02-group-mobile`: the map fits in 390px, and the `a.b.c.tar.gz` card truncates.
- [ ] **Step 3: Commit** `feat(chat): image viewer, responsive maps, file cards`.

---

## Phase 5 — Chat list, new chat, details

### Task 11: Live list previews (D4)

**Files:**
- Modify: `server/src/models/chatrooms/ChatRoom.ts` and `server/src/types/chatrooms/IChatRoom.ts` (`lastMessage: { content, type, senderName, timestamp }`)
- Modify: `server/src/services/ChatRoomService.ts` (`saveChatMessage` fills the new fields)
- Modify: `server/src/socketHandlers/messageHandler.ts` (the `newChatMessage` payload becomes `{ chatRoomId, senderId, lastMessage }`)
- Test: extend `server/tests/services/ChatRoomService.test.ts`, and add `server/tests/socket/messageHandler.test.ts`

**Interfaces:**
- Produces: `lastMessage = { content: string | null, type: MessageType, senderName: string, timestamp: Date }`.
- Produces: socket `newChatMessage` → `{ chatRoomId: string, senderId: string, lastMessage }`.

- [ ] **Step 1: Write the failing tests:**
  - `saveChatMessage` of an image stores `lastMessage.type === "image"` and `senderName === "alice"`
  - the socket test: bob receives `newChatMessage` with `lastMessage.content === "hi"` when alice sends "hi"
- [ ] **Step 2: Run** `cd server && npx jest tests/services/ChatRoomService.test.ts tests/socket/messageHandler.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** **Step 4: Run.** Expected: PASS (plus the known `OnlineUserService` failure).
- [ ] **Step 5: Commit** `feat(chat): richer lastMessage for live list previews`.

### Task 12: Chat list (D4, D8, CL1–CL4)

**Files:**
- Modify: `client/src/chat/chatList.js` (add the functions below), `client/tests/chatList.test.js`
- Rewrite: `client/src/components/chatroom/ChatsList.vue`, `client/src/components/chatroom/ChatCard.vue`
- Modify: `client/src/views/ChatRoom.vue` (`handleNewMessage` → `applyIncoming`)
- Delete: `client/src/components/SearchBar.vue`. Only `ChatsList` uses it, and the list gets its own labeled input.

**Interfaces:**
- Consumes: `chatTitle`, `chatPartner` (Task 5); `listTime` (Task 7); the `newChatMessage` payload (Task 11).
- Produces: `filterChats(chats, query: string, myId): Chat[]`. It's case- and accent-insensitive on `chatTitle`, and a blank query returns everything.
- Produces: `sortByActivity(chats): Chat[]`. This is a new array, sorted by `lastMessage.timestamp` (falling back to `createdAt`), newest first.
- Produces: `applyIncoming(chats, event, { myId, openChatId }): Chat[]`. It sets that chat's `lastMessage`. It adds 1 to `unreadMessages` unless `senderId === myId` or the chat is open. It returns `sortByActivity` of the result. An unknown `chatRoomId` returns `chats` unchanged.
- Produces: `previewText(lastMessage, { isGroup, myName }): string`. It returns:
  - `"You: hi"` or `"bob: hi"` (sender prefix in groups and for mine)
  - for media: `"Photo"`, `"Voice message"`, `"Location"`, `"File"`
  - `""` when there's none
- Produces: `unreadLabel(n: number): string` returns `""`, `"1"`…`"99"`, or `"99+"`.
- Card: `<button>` row with `UserAvatar` 48, the title (ellipsis), `listTime` on the right, the preview (ellipsis), and the unread badge (pill, `min-width: 20px`). The active chat gets `aria-current="true"` and a `--brand-soft` background. Key is `chat._id` only.
- List header: "Chats", a search input (`aria-label="Search chats"`, placeholder "Search"), and a "New chat" button (icon + label).
- States:
  - loading: 6 skeleton rows
  - error: "Couldn't load your chats." with a Retry button
  - no chats: "No chats yet" with a "Start a chat" button
  - no matches: "No chats match "<q>""

- [ ] **Step 1: Write the failing tests** for each function. Include:
  - `applyIncoming` for my own message (no unread)
  - `applyIncoming` for the open chat (no unread)
  - `applyIncoming` with an unknown id (unchanged, same reference)
  - `filterChats` matching a direct chat by the partner's name with query `"BOB"`
  - `unreadLabel(100) === "99+"`
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement**, then the components.
- [ ] **Step 4: Run** the client suite (PASS) and the shots. Check `c01-list`: avatars with initials, previews, times, a badge, and the 80-char name truncated.
- [ ] **Step 5: Commit** `feat(chat): chat list with search, previews, unread badges, states`.

### Task 13: New chat flow and details actions (D6, N1–N5)

**Files:**
- Modify: `server/src/services/ChatRoomService.ts` (`createChatRoom`: two participants → return the existing direct chat if there is one)
- Modify: `server/src/controllers/chatrooms/ChatRoomsController.ts` (`createChatroom`: group name required, trimmed, 1–50 chars → else `400 { message: "Give the group a name." }`; responds `200` with the chat either way)
- Test: extend `server/tests/services/ChatRoomService.test.ts` and `server/tests/controllers/ChatRoomsController.test.ts`
- Rewrite: `client/src/components/chatroom/createChat/CreateChatModal.vue`
- Delete: `client/src/components/chatroom/createChat/CreateChatSlide.vue`, `FilePreviewModal.vue`
- Modify: `client/src/components/chatroom/ChatroomSidebar.vue`

**Interfaces:**
- Produces: `findOrCreateDirectChat`. This is internal to `createChatRoom`: a lookup with `{ isGroupChat: false, participants: { $all: [a, b], $size: 2 } }`.
- `CreateChatModal` is a `b-modal` (title "New chat"). It emits `created(chatId)`, and `ChatRoom` responds with `$router.push(chatPath(chatId))`. Its state resets on `hidden`. Steps:
  1. A searchable friend list (`UserAvatar`, name, checkbox).
     - With no friends: "Add friends to start chatting" and a link to `/friends`.
     - The footer button reads "Chat with <name>" when exactly one friend is picked. That creates/opens the direct chat right away.
     - With 2+ picked it reads "Next".
  2. Groups only: name (required, a 50-char counter) and an optional photo with preview.
     - "Create group" is disabled while submitting or while the name is blank.
     - On error: `$toast.error(<server message or "Couldn't create the chat. Try again.">)`.
- Drawer actions:
  - each participant row is `UserAvatar`, name, "You" or "Admin" badges, and a `b-dropdown` (`aria-label="Actions for <name>"`) with:
    - "Message" (creates/opens the direct chat; fixes the missing `messageParticipant`)
    - "Make admin" / "Remove as admin"
    - "Remove from group" (`confirmDanger`: "Remove <name> from <group>?")
  - Exit and Delete confirm with the group name: "Leave <group>?" / "Delete <group> for everyone? This can't be undone."
  - The admin-only toggle reads "Only admins can send messages" with the helper text "Members can still read the chat."
  - Direct-chat details show only the fields that exist (no "undefined"). Related groups are plain button rows (avatar and name, no hover text swap).

- [ ] **Step 1: Write the failing server tests:**
  - creating a direct chat twice returns the same `_id`
  - a group with name `"   "` gets `400`
  - a group with a 51-char name gets `400`
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement the server.** **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Implement the client.** Run the client suite (PASS) and the shots: `c05-new-chat` (centered modal above all content, close button in the modal), and `c04-details`.
- [ ] **Step 6: Manual check:** "Message" on a participant opens the direct chat, and doing it again opens the same one.
- [ ] **Step 7: Commit** `feat(chat): new chat flow, no duplicate direct chats, clear details actions`.

---

## Phase 6 — Edit and delete messages (C3)

### Task 14: Edit and delete your own messages

**Files:**
- Modify: `server/src/models/chatrooms/Message.ts` and `server/src/types/chatrooms/IMessage.ts` (`editedAt?: Date`, `deletedAt?: Date`)
- Modify: `server/src/socketHandlers/messageHandler.ts` (events `editMessage`, `deleteMessage`)
- Modify: `server/src/services/ChatRoomService.ts` (`fetchChatMessages` returns deleted messages with `content: null, mediaUrl: null, fileName: null`)
- Test: `server/tests/socket/messageEdit.test.ts`
- Modify: `client/src/components/chatroom/MessageItem.vue`, `ChatInput.vue`, `MessageList.vue`

**Interfaces:**
- Produces: socket `editMessage(messageId: string, content: string, ack)` → `{ ok: true, data: Message } | { ok: false, error }`. The error is one of `"not_found"`, `"forbidden"` (not the sender, or not a `text` message, or deleted), or `"invalid"` (content blank after trimming or over 4,000 chars). On success it sets `content` and `editedAt` and broadcasts `messageUpdated` (the populated message) to the room.
- Produces: socket `deleteMessage(messageId: string, ack)` uses the same ack shape. Only the sender can delete. It sets `deletedAt` and nulls `content`, `mediaUrl` and `fileName`, then broadcasts `messageUpdated`. Deleting twice is `ok`.
- The client calls both with `emitWithAck` (`client/src/workspaces/socketCall.js`). `MessageList` replaces the matching message by `_id` on `messageUpdated`.
- UI:
  - the menu gains "Edit" (my text messages, not deleted) and "Delete" (mine; `confirmDanger` "Delete this message for everyone?")
  - editing puts the text in the composer with a bar "Editing message · Esc to cancel". Enter saves.
  - edited bubbles show "edited" next to the time
  - deleted bubbles show *"This message was deleted"* in `--muted`, with no menu

- [ ] **Step 1: Write the failing socket tests**, following `tests/socket/chatAuth.test.ts`:
  - the sender edits, and both clients get `messageUpdated` with `editedAt`
  - a non-sender edit gets `forbidden`
  - blank content gets `invalid`
  - editing an image gets `forbidden`
  - delete nulls `content` and `mediaUrl`
  - deleting twice gets `ok`
  - `fetchChatMessages` returns the deleted message with `content === null`
- [ ] **Step 2: Run** `cd server && npx jest tests/socket/messageEdit.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement the server.** **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Implement the client.** Run the client suite (PASS) and the shots.
- [ ] **Step 6: Manual check** with two browsers (alice and bob): an edit and a delete appear live on the other side.
- [ ] **Step 7: Commit** `feat(chat): edit and delete your own messages`.

---

## Finish

- [ ] Run `cd client && npx vitest run`, `cd server && npx jest`, and `cd client && npm run lint`. Expected: green, except the known `OnlineUserService` failure, with no new lint errors.
- [ ] Run the full shots (`node client/scripts/ui-shots/shots.js`) and review every `c*` PNG at both widths against the spec's finding list.
- [ ] Push `feat/chat-ux-overhaul` and open a PR to `main` whose description lists the finding IDs fixed per phase.
