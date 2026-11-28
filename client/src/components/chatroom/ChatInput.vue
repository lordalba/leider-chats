<template>
  <div v-if="chatroomId" class="chat-input">
    <div v-if="!canUserSendMessage" class="only-admins">
      Only admins can send messages in this group.
    </div>
    <div v-else class="composer-row">
      <input
        type="file"
        ref="fileInput"
        class="hidden-file-input"
        accept="*/*"
        @change="handleFileSelection"
      />
      <b-dropdown
        class="attach-menu"
        dropup
        no-caret
        variant="link"
        toggle-class="attach-toggle"
      >
        <template #button-content>
          <i class="fa-solid fa-paperclip" aria-hidden="true"></i>
          <span class="sr-only">Attach</span>
        </template>
        <b-dropdown-item-button @click="triggerFileInput">
          <i class="fa-solid fa-image" aria-hidden="true"></i> Photo or file
        </b-dropdown-item-button>
        <b-dropdown-item-button @click="confirmLocation">
          <i class="fa-solid fa-location-dot" aria-hidden="true"></i> Location
        </b-dropdown-item-button>
      </b-dropdown>
      <textarea
        ref="textarea"
        class="composer-text"
        rows="1"
        placeholder="Message"
        aria-label="Message"
        v-model="messageText"
        @input="onInput"
        @keydown.enter="onEnter"
      ></textarea>
      <button
        type="button"
        class="send-button"
        aria-label="Send"
        :disabled="!sendable"
        @click="sendMessage"
      >
        <i class="fa-solid fa-paper-plane" aria-hidden="true"></i>
      </button>
    </div>

    <b-modal
      v-model="showFilePreview"
      title="Send file"
      centered
      no-close-on-backdrop
      :no-close-on-esc="uploading"
      :hide-header-close="uploading"
      @hidden="resetFile"
    >
      <div v-if="mediaFile" class="file-preview">
        <img
          v-if="previewKind === 'image'"
          :src="mediaPreviewUrl"
          :alt="mediaFile.name"
        />
        <audio v-else-if="previewKind === 'voice'" controls :src="mediaPreviewUrl"></audio>
        <p v-else class="file-name">
          <i class="fa-solid fa-file" aria-hidden="true"></i> {{ mediaFile.name }}
        </p>
        <input
          type="text"
          class="caption-input form-control"
          placeholder="Add a caption (optional)"
          aria-label="Caption"
          v-model="caption"
          @keydown.enter.prevent="confirmFile"
        />
      </div>
      <template #modal-footer>
        <b-button variant="secondary" :disabled="uploading" @click="showFilePreview = false">
          Cancel
        </b-button>
        <b-button variant="primary" :disabled="uploading" @click="confirmFile">
          <b-spinner v-if="uploading" small class="mr-1"></b-spinner>
          Send
        </b-button>
      </template>
    </b-modal>
  </div>
</template>

<script>
import { uploadMessageMedia } from "@/api/MediaService";
import store from "@/store/store";
import { listen } from "@/chat/socketListeners";
import {
  messageTypeForFile,
  shouldEmitTyping,
  canSend,
  isSendKey,
  TYPING_TTL_MS,
} from "@/chat/composer";

