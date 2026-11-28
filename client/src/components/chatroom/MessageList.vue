<template>
  <div class="message-pane">
    <div ref="messageContainer" class="message-list" @scroll.passive="onScroll">
      <div ref="topSentinel" class="top-sentinel" aria-hidden="true"></div>
      <div v-if="loadingOlder" class="older-chip" role="status">
        <span class="spinner" aria-hidden="true"></span>Loading earlier messages
      </div>
      <div v-if="loading" class="skeleton" aria-busy="true" aria-label="Loading messages">
        <div class="skeleton-bubble sk-left"></div>
        <div class="skeleton-bubble sk-right"></div>
        <div class="skeleton-bubble sk-left sk-short"></div>
      </div>
      <template v-for="row in rows">
        <div v-if="row.kind === 'day'" :key="row.key" class="center-row">
          <span class="day-chip">{{ row.label }}</span>
        </div>
        <div v-else-if="row.kind === 'system'" :key="row.key" class="center-row">
          <span class="system-chip">
            <template v-if="workspaceLink(row.message)">{{ workspaceLink(row.message).before }}<router-link
                :to="workspaceLink(row.message).to"
                class="system-message-link"
              >{{ workspaceLink(row.message).name }}</router-link>{{ workspaceLink(row.message).after }}</template>
            <template v-else>{{ row.message.content }}</template>
          </span>
        </div>
        <MessageItem
          v-else
          :key="row.key"
          :row="row"
          :participant-count="participantCount"
          :is-group-chat="isGroupChat"
          :can-post="canPost"
          @copy="copyText"
          @edit="$emit('edit-message', $event)"
          @delete="deleteMessage"
          @open-image="viewerImage = $event"
        />
      </template>
      <div v-if="loadError && !loading" class="load-error" role="alert">
        <p>Couldn't load messages.</p>
        <b-button variant="secondary" size="sm" @click="retryLoad">Retry</b-button>
      </div>
      <p v-else-if="!messages.length && chatroomId != null && !loading" class="quiet">
        No messages yet. Say hello.
      </p>
    </div>
    <button
      v-if="newCount > 0"
      type="button"
      class="new-pill"
      aria-live="polite"
      @click="jumpToBottom"
    >&darr; {{ newCount }} new {{ newCount === 1 ? "message" : "messages" }}</button>
    <ImageViewer :image="viewerImage" @close="viewerImage = null" />
  </div>
</template>

<script>
import { fetchChatMessages } from "@/api/ChatRoomService";
import MessageItem from "./MessageItem.vue";
import ImageViewer from "./ImageViewer.vue";
import { workspaceMessageParts } from "@/workspaces/chatLinks";
import { workspacePath } from "@/workspaces/workspaceRoute";
import { listen } from "@/chat/socketListeners";
import { buildRows, markSeen } from "@/chat/messageRows";
import { isNearBottom, restoredScrollTop } from "@/chat/scroll";
import { replaceMessage } from "@/chat/messageActions";
import { emitWithAck } from "@/workspaces/socketCall";
import { confirmDanger } from "@/workspaces/confirm";

