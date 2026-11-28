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
      <div class="details">
        <UserAvatar
          class="details-avatar"
          :username="title"
          :src="friend ? friend.profilePictureUrl : chatroom.imageUrl"
          :user-id="friend ? friend._id : ''"
          :size="100"
        />
        <h4>{{ title }}</h4>
        <p v-if="isGroupChat">
          Group chat · {{ participants.length }} participants
        </p>
        <p v-else-if="friendDetails">{{ friendDetails }}</p>
      </div>
      <ChatWorkspaces ref="workspaces" :chatroom-id="chatroom._id" />

      <template v-if="isGroupChat">
        <h5 class="section-title">Participants</h5>
        <ul class="row-list">
          <li
            v-for="participant in participants"
            :key="participant._id"
            class="participant-row"
            :data-participant-id="participant._id"
          >
            <UserAvatar
              :username="participant.username"
              :src="participant.profilePictureUrl"
              :user-id="participant._id"
              :size="40"
            />
            <span class="row-name">{{ participant.username }}</span>
            <span v-if="isMe(participant)" class="chip">You</span>
            <span v-if="isUserAdmin(participant)" class="chip chip-admin">Admin</span>
            <b-dropdown
              v-if="!isMe(participant)"
              right
              no-caret
              variant="link"
              size="sm"
              class="participant-menu"
              toggle-class="participant-menu-toggle"
              :toggle-attrs="{ 'aria-label': `Actions for ${participant.username}` }"
            >
              <template #button-content>
                <i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i>
              </template>
              <b-dropdown-item-button @click="$emit('message-participant', participant._id)">
                <i class="fa-solid fa-message fa-fw" aria-hidden="true"></i> Message
              </b-dropdown-item-button>
              <template v-if="amAdmin">
                <b-dropdown-item-button @click="changeUserAdminStatus(participant)">
                  <i class="fa-solid fa-user-shield fa-fw" aria-hidden="true"></i>
                  {{ isUserAdmin(participant) ? "Remove as admin" : "Make admin" }}
                </b-dropdown-item-button>
                <b-dropdown-item-button variant="danger" @click="removeParticipant(participant)">
                  <i class="fa-solid fa-user-minus fa-fw" aria-hidden="true"></i> Remove from group
                </b-dropdown-item-button>
              </template>
            </b-dropdown>
          </li>
        </ul>

        <div v-if="amAdmin" class="admin-only form-check form-switch">
          <input
            id="admin-only-toggle"
            class="form-check-input"
            type="checkbox"
            role="switch"
            :checked="!!chatroom.adminPermissions"
            aria-describedby="admin-only-help"
            @change="updateAdminPermissions($event.target.checked)"
          />
          <label class="form-check-label" for="admin-only-toggle">
            Only admins can send messages
          </label>
          <small id="admin-only-help" class="helper">Members can still read the chat.</small>
        </div>

        <div class="danger-actions">
          <b-button variant="outline-danger" block @click="confirmExit">
            <i class="fa-solid fa-arrow-right-from-bracket" aria-hidden="true"></i> Leave group
          </b-button>
          <b-button v-if="amAdmin" variant="danger" block @click="confirmDelete">
            <i class="fa-solid fa-trash" aria-hidden="true"></i> Delete group
          </b-button>
        </div>
      </template>

      <template v-else>
        <h5 class="section-title">Related groups</h5>
        <p v-if="!relatedGroups.length" class="empty">No groups in common yet</p>
        <ul v-else class="row-list">
          <li v-for="group in relatedGroups" :key="group._id">
            <button type="button" class="group-row" @click="handleChosenChatroom(group._id)">
              <UserAvatar :username="group.name" :src="group.imageUrl" :size="40" />
              <span class="row-name">{{ group.name }}</span>
            </button>
          </li>
        </ul>
      </template>
    </div>
    </b-sidebar>
  </div>
</template>

<script>
import { fetchRelatedChatrooms } from "@/api/ChatRoomService";
import ChatWorkspaces from "./ChatWorkspaces.vue";
import UserAvatar from "@/components/workspaces/UserAvatar.vue";
import { chatPartner, chatTitle } from "@/chat/chatList";
import { personDetails } from "@/chat/newChat";
import { confirmDanger } from "@/workspaces/confirm";

