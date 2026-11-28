<template>
  <b-modal
    :visible="visible"
    title="New chat"
    content-class="ws-scope"
    dialog-class="new-chat-dialog"
    centered
    scrollable
    @hidden="reset"
    @change="(v) => $emit('update:visible', v)"
  >
    <!-- Step 1: pick friends -->
    <template v-if="step === 1">
      <div v-if="!friends.length" class="no-friends">
        <p>Add friends to start chatting</p>
        <router-link to="/friends" @click.native="close">Find friends</router-link>
      </div>
      <template v-else>
        <b-form-input
          v-model="query"
          type="search"
          class="friend-search"
          aria-label="Search friends"
          placeholder="Search friends"
          autocomplete="off"
          autofocus
        />
        <p v-if="!visibleFriends.length" class="no-match">
          No friends match "{{ query.trim() }}"
        </p>
        <ul v-else class="friend-list" aria-label="Friends">
          <li v-for="friend in visibleFriends" :key="friend._id">
            <label class="friend-row">
              <input
                v-model="selected"
                type="checkbox"
                class="friend-check"
                :value="friend._id"
              />
              <UserAvatar
                :username="friend.username"
                :src="friend.profilePictureUrl"
                :user-id="friend._id"
                :size="40"
              />
              <span class="friend-name">{{ friend.username }}</span>
            </label>
          </li>
        </ul>
      </template>
    </template>

    <!-- Step 2: groups only, name and photo -->
    <b-form v-else @submit.prevent="createGroup">
      <b-form-group label="Group name" label-for="new-group-name">
        <b-form-input
          id="new-group-name"
          v-model="groupName"
          :maxlength="GROUP_NAME_MAX"
          placeholder="e.g. Road trip crew"
          autofocus
          aria-describedby="new-group-name-count"
        />
        <small id="new-group-name-count" class="name-count">
          {{ groupName.length }}/{{ GROUP_NAME_MAX }}
        </small>
      </b-form-group>
      <b-form-group label="Group photo (optional)" label-for="new-group-photo">
        <input
          id="new-group-photo"
          ref="photoInput"
          type="file"
          accept="image/*"
          class="form-control photo-input"
          @change="onPhotoPicked"
        />
      </b-form-group>
      <div v-if="photoPreview" class="photo-preview">
        <img :src="photoPreview" alt="Group photo preview" />
        <b-button variant="link" size="sm" @click="clearPhoto">Remove photo</b-button>
      </div>
      <p class="members-note">{{ selected.length + 1 }} members, including you</p>
    </b-form>

    <template #modal-footer>
      <template v-if="step === 1">
        <b-button variant="outline-secondary" @click="close">Cancel</b-button>
        <b-button
          v-if="friends.length"
          variant="primary"
          class="primary-action"
          :disabled="action.kind === 'none' || submitting"
          @click="onPrimary"
        >
          {{ action.label }}
        </b-button>
      </template>
      <template v-else>
        <b-button variant="outline-secondary" :disabled="submitting" @click="step = 1">Back</b-button>
        <b-button
          variant="primary"
          :disabled="submitting || !nameValid"
          @click="createGroup"
        >
          Create group
        </b-button>
      </template>
    </template>
  </b-modal>
</template>

<script>
import { createChatroom } from "@/api/ChatRoomService";
import UserAvatar from "@/components/workspaces/UserAvatar.vue";
import {
  GROUP_NAME_MAX,
  chatParticipants,
  createErrorMessage,
  filterFriends,
  groupNameValid,
  primaryAction,
} from "@/chat/newChat";

// Emits `created(chatId)` with the new (or already existing direct) chat.
export default {
  name: "CreateChatModal",
  components: { UserAvatar },
  props: {
    visible: { type: Boolean, default: false },
    friends: { type: Array, default: () => [] },
  },
  data() {
    return {
      step: 1,
      query: "",
      selected: [],
      groupName: "",
      photo: null,
      photoPreview: null,
      submitting: false,
      GROUP_NAME_MAX,
    };
  },
  computed: {
    visibleFriends() {
      return filterFriends(this.friends, this.query);
    },
    action() {
      return primaryAction(this.selected, this.friends);
    },
    nameValid() {
      return groupNameValid(this.groupName);
    },
    myId() {
      const u = this.$store.state.connectedUser;
      return (u && u._id) || "";
    },
  },
  beforeDestroy() {
    this.revokePreview();
  },
  methods: {
    close() {
      this.$emit("update:visible", false);
    },
    onPrimary() {
      if (this.action.kind === "direct") this.submit();
      else if (this.action.kind === "next") this.step = 2;
    },
    createGroup() {
      if (!this.nameValid) return;
      this.submit();
    },
    async submit() {
      if (this.submitting) return;
      const isGroup = this.selected.length > 1;
      const form = new FormData();
      form.append("participants", JSON.stringify(chatParticipants(this.selected, this.myId)));
      if (isGroup) {
        form.append("name", this.groupName.trim());
        if (this.photo) form.append("chatImage", this.photo);
      }
      this.submitting = true;
      try {
        const response = await createChatroom(form);
        this.$emit("created", response.data._id);
        this.close();
      } catch (error) {
        console.error("Error while creating chat:", error);
        this.$toast.error(createErrorMessage(error));
      } finally {
        this.submitting = false;
      }
    },
    onPhotoPicked(event) {
      const file = event.target.files && event.target.files[0];
      this.revokePreview();
      this.photo = file || null;
      this.photoPreview = file ? URL.createObjectURL(file) : null;
    },
    clearPhoto() {
      this.revokePreview();
      this.photo = null;
      this.photoPreview = null;
      if (this.$refs.photoInput) this.$refs.photoInput.value = "";
    },
    revokePreview() {
      if (this.photoPreview) URL.revokeObjectURL(this.photoPreview);
    },
    reset() {
      this.revokePreview();
      this.step = 1;
      this.query = "";
      this.selected = [];
      this.groupName = "";
      this.photo = null;
      this.photoPreview = null;
      this.submitting = false;
    },
  },
};
</script>

<style scoped>
.no-friends,
.no-match {
  text-align: center;
  color: var(--muted);
  margin: 12px 0;
}
.no-friends p {
  margin-bottom: 8px;
}
.friend-search {
  margin-bottom: 12px;
}
.friend-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.friend-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 52px;
  margin: 0;
  padding: 6px 8px;
  border-radius: 8px;
  cursor: pointer;
}
.friend-row:hover {
  background: var(--sunken);
}
.friend-check {
  flex: none;
  width: 18px;
  height: 18px;
  accent-color: var(--brand);
}
.friend-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.name-count {
  display: block;
  text-align: right;
  color: var(--muted);
}
.photo-input {
  max-width: 100%;
}
.photo-preview {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.photo-preview img {
  width: 72px;
  height: 72px;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid var(--line);
}
.members-note {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
}
.primary-action {
  max-width: 60vw;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
