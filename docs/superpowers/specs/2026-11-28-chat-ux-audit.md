# Chat UX/UI Audit

**Date:** 2026-11-28
**Scope:** the chats page (`/chatrooms`): the chat list, the conversation (header, messages, composer), the details drawer, the new-chat flow, and the chat API and socket events behind them.
**Method:** every chat component and handler was read in full: `ChatRoom.vue`, `components/chatroom/*`, `SearchBar.vue`, `ChatRoomService` on both client and server, `chatRoomHandler.ts` and `messageHandler.ts`. The page was then screenshotted while logged in as the seeded `alice`, at 1440×900 and 390×844, with the console captured.

Every finding has an ID. The plan refers to these IDs.

## Design direction (decisions)

- **It should feel like a messenger.** Your own messages go on the right, other people's on the left. Consecutive messages from one sender are grouped. The composer sits at the bottom with attach on the left and send on the right. This is the layout every user already knows.
- **The URL is the state.** The open chat lives in the route (`/chatrooms/:chatId`), so refresh, Back and shared links all work. This is the same rule the workspaces follow.
- **App layout.** `/chatrooms` uses the existing `meta.fullHeight` shell: no page scroll and no footer. The list and the conversation scroll on their own.
- **Phone layout: list *or* conversation.** Below 768px only one pane shows at a time, and the conversation has a back button.
- **Sunset Vinyl tokens only.** All colors come from `styles/theme.css` variables (`--brand`, `--surface`, `--ink`, `--muted`, `--line`, `--danger` and so on). No hex literals in chat components.
- **Nothing dead, nothing hover-only.** Every visible control works, and works by click/tap and keyboard. Controls that can't be made to work are removed.
- **Reuse before building.** Use `UserAvatar` (initials fallback), `confirmDanger`, bootstrap-vue `b-modal`/`b-dropdown`/`b-sidebar`, and date-fns. No new npm dependencies.

## Findings

Severity: **P1** blocks, loses data or misleads · **P2** clearly bad, has a workaround · **P3** polish.

### Data and trust (D)

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| D1 | P1 | **Newest messages never load.** `fetchChatMessages` sorts by `timestamp: 1` and stops at 50, so a chat with more than 50 messages shows its *oldest* 50 and never the latest. There is also no way to load more. | `server/src/services/ChatRoomService.ts:58-70` |
| D2 | P1 | **Anyone logged in can read any chat.** `GET /api/chatrooms/messages/:id` only checks the token, not that the user is a participant. | `ChatRoomsController.getChatMessages` |
| D3 | P1 | **Messages arrive twice (or more) after navigating away and back.** `MessageList`, `ChatsList`, `ChatInput` and `ChatRoom` call `socket.on(...)` in `mounted`/`created` and never `off`. The socket outlives the page, so every visit adds another listener. | the four components' `mounted`/`created` |
| D4 | P2 | **The chat list goes stale.** A new message moves the chat to the top, but its preview and time never change. Private chats show "Last connected" instead of the last message. Media messages store `lastMessage.content = null`. | `ChatRoom.handleNewMessage`, `ChatCard`, `saveChatMessage` |
| D5 | P2 | **Read state is wrong.** `messagesMarkedAsRead` checks `seenBy.includes(user._id)` against an array of objects, so a reader is pushed again on every join. "Seen by everyone" compares `participantsAmount === seenBy.length`, which those duplicates break. | `MessageList.vue` mounted, `MessageItem.isMessageSeenByEveryone` |
| D6 | P2 | **Creating a chat with one friend makes a duplicate direct chat** every time. Retrying after an error pushes your own id into `selectedFriends` again, and the modal keeps its old state after closing. | `CreateChatModal.createChatRoom`, server `createChatRoom` |
| D7 | P2 | **Unknown file types are sent as text.** A `.zip` or `.txt` fails `isFile()`, so `getFileType()` returns `"text"` with a `mediaUrl` and the message renders empty. Upload errors are only logged to the console. Preview object URLs are never revoked. | `ChatInput.getFileType`, `confirmFile` |
| D8 | P1 | **Chat search crashes or misses.** It filters on `chatroom.name`, which private chats don't have (TypeError). The query isn't lower-cased. `SearchBar`'s debounce passes `this.debounceTime`, which is undefined. | `ChatsList.searchFilteredChatrooms`, `SearchBar.handleInput` |

### Layout (L)

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| L1 | P1 | **Page scrolls and has a footer inside an app view.** The page is `80vh` and the list `85vh` inside the scrolling shell. The page has its own scrollbar, and the footer takes about 65px. | `ChatRoom .chat-room`, `ChatsList .sidebar`; screenshot `c02-group` |
| L2 | P1 | **Unusable on a phone.** At 390px the conversation covers the chat list and there's no way back to it. The top bar wraps to four lines. | screenshot `c02-group-mobile` |
| L3 | P2 | **The open chat isn't in the URL.** Refresh drops you on the empty state, and Back leaves the page. | `ChatRoom.selectedChatroomId` is local data |
| L4 | P2 | **The details drawer is pinned over the header.** It's `position: fixed; top: 0; 100vh`, with no backdrop, no Esc, and no focus handling. | `ChatroomSidebar .chatroom-sidebar`; screenshot `c04-details` |
| L5 | P2 | **The attach button floats over the footer.** The paperclip is a `position: fixed` 60px circle in the bottom-right corner of the *window*, not part of the composer. | `ChatInput .upload-trigger`; screenshot `c02-group` |