export default {
  props: {
    chatroomId: { type: String, required: false },
    chatTitle: { type: String, default: "this chat" },
    adminPermissionState: { type: Boolean, required: false },
    isConnectedUserAdmin: { type: Boolean, required: false },
  },
  data() {
    return {
      messageText: "",
      drafts: {},
      mediaFile: null,
      mediaPreviewUrl: null,
      caption: "",
      showFilePreview: false,
      uploading: false,
      typers: {},
    };
  },
  mounted() {
    this.unlisten = listen(this.socket, { friendTyping: this.onFriendTyping });
    this.lastTypingSentAt = 0;
  },
  beforeDestroy() {
    if (this.unlisten) this.unlisten();
    this.clearTypers();
    this.revokePreview();
  },
  methods: {
    onFriendTyping(message) {
      if (message.chatroomId !== this.chatroomId) return;
      if (message.userId === store.state.connectedUser._id) return;
      const existing = this.typers[message.userId];
      if (existing) clearTimeout(existing.timer);
      const timer = setTimeout(() => this.dropTyper(message.userId), TYPING_TTL_MS);
      this.$set(this.typers, message.userId, { name: message.username, timer });
      this.emitTypingNames();
    },
    dropTyper(userId) {
      const t = this.typers[userId];
      if (!t) return;
      clearTimeout(t.timer);
      this.$delete(this.typers, userId);
      this.emitTypingNames();
    },
    clearTypers() {
      Object.values(this.typers).forEach((t) => clearTimeout(t.timer));
      this.typers = {};
      this.emitTypingNames();
    },
    emitTypingNames() {
      this.$emit(
        "typing-names",
        Object.values(this.typers).map((t) => t.name)
      );
    },
    onEnter(e) {
      if (!isSendKey(e)) return;
      e.preventDefault();
      this.sendMessage();
    },
    onInput() {
      this.autoGrow();
      const now = Date.now();
      if (!shouldEmitTyping(now, this.lastTypingSentAt)) return;
      this.lastTypingSentAt = now;
      this.socket.emit("typing", {
        chatroomId: this.chatroomId,
        userId: store.state.connectedUser._id,
        username: store.state.connectedUser.username,
      });
    },
    autoGrow() {
      const el = this.$refs.textarea;
      if (!el) return;
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    },
    confirmLocation() {
      this.$bvModal
        .msgBoxConfirm(`Share your current location with ${this.chatTitle}?`, {
          title: "Share location",
          okTitle: "Share location",
          okVariant: "primary",
          cancelTitle: "Cancel",
          cancelVariant: "secondary",
          centered: true,
        })
        .then((ok) => {
          if (ok) this.sendLocation();
        });
    },
    sendLocation() {
      if (!navigator.geolocation) {
        this.$toast.error("Your browser can't share location.");
        return;
      }
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          this.socket.emit("sendMessage", {
            chatRoomId: this.chatroomId,
            senderId: store.state.connectedUser._id,
            type: "location",
            content: `${coords.latitude},${coords.longitude}`,
            mediaUrl: null,
          });
        },
        () => {
          this.$toast.error(
            "Couldn't get your location. Check your browser's location permission."
          );
        }
      );
    },
    triggerFileInput() {
      this.$refs.fileInput.click();
    },
    handleFileSelection(event) {
      const file = event.target.files[0];
      event.target.value = "";
      if (!file) return;
      this.revokePreview();
      this.mediaFile = file;
      this.caption = "";
      this.mediaPreviewUrl = URL.createObjectURL(file);
      this.showFilePreview = true;
    },
    revokePreview() {
      if (this.mediaPreviewUrl) URL.revokeObjectURL(this.mediaPreviewUrl);
      this.mediaPreviewUrl = null;
    },
    resetFile() {
      this.revokePreview();
      this.mediaFile = null;
      this.caption = "";
    },
    async confirmFile() {
      if (!this.mediaFile || this.uploading) return;
      const file = this.mediaFile;
      const chatId = this.chatroomId;
      const formData = new FormData();
      formData.append("media", file);
      this.uploading = true;
      try {
        const response = await uploadMessageMedia(formData);
        if (!response.ok) throw new Error(`Upload failed (${response.status})`);
        const data = await response.json();
        this.socket.emit("sendMessage", {
          chatRoomId: chatId,
          senderId: store.state.connectedUser._id,
          content: this.caption.trim() || null,
          type: messageTypeForFile(file),
          fileName: file.name,
          mediaUrl: data.fileUrl,
        });
        this.showFilePreview = false;
      } catch (error) {
        this.$toast.error(`Couldn't upload ${file.name}. Try again.`);
      } finally {
        this.uploading = false;
      }
    },
    sendMessage() {
      if (!this.sendable) return;
      this.socket.emit("sendMessage", {
        chatRoomId: this.chatroomId,
        senderId: store.state.connectedUser._id,
        content: this.messageText.trim(),
        type: "text",
        fileName: null,
        mediaUrl: null,
      });
      this.messageText = "";
      this.$delete(this.drafts, this.chatroomId);
      this.$nextTick(this.autoGrow);
    },
  },
  computed: {
    socket() {
      return this.$store.getters["socket/socket"];
    },
    canUserSendMessage() {
      return !this.adminPermissionState || this.isConnectedUserAdmin;
    },
    sendable() {
      return canSend(this.messageText, false);
    },
    previewKind() {
      return this.mediaFile ? messageTypeForFile(this.mediaFile) : "file";
    },
  },
  watch: {
    chatroomId(newId, oldId) {
      if (oldId) this.$set(this.drafts, oldId, this.messageText);
      this.messageText = (newId && this.drafts[newId]) || "";
      this.clearTypers();
      this.$nextTick(this.autoGrow);
    },
  },
};
</script>

<style scoped>
.chat-input {
  flex: none;
  padding: 8px 10px;
  border-top: 1px solid var(--line);
  background: var(--surface);
}

.composer-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}

.hidden-file-input {
  display: none;
}

.composer-text {
  flex: 1;
  min-width: 0;
  resize: none;
  max-height: 7.5em;
  overflow-y: auto;
  padding: 8px 14px;
  font-size: 16px;
  line-height: 1.4;
  border-radius: 20px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: inherit;
}

.send-button {
  flex: none;
  width: 40px;
  height: 40px;
  border: none;
  border-radius: 50%;
  background: var(--brand-strong);
  color: var(--on-brand);
  display: flex;
  align-items: center;
  justify-content: center;
}

.send-button:disabled {
  opacity: 0.45;
}

.attach-menu >>> .attach-toggle {
  width: 40px;
  height: 40px;
  padding: 0;
  color: var(--muted);
  font-size: 18px;
}

.only-admins {
  text-align: center;
  padding: 10px;
  color: var(--muted);
  background: var(--sunken);
  border-radius: 8px;
}

.file-preview {
  text-align: center;
}

.file-preview img {
  max-width: 100%;
  max-height: 50vh;
  border-radius: 10px;
}

.file-preview audio {
  width: 100%;
}

.file-name {
  word-break: break-word;
}

.caption-input {
  margin-top: 12px;
  font-size: 16px;
}
</style>
