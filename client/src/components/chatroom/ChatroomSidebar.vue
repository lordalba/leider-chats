<template>
  <div class="chatroom-details">
    <b-sidebar
      id="chat-details"
      title="Chat details"
      right
      backdrop
      shadow
      lazy
      :width="drawerWidth"
      sidebar-class="chat-details-drawer"
      :visible="visible"
      @shown="onShown"
      @change="onChange"
    >
    <div class="sidebar-content">
      <div style="text-align: center" class="details">
        <UserAvatar
          class="details-avatar"
          :username="friend ? friend.username : chatroom.name"
          :src="friend ? friend.profilePictureUrl : chatroom.imageUrl"
          :size="100"
        />
        <h4>{{ friend ? friend.username : chatroom.name }}</h4>
        <p v-if="chatroom.isGroupChat">
          Group chat - {{ chatroom.participants.length }} participants
        </p>
        <p v-else-if="friend">
          {{ friend.age }} • {{ friend.profession }} • {{ friend.location }}
        </p>
      </div>
      <ChatWorkspaces ref="workspaces" :chatroom-id="chatroom._id" />
      <h5 style="margin-bottom: 5%">
        {{ isGroupChat ? "Participants:" : "Related Groups" }}
      </h5>
      <ul>
        <div v-if="isGroupChat">
          <li
            v-for="participant in chatroom.participants"
            :key="participant._id"
            class="user-details"
          >
            <div
              @click="toggleAccordion(participant._id)"
              class="participant-header"
            >
              <UserAvatar
                class="participant-image"
                :username="participant.username"
                :src="participant.profilePictureUrl"
                :user-id="participant._id"
                :size="48"
              />
              {{ participant.username }}
              <i
                :class="[
                  'accordion-icon',
                  expandedParticipantId === participant._id
                    ? 'fa-solid fa-chevron-up'
                    : 'fa-solid fa-chevron-down',
                ]"
              ></i>
            </div>
            <div
              v-if="participant._id !== $store.state.connectedUser._id"
              v-show="expandedParticipantId === participant._id"
              class="accordion-content"
            >
              <p
                class="accordion-option"
                style="border-bottom: 1px solid var(--line)"
                @click="messageParticipant(participant)"
              >
                Send Message
              </p>
              <p
                v-if="isUserAdmin($store.state.connectedUser)"
                class="accordion-option"
                style="border-bottom: 1px solid var(--line)"
                @click="changeUserAdminStatus(participant)"
              >
                {{`${isUserAdmin(participant) ? 'Remove' : 'Add'} Admin permissions`}} 
              </p>
              <p
                v-if="isUserAdmin($store.state.connectedUser)"
                class="accordion-option"
                @click="removeParticipant(participant)"
              >
                Remove Participant
              </p>
            </div>
            <div v-if="isUserAdmin(participant)" class="admin-mark">
              Group Admin
            </div>
          </li>
          <div style="border-bottom: 1px solid var(--line-strong)"></div>
          <div
            v-if="isUserAdmin($store.state.connectedUser)"
            class="permissions-details delete-chat-option"
            id="delete-chat"
          >
            <i class="fa-solid fa-shield-halved" id="permissions-icon"></i>
            Admin-Only Mode
            <ToggleSwitch
              :value="chatroom.adminPermissions"
              @update:value="updateAdminPermissions"
            />
          </div>
          <div
            class="user-details delete-chat-option"
            id="delete-chat"
            @click="openExitModal"
          >
            <div style="margin-right: auto;">
              <i
                class="fa-solid fa-arrow-right-from-bracket"
                id="delete-chat-icon"
              ></i>
              Exit Group
            </div>
          </div>
          <div
            v-if="isUserAdmin($store.state.connectedUser)"
            class="user-details delete-chat-option"
            id="delete-chat"
            @click="openDeleteModal"
          >
            <div style="margin-right: auto;">
              <i class="fa-solid fa-trash" id="delete-chat-icon"></i>
              Delete GroupChat
            </div>
          </div>
        </div>
        <div v-else>
          <h5 v-if="relatedGroups.length == 0" style="opacity: .6; text-align: center;">
        Pretty empty here..<br>
        (sure you're friends?)
      </h5>
          <li
            v-for="group in relatedGroups"
            :key="group._id"
            class="user-details"
            id="delete-chat"
            @click="handleChosenChatroom(group._id)"
            @mouseover="hoveredGroupId = group._id"
            @mouseleave="hoveredGroupId = null"
          >
            <div v-if="hoveredGroupId === group._id">
              Click to enter chatroom
            </div>
            <div v-else>
              <UserAvatar
                class="participant-image"
                :username="group.name"
                :src="group.imageUrl"
                :size="48"
              />
              {{ group.name }}
            </div>
          </li>
        </div>
      </ul>
    </div>
    </b-sidebar>
    <!-- Outside the drawer so they are not clipped by it. -->
    <ConfirmationModal
            v-if="showExitModal"
            title="Confirm Exiting GroupChat"
            description="Are you sure you want to exit this group chat?"
            confirmText="Yes"
            cancelText="No"
            :onConfirm="confirmExit"
            :onCancel="closeExitModal"
          />
    <ConfirmationModal
            v-if="showDeleteModal"
            title="Confirm Deletion"
            description="Are you sure you want to delete this group chat?"
            confirmText="Yes"
            cancelText="No"
            :onConfirm="confirmDelete"
            :onCancel="closeDeleteModal"
          />
  </div>
</template>

<script>
import { fetchRelatedChatrooms } from "@/api/ChatRoomService"; // Replace with your API service
import ToggleSwitch from "../ToggleSwitch.vue";
import ConfirmationModal from "../ConfirmationModal.vue";
import ChatWorkspaces from "./ChatWorkspaces.vue";
import UserAvatar from "@/components/workspaces/UserAvatar.vue";
import { chatPartner } from "@/chat/chatList";

export default {
  components: {
    ToggleSwitch,
    ConfirmationModal,
    ChatWorkspaces,
    UserAvatar,
  },
  props: {
    chatroom: {
      type: Object,
      required: true,
    },
    isGroupChat: {
      type: Boolean,
      required: false,
    },
    // Bumped by the top bar's "Workspaces" button: each bump scrolls to that
    // section (0 = opened some other way).
    focusWorkspaces: {
      type: Number,
      default: 0,
    },
    visible: {
      type: Boolean,
      default: false,
    },
  },
  data() {
    return {
      relatedGroups: [],
      showDeleteModal: false,
      showExitModal: false,
      hoveredGroupId: null,
      isPhone: false,
      hoverOnPermissions: false,
      expandedParticipantId: null,
    };
  },
  mounted() {
    if (this.visible) this.loadRelatedGroups();
  },
  methods: {
    async loadRelatedGroups() {
      if (this.isGroupChat || !this.friend) return;
      const friendId = this.friend._id;
      try {
        const response = await fetchRelatedChatrooms(friendId);
        if (this.friend && this.friend._id === friendId) {
          this.relatedGroups = response.data;
        }
      } catch (error) {
        console.error("Failed to load related groups:", error);
      }
    },
    onShown() {
      if (this.focusWorkspaces) this.scrollToWorkspaces();
    },
    onChange(open) {
      if (open !== this.visible) this.$emit("update:visible", open);
    },
    // The drawer sits under the app header, whose height varies by viewport.
    measure() {
      this.isPhone = window.matchMedia("(max-width: 767.98px)").matches;
      const header = document.querySelector(".header");
      const bottom = header ? Math.ceil(header.getBoundingClientRect().bottom) : 0;
      document.documentElement.style.setProperty("--chat-drawer-top", `${bottom}px`);
    },
    scrollToWorkspaces() {
      this.$nextTick(() => {
        const section = this.$refs.workspaces;
        if (section && section.$el) section.$el.scrollIntoView({ block: "start", behavior: "smooth" });
      });
    },
    toggleAccordion(participantId) {
      this.expandedParticipantId =
        this.expandedParticipantId === participantId ? null : participantId;
    },
    getPermissionsText() {
      return this.chatroom.adminPermissions ? "On" : "Off";
    },
    extractFriendFromChatroom() {
      const chatParticipants = this.chatroom.participants || [];
      return chatParticipants.find(
        (participant) => participant._id !== this.$store.state.connectedUser._id
      );
    },
    async updateAdminPermissions(newState) {
      this.socket.emit("updateAdminPermissions", this.chatroom._id, newState);
    },
    changeUserAdminStatus(participant) {
      this.socket.emit("updateUserAdminStatus", this.chatroom._id, participant._id, !this.isUserAdmin(participant));
    },
    removeParticipant(participant) {
      this.socket.emit("removeParticipantFromChat", this.chatroom._id, participant._id, participant.username, this.$store.state.connectedUser.username);
    },
    isUserAdmin(user) {
      return this.chatroom.admins.includes(user._id);
    },
    openDeleteModal() {
      this.showDeleteModal = true;
    },
    openExitModal() {
      this.showExitModal = true;
    },
    closeDeleteModal() {
      this.showDeleteModal = false;
    },
    closeExitModal() {
      this.showExitModal = false;
    },
    async confirmDelete() {
      try {
        if (this.socket) {
          this.socket.emit(
            "deleteRoom",
            this.chatroom._id,
            this.$store.state.connectedUser._id
          );
        }
        this.closeDeleteModal();
      } catch (error) {
        console.error("Failed to delete chatroom:", error);
        alert("Failed to delete the chatroom. Please try again."); // Optional error alert
      }
    },
    async confirmExit() {
      try {
        if (this.socket) {
          this.socket.emit(
            "exitRoom",
            this.chatroom._id,
            this.$store.state.connectedUser._id,
            this.$store.state.connectedUser.username
          );

          this.$emit("chatroom-exited", this.chatroom._id);
        }

        this.closeExitModal();
      } catch (error) {
        console.error("Failed to exit chatroom:", error);
        alert("Failed to exit the chatroom. Please try again."); // Optional error alert
      }
    },
    handleChosenChatroom(chatRoomId) {
      this.$emit("chatroom-selected", chatRoomId);
    },
  },
  computed: {
    friend() {
      return chatPartner(this.chatroom, this.$store.state.connectedUser._id);
    },
    drawerWidth() {
      return this.isPhone ? "100%" : "380px";
    },
    socket() {
      return this.$store.getters["socket/socket"];
    },
  },
  watch: {
    visible(open) {
      if (open) {
        this.measure();
        this.loadRelatedGroups();
      }
    },
    focusWorkspaces(focus) {
      // A number: a second click while open changes it and scrolls again.
      if (focus) this.scrollToWorkspaces();
    },
    chatroom: {
      immediate: true,
      handler() {},
      deep: true,
    },
  },
};
</script>

<style scoped>
.details {
  margin-bottom: 10%;
  border-bottom: 1px solid var(--line-strong);
}

.details-avatar {
  display: inline-flex;
  margin-bottom: 10px;
}

.permissions-details {
  padding: 3%;
  cursor: pointer;
  border-bottom: 1px solid var(--line);
}

.user-details:hover {
  background-color: var(--line);
}

.participant-image {
  flex: none;
  margin-right: 10px;
}

.sidebar-content ul {
  list-style: none;
  padding: 0;
  margin: 0;
}

.sidebar-content li {
  display: flex;
  align-items: center;
  margin-bottom: 15px; /* Space between participants */
}

.sidebar-content h4 {
  margin: 10px 0;
  font-size: 18px;
  font-weight: bold;
  text-align: center;
}

.sidebar-content p {
  font-size: 14px;
  color: var(--muted);
  text-align: center;
  margin: 5px 0;
}

#delete-chat {
  bottom: 0px;
  font-size: 120%;
}

