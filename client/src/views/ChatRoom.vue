<template>
  <div class="chat-room" :class="{ 'chat-open': selectedChatroom }">
    <ChatsList
      class="chat-list"
      :chatrooms="chatrooms"
      :loading="loading"
      :error="error"
      :open-chat-id="selectedChatroomId"
      @chatroom-selected="selectChatroom"
      @chat-created="openCreatedChat"
      @retry="retryChatrooms"
    ></ChatsList>
    <div class="chat-main">
      <p v-if="!selectedChatroom" class="chat-empty">Select a chat to start talking.</p>
      <ConversationHeader
        v-if="selectedChatroom"
        :chat="selectedChatroom"
        :my-id="myId"
        :subtitle="typingText || headerSubtitle"
        :workspace-count="workspaceCount"
        @back="goToList"
        @open-details="toggleSidebar"
        @open-workspaces="openWorkspaces"
      />

      <MessageList
        v-if="selectedChatroom"
        :chatroom-id="selectedChatroomId"
        :participant-count="participantCount"
        :is-group-chat="isSelectedChatroomGroupChat"
        :can-post="canPostInSelectedChatroom"
        @edit-message="editingMessage = $event"
        @message-deleted="onMessageDeleted"
      />
      <ChatInput
        v-if="selectedChatroom"
        :chatroom-id="selectedChatroomId"
        :chat-title="chatTitleText"
        @typing-names="typingNames = $event"
        :admin-permission-state="selectedChatroom?.adminPermissions || false"
        :is-connected-user-admin="isConnectedUserAdminInSelectedChatroom"
        :editing="editingMessage"
        @edit-done="editingMessage = null"
        @edit-cancel="editingMessage = null"
      />
    </div>

    <ChatroomSidebar
      v-if="selectedChatroom"
      :chatroom="selectedChatroomDetails"
      :is-group-chat="isSelectedChatroomGroupChat"
      :focus-workspaces="focusWorkspaces"
      :visible="isSidebarOpen"
      @update:visible="onSidebarVisible"
      @chatroom-selected="selectChatroom"
      @chatroom-exited="removeChatFromList"
      @message-participant="messageParticipant"
    />
  </div>
</template>

<script>
import ChatsList from "@/components/chatroom/ChatsList.vue";
import MessageList from "@/components/chatroom/MessageList.vue";
import ChatInput from "@/components/chatroom/ChatInput.vue";
import { createChatroom, fetchChatRooms } from "@/api/ChatRoomService";
import store from "@/store/store";
import { listen } from "@/chat/socketListeners";
import ConversationHeader from "@/components/chatroom/ConversationHeader.vue";
import ChatroomSidebar from "@/components/chatroom/ChatroomSidebar.vue";
import { fetchWorkspaces } from "@/api/WorkspaceService";
import { chatPath, resolveOpenChat, roomTransition } from "@/chat/chatRoute";
import { typingLabel } from "@/chat/composer";
import { applyIncoming, applyPreviewUpdate, chatPartner, chatTitle, sortByActivity } from "@/chat/chatList";
import { listTime } from "@/chat/format";
import { chatParticipants, createErrorMessage } from "@/chat/newChat";

