# Vedzora CMS and inquiry Worker

The public site never needs this Worker or its D1 database to render. The Worker is a separate, opt-in origin (for example cms.vedzora.com) without a Static Assets binding. Do not expose its admin endpoints without Cloudflare Access; the Worker also rejects requests lacking authenticated Access context, the configured audience and the explicit admin allowlist.

## Setup, not part of the preview deployment

1. Create a D1 database; copy wrangler.example.jsonc to the ignored admin/wrangler.jsonc and set only the new database ID. Apply migrations against a staging database first, then use the approved remote migration command and verify schema before deploying the Worker.
2. Use Cloudflare Access to protect the exact /admin and /admin/* routes on the Worker custom domain. Configure the app audience as ACCESS_AUDIENCE and admin allowlist as ADMIN_EMAILS in Worker configuration. Do not make the entire API origin require an interactive Access session: /public has its own narrow limits.
3. Public submissions start off. Set a Cloudflare Rate Limiting binding, configure Turnstile for the exact public site hostname, set its secret on the Worker only and expose only the site key to the build. Set PUBLIC_ORIGIN to the exact site origin. Then enable PUBLIC_SUBMISSIONS. Do not disable verification to make the form work.
4. Configure the public build vars VEDZORA_SNAPSHOT_URL, VEDZORA_API_ORIGIN and VEDZORA_TURNSTILE_SITE_KEY. If a published snapshot is missing or unavailable, production build fails and the current site stays online. Publish the first content snapshot before setting the snapshot URL.
5. Run a staging deploy. Verify unauthenticated and incorrect-audience users fail closed, a same-origin admin can update draft/snapshot, private inquiries never appear in public responses, Turnstile/limits reject invalid submissions, and a snapshot deployment leaves the old site available if the build fails. Never enter real customer data during testing.
6. By default, comments enter a review queue. AUTO_PUBLISH_COMMENTS can be turned on for CAPTCHA-verified comments after choosing the tradeoff; CAPTCHA and rate limiting are not moderation. The public list stays hidden while empty. Only approved display names and bodies are returned; no inquiry email or IP is stored with public comments. Set a retention policy and Access roles before public launch.

Publishing from the admin panel writes a versioned snapshot, then a production build consumes it. The production GitHub deployment is an explicit action from main. Comments can appear without a site rebuild when the API is configured. If the Worker or database is unavailable, pages, service information and direct email remain online; only admin edits and server-side submissions are affected.

## Checks

`node --test admin/worker.test.mjs` covers fail-closed auth, wrong audience/users, dashboard content, cross-origin mutations, closed public submissions, published-only data, approved-comment fields, and content validation. It uses test doubles, not a live D1 or Cloudflare Access integration.
