<template>
  <div class="auth-field" :class="{ 'auth-field--invalid': !!error }">
    <label :for="id" class="auth-label">
      {{ label }}
      <span v-if="optional" class="auth-label-optional">(optional)</span>
    </label>
    <div class="auth-control">
      <input
        :id="id"
        ref="input"
        class="auth-input"
        :class="{ 'auth-input--with-action': !!$slots.action }"
        :type="type"
        :value="value"
        :autocomplete="autocomplete"
        :inputmode="inputmode"
        :aria-invalid="error ? 'true' : 'false'"
        :aria-describedby="describedBy"
        v-bind="$attrs"
        v-on="inputListeners"
      />
      <slot name="action" />
    </div>
    <p v-if="error" :id="errorId" class="auth-error">
      {{ error }}
      <!-- Optional follow-up action for the error, e.g. a "Log in instead" link. -->
      <slot name="error-action" />
    </p>
    <p v-else-if="hint" :id="hintId" class="auth-hint">{{ hint }}</p>
  </div>
</template>

<script>
export default {
  name: "AuthField",
  inheritAttrs: false,
  props: {
    id: { type: String, required: true },
    label: { type: String, required: true },
    value: { type: [String, Number], default: "" },
    type: { type: String, default: "text" },
    error: { type: String, default: "" },
    hint: { type: String, default: "" },
    optional: { type: Boolean, default: false },
    autocomplete: { type: String, default: undefined },
    inputmode: { type: String, default: undefined },
    autofocus: { type: Boolean, default: false },
  },
  computed: {
    errorId() {
      return `${this.id}-error`;
    },
    hintId() {
      return `${this.id}-hint`;
    },
    describedBy() {
      if (this.error) return this.errorId;
      if (this.hint) return this.hintId;
      return undefined;
    },
    inputListeners() {
      return {
        ...this.$listeners,
        input: (event) => this.$emit("input", event.target.value),
        blur: (event) => this.$emit("blur", event),
      };
    },
  },
  mounted() {
    // Plain focus on load: the field is already in view, and centring it
    // would scroll the card's heading away on small screens.
    if (this.autofocus) {
      this.$nextTick(() => this.$refs.input && this.$refs.input.focus());
    }
  },
  methods: {
    // Focus and bring the whole field (label, input, message) into view.
    // The app shell scrolls inside .main-content, where the browser's own
    // focus scroll can leave the label (or the whole field) off-screen.
    focus() {
      const input = this.$refs.input;
      if (!input) return;
      input.focus({ preventScroll: true });
      if (typeof this.$el.scrollIntoView === "function") {
        this.$el.scrollIntoView({ block: "center" });
      }
    },
  },
};
</script>

<style>
.auth-field .auth-label {
  display: block;
  margin: 0 0 6px;
  font-size: 0.9375rem;
  font-weight: 500;
  color: var(--ink);
}

.auth-field .auth-label-optional {
  font-weight: 400;
  color: var(--muted);
}

.auth-field .auth-control {
  position: relative;
}

.auth-field .auth-input {
  box-sizing: border-box;
  display: block;
  width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  font: inherit;
  font-size: 1rem;
  color: var(--ink);
  background: var(--surface);
  border: 1px solid var(--line-strong);
  border-radius: var(--ws-radius);
  outline: none;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.auth-field .auth-input--with-action {
  padding-right: 48px;
}

.auth-field .auth-input::placeholder {
  color: var(--muted);
}

.auth-field .auth-input:focus {
  border-color: var(--brand-strong);
  box-shadow: var(--ws-focus);
}

.auth-field .auth-input[aria-invalid="true"] {
  border-color: var(--danger);
}

.auth-field .auth-input[aria-invalid="true"]:focus {
  box-shadow: var(--ws-focus);
}

.auth-field .auth-input:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}

.auth-field .auth-error,
.auth-field .auth-hint {
  margin: 6px 0 0;
  font-size: 0.875rem;
  line-height: 1.4;
}

.auth-field .auth-error {
  color: var(--danger);
}

.auth-field .auth-hint {
  color: var(--muted);
}

.auth-field .auth-error a {
  color: var(--brand-text);
  font-weight: 600;
  white-space: nowrap;
  border-radius: 4px;
}

.auth-field .auth-error a:focus-visible {
  outline: none;
  box-shadow: var(--ws-focus);
}
</style>
