# AFTERHOURS V2 design QA

Final visual pass: 2026-09-09. The imported floating-city landing and interactive QR poster remain the visual source of truth. Product work on those pages was limited to responsive fit, accessible target sizing, and the signed role/account handoff.

## Reviewed evidence

- Desktop reference comparison: `qa/design-comparison.png` combines the approved 1440×900 composition with the built game. The objective, city-first hierarchy, district inspector, restrained night palette, and identity/status header remain aligned with the supplied references.
- Landing: `qa/v2-landing-1440.png`, `qa/v2-landing-390.png`, and local 320×568 browser capture. The floating city, role story, and campaign form were preserved. No page-level horizontal overflow was measured at 320 or 390.
- Poster and QR: `qa/v2-poster-390.png`, `qa/v2-poster-qr-390.png`, and local 320×568 captures. The QR studio occupies exactly the mobile viewport, keeps a 278×278 scannable QR at 320px, and exposes 44px controls without changing the poster composition.
- Game HUD: a temporary data fixture rendered the production `CityHeader`, `FirstShiftObjective`, `RadialCityMap`, `MobilePrimaryAction`, `DistrictSummary`, `CommandDeck`, and `HintControl`, then was removed. Captures at 390×844 and 320×568 are stored locally as `qa/v2-game-hud-390.png` and `qa/v2-game-hud-320.png`.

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

- Run the same game states with a verified staging account, including the profile editor, every operations drawer, light mode, reduced motion, and real touch gestures.
- Re-run the 50-client room soak and cross-room isolation suite against staging.
- Compare a fresh authenticated 1440×900 game capture after staging is credentialed; the current combined comparison remains the approved pre-authenticated baseline.

No generic redesign or replacement hero was introduced during this pass.
