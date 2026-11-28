<template>
  <b-modal
    :visible="isOpen"
    title="Message info"
    hide-footer
    centered
    @hidden="$emit('close')"
  >
    <p v-if="message.type === 'text'" class="preview">{{ message.content }}</p>
    <p v-else class="preview">{{ typeLabel }}</p>
    <h6 class="seen-title">Seen by</h6>
    <ul v-if="filteredSeenBy.length" class="seen-list">
      <li v-for="user in filteredSeenBy" :key="user._id" class="seen-user">
        <UserAvatar
          :username="user.username"
          :src="user.profilePictureUrl"
          :user-id="user._id"
          :size="28"
        />
        <span class="name">{{ user.username }}</span>
      </li>
    </ul>
    <p v-else class="muted">Not seen yet</p>
  </b-modal>
</template>

<script>
import UserAvatar from "@/components/workspaces/UserAvatar.vue";

export default {
  name: "MessageDetailsModal",
  components: { UserAvatar },
  props: {
    isOpen: {
      type: Boolean,
      default: false,
    },
    message: {
      type: Object,
      required: true,
    },
  },
  computed: {
    typeLabel() {
      const t = this.message.type;
      return t ? t.charAt(0).toUpperCase() + t.slice(1) + " message" : "Message";
    },
    filteredSeenBy() {
      const me = this.$store.state.connectedUser._id;
      return (this.message.seenBy || [])
        .filter(Boolean)
        .map((u) =>
          typeof u === "object"
            ? { ...u, username: u.username || "Unknown member" }
            : { _id: String(u), username: "Unknown member", profilePictureUrl: "" }
        )
        .filter((u) => String(u._id) !== String(me));
    },
  },
};
</script>

<style scoped>
.preview {
  padding: 8px 10px;
  background: var(--brand-soft);
  color: var(--ink);
  border-radius: 10px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.muted {
  color: var(--muted);
}

.seen-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 240px;
  overflow-y: auto;
}

.seen-user {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
}
</style>
