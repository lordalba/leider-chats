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
          <template v-if="deleted"><span class="deleted-text">This message was deleted</span></template>

          <template v-else-if="message.type === 'text'"><span class="text"><template v-for="(part, i) in parts"><a v-if="part.kind === 'link'" :key="i" :href="part.href" target="_blank" rel="noopener noreferrer">{{ part.value }}</a><template v-else>{{ part.value }}</template></template></span></template>

          <template v-else-if="message.type === 'image'">
            <div class="media-content">
              <button
                type="button"
                class="image-button"
                aria-label="Open image"
                @click="$emit('open-image', { src: message.mediaUrl, fileName: message.fileName })"
              >
                <img :src="message.mediaUrl" alt="Image" class="image-message" loading="lazy" />
              </button>
            </div>
          </template>

          <template v-else-if="message.type === 'voice'">
            <div class="media-content">
              <audio controls preload="metadata" :src="message.mediaUrl"></audio>
            </div>
          </template>

          <template v-else-if="message.type === 'location'">
            <div class="media-content location-preview">
              <div v-if="coords" ref="mapContainer" class="map-container"></div>
              <a
                v-if="coords"
                :href="mapsHref"
                target="_blank"
                rel="noopener noreferrer"
                class="maps-link"
              >Open in maps</a>
              <span v-else class="maps-unavailable">Location unavailable</span>
            </div>
          </template>

          <template v-else-if="message.type === 'file'">
            <div class="media-content file-message">
              <div class="file-icon">
                <i class="fa-solid fa-file" aria-hidden="true"></i>
              </div>
              <div class="file-details">
                <p class="file-name" :title="message.fileName">{{ shortName }}</p>
                <p class="file-meta">{{ extension }}</p>
              </div>
              <a
                :href="message.mediaUrl"
                download
                target="_blank"
                rel="noopener noreferrer"
                class="file-download"
                :aria-label="'Download ' + (message.fileName || 'file')"
              >
                <i class="fa-solid fa-download" aria-hidden="true"></i>
              </a>
            </div>
          </template>

          <span v-if="hasCaption" class="text caption"><template v-for="(part, i) in parts"><a v-if="part.kind === 'link'" :key="i" :href="part.href" target="_blank" rel="noopener noreferrer">{{ part.value }}</a><template v-else>{{ part.value }}</template></template></span>

          <span class="meta"><span v-if="edited" class="edited">edited</span><span class="time">{{ time }}</span><span
              v-if="row.mine && !deleted"
              class="ticks"
              :title="state === 'seen' ? 'Seen by everyone' : 'Sent'"
              role="img"
              :aria-label="state === 'seen' ? 'Seen by everyone' : 'Sent'"
            ><i :class="['fa-solid', 'fa-check', { seen: state === 'seen' }]"></i><i v-if="state === 'seen'" class="fa-solid fa-check seen"></i></span></span>
        </div>
        <b-dropdown
          v-if="!deleted && (canCopy || row.mine)"
          ref="menu"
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
          <b-dropdown-item-button v-if="editable" @click="$emit('edit', message)">Edit</b-dropdown-item-button>
          <b-dropdown-item-button v-if="row.mine" @click="openDetails">Message info</b-dropdown-item-button>
          <b-dropdown-item-button v-if="deletable" variant="danger" @click="askDelete">Delete</b-dropdown-item-button>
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
import { linkify, middleTruncate, fileExtension, parseLatLon } from "@/chat/format";
import { seenState } from "@/chat/messageRows";
import { canEdit, canDelete, isDeleted } from "@/chat/messageActions";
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
    // Whether I may post in this chat; editing counts as posting.
    canPost: {
      type: Boolean,
      default: true,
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
    // Photos, voice notes and files can carry a caption (sent as content).
    hasCaption() {
      return (
        !this.deleted &&
        ["image", "voice", "file"].includes(this.message.type) &&
        !!this.message.content
      );
    },
    myId() {
      const me = this.$store.state.connectedUser;
      return me && me._id;
    },
    deleted() {
      return isDeleted(this.message);
    },
    edited() {
      return !!this.message.editedAt && !this.deleted;
    },
    editable() {
      return this.canPost && this.row.mine && canEdit(this.message, this.myId);
    },
    deletable() {
      return this.row.mine && canDelete(this.message, this.myId);
    },
    canCopy() {
      return this.message.type === "text" && !this.deleted;
    },
    state() {
      return seenState(this.message, this.participantCount);
    },
    coords() {
      return parseLatLon(this.message.content);
    },
    mapsHref() {
      const { lat, lon } = this.coords;
      return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;
    },
    shortName() {
      return middleTruncate(this.message.fileName, 28);
    },
    extension() {
      return fileExtension(this.message.fileName);
    },
    time() {
      return format(new Date(this.message.createdAt || this.message.timestamp), "HH:mm");
    },
  },
  mounted() {
    if (this.message.type === "location" && this.coords) {
      this.renderMap();
    }
  },
  beforeDestroy() {
    if (this.resizeObserver) this.resizeObserver.disconnect();
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  },
  methods: {
    askDelete() {
      // The dropdown is closed by now; return focus to its toggle afterwards.
      const menu = this.$refs.menu;
      const toggle = menu && menu.$refs && menu.$refs.toggle;
      this.$emit("delete", this.message, toggle || undefined);
    },
    openDetails() {
      this.showMessageDetails = true;
      this.$emit("show-details", this.message);
    },
    renderMap() {
      const mapContainer = this.$refs.mapContainer;
      if (!mapContainer || !this.coords) return;
      const { lat, lon } = this.coords;

      this.$nextTick(() => {
        if (!this.$refs.mapContainer) return;
        const map = L.map(mapContainer).setView([lat, lon], 13);
        this.map = map;

        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution:
            '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(map);

        L.Icon.Default.mergeOptions({
          iconUrl: markerIcon,
          iconRetinaUrl: markerIconRetina,
          shadowUrl: markerShadow,
        });

        L.marker([lat, lon]).addTo(map);

        map.invalidateSize();
        if (typeof ResizeObserver !== "undefined") {
          this.resizeObserver = new ResizeObserver(() => map.invalidateSize());
          this.resizeObserver.observe(mapContainer);
        }
      });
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
  max-width: 100%;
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

.caption {
  display: block;
  margin-top: 4px;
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

.edited {
  margin-right: 4px;
}

.deleted-text {
  color: var(--muted);
  font-style: italic;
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

.image-button {
  display: block;
  padding: 0;
  border: 0;
  background: var(--sunken);
  border-radius: 10px;
  overflow: hidden;
  cursor: pointer;
  /* A definite width: the bubble is content-sized, so % would resolve to ~0. */
  width: min(280px, 65vw);
  max-width: 100%;
  aspect-ratio: 7 / 8;
  max-height: 320px;
}

.image-message {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.media-content audio {
  max-width: 100%;
}

.map-container {
  width: min(320px, 70vw);
  max-width: 100%;
  aspect-ratio: 16 / 10;
  border-radius: 10px;
  overflow: hidden;
  margin-top: 10px;
  background: var(--sunken);
}

.location-preview {
  text-align: center;
  width: 100%;
}

.maps-link {
  display: inline-block;
  margin-top: 4px;
  font-size: 0.85em;
}

.maps-unavailable {
  color: var(--muted);
  font-size: 0.9em;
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
  flex: none;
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
  margin: 0;
  font-weight: bold;
  font-size: 14px;
  color: var(--ink);
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
}

.file-meta {
  margin: 0;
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
