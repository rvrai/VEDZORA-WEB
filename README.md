# Vedzora website

Seven pre-rendered pages. Node 22 builds the site, but the host serves plain static assets; visitors do not need a server, database, font CDN, or framework runtime.

- `node build.mjs`: private preview with noindex.
- `node build.mjs --production`: public files, canonical URLs and sitemap for vedzora.com.
- `python3 check.py`: check pages, links, assets, metadata and contact form markup.
- Contact uses email drafts in the visitor's mail app, not a server submission. There is a direct email link if scripts or the default mail app are unavailable. No analytics, cookies, or form database.

## CI and hosting

The GitHub workflow validates both builds, uploads the production artifact, and only deploys on an explicit production action from main. To activate deployment, create a Cloudflare Pages Direct Upload project and configure the GitHub production environment with a limited deployment token, account ID and Pages project variable. Prefer a GitHub environment approval gate if available. The workflow does not configure the DNS or mail records.

For an initial domain setup without moving nameservers, start with the www subdomain using the deployment host's verified CNAME target; inspect the apex separately. Before a nameserver change, copy and verify MX, SPF, DKIM, DMARC and other existing records. Registrar access and activation are separate from building the site. Verify the deployed HTTPS and security headers on the final domain before release.

Public content remains static even if a future contact API or database reaches its limit. If one is introduced, route it separately and keep direct email as fallback. Add validation, scoped permissions, abuse controls and contact-retention rules before taking visitor data server-side.
