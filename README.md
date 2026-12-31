<div align="center">
  <img src="src/assets/vedzora-wire-monogram.webp" width="180" alt="Vedzora wire-circuit monogram" />
  <h1>VEDZORA</h1>
  <p><strong>Build software your team can rely on.</strong></p>
  <p>Independent software studio &amp; engineering community</p>
  <p>
    <a href="https://vedzora.com/"><b>Live website</b></a> ·
    <a href="https://vedzora.com/blog/"><b>Engineering blog</b></a> ·
    <a href="https://admin.vedzora.com/"><b>Owner Studio</b></a> ·
    <a href="https://vedzora.com/contact/"><b>Contact</b></a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/JavaScript-ES%20Modules-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript ES Modules" />
    <img src="https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-F38020?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Cloudflare Workers and D1" />
    <img src="https://img.shields.io/badge/Firebase-Authentication-FFCA28?style=for-the-badge&logo=firebase&logoColor=black" alt="Firebase Authentication" />
    <img src="https://img.shields.io/badge/License-MIT-00C896?style=for-the-badge" alt="MIT License" />
  </p>
</div>

---

## About Vedzora

Vedzora is a software studio for native Android apps, commerce and systems integrations, and workflow automation. This repository powers the public website, engineering blog and private Owner Studio. The production application is deployed on Cloudflare Workers with Firebase email/password authentication, D1 and KV. It uses pre-rendered HTML as a fast static baseline, a shared server-side renderer for published site content, and lightweight, framework-free JavaScript for interactive features.

The website represents actual services and published content. Work references and testimonials are never populated with invented projects or reviews.

## Features

| Area | What is available |
| --- | --- |
| **Public website** | Responsive homepage, services and detail pages, relevant work, delivery approach, contact, SEO metadata and sitemap. Service finder with a local shortlist. Empty work and testimonial collections do not invent entries. |
| **Design & accessibility** | Vedzora Liquid Glass, navy/emerald/gold wire monogram, compact header, matching hamburger and bottom dock, persistent day/night preference, soft animated circuit section transitions, original pixel-engineer mascot and automatic OS reduced-motion support. |
| **Engineering blog** | Public published articles, verified author accounts, private drafts, rich formatting with code blocks, image attachments, moderation, like/dislike, and two-level comment threads for authenticated readers. |
| **Author workflow** | Email/password signup, Firebase verification link, sign-in and sign-out. Draft save, preview, submission and moderation; neither unpublished posts nor unapproved attachments are public. |
| **Owner Studio** | Separate owner-only admin origin. Edit copy/SEO, reorder and hide homepage sections, manage services and their detail pages, work, approach, testimonials, contact/CTA/footer, and review actual stored inquiries, site comments and blog submissions. Save draft, private preview, publish, revision history and rollback. |
| **Media** | Normal authors may upload a limited number of compressed images; browser compression and backend format/size checks; restricted owner attachments support PDF and UTF-8 text, up to 100 MB. Originals are not retained for images. |

Owner Studio is live in production and uses actual persisted content, not a mock dashboard. Authorized owners sign in using their existing verified identity on the separate admin host. There is no public admin signup. A published snapshot takes effect on the public site; draft changes do not. If no snapshot is published or content storage is unavailable, static public pages remain the fallback.

Public anonymous contact/site-comment submission is **not active** until the separate Turnstile configuration is verified and approved. The contact email link remains available. Authenticated blog comments are separate and supported. Do not interpret an empty private inquiry inbox as evidence of traffic or customer activity.

## Architecture & technical stack

| Component | Technology and responsibility |
| --- | --- |
| Frontend | Semantic HTML, responsive CSS, SVG, vanilla JavaScript and ES modules. No required frontend package runtime or external font CDN. |
| Build | Node.js 22 builds static assets, route-specific metadata, service index and sitemap; Python 3 checks generated markup and internal links. |
| Delivery | Cloudflare Workers serves assets, same-origin blog API, protected Owner Studio and server-rendered published public content. |
| Authentication | Firebase Authentication, Email/Password provider and hosted email verification. Cloudflare manages application sessions; no Google sign-in or Firebase service-account key required for this flow. |
| Persistence | Cloudflare D1 stores application identities, sessions, posts, votes, comments, moderation metadata and versioned site content. Cloudflare KV holds supported attachment bytes under explicit quotas and visibility controls. |
| CI/CD | GitHub Actions runs unit/integration/markup checks then deploys exact protected-branch commits to their isolated environments. |

```text
Browser (public website / verified author)
       │
       ├── HTML/CSS/JS and published content
       └── same-origin /blog/auth + /blog/api
                 │
          Cloudflare Worker ─── Firebase Auth
                 │
                 ├── D1 (app state and revisions)
                 └── KV (approved media, guarded access)

Owner Studio (separate HTTPS origin)
       └── verified owner session → draft / preview / publish / moderation
```

## Live environments

