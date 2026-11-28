<template>
  <div class="sidebar">
    <div class="list-header">
      <div class="header-row">
        <h2 class="list-title">Chats</h2>
        <button type="button" class="new-chat" @click="showModal = true">
          <i class="fa-solid fa-plus" aria-hidden="true"></i>
          <span>New chat</span>
        </button>
      </div>
      <input
        v-model="query"
        type="search"
        class="search"
        aria-label="Search chats"
        placeholder="Search"
        autocomplete="off"
      />
    </div>

    <div class="contacts">
      <div v-if="loading" class="skeletons" aria-busy="true" aria-label="Loading chats">
        <div v-for="n in 6" :key="n" class="skeleton-row">
          <span class="sk-avatar"></span>
          <span class="sk-lines"><span class="sk-line"></span><span class="sk-line short"></span></span>
        </div>
      </div>
      <div v-else-if="error" class="state" role="alert">
        <p>Couldn't load your chats.</p>
        <button type="button" class="action" @click="$emit('retry')">Retry</button>
      </div>
      <div v-else-if="!chatrooms.length" class="state">
        <p>No chats yet</p>
        <button type="button" class="action" @click="showModal = true">Start a chat</button>
      </div>
      <div v-else-if="!visibleChats.length" class="state">
        <p>No chats match "{{ query.trim() }}"</p>
      </div>
      <template v-else>
        <ChatCard
          v-for="chat in visibleChats"
          :key="chat._id"
          :chat="chat"
          :my-id="myId"
          :my-name="myName"
          :active="chat._id === openChatId"
          @select="$emit('chatroom-selected', $event)"
        />
      </template>
    </div>

    <CreateChatModal
      :visible.sync="showModal"
      :friends="friends"
      @created="$emit('chat-created', $event)"
    />
  </div>
</template>

<script>
import ChatCard from "./ChatCard.vue";
import CreateChatModal from "./createChat/CreateChatModal.vue";
import { fetchFriends } from "@/api/UserService";
import { filterChats } from "@/chat/chatList";

export default {
  components: { ChatCard, CreateChatModal },
  props: {
    chatrooms: { type: Array, required: true },
    loading: { type: Boolean, default: false },
    error: { type: String, default: null },
    openChatId: { type: String, default: null },
  },
  data() {
    return { showModal: false, friends: [], query: "" };
  },
  computed: {
    myId() {
      const u = this.$store.state.connectedUser;
      return (u && u._id) || "";
    },
    myName() {
      const u = this.$store.state.connectedUser;
      return (u && u.username) || "";
    },
    visibleChats() {
      return filterChats(this.chatrooms, this.query, this.myId);
    },
  },
  async created() {
    try {
      const response = await fetchFriends();
      this.friends = response.data;
    } catch (error) {
      console.error("Error fetching friends:", error);
    }
  },
};
</script>

<style scoped>
.sidebar {
  height: 100%;
  min-width: 0;
  background-color: var(--sunken);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.list-header {
  padding: 12px 14px;
  border-bottom: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.list-title {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
}
.new-chat,
.action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid var(--brand);
  border-radius: 18px;
  background: var(--raised);
  color: var(--brand-text);
  font-weight: 600;
  cursor: pointer;
}
.new-chat:hover,
.action:hover {
  background: var(--brand-soft);
}
.new-chat:focus-visible,
.action:focus-visible,
.search:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}
.search {
  width: 100%;
  min-height: 40px;
  padding: 0 12px;
  border: 1px solid var(--line-strong);
  border-radius: 20px;
  background: var(--raised);
  color: var(--ink);
}
.contacts {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.state {
  padding: 32px 16px;
  text-align: center;
  color: var(--muted);
  overflow-wrap: anywhere;
}
.skeleton-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
}
.sk-avatar {
  flex: none;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: var(--line);
}
.sk-lines {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sk-line {
  height: 12px;
  border-radius: 6px;
  background: var(--line);
}
.sk-line.short {
  width: 60%;
}
</style>