// Emits: update:visible, chatroom-selected(chatId), chatroom-exited(chatId),
// message-participant(userId) (the parent creates/opens the direct chat).
export default {
  components: {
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
      isPhone: false,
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
    isMe(user) {
      return user._id === this.myId;
    },
    isUserAdmin(user) {
      return (this.chatroom.admins || []).includes(user._id);
    },
    // Dropdown items are hidden once the box opens: return focus to the toggle.
    menuToggle(participant) {
      return this.$el.querySelector(
        `[data-participant-id="${participant._id}"] .participant-menu-toggle`
      );
    },
    updateAdminPermissions(newState) {
      if (!this.socket) {
        this.$toast.error("Couldn't change who can send messages. Check your connection and try again.");
        return;
      }
      this.socket.emit("updateAdminPermissions", this.chatroom._id, newState);
    },
    changeUserAdminStatus(participant) {
      if (!this.socket) {
        this.$toast.error("Couldn't change admin status. Check your connection and try again.");
        return;
      }
      this.socket.emit(
        "updateUserAdminStatus",
        this.chatroom._id,
        participant._id,
        !this.isUserAdmin(participant)
      );
    },
    async removeParticipant(participant) {
      const ok = await confirmDanger(this.$bvModal, {
        title: "Remove from group",
        message: `Remove ${participant.username} from ${this.title}?`,
        okTitle: "Remove",
        returnFocus: this.menuToggle(participant),
      });
      if (!ok) return;
      if (!this.socket) {
        this.$toast.error(`Couldn't remove ${participant.username}. Check your connection and try again.`);
        return;
      }
      this.socket.emit(
        "removeParticipantFromChat",
        this.chatroom._id,
        participant._id,
        participant.username,
        this.$store.state.connectedUser.username
      );
    },
    async confirmExit() {
      const ok = await confirmDanger(this.$bvModal, {
        title: "Leave group",
        message: `Leave ${this.title}?`,
        okTitle: "Leave",
      });
      if (!ok) return;
      if (!this.socket) {
        this.$toast.error("Couldn't leave the group. Check your connection and try again.");
        return;
      }
      this.socket.emit(
        "exitRoom",
        this.chatroom._id,
        this.myId,
        this.$store.state.connectedUser.username
      );
      this.$emit("chatroom-exited", this.chatroom._id);
    },
    async confirmDelete() {
      const ok = await confirmDanger(this.$bvModal, {
        title: "Delete group",
        message: `Delete ${this.title} for everyone? This can't be undone.`,
        okTitle: "Delete",
      });
      if (!ok) return;
      if (!this.socket) {
        this.$toast.error("Couldn't delete the group. Check your connection and try again.");
        return;
      }
      this.socket.emit("deleteRoom", this.chatroom._id, this.myId);
    },
    handleChosenChatroom(chatRoomId) {
      this.$emit("chatroom-selected", chatRoomId);
    },
  },
  computed: {
    myId() {
      const u = this.$store.state.connectedUser;
      return (u && u._id) || "";
    },
    friend() {
      return chatPartner(this.chatroom, this.myId);
    },
    friendDetails() {
      return personDetails(this.friend);
    },
    title() {
      return chatTitle(this.chatroom, this.myId);
    },
    participants() {
      return this.chatroom.participants || [];
    },
    amAdmin() {
      return this.isUserAdmin({ _id: this.myId });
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
  },
};
</script>

<style scoped>
.details {
  text-align: center;
  padding-bottom: 16px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--line-strong);
}

.details-avatar {
  display: inline-flex;
  margin-bottom: 10px;
}

.sidebar-content {
  padding: 0 16px 20px;
}

.sidebar-content h4 {
  margin: 10px 0;
  font-size: 18px;
  font-weight: bold;
  overflow-wrap: anywhere;
}

.details p,
.empty {
  font-size: 14px;
  color: var(--muted);
  margin: 5px 0;
}

.empty {
  text-align: center;
}

.section-title {
  margin: 20px 0 8px;
  font-size: 1rem;
  font-weight: 700;
}

.row-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.participant-row,
.group-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 52px;
  padding: 6px 4px;
}

.participant-row {
  border-bottom: 1px solid var(--line);
}

.row-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}

.chip {
  flex: none;
  font-size: 12px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 10px;
  background: var(--sunken);
  color: var(--muted);
}

.chip-admin {
  background: var(--plum-soft);
  color: var(--plum-strong);
}

.participant-menu {
  flex: none;
}

.participant-menu ::v-deep .participant-menu-toggle {
  min-width: 36px;
  min-height: 36px;
  color: var(--ink);
}

.group-row {
  width: 100%;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--ink);
  cursor: pointer;
}

.group-row:hover {
  background: var(--sunken);
}

.group-row:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.admin-only {
  margin: 16px 0 0;
}

.admin-only .form-check-input:checked {
  background-color: var(--brand);
  border-color: var(--brand);
}

.helper {
  display: block;
  color: var(--muted);
}

.danger-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 20px;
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
