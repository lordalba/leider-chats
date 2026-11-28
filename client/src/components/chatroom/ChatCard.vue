<template>
  <button
    type="button"
    class="chat-card"
    :class="{ active }"
    :aria-current="active ? 'true' : null"
    @click="$emit('select', chat._id)"
  >
    <UserAvatar :username="avatar.name" :src="avatar.src" :user-id="avatar.id" :size="48" />
    <span class="body">
      <span class="top">
        <span class="title">{{ title }}</span>
        <span v-if="time" class="time" :class="{ unread: !!badge }">{{ time }}</span>
      </span>
      <span class="bottom">
        <span class="preview">{{ preview }}</span>
        <span v-if="badge" class="badge" :aria-label="`${chat.unreadMessages} unread`">{{ badge }}</span>
      </span>
    </span>
  </button>
</template>

<script>
import UserAvatar from "@/components/workspaces/UserAvatar.vue";
import { chatPartner, chatTitle, previewText, unreadLabel } from "@/chat/chatList";
import { listTime } from "@/chat/format";

export default {
  name: "ChatCard",
  components: { UserAvatar },
  props: {
    chat: { type: Object, required: true },
    myId: { type: String, default: "" },
    myName: { type: String, default: "" },
    active: { type: Boolean, default: false },
  },
  computed: {
    title() {
      return chatTitle(this.chat, this.myId);
    },
    avatar() {
      if (this.chat.isGroupChat) {
        return { name: this.title, src: this.chat.imageUrl || "", id: this.chat._id };
      }
      const p = chatPartner(this.chat, this.myId);
      return { name: this.title, src: (p && p.profilePictureUrl) || "", id: (p && p._id) || "" };
    },
    time() {
      const ts = this.chat.lastMessage && this.chat.lastMessage.timestamp;
      const d = ts ? new Date(ts) : null;
      return d && !isNaN(d.getTime()) ? listTime(d, new Date()) : "";
    },
    preview() {
      return previewText(this.chat.lastMessage, {
        isGroup: !!this.chat.isGroupChat,
        myName: this.myName,
      });
    },
    badge() {
      return unreadLabel(this.chat.unreadMessages);
    },
  },
};
</script>

<style scoped>
.chat-card {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 14px;
  border: 0;
  border-bottom: 1px solid var(--line);
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.chat-card:hover {
  background: var(--line);
}
.chat-card.active,
.chat-card.active:hover {
  background: var(--brand-soft);
}
.chat-card:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: -2px;
}
.body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.top,
.bottom {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.title {
  flex: 1;
  min-width: 0;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.time {
  flex: none;
  font-size: 0.75rem;
  color: var(--muted);
}
.time.unread {
  color: var(--brand-text);
}
.preview {
  flex: 1;
  min-width: 0;
  font-size: 0.875rem;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.badge {
  flex: none;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: var(--brand-strong);
  color: var(--on-brand);
  font-size: 0.75rem;
  line-height: 20px;
  text-align: center;
}
</style>
