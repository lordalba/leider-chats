<template>
  <div :class="['msg-row', row.mine ? 'mine' : 'theirs', { tight: !row.showSender }]">
    <div v-if="isGroupChat && !row.mine" class="avatar-slot">
      <UserAvatar
        v-if="row.showSender"
        :username="sender.username"
        :src="sender.profilePictureUrl"
        :user-id="sender._id"
        :size="28"
      />
    </div>
    <div class="bubble-col">
      <div v-if="isGroupChat && !row.mine && row.showSender" class="sender-name">{{ sender.username }}</div>
      <div class="bubble-line">
        <div :class="['bubble', row.mine ? 'bubble-mine' : 'bubble-theirs']">
          <template v-if="message.type === 'text'"><span class="text"><template v-for="(part, i) in parts"><a v-if="part.kind === 'link'" :key="i" :href="part.href" target="_blank" rel="noopener noreferrer">{{ part.value }}</a><template v-else>{{ part.value }}</template></template></span></template>

          <template v-else-if="message.type === 'image'">
            <div class="media-content">
              <img :src="message.mediaUrl" alt="Image" class="image-message" />
            </div>
          </template>

          <template v-else-if="message.type === 'voice'">
            <div class="media-content">
              <audio controls>
                <source :src="message.mediaUrl" type="audio/mpeg" />
                Your browser does not support the audio element.
              </audio>
            </div>
          </template>

          <template v-else-if="message.type === 'location'">
            <div class="media-content location-preview">
              <div ref="mapContainer" class="map-container"></div>
            </div>
          </template>

          <template v-else-if="message.type === 'file'">
            <div class="media-content file-message">
              <div class="file-icon">
                <i class="fa-solid fa-file"></i>
              </div>
              <div class="file-details">
                <p class="file-name">{{ message.fileName }}</p>
                <p class="file-meta">{{ getFileMeta(message.mediaUrl) }}</p>
              </div>
              <a
                :href="message.mediaUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="file-download"
                aria-label="Download file"
              >
                <i class="fa-solid fa-download"></i>
              </a>
            </div>
          </template>

          <span class="meta"><span class="time">{{ time }}</span><span
              v-if="row.mine"
              class="ticks"
              :title="state === 'seen' ? 'Seen by everyone' : 'Sent'"
              role="img"
              :aria-label="state === 'seen' ? 'Seen by everyone' : 'Sent'"
            ><i :class="['fa-solid', 'fa-check', { seen: state === 'seen' }]"></i><i v-if="state === 'seen'" class="fa-solid fa-check seen"></i></span></span>
        </div>
        <b-dropdown
          v-if="canCopy || row.mine"
          class="msg-menu"
          variant="link"
          size="sm"
          no-caret
          :right="row.mine"
          toggle-class="msg-menu-toggle"
          aria-label="Message actions"
          lazy
        >
          <template #button-content>
            <i class="fa-solid fa-chevron-down" aria-hidden="true"></i>
            <span class="sr-only">Message actions</span>
          </template>
          <b-dropdown-item-button v-if="canCopy" @click="$emit('copy', message.content)">Copy text</b-dropdown-item-button>
          <b-dropdown-item-button v-if="row.mine" @click="openDetails">Message info</b-dropdown-item-button>
        </b-dropdown>
      </div>
    </div>

    <MessageDetailsModal
      v-if="row.mine"
      :message="message"
      :isOpen="showMessageDetails"
      @close="showMessageDetails = false"
    />
  </div>
</template>

<script>
import { format } from "date-fns";
import MessageDetailsModal from "./MessageDetailsModal.vue";
import UserAvatar from "@/components/workspaces/UserAvatar.vue";
import { linkify } from "@/chat/format";
import { seenState } from "@/chat/messageRows";
import L from "leaflet";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIconRetina from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

