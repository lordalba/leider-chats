# Login, Sign-up and Log-out: UX Audit and Target Design

Audited on `main` @ `347ff2f` (2026-11-28). The UI was checked in Edge at 1440×900 and 390×844 using the repo's
CDP screenshot harness, and the code was read alongside. Each problem is listed with its fix. The fixes, taken together, are the spec.

## Problems found

### Navigation and redirects
| # | Problem | Evidence | Target |
|---|---|---|---|
| N1 | Opening a protected link while logged out goes to `/login`, and after logging in you land on `/chatrooms`. The link you opened is lost. | `/workspaces/<id>` → `/login` → `/chatrooms` | Go to `/login?redirect=<full path>`, then back to that path after login or sign-up. |
| N2 | A logged-in user who opens `/login` or `/register` sees the form, while the header shows "Log out" (screenshot 11). Refreshing on `/login` keeps showing the form. | probe: `#/login form:true header btn:Log out` | Logged-in users are redirected away from `/login` and `/register`. |
| N3 | On the login page, the header's main button is "Log in", which links to the page you're already on. Sign-up is only reachable through a small text link. | screenshot 01 | Header shows "Sign up" on `/login` and "Log in" on `/register`. |
| N4 | Tab titles say "Register" while the page says "Create new account". | `router.js` meta | Titles: "Log in" and "Sign up". |

### Sign-up
| # | Problem | Target |
|---|---|---|
| S1 | **On a phone the form is 190px wide** and the placeholders are cut off ("What do you do for a", "Password (at leas"). Padding is stacked from `.main-content` 20, `.form-container` 40 and `.form-content` 40. | One card that is at most 440px wide and full width on phones, with 16px side gutters. |
| S2 | Fields have no labels, only placeholders, which disappear while you type. Screen readers get only `aria-label`. | Visible `<label>` on every field. |
| S3 | Spacing is uneven: Username has a 15px gap below it, while the other fields sit flush with shared borders (gap measured at 0px). | Even 16px rhythm. |
| S4 | Required and optional fields are mixed together. Password comes last, after two optional fields. | Order: Username, Email, Password, Age, then an "Optional" group with Profession and Location. |
| S5 | Every error is a blocking SweetAlert modal ("Oops…") with an off-brand purple OK button. One message at a time, and nothing points at the field that's wrong. | Inline error under each field (`aria-invalid`, `aria-describedby`), shown when you leave the field and on submit. Server errors go in a form-level `role="alert"` box. |
| S6 | You only find out a username or email is taken after submitting the whole form. | Check availability when you leave the Username or Email field and show it inline. A taken email gets a "Log in instead" link. |
| S7 | After signing up you see a "Good job!" modal, then the login page, and have to type everything again. | Sign-up logs you in and goes to the `redirect` target or the chats, with a "Welcome to Leider chats, {username}!" toast. |
| S8 | Age is `type=number`, so it has spinner arrows and the scroll wheel changes the value. | `type=text inputmode=numeric`. |
| S9 | The password rules are only in the placeholder, which disappears once you type. | A hint under the field: "At least 6 characters." |
| S10 | Mixed copy: "START FOR FREE", "Create new account.", "Already a Member?". | Copy table below. |
| S11 | The button hard-codes `color: white` instead of `var(--on-brand)`, which breaks under `[data-theme=dark]`. | Tokens only. |

### Login
| # | Problem | Target |
|---|---|---|
| L1 | **The inputs have no focus indicator** (`outline: none`, no replacement; probe: outline none, box-shadow none). | `box-shadow: var(--ws-focus)` and a brand border on focus. |
| L2 | The inputs ignore the theme: white background and black text, not `--surface` and `--ink`. | Tokens. |
| L3 | Errors appear as a blocking modal. Focus stays on the button, and the wrong password stays in the field. | Inline `role="alert"` above the button. The password is cleared and focused, and the username or email is kept. |
| L4 | The inputs stay editable while the request is in flight. | `<fieldset :disabled="loading">`. |
| L5 | When the server can't be reached, the message is the raw "Failed to fetch". | "Can't reach the server. Check your connection and try again." |
| L6 | Login and sign-up look like two different products: a 52px heading with icons on one, a 2rem heading without icons on the other, and different paddings. | Both pages use one shared `AuthCard` layout. |
| L7 | No Caps Lock warning on password fields. | A "Caps Lock is on" hint while it's on. |
| L8 | The heading uses the noun "Login", the button says "Log In", and the header says "Log in". | "Log in" everywhere. |

### Log-out and session
| # | Problem | Target |
|---|---|---|
| O1 | Tokens expire after **1 hour**, so active users are logged out every hour. | 7-day tokens (`JWT_EXPIRES_IN = "7d"`). |
| O2 | When a token expires mid-session, HTTP calls fail silently. Only socket events trigger the expiry flow, and the server answers 403 instead of 401 for a bad or expired token. | The server returns 401. A global axios interceptor runs the expiry flow, which returns the user to the same page after they log in again. |
| O3 | Logging out in one tab leaves other tabs looking logged in, with a dead socket. Logging in on one tab doesn't update another tab sitting on `/login`. | Sync tabs through the `storage` event. |
| O4 | The logout and login toasts use the library's default blue and green, which are off-palette. | Toasts themed with palette tokens. |
| O5 | Logout logic is spread around: `Header.disconnect()` calls `clearSession`, pushes the route and shows a toast. | One `logout({ reason })` in `auth/session.js`. |

## Copy
| Place | Text |
|---|---|
| Login heading / sub | "Welcome back" / "Log in with your username or email." |
| Login fields | "Username or email", "Password" |
| Login button (busy) | "Log in" ("Logging in…") |
| Login footer | "New to Leider chats? **Create an account**" |
| Sign-up heading / sub | "Create your account" / "Chat, plan and create together." |
| Sign-up fields | "Username", "Email", "Password", "Age", group "Optional": "What do you do?", "Where do you live?" |
| Sign-up button (busy) | "Create account" ("Creating account…") |
| Sign-up footer | "Already have an account? **Log in**" |
| Field errors | identifier: "Enter your username or email." · login password: "Enter your password." · username length: "Username must be 3–30 characters." · username @: `Username can't contain "@".` · email: "Enter a valid email address." · password: "Use at least 6 characters." · age: "Enter your age (1–120)." · username taken: "That username is taken." · email taken: "That email already has an account." + link "Log in instead" |
| Network error | "Can't reach the server. Check your connection and try again." |
| Logout toast | "You're logged out." |
| Sign-up toast | "Welcome to Leider chats, {username}!" |

## Out of scope (follow-ups)
- **Forgot or reset password.** Needs email delivery on the server, which doesn't exist yet. Worth doing next.
- Rate limiting login attempts (security, not UX).
- Turning dark mode on: nothing sets `[data-theme=dark]` yet. These pages only need to use tokens so they work once it's on.
