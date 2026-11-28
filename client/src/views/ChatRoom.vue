<template>
  <div class="chat-room">
    <ChatsList
      :chatrooms="chatrooms"
      :loading="loading"
      :error="error"
      @chatroom-selected="selectChatroom"
    ></ChatsList>
    <div class="chat-main">
      <!-- Chatroom Top Bar -->
      <div
        v-if="selectedChatroom"
        class="chatroom-top-bar"
        @click="toggleSidebar"
      >
        <img
          :src="selectedChatroomImage"
          alt="Chatroom"
          class="chatroom-image"
        />
        <div class="chatroom-info">
          <h3 class="chatroom-name">{{ selectedChatroomName }}</h3>
          <p class="chatroom-participants">
            {{
              `click to watch ${
                isSelectedChatroomGroupChat ? "GroupChat" : "User"
              } details`
            }}
          </p>
        </div>
        <button
          v-if="isSelectedChatroomGroupChat"
          type="button"
          class="chat-workspaces-btn"
          :aria-label="`Workspaces (${workspaceCount})`"
          @click.stop="openWorkspaces"
        >
          <i class="fa-solid fa-table-columns" aria-hidden="true"></i>
          Workspaces
          <span class="chat-workspaces-count">{{ workspaceCount }}</span>
        </button>
      </div>

      <MessageList
        v-if="selectedChatroom"
        :chatroom-id="selectedChatroomId"
        :participants-amount="participantsAmount"
        :is-group-chat="isSelectedChatroomGroupChat"
      />
      <ChatInput
        v-if="selectedChatroom"
        :chatroom-id="selectedChatroomId"
        :admin-permission-state="selectedChatroom?.adminPermissions || false"
        :is-connected-user-admin="isConnectedUserAdminInSelectedChatroom"
      />
    </div>

    <ChatroomSidebar
      v-if="isSidebarOpen"
      :chatroom="selectedChatroomDetails"
      :is-group-chat="isSelectedChatroomGroupChat"
      :focus-workspaces="focusWorkspaces"
      @close="toggleSidebar"
      @chatroom-selected="selectChatroom"
      @chatroom-exited="removeChatFromList"
    />
  </div>
</template>

<script>
import ChatsList from "@/components/chatroom/ChatsList.vue";
import MessageList from "@/components/chatroom/MessageList.vue";
import ChatInput from "@/components/chatroom/ChatInput.vue";
import { fetchChatRooms } from "@/api/ChatRoomService";
import store from "@/store/store";
import { listen } from "@/chat/socketListeners";
import ChatroomSidebar from "@/components/chatroom/ChatroomSidebar.vue";
import { fetchWorkspaces } from "@/api/WorkspaceService";
import { chatPath, resolveOpenChat } from "@/chat/chatRoute";