| Environment | Website | Owner Studio |
| --- | --- | --- |
| Production | [vedzora.com](https://vedzora.com/) | [admin.vedzora.com](https://admin.vedzora.com/) |
| Testing | [testing.vedzora.com](https://testing.vedzora.com/) | [admin-testing.vedzora.com](https://admin-testing.vedzora.com/) |
| Staging | [staging.vedzora.com](https://staging.vedzora.com/) | [admin-staging.vedzora.com](https://admin-staging.vedzora.com/) |

Testing and staging are isolated non-production environments, with their own D1, KV and Firebase projects. They are not search-indexed and must not contain real production credentials or customer data. Production author workspace: [vedzora.com/blog/author/](https://vedzora.com/blog/author/).

## Project structure

```text
VEDZORA-WEB/
├── .github/workflows/site.yml      # Validation and protected-branch deployments
├── admin/
│   ├── migrations/                 # Ordered D1 schema migrations 0001–0009
│   ├── blog-api.mjs                # Authenticated community API
│   ├── blog-email-auth.mjs         # Firebase adapter and blog sessions
│   ├── blog-attachments.mjs        # Attachment authorization and storage
│   ├── blog-uploads.mjs            # Upload validation and quotas
│   ├── site-auth.mjs               # Dedicated owner authentication
│   ├── site-owner.mjs              # Owner routes: draft, publish, moderation
│   ├── site-owner-shell.mjs        # Private Owner Studio shell
│   ├── site-content.mjs            # Validated content schema
│   ├── site-public.mjs             # Published snapshots and public routes
│   └── *.test.mjs                  # Backend and security regression tests
├── src/
│   ├── assets/                     # Brand monogram, favicon and static assets
│   ├── site-render.mjs              # Shared managed public renderer
│   ├── liquid-glass.css             # Theme, navigation and soft visual layers
│   ├── design-shell.mjs             # Navigation, theme and real UI feedback
│   ├── service-finder.mjs           # Search and shortlist
│   ├── blog-*.mjs                  # Community client, forms and formatting
│   ├── owner-dashboard.mjs          # Owner Studio client
│   ├── owner-dashboard.css          # Owner Studio styles
│   └── pet.mjs / pet.css            # Original scroll/loading mascot
├── scripts/configure-site-owner.py   # Fail-closed owner configuration
├── docs/                            # Architecture and rollout notes
├── build.mjs                        # Static site and asset build
├── content.mjs                      # Legacy defaults and validation
├── services.mjs                     # Service definitions
├── community-worker.mjs             # Worker entry point
├── wrangler.community.example.toml  # Inactive-by-default configuration template
├── check.py                         # Generated-site integrity checks
└── LICENSE
```

## Getting started

**Requirements:** Node.js 22, Python 3, Git. No Firebase or Cloudflare account is necessary for the static preview.

```bash
git clone https://github.com/rvrai/VEDZORA-WEB.git
cd VEDZORA-WEB
node build.mjs
python3 check.py
python3 -m http.server 8080 --directory dist
```

Visit [http://localhost:8080](http://localhost:8080). The default preview is non-indexable. To render the community frontend locally:

```bash
VEDZORA_BLOG_COMMUNITY=1 node build.mjs
python3 check.py
```

A static local server cannot perform real signup, storage, moderation or Owner Studio API operations. The fully integrated stack requires isolated Worker bindings and a test Firebase project. Do not use live production users or secrets in local tests. On PowerShell, set the environment variable as `$env:VEDZORA_BLOG_COMMUNITY = "1"` before running the build.

### Build and verify

```bash
node --check build.mjs
node --test admin/worker.test.mjs motion.test.mjs service-finder.test.mjs pointer-motion.test.mjs blog-ui.test.mjs blog-format.test.mjs blog-photo.test.mjs admin/blog-api.test.mjs admin/blog-uploads.test.mjs admin/blog-attachments.test.mjs admin/blog-email-auth.test.mjs admin/site-owner.test.mjs
VEDZORA_BLOG_COMMUNITY=1 node build.mjs --production
python3 check.py
```

The production build generates canonical URLs and sitemap for the real production domain. The command builds files only; it does not deploy, send email, or activate services. Generated `dist/` assets exclude private server source and configuration.

## Security and privacy

- Verified Firebase email identity is required for account access. The backend independently enforces authorization, role permissions, resource ownership, exact origins and rate limits. Public author and owner sessions are separate; the owner host uses a short-lived host-only Secure/HttpOnly/SameSite=Strict session cookie with server-side hashed token storage, and the public blog uses secure HttpOnly application session and refresh cookies. Sign-out and expiry are enforced server-side. Credentials and tokens are not put into client local storage.
- D1 changes use parameterized statements and guarded transitions. Login attempts have durable rate-limit budgets; duplicate submits and stale revisions are guarded server-side. Content is typed/validated and rendered as escaped text, not arbitrary HTML or executable script.
- Uploads are constrained by role, file type, size, storage budget and explicit publication/approval. Images are compressed before upload and validated server-side; these initial safeguards are **not** a comprehensive malware scanner or a guarantee of detecting concealed payloads.
- Protected workspace and owner resources are non-indexable and not publicly exposed as assets. Public marketing pages have canonical metadata, robots/sitemap and security headers; test environments are noindex. Private previews are no-store/noindex and do not execute arbitrary content.
- Browser local storage records the visual theme and service shortlist for convenience. Authenticated application data and session records exist in the isolated Cloudflare/Firebase services. Do not commit provider credentials, API tokens, database IDs, personal account data, session records or generated secret-bearing configuration.

## Configure an isolated deployment

Use [the inactive-by-default Worker template](wrangler.community.example.toml), the [Owner Studio rollout guide](docs/site-owner-rollout.md) and the [community API contract](docs/community-blog-api.md) when setting up a separate environment. The template uses placeholders, not production credentials.

1. Provision the approved Cloudflare Worker, its own D1 database and KV namespace, and the associated exact HTTPS public/admin custom domains. Keep all environment resources separate; do not copy real production records to test.
2. Apply ordered D1 migrations from `admin/migrations/`, through `0009_site_owner.sql`. Check the current schema and recovery availability before applying each missing migration; do not blindly replay prior ALTER statements. Migration 0009 adds owner sessions, revisioned content state/history and audit triggers.
3. Configure Firebase Email/Password and standard hosted verification for the isolated project. Allowlist only the approved site/admin domains. Keep provider project configuration, scoped Cloudflare deployment credentials and verified owner allowlist in the appropriate protected environment secret/variable configuration; never in commits or public documentation.
4. Supply the exact environment Worker bindings, public origin, Firebase configuration, media quota/bindings and owner readiness/schema attestation. The owner configuration script requires schema 0009 and the matching authorized admin origin before enabling the studio. Anonymous public submissions are a separate gated capability and remain off until Turnstile is configured and tested.
5. Validate with disposable test owner/member accounts, real browser layout checks and the relevant unit/integration suite. Do not activate production from a feature branch.

The current implementation is designed to operate within the configured free-tier services; rate limits and storage quotas are deliberate. This is not a promise of unlimited free usage. No paid fallback is enabled automatically.

## Release & deployment workflow

```text
feature branch / PR
      ↓ squash + green checks
testing → verified isolated deployment
      ↓ protected promotion PR + squash
staging → verified isolated deployment
      ↓ approved protected promotion PR + squash
production → live deploy + canonical / authorization smoke checks
```

GitHub Actions ([site.yml](.github/workflows/site.yml)) checks both static and community builds, tests the backend and UI logic, and verifies generated pages, links, metadata and security contracts. Pull requests do **not** deploy. Only the intended protected branch and approved environment readiness gates permit its deployment. Promotions use squash merges; where ancestry differs after repeated squashes, verify the exact source and target content trees before promotion.

The production public site has a verified community deployment and Owner Studio. Static fallback remains available for recovery; no new environment should be enabled simply by copying source. For rollback, prefer restoring a previous valid published revision or disabling the relevant feature gate and deploying a reviewed known-good commit. Do not restore an entire live D1 database casually or change mail DNS during a site rollback.

## Current limitations

- Anonymous public inquiry/site-comment form submission is intentionally disabled pending Turnstile verification; visitors can contact Vedzora via the direct email link.
- Published work references and testimonials require real approved content. Empty collections are intentionally honest.
- Blog article and attachment publication is moderated. Upload types, count/size and quota limits are deliberate. Large storage is not a general-purpose backup system.
- Owner Studio manages validated content and supported lists/order/visibility, not arbitrary scripts, page HTML, dependency installation, domain changes or production secrets. Video, arbitrary executable uploads and unrestricted file storage are not provided.
- Earlier documents describing static-only or disabled-by-default rollout phases are historical implementation guidance. This README and the current gated workflow describe the current deployed application.

## Help Us Build New

If Vedzora's public engineering notes and tools have been useful, you can voluntarily support independent development. Public access does not depend on payment.

<a href="https://vedzora.com/#support"><img src="src/assets/upi-support.png" width="180" height="180" alt="UPI payment QR for voluntary support" /></a>

**UPI (India):** `rvrai1998@oksbi` · **Recipient:** RAJ VAIBHAV RAI

Choose any amount and verify the recipient name in your UPI app before paying. [Support page](https://vedzora.com/#support).

## License & author

Released under the [MIT License](LICENSE), copyright © 2026 Raj Vaibhav Rai. Retain the copyright and license notice as required by the license. Vedzora's branding and third-party services remain subject to their applicable rights and terms.

<div align="center">
  <b><a href="https://vedzora.com/">VEDZORA</a></b> · Design · Build · Verify<br/>
  Maintained by <a href="https://github.com/rvrai">Raj Vaibhav Rai</a>
</div>