export default {
  name: "chatRoom",
  components: {
    ChatsList,
    MessageList,
    ChatInput,
    ChatroomSidebar,
    ConversationHeader,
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
      typingNames: [],
      // "Message" on a participant is in flight: ignore repeat clicks.
      openingDirectChat: false,
      // The message the composer is editing (MessageList -> ChatInput).
      editingMessage: null,
      // The chat whose socket room I joined (read receipts count me as present).
      joinedChatId: null,
    };
  },
  beforeDestroy() {
    if (this.unlisten) this.unlisten();
    this.syncJoinedRoom(null);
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
      chatPreviewUpdated: this.handlePreviewUpdated,
      roomDeleted: this.handleChatroomDeleted,
    });
    await this.initializeChatrooms();
    this.openFromRoute();
  },
  watch: {
    // Admin-only mode switched on (or admin removed) mid-edit: leave edit mode.
    canPostInSelectedChatroom(canPost) {
      if (!canPost) this.editingMessage = null;
    },
    selectedChatroomId(next) {
      this.editingMessage = null;
      this.isSidebarOpen = false;
      this.focusWorkspaces = 0;
      // While loading, openFromRoute does the check and the join.
      if (this.loading) return;
      if (!this.ensureChatAvailable()) {
        this.syncJoinedRoom(null);
        return;
      }
      this.loadWorkspaceCount();
      this.markChatRead(next);
      this.syncJoinedRoom(next);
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
      this.markChatRead(this.selectedChatroomId);
      this.syncJoinedRoom(this.selectedChatroomId);
      this.loadWorkspaceCount();
    },
    // Leave the room I'm in (if it isn't `nextId`) and join `nextId` (or none).
    // Without a socket nothing is emitted and nothing counts as joined.
    syncJoinedRoom(nextId) {
      const { leave, join } = roomTransition(this.joinedChatId, nextId);
      const me = store.state.connectedUser && store.state.connectedUser._id;
      if (leave) {
        if (this.socket && me) this.socket.emit("leaveRoom", leave, me);
        this.joinedChatId = null;
      }
      if (join && this.socket && me) {
        this.socket.emit("joinRoom", null, join, me);
        this.joinedChatId = join;
      }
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
      if (chatIndex === -1) return;

      const participantIndex = this.chatrooms[chatIndex].participants.findIndex(
        (participant) => participant._id === data.userId
      );

      if (participantIndex !== -1) {
        this.chatrooms[chatIndex].participants.splice(participantIndex, 1);
      }
    },
    handleUserChatRemoval(data) {
      this.removeUserFromChat(data);

      if (data.userId === this.$store.state.connectedUser._id) {
        this.removeChatFromList(data.chatRoomId);
      }
    },
    async initializeChatrooms() {
      try {
        const response = await fetchChatRooms();
        this.chatrooms = sortByActivity(response.data || []);
      } catch (err) {
        this.error = "Failed to load chatrooms";
        console.error(err);
      } finally {
        this.loading = false;
      }
    },
    handleNewMessage(data) {
      this.chatrooms = applyIncoming(this.chatrooms, data, {
        myId: this.myId,
        openChatId: this.selectedChatroomId,
      });
    },
    // The newest message was edited or deleted: new preview, same order and unread.
    handlePreviewUpdated(data) {
      this.chatrooms = applyPreviewUpdate(this.chatrooms, data);
    },
    // Opening a chat marks it read (the server does the same on joinRoom).
    markChatRead(chatId) {
      const chat = this.chatrooms.find((c) => c._id === chatId);
      if (chat && chat.unreadMessages) chat.unreadMessages = 0;
    },
    async retryChatrooms() {
      this.error = null;
      this.loading = true;
      await this.initializeChatrooms();
      this.openFromRoute();
    },
    onMessageDeleted(messageId) {
      if (this.editingMessage && this.editingMessage._id === messageId) {
        this.editingMessage = null;
      }
    },
    selectChatroom(chatroomId) {
      this.$router.push(chatPath(chatroomId));
    },
    // After the create endpoint answered (a new chat, or my existing direct
    // chat). The route guard bounces ids missing from `chatrooms`, so a new
    // chat is loaded into the list before navigating. Only a chat I didn't
    // already have is announced to the other participants.
    async openCreatedChat(chatId) {
      if (!chatId) return;
      if (!this.chatrooms.some((c) => c._id === chatId)) {
        if (this.socket) this.socket.emit("createdChatroom", chatId);
        await this.initializeChatrooms();
      }
      if (this.selectedChatroomId !== chatId) this.$router.push(chatPath(chatId));
    },
    // "Message" on a participant in the drawer: open (or create) our direct chat.
    async messageParticipant(userId) {
      if (this.openingDirectChat) return;
      this.openingDirectChat = true;
      const form = new FormData();
      form.append("participants", JSON.stringify(chatParticipants([userId], this.myId)));
      try {
        const response = await createChatroom(form);
        await this.openCreatedChat(response.data._id);
      } catch (error) {
        console.error("Failed to open the direct chat:", error);
        this.$toast.error(createErrorMessage(error));
      } finally {
        this.openingDirectChat = false;
      }
    },
    handleChatroomDeleted(data) {
      // Read the name before the chat leaves the list.
      const chat = this.chatrooms.find((c) => c._id === data.chatRoomId);
      const name = chat ? chatTitle(chat, this.myId) : "A chat";
      this.removeChatFromList(data.chatRoomId);

      String(data.deleter) === String(this.myId)
        ? this.$toast.warning(`You deleted ${name}.`)
        : this.$toast.warning(`${name} was deleted by an admin.`);
    },
    removeChatFromList(chatRoomId) {
      const chatroomIndexToRemove = this.chatrooms.findIndex(
        (chatroom) => chatroom._id === chatRoomId
      );

      if (chatroomIndexToRemove !== -1) {
        this.chatrooms.splice(chatroomIndexToRemove, 1);
      }

      if (this.selectedChatroomId == chatRoomId) {
        this.isSidebarOpen = false;
        this.$router.replace(chatPath());
      }

      return chatroomIndexToRemove;
    },
    goToList() {
      this.$router.push(chatPath());
    },
    toggleSidebar() {
      this.onSidebarVisible(!this.isSidebarOpen);
    },
    onSidebarVisible(open) {
      this.isSidebarOpen = open;
      this.focusWorkspaces = 0;
      // The drawer can create workspaces: refresh the count when it closes.
      if (!open) this.loadWorkspaceCount();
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
  },
  computed: {
    selectedChatroomId() {
      return this.$route.params.chatId || null;
    },
    participantCount() {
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
    // Same rule as ChatInput's canUserSendMessage and the server's canSendMessage.
    canPostInSelectedChatroom() {
      return !this.selectedChatroom?.adminPermissions || !!this.isConnectedUserAdminInSelectedChatroom;
    },
    isSelectedChatroomGroupChat() {
      const chatroom = this.selectedChatroom;
      return chatroom ? this.selectedChatroom.isGroupChat : false;
    },
    myId() {
      return this.$store.state.connectedUser._id;
    },
    typingText() {
      return typingLabel(this.typingNames);
    },
    chatTitleText() {
      return chatTitle(this.selectedChatroom, this.myId);
    },
    headerSubtitle() {
      const chat = this.selectedChatroom;
      if (!chat) return "";
      if (chat.isGroupChat) return `${chat.participants.length} members`;
      const partner = chatPartner(chat, this.myId);
      const seen = partner && partner.lastConnected ? new Date(partner.lastConnected) : null;
      if (!seen || isNaN(seen.getTime())) return "";
      return "Last seen " + listTime(seen, new Date());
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
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.chat-room .chat-list {
  width: 100%;
  min-height: 0;
}
.chat-main {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.chat-empty {
  margin: auto;
  color: var(--muted);
}

.error {
  color: var(--danger);
}

@media (max-width: 767.98px) {
  .chat-room {
    grid-template-columns: minmax(0, 1fr);
  }
  /* One pane at a time: the list, or the open conversation. */
  .chat-room.chat-open .chat-list,
  .chat-room:not(.chat-open) .chat-main {
    display: none;
  }
}
</style>
