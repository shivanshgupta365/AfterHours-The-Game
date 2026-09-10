# AFTERHOURS V2 design QA

Final visual pass: 2026-09-10. The supplied floating-city signal, confirmation-error, and login screenshots are the visual and journey source of truth. The original floating city and QR experience remain intact; the work in this pass changes routing, auth continuity, responsive fit, and theme behavior rather than redesigning the composition.

## Reviewed evidence

- Desktop reference comparison: `qa/design-comparison.png` combines the approved 1440×900 composition with the built game. The objective, city-first hierarchy, district inspector, restrained night palette, and identity/status header remain aligned with the supplied references.
- Landing: `qa/v2-landing-1440.png`, `qa/v2-landing-390.png`, and local 320×568 browser capture. The floating city, role story, and campaign form were preserved. No page-level horizontal overflow was measured at 320 or 390.
- Poster and QR: `qa/v2-poster-390.png`, `qa/v2-poster-qr-390.png`, and local 320×568 captures. The QR studio occupies exactly the mobile viewport, keeps a 278×278 scannable QR at 320px, and exposes 44px controls without changing the poster composition.
- Game HUD: a temporary data fixture rendered the production `CityHeader`, `FirstShiftObjective`, `RadialCityMap`, `MobilePrimaryAction`, `DistrictSummary`, `CommandDeck`, and `HintControl`, then was removed. Captures at 390×844 and 320×568 are stored locally as `qa/v2-game-hud-390.png` and `qa/v2-game-hud-320.png`.
- First-screen reference: `/var/folders/2p/v7ztgvqn4sdd2qxr_8cd_7h80000gp/T/TemporaryItems/NSIRD_screencaptureui_RxNhwp/Screenshot 2026-09-10 at 11.40.48 AM.png` (2880×1800 @2x), normalized to a 1440×820 content viewport for comparison with `/tmp/afterhours-root-1440x820.png`. The built root preserves the same floating-city composition, Architect signal, and Dusk / Stable / Critical opening state.
- Auth references: `/var/folders/2p/v7ztgvqn4sdd2qxr_8cd_7h80000gp/T/TemporaryItems/NSIRD_screencaptureui_BCFoSu/Screenshot 2026-09-10 at 11.42.35 AM.png` and `/var/folders/2p/v7ztgvqn4sdd2qxr_8cd_7h80000gp/T/TemporaryItems/NSIRD_screencaptureui_Tv5n6F/Screenshot 2026-09-10 at 11.43.13 AM.png`. The completed login and recovery captures are `/tmp/afterhours-login-390x844.png`, `/tmp/afterhours-callback-390x844.png`, `/tmp/afterhours-login-320x568.png`, and `/tmp/afterhours-callback-320x568.png`.
- Final production-preview capture: `/tmp/afterhours-final-root-1440.png`. A fresh preview at 1440×900 confirmed the floating city is served at `/`; separate 390×844 and 320×568 checks confirmed no horizontal overflow in the opening, login, or callback states.

## Comparison history

- P1 — `/` previously opened the long-form marketing page instead of the requested signal. Fixed by making the interactive floating-city poster the root and preserving the long-form page at `/landing`.
- P1 — the callback could exchange the same PKCE code twice and surfaced raw verifier/framework text. Fixed with one explicit, deduplicated exchange, documented `token_hash` verification support, and a player-facing recovery state.
- P1 — unauthenticated login could inherit an unrelated operating-system light theme. Fixed with a dark night-city default and role-linked accents; explicit light and system choices remain available.
- P2 — role and return-path context could be lost across an email handoff. Fixed by carrying sanitized `role` and `next` values in the callback URL and retaining them until successful confirmation.
- Post-fix comparison — the first screen matches the supplied city composition and palette; auth screens retain the same background and selected-role accent. Visible mobile actions meet the 44px target gate at 390×844 and 320×568.

## Mobile acceptance

| Gate | Result |
| --- | --- |
| 320px and 390px horizontal overflow | Pass: document width equals viewport width on all public routes and the production-component HUD fixture. |
| Touch targets | Pass: visible links, buttons, inputs, map districts, zoom controls, and drawer controls measured at least 44px in the tested mobile states. The landing honeypot is intentionally non-visible and excluded. |
| Game map usefulness | Pass: the radial city uses a centered, crop-safe mobile scale with bounded horizontal pan. District hit regions measure above 44px and labels remain separated. |
| Header identity | Pass: full AFTERHOURS wordmark, account callsign, active character, home sector, five metrics, and proportional bars fit at 320px. |
| Objective and district hierarchy | Pass: the objective becomes a full-width anchored sheet before the map; the primary action and selected-district sheet follow without covering the playfield. Objective copy is no longer line-clamped. |
| Zoom and gestures | Pass in component/source QA: visible Zoom Out, Zoom In, Fit, and Inspect controls; bounded pinch/pan; double-tap/double-click reset; page-scroll separation. Physical-device gesture QA remains a release check. |
| Reduced motion and themes | Pass in source and public-route browser QA. Authenticated account persistence is wired; signed-in cross-device proof awaits deploy-time Supabase configuration. |

## Residual release checks

- Configure the documented Supabase `token_hash` email templates and redirect allowlist before cross-browser/device production email QA. Same-browser PKCE confirmation is implemented in source; the hosted email template is an external project setting.
- Run the same game states with a verified staging account, including the profile editor, every operations drawer, light mode, reduced motion, and real touch gestures.
- Re-run the 50-client room soak and cross-room isolation suite against staging.
- Compare a fresh authenticated 1440×900 game capture after staging is credentialed; the current combined comparison remains the approved pre-authenticated baseline.

No generic redesign or replacement hero was introduced during this pass.

final result: passed
