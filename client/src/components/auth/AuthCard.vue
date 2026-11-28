<template>
  <section class="auth-card" :aria-labelledby="headingId">
    <h1 :id="headingId" class="auth-title">{{ title }}</h1>
    <p v-if="subtitle" class="auth-subtitle">{{ subtitle }}</p>
    <div v-if="notice" role="status" class="auth-notice">
      <i class="fas fa-circle-info" aria-hidden="true"></i>
      <span>{{ notice }}</span>
    </div>
    <div v-if="error" role="alert" class="auth-alert">
      <i class="fas fa-circle-exclamation" aria-hidden="true"></i>
      <span>{{ error }}</span>
    </div>
    <slot />
    <div v-if="$slots.footer" class="auth-footer">
      <slot name="footer" />
    </div>
  </section>
</template>

<script>
let uid = 0;

export default {
  name: "AuthCard",
  props: {
    title: { type: String, required: true },
    subtitle: { type: String, default: "" },
    error: { type: String, default: "" },
    // Informational message (e.g. "Your account was created…"), not an error.
    notice: { type: String, default: "" },
  },
  data() {
    uid += 1;
    return { headingId: `auth-card-title-${uid}` };
  },
};
</script>

<!-- Not scoped: these classes style slot content (forms, buttons, groups)
     that the auth pages pass in. Everything is prefixed with .auth-card. -->
<style>
.auth-card {
  box-sizing: border-box;
  width: min(440px, 100%);
  margin: 24px auto;
  padding: 32px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: 0 1px 2px var(--shadow);
  color: var(--ink);
  text-align: left;
}

@media (max-width: 480px) {
  .auth-card {
    margin: 8px auto;
    padding: 20px;
  }
}

.auth-card .auth-title {
  margin: 0 0 6px;
  font-size: 1.75rem;
  font-weight: 600;
  line-height: 1.2;
  color: var(--ink);
}

.auth-card .auth-subtitle {
  margin: 0 0 24px;
  color: var(--muted);
  font-size: 1rem;
}

.auth-card .auth-alert {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0 0 20px;
  padding: 10px 12px;
  border: 1px solid var(--danger);
  border-radius: var(--ws-radius);
  background: var(--ws-danger-soft);
  color: var(--danger);
  font-size: 0.9375rem;
  line-height: 1.4;
}

.auth-card .auth-notice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0 0 20px;
  padding: 10px 12px;
  border: 1px solid var(--plum);
  border-radius: var(--ws-radius);
  background: var(--plum-soft);
  color: var(--plum-strong);
  font-size: 0.9375rem;
  line-height: 1.4;
}

.auth-card .auth-notice i,
.auth-card .auth-alert i {
  margin-top: 3px;
}

/* Only the form's wrapping fieldset; nested groups (.auth-optional) keep their frame. */
.auth-card .auth-form > fieldset {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

/* Even 16px rhythm between consecutive fields. */
.auth-card .auth-field + .auth-field,
.auth-card .auth-field + .auth-optional,
.auth-card .auth-optional + .auth-field {
  margin-top: 16px;
}

/* A labelled group of optional fields (sign-up). */
.auth-card .auth-optional {
  min-width: 0;
  margin: 0;
  padding: 16px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--ws-radius);
}

.auth-card .auth-optional > legend {
  float: none;
  width: auto;
  margin: 0;
  padding: 0 6px;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--muted);
}

.auth-card .auth-submit {
  display: block;
  width: 100%;
  margin-top: 24px;
  padding: 12px 16px;
  font: inherit;
  font-size: 1rem;
  font-weight: 600;
  color: var(--on-brand);
  background: var(--brand-strong);
  border: 1px solid transparent;
  border-radius: var(--ws-radius);
  cursor: pointer;
  transition: background-color 0.2s;
}

.auth-card .auth-submit:hover:not(:disabled) {
  background: var(--brand-hover);
}

.auth-card .auth-submit:focus-visible {
  outline: none;
  box-shadow: var(--ws-focus);
}

.auth-card .auth-submit:disabled {
  opacity: 0.7;
  cursor: progress;
}

.auth-card .auth-footer {
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--line);
  color: var(--muted);
  text-align: center;
}

.auth-card .auth-footer a {
  color: var(--brand-text);
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  border-radius: 4px;
}

.auth-card .auth-footer a:hover {
  text-decoration: underline;
}

.auth-card .auth-footer a:focus-visible {
  outline: none;
  box-shadow: var(--ws-focus);
}
</style>