export default {
  components: {
    MessageItem,
    ImageViewer,
  },
  props: {
    chatroomId: {
      type: String,
      default: null,
    },
    isGroupChat: {
      type: Boolean,
      default: false,
    },
    participantCount: {
      type: Number,
      default: 0,
    },
    // False in admin-only chats for non-admins: no editing there.
    canPost: {
      type: Boolean,
      default: true,
    },
  },
  data() {
    return {
      messages: [],
      hasMore: false,
      loading: false,
      loadingOlder: false,
      newCount: 0,
      viewerImage: null,
      // The first page failed to load: show an inline retry.
      loadError: false,
      // Day labels ("Today", "Yesterday") follow the clock.
      now: new Date(),
    };
  },
  computed: {
    rows() {
      return buildRows(this.messages, {
        myId: this.$store.state.connectedUser && this.$store.state.connectedUser._id,
        now: this.now,
        groupGapMs: 300000,
      });
    },
    socket() {
      return this.$store.getters["socket/socket"];
    },
  },
  mounted() {
    this.observer = new IntersectionObserver(this.onSentinel, {
      root: this.$refs.messageContainer,
    });
    this.observer.observe(this.$refs.topSentinel);
    this.unlisten = listen(this.socket, {
      newMessage: this.onNewMessage,
      messagesMarkedAsRead: this.onMessagesMarkedAsRead,
      messageUpdated: this.onMessageUpdated,
    });
    this.clock = setInterval(() => {
      this.now = new Date();
    }, 60000);
  },
  beforeDestroy() {
    if (this.unlisten) this.unlisten();
    clearInterval(this.clock);
    if (this.observer) this.observer.disconnect();
  },
  watch: {
    chatroomId: {
      immediate: true,
      async handler(newChatroomId) {
        // Never show the previous chat's messages under the new chat.
        this.messages = [];
        this.hasMore = false;
        this.newCount = 0;
        this.loading = false;
        this.loadingOlder = false;
        this.loadError = false;
        await this.loadMessages(newChatroomId);
      },
    },
  },
  methods: {
    onNewMessage(message) {
      if (message.chatRoomId !== this.chatroomId) return;
      if (this.messages.some((m) => m._id === message._id)) return;
      const container = this.$refs.messageContainer;
      const stick = this.isMine(message) || !container || isNearBottom(container);
      this.messages = [...this.messages, message];
      if (stick) {
        this.$nextTick(() => this.scrollToBottom());
      } else {
        this.newCount += 1;
      }
    },
    onMessageUpdated(message) {
      if (!message || String(message.chatRoomId) !== String(this.chatroomId)) return;
      this.messages = replaceMessage(this.messages, message);
    },
    async deleteMessage(message, returnFocus) {
      const ok = await confirmDanger(this.$bvModal, {
        title: "Delete message",
        message: "Delete this message for everyone?",
        okTitle: "Delete",
        returnFocus,
      });
      if (!ok) return;
      try {
        const updated = await emitWithAck(this.socket, "deleteMessage", message._id);
        if (updated) this.onMessageUpdated(updated);
        this.$emit("message-deleted", message._id);
      } catch (error) {
        this.$toast.error("Couldn't delete the message. Try again.");
      }
    },
    isMine(message) {
      const me = this.$store.state.connectedUser && this.$store.state.connectedUser._id;
      const sender = message.senderId && (message.senderId._id || message.senderId);
      return !!me && !!sender && String(sender) === String(me);
    },
    onScroll() {
      const container = this.$refs.messageContainer;
      if (this.newCount > 0 && container && isNearBottom(container)) this.newCount = 0;
    },
    jumpToBottom() {
      this.newCount = 0;
      this.scrollToBottom();
    },
    onSentinel(entries) {
      if (entries.some((e) => e.isIntersecting)) this.loadOlder();
    },
    recheckSentinel() {
      // Re-fires the observer so a still-visible sentinel loads the next page.
      if (!this.observer || !this.$refs.topSentinel) return;
      this.observer.unobserve(this.$refs.topSentinel);
      this.observer.observe(this.$refs.topSentinel);
    },
    async loadOlder() {
      if (!this.hasMore || this.loading || this.loadingOlder || !this.messages.length) return;
      const chatroomId = this.chatroomId;
      const container = this.$refs.messageContainer;
      const prevHeight = container.scrollHeight;
      const prevTop = container.scrollTop;
      this.loadingOlder = true;
      try {
        const response = await fetchChatMessages(chatroomId, {
          before: this.messages[0].createdAt,
        });
        if (this.chatroomId !== chatroomId) return;
        const known = new Set(this.messages.map((m) => m._id));
        const older = response.data.messages.filter((m) => !known.has(m._id));
        this.messages = [...older, ...this.messages];
        this.hasMore = response.data.hasMore;
        this.loadingOlder = false;
        this.$nextTick(() => {
          container.scrollTop = restoredScrollTop(prevHeight, container.scrollHeight, prevTop);
          this.recheckSentinel();
        });
      } catch (error) {
        if (this.chatroomId !== chatroomId) return;
        this.loadingOlder = false;
        this.$toast.error("Couldn't load messages. Try again.");
      }
    },
    onMessagesMarkedAsRead({ chatroomId, user }) {
      if (this.chatroomId === chatroomId) {
        this.messages = markSeen(this.messages, user);
      }
    },
    // A "created the workspace" message links its name to the workspace.
    // Older messages (no workspaceId) stay plain text.
    workspaceLink(message) {
      if (!message.workspaceId) return null;
      const parts = workspaceMessageParts(message.content);
      if (!parts) return null;
      return { ...parts, to: workspacePath({ workspaceId: String(message.workspaceId) }) };
    },
    async loadMessages(chatroomId) {
      if (!chatroomId) return;
      this.loading = true;
      this.loadError = false;
      try {
        const response = await fetchChatMessages(chatroomId);
        if (this.chatroomId !== chatroomId) return;
        this.messages = response.data.messages;
        this.hasMore = response.data.hasMore;
        this.loading = false;
        this.$nextTick(() => {
          this.scrollToBottom();
          this.recheckSentinel();
        });
      } catch (error) {
        if (this.chatroomId !== chatroomId) return;
        this.loading = false;
        this.loadError = true;
      }
    },
    retryLoad() {
      this.loadMessages(this.chatroomId);
    },
    async copyText(content) {
      try {
        await navigator.clipboard.writeText(content);
        this.$toast.success("Copied");
      } catch (error) {
        this.$toast.error("Couldn't copy the message.");
      }
    },
    scrollToBottom() {
      const container = this.$refs.messageContainer;
      if (container) container.scrollTop = container.scrollHeight;
    },
  },
};
</script>

