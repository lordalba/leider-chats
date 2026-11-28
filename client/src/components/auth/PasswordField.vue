<template>
  <AuthField
    ref="field"
    v-bind="$attrs"
    :id="id"
    :label="label"
    :value="value"
    :type="visible ? 'text' : 'password'"
    :error="error"
    :hint="capsLock ? 'Caps Lock is on' : hint"
    :optional="optional"
    :autocomplete="autocomplete"
    :inputmode="inputmode"
    :autofocus="autofocus"
    v-on="fieldListeners"
  >
    <template #action>
      <button
        type="button"
        class="auth-reveal"
        aria-label="Show password"
        :aria-pressed="visible ? 'true' : 'false'"
        :aria-controls="id"
        @click="visible = !visible"
      >
        <i :class="visible ? 'fas fa-eye-slash' : 'fas fa-eye'" aria-hidden="true"></i>
      </button>
    </template>
  </AuthField>
</template>

<script>
import AuthField from "@/components/auth/AuthField.vue";

export default {
  name: "PasswordField",
  components: { AuthField },
  inheritAttrs: false,
  props: {
    id: { type: String, required: true },
    label: { type: String, required: true },
    value: { type: [String, Number], default: "" },
    // Accepted for parity with AuthField; the toggle decides the real type.
    type: { type: String, default: "password" },
    error: { type: String, default: "" },
    hint: { type: String, default: "" },
    optional: { type: Boolean, default: false },
    autocomplete: { type: String, default: undefined },
    inputmode: { type: String, default: undefined },
    autofocus: { type: Boolean, default: false },
  },
  data() {
    return { visible: false, capsLock: false };
  },
  computed: {
    fieldListeners() {
      return {
        ...this.$listeners,
        input: (value) => this.$emit("input", value),
        blur: (event) => {
          this.capsLock = false;
          this.$emit("blur", event);
        },
        keydown: (event) => {
          this.updateCapsLock(event);
          if (this.$listeners.keydown) this.$emit("keydown", event);
        },
        keyup: (event) => {
          this.updateCapsLock(event);
          if (this.$listeners.keyup) this.$emit("keyup", event);
        },
      };
    },
  },
  methods: {
    updateCapsLock(event) {
      if (event && typeof event.getModifierState === "function") {
        this.capsLock = event.getModifierState("CapsLock");
      }
    },
    focus() {
      this.$refs.field.focus();
    },
  },
};
</script>

<style>
.auth-field .auth-reveal {
  position: absolute;
  top: 50%;
  right: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 36px;
  padding: 0;
  transform: translateY(-50%);
  color: var(--muted);
  background: transparent;
  border: 0;
  border-radius: var(--ws-radius-sm);
  cursor: pointer;
}

.auth-field .auth-reveal:hover:not(:disabled) {
  color: var(--ink);
  background: var(--sunken);
}

.auth-field .auth-reveal:focus-visible {
  outline: none;
  box-shadow: var(--ws-focus);
}

.auth-field .auth-reveal[aria-pressed="true"] {
  color: var(--brand-text);
}

.auth-field .auth-reveal:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
</style>
