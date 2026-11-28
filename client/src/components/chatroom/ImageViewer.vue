<template>
  <b-modal
    :visible="!!image"
    size="xl"
    centered
    hide-footer
    :title="title"
    @hidden="$emit('close')"
  >
    <div v-if="image" class="viewer-body">
      <img :src="image.src" :alt="title" class="viewer-img" />
      <a
        :href="image.src"
        :download="image.fileName || ''"
        target="_blank"
        rel="noopener noreferrer"
        class="viewer-download"
      >
        <i class="fa-solid fa-download" aria-hidden="true"></i> Download
      </a>
    </div>
  </b-modal>
</template>

<script>
export default {
  name: "ImageViewer",
  props: {
    image: { type: Object, default: null },
  },
  computed: {
    title() {
      return (this.image && this.image.fileName) || "Image";
    },
  },
};
</script>

<style scoped>
.viewer-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.viewer-img {
  max-width: 100%;
  max-height: 75vh;
  object-fit: contain;
}

.viewer-download {
  color: var(--plum);
  font-weight: 600;
}
</style>
