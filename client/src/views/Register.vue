<template>
  <AuthCard
    title="Create your account"
    subtitle="Chat, plan and create together."
    :error="formError"
  >
    <form class="auth-form" novalidate @submit.prevent="handleRegister">
      <fieldset :disabled="loading">
        <AuthField
          id="register-username"
          ref="username"
          v-model="username"
          label="Username"
          autocomplete="username"
          autocapitalize="none"
          spellcheck="false"
          maxlength="30"
          :error="errors.username"
          autofocus
          @input="revalidate('username')"
          @blur="onBlur('username')"
        />
        <AuthField
          id="register-email"
          ref="email"
          v-model="email"
          type="email"
          label="Email"
          autocomplete="email"
          :error="errors.email"
          @input="revalidate('email')"
          @blur="onBlur('email')"
        >
          <template v-if="errors.email === TAKEN.email" #error-action>
            <router-link :to="loginLink">Log in instead</router-link>
          </template>
        </AuthField>
        <PasswordField
          id="register-password"
          ref="password"
          v-model="password"
          label="Password"
          autocomplete="new-password"
          :hint="passwordHint"
          :error="errors.password"
          @input="revalidate('password')"
          @blur="onBlur('password')"
        />
        <AuthField
          id="register-age"
          ref="age"
          v-model="age"
          label="Age"
          inputmode="numeric"
          maxlength="3"
          :error="errors.age"
          @input="revalidate('age')"
          @blur="onBlur('age')"
        />
        <fieldset class="auth-optional">
          <legend>Optional</legend>
          <AuthField
            id="register-profession"
            v-model="profession"
            label="What do you do?"
            autocomplete="organization-title"
          />
          <AuthField
            id="register-location"
            v-model="location"
            label="Where do you live?"
            autocomplete="address-level2"
          />
        </fieldset>
        <button type="submit" class="auth-submit">
          {{ loading ? "Creating account…" : "Create account" }}
        </button>
      </fieldset>
    </form>

    <template #footer>
      Already have an account?
      <router-link :to="loginLink">Log in</router-link>
    </template>
  </AuthCard>
</template>

<script>
import AuthCard from "@/components/auth/AuthCard.vue";
import AuthField from "@/components/auth/AuthField.vue";
import PasswordField from "@/components/auth/PasswordField.vue";
import { registerUser, checkAvailability, apiErrorMessage } from "@/api/AuthService";
import { RULES, fieldError, formErrors, isEmpty, takenFieldFrom } from "@/auth/validation";
import { safeRedirect } from "@/auth/redirect";
import { startSession } from "@/auth/session";

const FIELDS = ["username", "email", "password", "age"];

const TAKEN = {
  username: "That username is taken.",
  email: "That email already has an account.",
};

export default {
  name: "RegisterPage",
  components: { AuthCard, AuthField, PasswordField },
  data() {
    return {
      username: "",
      email: "",
      password: "",
      age: "",
      profession: "",
      location: "",
      errors: {},
      // Trimmed values known to be taken, so the error survives re-validation.
      taken: { username: null, email: null },
      formError: "",
      loading: false,
      TAKEN,
    };
  },
  computed: {
    values() {
      return {
        username: this.username,
        email: this.email,
        password: this.password,
        age: this.age,
      };
    },
    passwordHint() {
      return `At least ${RULES.PASSWORD_MIN} characters.`;
    },
    loginLink() {
      const { redirect } = this.$route.query;
      return typeof redirect === "string" && redirect
        ? { path: "/login", query: { redirect } }
        : { path: "/login" };
    },
  },
  methods: {
    // The format error, else the "taken" error when this exact value is known taken.
    errorFor(field) {
      const message = fieldError(field, this.values[field]);
      if (message) return message;
      const known = this.taken[field];
      if (known != null && known === this.values[field].trim()) return TAKEN[field];
      return null;
    },
    setError(field, message) {
      if (message) {
        this.errors = { ...this.errors, [field]: message };
      } else if (this.errors[field]) {
        const rest = { ...this.errors };
        delete rest[field];
        this.errors = rest;
      }
    },
    // Once a field shows an error, re-check it on every keystroke.
    revalidate(field) {
      if (!this.errors[field]) return;
      this.setError(field, this.errorFor(field));
    },
    onBlur(field) {
      if (this.loading) return;
      const message = this.errorFor(field);
      this.setError(field, message);
      if (!message && TAKEN[field]) this.checkTaken(field);
    },
    async checkTaken(field) {
      const value = this.values[field].trim();
      const result = await checkAvailability({ [field]: value });
      // Ignore answers for a value the user has since changed.
      if (this.values[field].trim() !== value) return;
      if (result[`${field}Taken`]) {
        this.taken = { ...this.taken, [field]: value };
        this.setError(field, TAKEN[field]);
      }
    },
    async focusFirstInvalid() {
      await this.$nextTick();
      const first = FIELDS.find((f) => this.errors[f]);
      if (first) this.$refs[first].focus();
    },
    async handleRegister() {
      if (this.loading) return;
      this.formError = "";
      const errors = formErrors(FIELDS, this.values);
      for (const f of FIELDS) {
        if (!errors[f]) {
          const message = this.errorFor(f);
          if (message) errors[f] = message;
        }
      }
      this.errors = errors;
      if (!isEmpty(errors)) {
        await this.focusFirstInvalid();
        return;
      }

      const username = this.username.trim();
      this.loading = true;
      let token;
      try {
        ({ token } = await registerUser({
          username,
          email: this.email.trim(),
          password: this.password,
          age: Number(this.age.trim()),
          profession: this.profession.trim(),
          location: this.location.trim(),
        }));
      } catch (error) {
        const message = apiErrorMessage(error);
        const field = takenFieldFrom(message);
        this.loading = false;
        if (field) {
          this.taken = { ...this.taken, [field]: this.values[field].trim() };
          this.setError(field, TAKEN[field]);
          await this.focusFirstInvalid();
        } else {
          this.formError = message;
        }
        return;
      }

      const { redirect } = this.$route.query;
      let user;
      try {
        user = await startSession(token);
      } catch (error) {
        // The account exists; only the automatic log-in failed. Send them to
        // log in rather than showing an error (a retry would say "taken").
        const query = { created: "1" };
        if (typeof redirect === "string" && safeRedirect(redirect) === redirect) {
          query.redirect = redirect;
        }
        await this.$router.replace({ path: "/login", query }).catch(() => {});
        this.loading = false;
        return;
      }
      this.$toast.success(
        `Welcome to Leider chats, ${(user && user.username) || username}!`
      );
      await this.$router.replace(safeRedirect(redirect)).catch(() => {});
      // Normally unmounted by now; re-enable if the navigation was aborted.
      this.loading = false;
    },
  },
};
</script>