export default {
  name: "MessageItem",
  components: {
    MessageDetailsModal,
    UserAvatar,
  },
  props: {
    row: {
      type: Object,
      required: true,
    },
    participantCount: {
      type: Number,
      default: 0,
    },
    isGroupChat: {
      type: Boolean,
      default: false,
    },
  },
  data() {
    return {
      showMessageDetails: false,
    };
  },
  computed: {
    message() {
      return this.row.message;
    },
    sender() {
      const s = this.message.senderId;
      return s && typeof s === "object"
        ? s
        : { _id: String(s || ""), username: "", profilePictureUrl: "" };
    },
    parts() {
      return linkify(this.message.content);
    },
    canCopy() {
      return this.message.type === "text";
    },
    state() {
      return seenState(this.message, this.participantCount);
    },
    time() {
      return format(new Date(this.message.createdAt || this.message.timestamp), "HH:mm");
    },
  },
  mounted() {
    if (this.message.type === "location" && this.message.content) {
      this.renderMap();
    }
  },
  methods: {
    openDetails() {
      this.showMessageDetails = true;
      this.$emit("show-details", this.message);
    },
    renderMap() {
      const mapContainer = this.$refs.mapContainer;
      if (!mapContainer) return;

      const [latitude, longitude] = this.getCoordinatesFromContent(
        this.message.content
      );

      this.$nextTick(() => {
        const map = L.map(mapContainer).setView([latitude, longitude], 13);

        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution:
            '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(map);

        L.Icon.Default.mergeOptions({
          iconUrl: markerIcon,
          iconRetinaUrl: markerIconRetina,
          shadowUrl: markerShadow,
        });

        L.marker([latitude, longitude]).addTo(map);

        setTimeout(() => {
          map.invalidateSize();
        }, 300);
      });
    },
    getCoordinatesFromContent(content) {
      const coordinatesAsString = content.split(",");
      return [
        parseFloat(coordinatesAsString[0]),
        parseFloat(coordinatesAsString[1]),
      ];
    },
    getFileMeta(fileUrl) {
      const parts = (fileUrl || "").split(".");
      return parts.length > 1
        ? parts[parts.length - 1].toUpperCase()
        : "Unknown Type";
    },
  },
};
</script>

<style scoped>
.msg-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  margin: 10px 0 0;
  min-width: 0;
}

.msg-row.tight {
  margin-top: 2px;
}

.msg-row.mine {
  justify-content: flex-end;
}

.msg-row.theirs {
  justify-content: flex-start;
}

.avatar-slot {
  width: 28px;
  flex: none;
}

.bubble-col {
  min-width: 0;
  max-width: 90%;
  display: flex;
  flex-direction: column;
}

@media (min-width: 768px) {
  .bubble-col {
    max-width: 75%;
  }
}

.mine .bubble-col {
  align-items: flex-end;
}

.sender-name {
  color: var(--plum);
  font-size: 0.8em;
  font-weight: 600;
  margin: 0 0 2px 4px;
}

.bubble-line {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  max-width: 100%;
}

.mine .bubble-line {
  flex-direction: row-reverse;
}

.bubble {
  min-width: 0;
  padding: 6px 10px;
  border-radius: 12px;
  color: var(--ink);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  text-align: left;
}

.bubble-mine {
  background-color: var(--brand-soft);
}

.bubble-theirs {
  background-color: var(--surface);
}

.text a {
  color: var(--plum);
  text-decoration: underline;
}

.meta {
  float: right;
  margin: 8px 0 0 10px;
  font-size: 0.75em;
  line-height: 1;
  color: var(--muted);
  white-space: nowrap;
}

.ticks {
  margin-left: 4px;
}

.ticks .fa-check.seen {
  color: var(--plum);
}

.msg-menu {
  flex: none;
  opacity: 0;
  transition: opacity 0.15s;
}

.bubble-line:hover .msg-menu,
.bubble-line:focus-within .msg-menu,
.msg-menu.show {
  opacity: 1;
}

@media (hover: none) {
  .msg-menu {
    opacity: 1;
  }
}

.msg-menu >>> .msg-menu-toggle {
  color: var(--muted);
  padding: 2px 6px;
  font-size: 0.75em;
  line-height: 1;
  box-shadow: none;
}

.media-content {
  margin-top: 4px;
  text-align: center;
  white-space: normal;
}

.media-content a {
  color: var(--plum);
  font-weight: bold;
}

.image-message {
  max-width: 100%;
  max-height: 300px;
  object-fit: cover;
  border-radius: 10px;
}

.media-content audio {
  max-width: 100%;
}

.map-container {
  width: 100%;
  max-width: 450px;
  height: 250px;
  border-radius: 10px;
  overflow: hidden;
  margin-top: 10px;
  background: var(--sunken);
}

.location-preview {
  text-align: center;
  width: 100%;
}

.file-message {
  display: flex;
  align-items: center;
  padding: 10px;
  background-color: var(--sunken);
  border-radius: 10px;
  gap: 10px;
}

.file-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  background-color: var(--line);
  border-radius: 50%;
  font-size: 18px;
  color: var(--plum);
}

.file-details {
  flex-grow: 1;
  overflow: hidden;
  min-width: 0;
}

.file-name {
  font-weight: bold;
  font-size: 14px;
  color: var(--ink);
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
}

.file-meta {
  font-size: 12px;
  color: var(--muted);
}

.file-download {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--plum);
  font-size: 18px;
  text-decoration: none;
}

.file-download:hover {
  color: var(--plum-strong);
}
</style>