<style scoped>
.message-pane {
  position: relative;
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.message-list {
  flex: 1;
  min-width: 0;
  min-height: 0;
  padding: 12px;
  overflow-y: auto;
  overflow-x: hidden;
  background: url("../../../public/full-bloom.png");
}

@media (min-width: 768px) {
  .message-list {
    padding: 20px;
  }
}

.quiet {
  text-align: center;
  opacity: 0.7;
}

.center-row {
  text-align: center;
  margin: 10px 0;
}

.day-chip {
  display: inline-block;
  padding: 4px 10px;
  font-size: 0.85em;
  color: var(--ink);
  background-color: var(--sunken);
  border-radius: 10px;
}

.load-error {
  text-align: center;
  margin: 24px 0;
  color: var(--ink);
}

.system-chip {
  display: inline-block;
  max-width: 90%;
  padding: 5px 12px;
  font-size: 0.85em;
  font-style: normal;
  color: var(--ink);
  background-color: var(--raised);
  border-radius: 14px;
  overflow-wrap: anywhere;
}

.system-message-link {
  font-weight: 600;
  color: inherit;
  text-decoration: underline;
}

.top-sentinel {
  height: 1px;
}

.older-chip {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: max-content;
  max-width: 100%;
  margin: 0 auto 8px;
  padding: 4px 12px;
  font-size: 0.85em;
  color: var(--ink);
  background-color: var(--raised);
  border: 1px solid var(--line);
  border-radius: 14px;
}

.spinner {
  width: 12px;
  height: 12px;
  border: 2px solid var(--line-strong);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.skeleton-bubble {
  width: 60%;
  height: 44px;
  background-color: var(--sunken);
  border-radius: 14px;
  animation: pulse 1.4s ease-in-out infinite;
}

.sk-left {
  align-self: flex-start;
}

.sk-right {
  align-self: flex-end;
  width: 45%;
}

.sk-short {
  width: 35%;
}

@keyframes pulse {
  50% {
    opacity: 0.5;
  }
}

@media (prefers-reduced-motion: reduce) {
  .spinner,
  .skeleton-bubble {
    animation: none;
  }
}

.new-pill {
  position: absolute;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  max-width: calc(100% - 24px);
  padding: 6px 14px;
  font-size: 0.9em;
  color: var(--on-brand);
  background-color: var(--brand);
  border: 0;
  border-radius: 16px;
  box-shadow: 0 2px 8px var(--shadow);
  cursor: pointer;
}

.new-pill:hover {
  background-color: var(--brand-hover);
}
</style>
