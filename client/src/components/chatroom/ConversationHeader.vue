<template>
  <div class="conversation-header">
    <button
      type="button"
      class="header-btn back-btn"
      aria-label="Back to chats"
      @click="$emit('back')"
    >
      <i class="fa-solid fa-arrow-left" aria-hidden="true"></i>
    </button>
    <UserAvatar :username="title" :src="image" :size="40" />
    <div class="header-text">
      <h3 class="header-title" :title="title">{{ title }}</h3>
      <p v-if="subtitle" class="header-subtitle">{{ subtitle }}</p>
    </div>
    <button
      v-if="chat.isGroupChat"
      type="button"
      class="chat-workspaces-btn"
      :aria-label="`Workspaces (${workspaceCount})`"
      @click="$emit('open-workspaces')"
    >
      <i class="fa-solid fa-table-columns" aria-hidden="true"></i>
      <span class="workspaces-label">Workspaces</span>
      <span class="chat-workspaces-count">{{ workspaceCount }}</span>
    </button>
    <button
      type="button"
      class="header-btn"
      aria-label="Chat details"
      aria-controls="chat-details"
      @click="$emit('open-details')"
    >
      <i class="fa-solid fa-circle-info" aria-hidden="true"></i>
    </button>
  </div>
</template>

<script>
import UserAvatar from "@/components/workspaces/UserAvatar.vue";
import { chatPartner, chatTitle } from "@/chat/chatList";

export default {
  name: "ConversationHeader",
  components: { UserAvatar },
  props: {
    chat: { type: Object, required: true },
    myId: { type: String, default: "" },
    subtitle: { type: String, default: "" },
    workspaceCount: { type: Number, default: 0 },
  },
  computed: {
    title() {
      return chatTitle(this.chat, this.myId);
    },
    image() {
      if (this.chat.isGroupChat) return this.chat.imageUrl;
      const partner = chatPartner(this.chat, this.myId);
      return partner ? partner.profilePictureUrl : "";
    },
  },
};
</script>

<style scoped>
.conversation-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background-color: var(--sunken);
  border-bottom: 1px solid var(--line);
  min-width: 0;
}
.header-text {
  flex: 1;
  min-width: 0;
}
.header-title {
  margin: 0;
  font-size: 18px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.header-subtitle {
  margin: 0;
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.header-btn {
  flex: none;
  width: 40px;
  height: 40px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--ink);
  font-size: 18px;
  cursor: pointer;
}
.header-btn:hover {
  background: var(--brand-soft);
  color: var(--brand-text);
}
.back-btn {
  display: none;
}
.chat-workspaces-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  color: var(--ink);
  font-size: 14px;
  cursor: pointer;
}
.chat-workspaces-btn:hover {
  border-color: var(--brand-hover);
  color: var(--brand-text);
}
.chat-workspaces-count {
  min-width: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: var(--brand-soft);
  color: var(--brand-text);
  font-size: 12px;
  line-height: 18px;
  text-align: center;
}
@media (max-width: 767.98px) {
  .back-btn {
    display: inline-block;
  }
  .workspaces-label {
    display: none;
  }
  .chat-workspaces-btn {
    padding: 6px 8px;
  }
}
</style>