### Conversation (C)

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| C1 | P1 | **Own messages are on the left** and others on the right, the opposite of every messenger. | `MessageItem .own-msg-cnt { justify-content: flex-start }` |
| C2 | P2 | **Group messages don't say who sent them.** There's only a 40px avatar on each message (a broken image, showing alt text), and consecutive messages aren't grouped. | `MessageItem` |
| C3 | P1 | **Dead "Edit" and "Delete" items.** The message menu has `href="#"` links with no handlers. The menu only opens on hover, so it's unreachable by touch and keyboard. | `MessageItem .dropup` |
| C4 | P2 | **Auto-scroll pulls you away while you read history.** Every new message jumps to the bottom. There's no "new messages" pill, no loading state when switching chats, and a stale response can overwrite the chat you just opened. | `MessageList` `newMessage` handler, `loadMessages` |
| C5 | P2 | **Text loses its formatting.** Newlines collapse, and URLs aren't links. | `MessageItem` `<p>{{ message.content }}</p>` |
| C6 | P3 | **Date chips are absolute** ("28 Nov 2026") instead of Today / Yesterday / weekday. | `MessageList.messagesWithDates` |
| C7 | P2 | **Media is rigid.** Location maps are a fixed 450px wide (they overflow at 390px), and Leaflet maps are never destroyed. Images can't be opened full size and aren't lazy-loaded. Audio is forced to `audio/mpeg`. | `MessageItem` |
| C8 | P2 | **Console errors on every visit.** `chatroomId` is `null` against a `String` prop. The `participantsAmount`/`isGroupChat` watchers have no handler (`TypeError ... 'apply'`). `ChatInput` logs on every prop change. | console capture; `MessageList.watch`, `ChatInput.watch` |
| C9 | P3 | **System messages are hard to read:** italic, `opacity: .6`, on the patterned background. | `MessageList .system-message` |

### Composer (K)

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| K1 | P2 | **No send button and no multiline input.** It's a single-line `<input>` that only sends on Enter. | `ChatInput` |
| K2 | P1 | **"Send Location" shares your position in one click, without asking.** It's a large orange button beside the input. | `ChatInput.sendLocation`; screenshot `c02-group` |
| K3 | P2 | **The typing indicator flickers.** `typing` is emitted on every keystroke, and the indicator hides 500ms after the last one. Only one typer is shown. | `ChatInput.startTyping`, `debounceStopTyping` |
| K4 | P3 | **The admin-only notice is a raw `<notin>` tag** in chartreuse, offset with `margin-left: 35%`. | `ChatInput .only-admins` |
| K5 | P3 | **Drafts are lost** when you switch chats. | `ChatInput.messageText` is shared |

### Chat list (CL)

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| CL1 | P2 | **Broken avatars show alt text** ("Profile picture", "Chatroom", "User") in the list, the header and the drawer. | screenshots `c01`, `c02`, `c04` |
| CL2 | P2 | **The search is an icon with a hidden input,** and it's labeled "Search A ChatRoom...". | `SearchBar.vue`; screenshot `c01-empty` |
| CL3 | P3 | **No active-chat highlight, no truncation, and a fragile unread badge:** a 20px circle that breaks at 100+. The list is keyed on `unreadMessages`, so cards remount. | `ChatCard`, `ChatsList` |
| CL4 | P3 | **States and copy:** plain "Loading...", an error with no retry, "No one to Talk to..", a giant pill "create new chat" whose font size changes on hover, and a "Welcome to the Leider chats Chatrooms!" hero. | `ChatsList`, `MessageList` |

### New chat and details (N)

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| N1 | P1 | **The new-chat modal is broken.** Chat content renders *on top of* it, its close × is pinned to the window's top-left corner, and with no friends it shows an empty white box. | `CreateChatModal`; screenshot `c06-create` |
| N2 | P2 | **A group can be created without a name** (it sends the string `"null"`), there's no submit state, and errors go to the console only. | `CreateChatModal.createChatRoom` |
| N3 | P1 | **"Send Message" on a participant throws.** `messageParticipant` doesn't exist. | `ChatroomSidebar.vue:60` |
| N4 | P2 | **Participant actions hide in an accordion.** "Remove participant" isn't confirmed. Exit and Delete say only "Are you sure?", without naming the chat. | `ChatroomSidebar` |
| N5 | P3 | **Private-chat details print "undefined • undefined • undefined"** for missing fields. Related groups swap their name for "Click to enter chatroom" on hover. | `ChatroomSidebar` |
| N6 | P3 | **The top bar's only hint is "click to watch GroupChat details",** and the whole bar is the click target. | `ChatRoom.vue` |

## Out of scope (recorded, not planned)

- `PATCH /api/chatrooms/update-permissions` has no `authenticate` middleware. Clients use the socket event instead, so the route should be removed or protected in a security pass.
- Media uploads have no size or type limit on the server (`MediaUploader` multer config). This belongs in a separate security pass.
- Tokens expire after 1h (`AuthController`), so users are sent back to login hourly.
- Reactions, replies/quotes, message search, push notifications, voice recording.
- Dead files `components/chatroom/try.vue`, `TopChatCard.vue`, `createChat/CreateChatSlide.vue` and `createChat/FilePreviewModal.vue` (empty). These are deleted in the plan wherever they're touched; that isn't a finding.
