# ADR — Vedzora precision cards, companion V2 and cursor scout

**Base:** exact current production commit d0d1bd308f6d6be7734c9cdcead4c50b2b65904e2dfd3b5b9b741a94bf827cc0;
source tree SHA-256 26b645a20547ec8b8dfd02f9b2056c0352601dfcbe757c5bfb0c97d5578b7d2d.
This is an isolated local candidate; no production writes or deployments.

**Intent and boundaries:** apply the polished card depth and restrained motion the
owner approved on his portfolio while retaining Vedzora's navy/emerald/gold identity,
wire-only circuit monogram, current layout/routes/content and honest empty work state.
No content records, owner/admin routes, auth, API/security headers, storage, third-party
services, fonts, external assets or dependency changes. No paid resources.

**Decision:** layer fine edge/shading and real hover/focus response onto the existing
service, proof and approach surfaces rather than redesigning their information layout.
Use one original articulated SVG pet shared by the static and managed renderers, with
an optional companion-only footer toggle persisted as a local browser preference
(no global motion setting). Pet movement stops during actual scroll; on 220 ms of
scroll idle, it identifies a visible card edge and lands only if bounded and clear
of interactive/text surfaces. If no safe card edge exists, retain the prior unobtrusive
corner fallback. The existing auth-driven busy slot still reflects actual aria-busy
instead of a fake completion percentage. Articulated hands, feet, eyes and head
animate in a finite burst after scroll settles. Honor reduced-motion and hide
decorative travel during scrolling, dialogs and user interaction.

The already shipped ten-particle, sampled cursor scatter remains in place.
Add exactly one fine-pointer starship/scout with a finite sampled chase/tail effect:
no requestAnimationFrame loop, no custom native cursor replacement or touch tracking,
no continuous wallpaper animation, and no activity in forms, nav and dialogs. Clear
it at inactivity, hidden page, pointer leave, reduced-motion or pagehide. CSS tint and
edges, rather than more blur, achieve surface depth.

**Alternatives:** WebGL/3D scene rejected (cost, motion budget, unnecessary dependencies);
recreate the portfolio design wholesale rejected (Vedzora's distinct identity and
published content). The pet is an original shaded SVG character, not a 3D engine.
Tradeoff: its safe bounded landing is shorter than an exaggerated across-screen jump;
it never obscures controls at rest.

**Verification:** run all 87 Node tests, static and community build/check and shared
renderer parity tests. Before any release, require real desktop/mobile browser
interaction and visual QA, day/night, reduced motion/optional disable, auth loading,
tab visibility, navigation/focus, and performance measurement through approved
existing testing/staging gates. If an actual browser is unavailable, label
the preview as not browser-verified. Do not deploy independently. Rollback: discard
candidate patch; unchanged production source remains the rollback reference.

## V3 feedback — portfolio as maximum design reference

- Tactile portfolio reference uses charcoal/porcelain material, directional upper-left light, restrained shadows and genuine edge contrast; Vedzora maps that pattern to midnight-navy grayscale-adjacent panels in dark mode and porcelain-blue gray in day mode, retaining the real wire-only emerald/gold monogram asset unchanged.
- The animated circuit frame is the material benchmark. Its quiet top-to-bottom gradient, one-pixel edge, soft shadow and one-rem radius recur on individual service cards, approach steps, work/proof/contact/blog cards and finder. No invented content or new work. Existing card hierarchy and responsive grids remain.
- Header, menu and bottom dock use the same material and restrained neutral active state, rounded silhouette, consistent spacing. Existing hamburger, theme, route labels, focus rings, and 44px hit-targets remain. No menu search feature.
- Background glow washes are reduced to approximately 3–6% brand accent in CSS color values, decorative chapter lines reduced in opacity; status/action colors and the logo retain their established colors. Native circuit hover tilt is now capped at 2°/3°, rather than 4°/5°; no scroll-follow camera movement or text distortion. Pointer scout and sparks use desaturated accents; their bounded lifecycle and reduced-motion gates remain.
- Not browser-verified: visual match, contrast, mobile card rows, routes/auth, pointer behavior and real performance require the existing real-browser QA release gate. No deployment, push, remote build, new service or spend.

## V4 — dark-only approved-feedback revision

V3 day mode stays untouched; every new CSS selector is explicitly restricted to the dark/default theme. Directly match the approved portfolio's actual charcoal #22262e canvas, #242932 panel, #42474e fine edge, #f5f7f8 text and #bcc3ca secondary text. Keep quiet surface depth using the same material on menu, dock and all card groups. Replace saturated action fills with pale sage/silver and retain the original wire asset and brand tokens. Existing green/gold semantic statuses and circuit paths remain. Auth behavior and focus targets are not changed. No remote changes or spend.

## V4 tactile control follow-up — exact source port

The user clarified that the white background, not all previous light-mode controls, was approved. Retain #e8eeef day canvas; apply the same tactile controls in both themes. References inspected: portfolio-admin-theme-v1 and portfolio-mascot-preview have identical TactileTheme.css (SHA256 c8abb37b11346a7c5820a75b0c6e6b01ff5391576618f8868e452e296c58fd38) and Navbar.jsx (SHA256 de9d624ceb252903dc2a5c74e3b9460a55136f0e8d0e66d1845df5115b49c8cb).

| Trait | Portfolio reference | Vedzora V4 implementation |
|---|---|---|
| Dark canvas / panel / tiles / edge | #22262e / #242932 / #272c33 / #3b4149 | identical material tokens |
| Light canvas | #e2e7e4 | retain approved V3 #e8eeef, existing day panel #eef2f3 |
| Large raised surface | 9px 13px 25px #050608bb, -6px -6px 19px #2c303353, inset 1px 1px 1px #ffffff1c, inset -1px -1px 1px #0000006b | exact dark and light shadow stacks copied |
| Small raised control | 4px 6px 10px #050608aa, -3px -3px 7px #31353a66, inset 1px 1px 1px #ffffff21 | exact dark and light stacks copied |
| Pressed | inset 3px 4px 6px #050608b0, inset -2px -2px 5px #34383d80 | exact dark and light stacks copied |
| Menu | 30px shell, 12px tile, 22px drawer, 9px/13px shell padding, 13px drawer padding, 10px gap | same shell/drawer/tile geometry; retain route and mobile dock, ≥44px controls |
| Motion | 0.18s transitions, -1px hover, +1px press | identical, reduced-motion no transforms |
| Active | 5px coral dot and inset state | 5px Vedzora emerald dot and inset state |
| Focus | 2px outline; 3px offset | identical, adapted brand accent |
| Icons | 17px width/height, 1.75 stroke | identical geometry; original Vedzora icons retained |
| CTA | short raised shadow plus inset highlight; coral fill | same shadow and tactile geometry; dark muted sage/light approved green |

Branch-only synthetic workflow prepared for exact branch review/vedzora-tactile-v4, no deploy job, no secrets, local-only network in browser, static asset and screenshot QA. Not pushed, triggered or browser-verified. 89 local unit tests and 8/9-page checks passed. The concept sheet is a schematic, not actual browser rendering.
