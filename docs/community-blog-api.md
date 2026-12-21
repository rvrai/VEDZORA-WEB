# Community blog API: disabled by default

The statically deployed public site is unaffected by this API. This code belongs to the private CMS Worker in `admin/`. Apply `admin/migrations/0002_blog.sql` to a test D1 database before enabling the test environment. The root static Worker does not change. No live Workers, authentication providers, databases or storage are provisioned by this change.

## Identity and deployment contract

- Keep `BLOG_ENABLED=off` by default. For an explicitly provisioned environment: use same-origin routing if possible; only set `BLOG_PUBLIC_ORIGIN` when separating the frontend from the API. It is one exact HTTPS origin (no wildcard).
- `BLOG_AUTH` is a **trusted Worker Service Binding** to a hosted identity-provider verifier. Its `GET https://blog-auth.internal/verify` accepts the established session cookie, Authorization header or Access JWT assertion and returns 401/403 for failed verification. On success return JSON `{issuer,subject,email,email_verified:true,display_name?}`. The verifier must use the chosen provider's established session/JWT verification, including signature, expiry, issuer and audience; do not trust forwarded identity headers or implement own passwords. No actual verifier, hosted flow, provider billing, or credential is enabled by this repository. `BLOG_AUTH_ISSUER` must match the verifier issuer and `BLOG_SIGN_IN_URL` is the provider-hosted create/sign-in entry, both HTTPS.
- `BLOG_OWNER_EMAILS` is a comma-separated list of addresses verified by that exact issuer. A provider-supplied role is not used. No email or provider subject is exposed in a blog response. Use D1 account suspension to block a captured/revoked local identity as needed, in addition to provider-side revocation.
- Mutations require a verified account, exact allowed Origin, and `BLOG_WRITE_LIMITER` Worker Rate Limiting binding. Auth/connect/billing remain explicit release decisions. Browser client must use `credentials:'include'` when allowed; lock down cookies at verifier. Public snapshots remain readable without credentials when enabled; any failure is isolated from static content.
- Storage is an optional injected adapter: `serveBlog(req,env,ctx,{attachments})`, implementing `capabilities(env,actor)`, `list(env,postId,{actor,visibility})`, and `handle(req,env,ctx,{kind,postId,attachmentId,part,actor,draft})`. Upload requests have actor/draft ownership and state checks before dispatch, and the adapter must recheck transactionally when reserving/committing. Public attachment metadata and downloads must independently enforce visibility and not expose internal keys. Production storage, quotas and attachment moderation are separate. With no adapter there are no attachment routes.

## JSON endpoints (`/blog/api`)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/session` | Verified user or null, hosted sign-in URL and role-based capabilities |
| GET | `/posts?cursor=&limit=` | Published summaries; response `{items,next}` |
| GET | `/posts/:slug` | Published post, plain body, counts, viewer_vote and public attachment metadata |
| GET | `/posts/:id/comments` | Visible thread entries, one optional reply level; paginated |
| GET, POST | `/drafts` | List own posts or create an own draft from `{title,body,excerpt}` |
| GET, PATCH, DELETE | `/drafts/:id` | View own, amend a draft/rejected entry, or archive a draft/rejected entry |
| POST | `/drafts/:id/submit` | Move own draft or rejected entry to pending |
| PUT | `/posts/:id/vote` | `{value:1}` like, `-1` dislike, `0` clear; total and current vote returned |
| POST | `/posts/:id/comments` | Create pending plain-text `{body,parent_id?}`; parent must be visible top-level on same post |
| GET | `/moderation/posts`, `/moderation/comments` | Owner review queues |
| PATCH | `/moderation/posts/:id`, `/moderation/comments/:id` | Owner state transition and audit |
| POST, PUT | `/drafts/:id/attachments[/...]` | Adapter handles start/part/complete, when separately enabled |
| GET, PATCH | `/attachments/:id`, `/moderation/attachments/:id` | Optional guarded download and owner review |

Published posts are word-for-word immutable in this pilot; authors can create a new moderated draft for a correction, and an owner can archive the older published post. Comments do not expose pending entries to the public. Render API text as text/data, not raw HTML. `node --test admin/blog-api.test.mjs` uses an in-memory SQLite D1-shaped test adapter and fake verified service binding; no outside services.
