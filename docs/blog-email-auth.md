# Native Firebase email-link sign-in (optional; disabled)

The static public Worker stays independent. The separate community Worker hosts `/blog/`, `/blog/auth/` and `/blog/api/` on one HTTPS origin. Posts, comments, votes, uploads and app session records stay with Cloudflare. No Firestore, Firebase Storage, SMS, OTP-entry form, Google/Social Sign-In, custom action handler, custom SMTP, or Admin service-account key is needed here. No project, credentials, account or email is provisioned by the code.

## Owner-approved Spark staging setup

1. If approved, create a dedicated Firebase project on **Spark** (no billing account/upgrade). Enable **Authentication > Sign-in method > Email/Password**. Leave Google, anonymous and phone sign-in off. Enable email-enumeration protection where available. Do not enable Firebase Hosting, Cloud Functions, Firestore or Storage for this flow.
2. Use Firebase's **built-in hosted verification email template and handler**. Signup requests one verification email through the Firebase Auth API. No verification code is collected by Vedzora and the browser does not need to contact Auth APIs directly. A correct password does not start a Vedzora session until Firebase reports `emailVerified=true` from account lookup.
3. Optional only: allowlist the exact site host under Firebase Authorized Domains and set `BLOG_FIREBASE_CONTINUE='on'` to add the fixed `/blog/author/` return link. Default off uses the Firebase-hosted action page without a custom redirect. No client callback/redirect destinations are accepted.
4. Use a Firebase Web API key tied to this project and restricted to the required Identity Toolkit API. Keep the Worker variable out of source control. Firebase may include this public Firebase app identifier in its native email action links; it is not a service-account key or substitute for authentication. Ensure Firebase's own abuse protection/rate limits and Spark limits remain in force. No billing assumption should be made if plans change.
5. Apply `admin/migrations/0004_blog_email_auth.sql` only to the test D1 database. Configure `BLOG_FIREBASE_PROJECT_ID`, `BLOG_FIREBASE_API_KEY`, `BLOG_AUTH_LIMITER`, and exact same-origin `BLOG_PUBLIC_ORIGIN` on the optional Worker. Keep `BLOG_ENABLED` and `BLOG_NATIVE_AUTH_ENABLED` off until separately approved. A Cloudflare Rate Limiting binding applies guessed-account/IP throttles; D1 enforces a shared UTC budget of 35 signup/resend email attempts, configurable to 1–80. No automatic paid fallback. Normal blog writes still require the separate `BLOG_WRITE_LIMITER`.
6. Wire `createEmailAuthVerifier(env)` to the internal `BLOG_AUTH` contract, `emailAuthIssuer(env)` as `BLOG_AUTH_ISSUER`, and `BLOG_SIGN_IN_URL` to the site's local `/blog/author/`. Do not expose the internal verifier publicly. Unit tests use fake Firebase provider responses and real in-memory SQLite. Only test provider setup, one verified account, and real outbound mail with separate authorization; nothing was activated here.

## JSON routes

- POST `/blog/auth/signup` with `email`, `password`: generically returns 202 `{ok:true,next:'check_email'}`. A successful signup never starts an app session.
- POST `/blog/auth/login` with `email`, `password`: verified accounts get `{ok:true}` plus a fresh opaque app cookie. Valid password but unverified email gives 403 `{error,code:'email_not_verified'}` and no cookie. Invalid credentials are 401 with a generic error.
- POST `/blog/auth/resend` with `email`, `password`: explicit credential-gated recovery if the original link expires or send failed. Sends only for a matching unverified account and under the same shared email budget. Never creates an app session, and login never sends automatically.
- POST `/blog/auth/logout`: revokes that app session and clears the cookie. All routes require the exact secure same-origin and do not expose CORS. No `verify` or `callback` route.

Firebase passwords are never stored in D1 or returned to the browser. Provider ID and refresh tokens are not sent to the browser or stored; ID token is only passed back to Firebase for verification-mail and account lookup. The first-party `__Host-` cookie is Secure, HttpOnly and SameSite=Lax; only its digest, session expiry and provider-verified identity are stored in D1. An immediate administrator suspension requires revoking local app sessions or suspending the local blog account; provider-only revocation otherwise does not shorten an already-issued app session. Default app TTL 8h, configurable from 15 minutes to 24h. No mail or production auth was tested.

Tests: `node --test admin/blog-email-auth.test.mjs`.

References: [Firebase Auth REST](https://firebase.google.com/docs/reference/rest/auth), [Verification email templates](https://firebase.google.com/docs/auth/custom-email-handler), [Firebase Auth limits](https://firebase.google.com/docs/auth/limits), [Firebase client API keys](https://firebase.google.com/docs/projects/api-keys).
