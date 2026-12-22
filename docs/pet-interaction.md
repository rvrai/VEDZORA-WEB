# Original Vedzora pixel engineer interaction

A tiny original navy/emerald/gold pixel technician is rendered as an inline SVG, not a third-party mascot, raster asset, game character, or package.

- One decorative instance on every site page. Anchored near the lower/right corner clear of the central dock on desktop, above it on narrow viewports with reserved bottom clearance. The anchor avoids actual form, button, text, dock and dialog surfaces; the sprite is pointer-events none, nonfocusable and aria-hidden.
- Scroll movement is based on actual document scroll offset, direction and range. The rope phase is derived from the normalized real scroll progress. The arm/feet step only while scrolling, cease 150 ms after the latest actual movement, and have no autonomous idle loop.
- Login/signup: the same sprite moves into a dedicated decorative slot at the right side of the already-disabled submit button only while the real shared form sets `aria-busy=true`. An indeterminate track (not a percentage) reflects that state. The rope/arm pulls while the request is pending, and the mascot returns to its corner when the same actual state settles. No timers, animation callbacks or fabricated percentage govern authentication/request completion.
- Reduced-motion: no travel, bounce, loop, shimmer, or scroll pull; the small decorative character and genuine busy label can remain static. One character, no additional auth requests, cookies, local storage, tracking, paid services or proprietary asset.
- Follow-up draft depends on #9 and #8. Test desktop/mobile visual collision and scroll, signup/sign-in real success and failure, fast request and reduced-motion before acceptance. Do not merge pending the parent testing/staging/production workflow.
