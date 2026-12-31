# Public cover delivery budget
Published approved cover photos have a bounded independent 150/60s per-IP
limiter. The ordinary listing/API/attachment budget remains 120/60s. Only
the current approved published WebP cover is eligible; no cache/revocation or
authorization changes are introduced.

Cloudflare defines shared counters by both namespace ID and key. We use stable
project/environment-specific positive integer IDs (staging 879853183, testing
519241545, production 284447439), derived from SHA-256 of the fixed repo name
and environment, plus a hashed key prefixed by the exact project and configured
HTTPS public origin. This avoids relying on account-wide Worker enumeration
with incomplete pagination; it is collision-resistant, not an account-wide
namespace reservation. Distinct keys do not share counters even if a namespace
ID coincides elsewhere. Never rotate these IDs per deploy. No general rate
limit or paid quota is bypassed. Existing worker/free quotas still apply.

Docs: https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
