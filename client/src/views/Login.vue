<template>
  <AuthCard
    title="Welcome back"
    subtitle="Log in with your username or email."
    :error="formError"
  >
    <form class="auth-form" novalidate @submit.prevent="handleLogin">
      <fieldset :disabled="loading">
        <AuthField
          id="login-identifier"
          ref="identifier"
          v-model="identifier"
          label="Username or email"
          autocomplete="username"
          autocapitalize="none"
          spellcheck="false"
          :error="errors.identifier"
          autofocus
          @input="revalidate('identifier')"
        />
        <PasswordField
          id="login-password"
          ref="loginPassword"
          v-model="password"
          label="Password"
          autocomplete="current-password"
          :error="errors.loginPassword"
          @input="revalidate('loginPassword')"
        />
        <button type="submit" class="auth-submit">
          {{ loading ? "Logging in…" : "Log in" }}
        </button>
      </fieldset>
    </form>

    <template #footer>
      New to Leider chats?
      <router-link :to="registerLink">Create an account</router-link>
    </template>
  </AuthCard>
</template>

<script>
import AuthCard from "@/components/auth/AuthCard.vue";
import AuthField from "@/components/auth/AuthField.vue";
import PasswordField from "@/components/auth/PasswordField.vue";
import { loginUser, apiErrorMessage } from "@/api/AuthService";
import { fieldError, formErrors, isEmpty } from "@/auth/validation";
import { safeRedirect } from "@/auth/redirect";
import { startSession } from "@/auth/session";

const FIELDS = ["identifier", "loginPassword"];

export default {
  name: "logIn",
  components: { AuthCard, AuthField, PasswordField },
  data() {
    return {
      identifier: "",
      password: "",
      errors: {},
      formError: "",
      loading: false,
    };
  },
  computed: {
    values() {
      return { identifier: this.identifier, loginPassword: this.password };
    },
    registerLink() {
      const { redirect } = this.$route.query;
      return redirect ? { path: "/register", query: { redirect } } : { path: "/register" };
    },
  },
  methods: {
    // Once a field shows an error, clear it as soon as the value is valid.
    revalidate(field) {
      if (!this.errors[field]) return;
      const message = fieldError(field, this.values[field]);
      if (message) {
        this.errors = { ...this.errors, [field]: message };
      } else {
        const rest = { ...this.errors };
        delete rest[field];
        this.errors = rest;
      }
    },
    async handleLogin() {
      if (this.loading) return;
      this.formError = "";
      this.errors = formErrors(FIELDS, this.values);
      if (!isEmpty(this.errors)) {
        const first = FIELDS.find((f) => this.errors[f]);
        this.$refs[first].focus();
        return;
      }

      this.loading = true;
      try {
        const { token } = await loginUser({
          identifier: this.identifier.trim(),
          password: this.password,
        });
        const user = await startSession(token);
        this.$toast.success(`Welcome back, ${user.username}`);
        await this.$router
          .replace(safeRedirect(this.$route.query.redirect))
          .catch(() => {});
        // Normally unmounted by now; re-enable if the navigation was aborted.
        this.loading = false;
      } catch (error) {
        this.formError = apiErrorMessage(error);
        this.password = "";
        this.loading = false;
        await this.$nextTick();
        this.$refs.loginPassword.focus();
      }
    },
  },
};
</script>
