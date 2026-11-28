<template>
  <div ref="messageContainer" class="message-list">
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
        @copy="copyText"
      />
    </template>
    <p v-if="!messages.length && chatroomId != null" class="quiet">
      Pretty quiet here.. Write a message to your friend to lighten up the
      conversation.
    </p>
    <div v-else-if="chatroomId == null" class="quiet">
      <div class="welcome">Welcome to the<br />Leider chats Chatrooms!</div>
      <br />
      <br />
      <p>Choose a friend to talk to from the list on your left :)</p>
    </div>
  </div>
</template>

<script>
import { fetchChatMessages } from "@/api/ChatRoomService";
import MessageItem from "./MessageItem.vue";
import { workspaceMessageParts } from "@/workspaces/chatLinks";
import { workspacePath } from "@/workspaces/workspaceRoute";
import { listen } from "@/chat/socketListeners";
import { buildRows, markSeen } from "@/chat/messageRows";

export default {
  components: {
    MessageItem,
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
  },
  data() {
    return {
      messages: [],
      hasMore: false,
    };
  },
  computed: {
    rows() {
      return buildRows(this.messages, {
        myId: this.$store.state.connectedUser && this.$store.state.connectedUser._id,
        now: new Date(),
        groupGapMs: 300000,
      });
    },
    socket() {
      return this.$store.getters["socket/socket"];
    },
  },
  mounted() {
    this.unlisten = listen(this.socket, {
      newMessage: this.onNewMessage,
      messagesMarkedAsRead: this.onMessagesMarkedAsRead,
    });
  },
  beforeDestroy() {
    if (this.unlisten) this.unlisten();
  },
  watch: {
    chatroomId: {
      immediate: true,
      async handler(newChatroomId) {
        if (newChatroomId == null) {
          this.messages = [];
        }

        await this.loadMessages(newChatroomId);
      },
    },
  },
  methods: {
    onNewMessage(message) {
      if (message.chatRoomId === this.chatroomId) {
        this.messages = [...this.messages, message];
        this.$nextTick(() => {
          this.scrollToBottom();
        });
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
      try {
        if (chatroomId) {
          const response = await fetchChatMessages(chatroomId);
          this.messages = response.data.messages;
          this.hasMore = response.data.hasMore;
          this.$nextTick(() => {
            this.scrollToBottom();
          });
        }
      } catch (error) {
        console.error("Failed to load messages:", error);
      }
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
.message-list {
  flex: 1;
  min-width: 0;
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

.welcome {
  text-align: center;
  opacity: 0.85;
  font-weight: bold;
  font-size: 300%;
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
</style>