#delete-chat-icon {
  margin-right: 10px;
  color: var(--danger);
}

#permissions-icon {
  margin-right: 7px;
  color: var(--plum);
}

#delete-chat {
  border-bottom: 1px solid var(--line);
}



.user-details {
  padding: 10px;
  cursor: pointer;
  display: flex;
  flex-direction: column; /* Arrange items in a row */
  align-items: center; /* Vertically align items */
  justify-content: flex-start; /* Align items to the left */
  transition: background-color 0.3s;
  gap: 10px; /* Add spacing between child elements */
}

.participant-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%; /* Ensure it spans the width for the accordion icon alignment */
}

.accordion-icon {
  margin-left: auto;
  font-size: 16px;
}

.accordion-content {
  padding: 10px 15px;
  background-color: var(--surface);
  border-radius: 5px;
  margin-top: 5px;
  width: 100%;
  transition: max-height 0.3s ease, opacity 0.3s ease;
}

.accordion-option {
  cursor: pointer;
  margin: 5px 0;
  color: var(--plum);
  font-weight: 500;
  transition: color 0.2s ease;
}

.accordion-option:hover {
  color: var(--plum-strong);
}

.admin-mark {
  margin-right: auto;
  color: var(--plum);
  background-color: var(--plum-soft);
  font-size: smaller;
  font-weight: 500;
  border-radius: 5%;
  padding: 3px 6px;
}

.sidebar-content {
  padding: 0 16px 20px;
}
</style>

<style>
/* Unscoped: b-sidebar renders its own root. Sits under the app header. */
.chat-details-drawer.b-sidebar {
  top: var(--chat-drawer-top, 0px);
  height: calc(100vh - var(--chat-drawer-top, 0px));
  max-width: 100vw;
  background: var(--surface);
  color: var(--ink);
}
.chat-details-drawer .b-sidebar-header {
  font-size: 1rem;
}
</style>