export default {
  name: "chatRoom",
  components: {
    ChatsList,
    MessageList,
    ChatInput,
    ChatroomSidebar,
  },
  data() {
    return {
      chatrooms: [],
      loading: true,
      error: null,
      isSidebarOpen: false,
      // Top-bar "Workspaces" button: its count, and whether it opened the drawer.
      workspaceCount: 0,
      focusWorkspaces: 0,
    };
  },
  beforeDestroy() {
    if (this.unlisten) this.unlisten();
  },
  async mounted() {
    // Bind before awaiting so a quick unmount can't leave listeners behind.
    this.unlisten = listen(this.socket, {
      "chat:workspaces-changed": this.onWorkspacesChanged,
      "chatroom-created": this.initializeChatrooms,
      "update-admin-permissions": this.handleUpdatingPermissions,
      "update-user-chat-admin": this.handleUpdatingAdminForUserInChat,
      "remove-user-from-chat": this.handleUserChatRemoval,
      userExitedChatroom: this.removeUserFromChat,
      newChatMessage: this.handleNewMessage,
      roomDeleted: this.handleChatroomDeleted,
    });
    await this.initializeChatrooms();
    this.openFromRoute();
  },
  watch: {
    selectedChatroomId(next, prev) {
      this.isSidebarOpen = false;
      this.focusWorkspaces = 0;
      // While loading, openFromRoute does the check and the join.
      if (this.loading) return;
      if (!this.ensureChatAvailable()) return;
      this.loadWorkspaceCount();
      if (next && this.socket) {
        this.socket.emit(
          "joinRoom",
          prev,
          next,
          store.state.connectedUser._id
        );
      }
    },
  },
  methods: {
    // The chat in the URL may be gone (deleted, or I left it): go back to the
    // list. Returns false when it did. Not while loading or after a load error.
    ensureChatAvailable() {
      if (this.loading || this.error) return true;
      const { missing } = resolveOpenChat(
        this.chatrooms,
        this.selectedChatroomId
      );
      if (!missing) return true;
      this.$router.replace(chatPath());
      this.$toast.error("That chat isn't available anymore.");
      return false;
    },
    openFromRoute() {
      if (!this.ensureChatAvailable()) return;
      if (this.selectedChatroomId && this.socket) {
        this.socket.emit(
          "joinRoom",
          null,
          this.selectedChatroomId,
          store.state.connectedUser._id
        );
      }
      this.loadWorkspaceCount();
    },
    handleUpdatingPermissions(data) {
      const chatIndex = this.chatrooms.findIndex(
        (chatroom) => chatroom._id === data.chatRoomId
      );
      this.chatrooms[chatIndex].adminPermissions = data.newAdminPermissions;
    },
    handleUpdatingAdminForUserInChat(data) {
      const chatIndex = this.chatrooms.findIndex(
        (chatroom) => chatroom._id === data.chatRoomId
      );

      if (data.updateToAdmin) {
        this.chatrooms[chatIndex].admins.push(data.userId);
      } else {
        const userIndexInAdmins = this.chatrooms[chatIndex].admins.findIndex(
          (admin) => admin === data.userId
        );
        this.chatrooms[chatIndex].admins.splice(userIndexInAdmins, 1);
      }
    },
    removeUserFromChat(data) {
      const chatIndex = this.chatrooms.findIndex(
        (chatroom) => chatroom._id === data.chatRoomId
      );

      const participantIndex = this.chatrooms[chatIndex].participants.findIndex(
        (participant) => participant._id === data.userId
      );

      this.chatrooms[chatIndex].participants.splice(participantIndex, 1);
    },
    handleUserChatRemoval(data) {
      this.removeUserFromChat(data);

      if (data.userId === this.$store.state.connectedUser._id) {
        this.removeChatFromList(data.chatRoomId);
      }
    },
    leaveChatRoom() {
      if (this.selectedChatroomId && this.socket) {
        this.socket.emit(
          "leaveRoom",
          this.selectedChatroomId,
          store.state.connectedUser._id
        );
      }
    },
    async initializeChatrooms() {
      try {
        const response = await fetchChatRooms();
        this.chatrooms = response.data;
      } catch (err) {
        this.error = "Failed to load chatrooms";
        console.error(err);
      } finally {
        this.loading = false;
      }
    },
    handleNewMessage(data) {
      this.chatrooms.sort((x, y) => {
        if (x._id === data.chatRoomId) return -1;
        if (y._id === data.chatRoomId) return 1;
        return 0;
      });

      if (
        data.senderId !== this.$store.state.connectedUser._id &&
        this.selectedChatroomId != data.chatRoomId
      ) {
        this.chatrooms[0].unreadMessages += 1;
      }
    },
    selectChatroom(chatroomId) {
      this.$router.push(chatPath(chatroomId));
    },
    handleChatroomDeleted(data) {
      const chatroomIndexToRemove = this.removeChatFromList(data.chatRoomId);
      const deletedRoomName = this.chatrooms[chatroomIndexToRemove].name;

      data.deleter == this.$store.state.connectedUser._id
        ? this.$toast.warning(`You deleted Chatroom ${deletedRoomName}`)
        : this.$toast.warning(
            `Chatroom ${deletedRoomName} was deleted by Admin`
          );
    },
    removeChatFromList(chatRoomId) {
      const chatroomIndexToRemove = this.chatrooms.findIndex(
        (chatroom) => chatroom._id === chatRoomId
      );

      this.chatrooms.splice(chatroomIndexToRemove, 1);

      if (this.selectedChatroomId == chatRoomId) {
        this.isSidebarOpen = false;
        this.$router.replace(chatPath());
      }

      return chatroomIndexToRemove;
    },
    toggleSidebar() {
      this.isSidebarOpen = !this.isSidebarOpen;
      this.focusWorkspaces = 0;
      // The drawer can create workspaces: refresh the count when it closes.
      if (!this.isSidebarOpen) this.loadWorkspaceCount();
    },
    openWorkspaces() {
      this.isSidebarOpen = true;
      this.focusWorkspaces++;
    },
    // Someone created/renamed/deleted a workspace in one of my chats.
    onWorkspacesChanged(payload) {
      if (payload && String(payload.chatRoomId) === String(this.selectedChatroomId)) {
        this.loadWorkspaceCount();
      }
    },
    async loadWorkspaceCount() {
      const chatId = this.selectedChatroomId;
      if (!chatId || !this.isSelectedChatroomGroupChat) {
        this.workspaceCount = 0;
        return;
      }
      try {
        const response = await fetchWorkspaces(chatId);
        if (this.selectedChatroomId === chatId) this.workspaceCount = (response.data || []).length;
      } catch (error) {
        console.error("Failed to load workspaces:", error);
      }
    },
    extractFriendFromChatroom() {
      const selectedChatroom = this.selectedChatroom;
      const chatParticipants = selectedChatroom.participants || [];

      return chatParticipants.find(
        (participant) => participant._id !== this.$store.state.connectedUser._id
      );
    },
  },
  computed: {
    selectedChatroomId() {
      return this.$route.params.chatId || null;
    },
    participantsAmount() {
      return this.selectedChatroom ? this.selectedChatroom.participants.length : 0;
    },
    socket() {
      return this.$store.getters["socket/socket"];
    },
    selectedChatroom() {
      return this.chatrooms.find((c) => c._id === this.selectedChatroomId);
    },
    isConnectedUserAdminInSelectedChatroom() {
      return this.selectedChatroom?.admins.includes(
        this.$store.state.connectedUser._id
      );
    },
    isSelectedChatroomGroupChat() {
      const chatroom = this.selectedChatroom;
      return chatroom ? this.selectedChatroom.isGroupChat : false;
    },
    selectedChatroomName() {
      const chatroom = this.selectedChatroom;
      return chatroom.isGroupChat
        ? chatroom.name
        : this.extractFriendFromChatroom().username;
    },
    selectedChatroomImage() {
      const chatroom = this.selectedChatroom;
      return chatroom.isGroupChat
        ? chatroom.imageUrl
        : this.extractFriendFromChatroom().profilePictureUrl;
    },
    selectedChatroomDetails() {
      return (
        this.chatrooms.find((c) => c._id === this.selectedChatroomId) || {}
      );
    },
  },
};
</script>

<style scoped>
.chat-room {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.chat-main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.error {
  color: var(--danger);
}

.chatroom-top-bar {
  display: flex;
  align-items: center;
  padding: 10px;
  background-color: var(--sunken);
  box-shadow: 0 24px 10px var(--shadow);
  border-bottom: 1px solid var(--line);
  cursor: pointer;
}

.chatroom-image {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  margin-right: 20px;
}

.chatroom-info {
  flex-grow: 1;
}

.chatroom-name {
  margin: 0;
  font-size: 18px;
}

.chatroom-participants {
  margin: 0;
  font-size: 12px;
  color: var(--muted);
}

.chat-workspaces-btn {
  margin-left: auto;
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
</style>
