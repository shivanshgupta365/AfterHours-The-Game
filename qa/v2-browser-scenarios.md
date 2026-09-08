# AFTERHOURS V2 browser acceptance scenarios

Run every release candidate against a fresh staging database and a Vercel preview. Preserve screenshots, console output, network failures, build SHA, database identity, and the test account type. Never run destructive scenarios against production.

## Viewport matrix

| Viewport | Required evidence | Layout gates |
| --- | --- | --- |
| 1440×900 | Landing hero, poster/QR, lobby, tactical game, street view, each drawer, store, guide, admin | Header remains readable; objective stays top-left and district inspector bottom-right; both leave the selected district and primary action visible; no page-level horizontal overflow. |
| 768×900 | Landing roles, lobby room card, tactical game, inspector, profile, leaderboard, guide | Header may wrap once; no clipped metrics; inspector and objective do not overlap; every modal fits without two-dimensional scrolling. |
| 390×844 | Full onboarding, QR claim, lobby, tactical map, district actions, profile QR, chat, store | Touch targets are at least 44×44px; safe-area padding is present; map remains useful rather than thumbnail-sized; bottom sheets can be dismissed; no building label collides with another label/control. |
| 320×568 | Login, lobby-full queue, game header/map/action, offline/error states | No horizontal overflow; callsign and metrics truncate gracefully; primary action, hint control, zoom controls, and sheet close control remain reachable without browser zoom. |

Capture both dark and light modes at 1440×900 and 390×844, plus reduced-motion at 390×844.

## Public-route smoke refreshed 2026-09-09

A local Chromium run against commit `1943c4c8be7b` exercised `/`, `/poster?role=medic&utm_source=qa`, `/guide`, `/store`, `/privacy`, `/terms`, `/refund`, `/moderation`, and the missing-profile state at all four viewports. `/lobby`, `/game`, and `/admin` correctly redirected signed-out users to `/login` with a same-origin encoded `next` path.

- All 36 public route/viewport combinations had zero page-level horizontal overflow, including `/moderation` at 320×568.
- The favicon is declared and its static route gate passes.
- Targeted CTA/button checks clear the 44px minimum. Full link hit-area, screen-reader, contrast, and authenticated game audits remain open.
- The named Maincloud staging database is `afterhours-v2-staging-0909`. The Vercel preview is READY at `https://afterhours-qzwyacoiq-shiz7s-projects.vercel.app`; its build completed 2,499 modules in 59 seconds. Authenticated `vercel curl` returned HTTP 200 for all product routes and `/api/health`. Deployment Protection remains enabled, so this is not anonymous/public reachability evidence.

## End-to-end scenarios

1. **Anonymous route boundary**
   - Open `/game`, `/lobby`, `/store`, `/operator/test`, and `/admin` without a session.
   - Public landing, poster, guide, and safe operator profile render; protected routes redirect to `/login` with a validated same-origin return path.
   - No private SpacetimeDB table subscription or admin payload appears before authentication.

2. **Landing → poster → account → lobby → game**
   - Select each of the five roles on `/`; retain campaign and UTM parameters through `/poster` and login.
   - Verify the exact chosen role/character survives callback and is displayed in lobby and profile.
   - Reject unknown role, external return URL, oversized UTM, and malformed campaign inputs without breaking the journey.

3. **Guide opens as a real page**
   - Activate Guide from landing, lobby, and game using pointer and keyboard.
   - It opens `/guide` in a new tab with `noopener`; the original live game remains connected and usable.
   - Completion syncs to the account and is retained across another browser profile.

4. **QR claim and public profile**
   - Generate a QR for each free character, decode its URL, sign in, and claim it once.
   - Verify expiry at 15 minutes, replay rejection, concurrent double-claim rejection, wrong-account behavior, and safe recovery from an expired QR.
   - Scan the permanent profile QR while signed out and confirm that email, payment data, full identity, and private inventory are absent.

5. **Five-room capacity**
   - Admit 50 unique identities concurrently and confirm five rooms of ten; client 51 receives a queue state with no partial player rows.
   - Reconnect, open a second tab, accept an invite, disconnect, leave, and re-enter. One identity must consume one slot and retain its sticky room.
   - Ensure room-local world, tile, blackout, trade, and presence updates never cross into another room; global chat may cross rooms.

6. **Character balance and entitlement**
   - Equip each free character and exercise its role action.
   - Premium characters remain previewable but unequippable without entitlement; forged client arguments do not bypass ownership.
   - For every premium character, measure the advertised +10% effect and matching −10% trade-off server-side; rewards and victory score remain unchanged.

7. **Hints**
   - New account starts with three charges; trigger all three and verify contextual but deterministic answers.
   - A fourth use is rejected server-side. Each charge returns separately at exactly one hour; clock changes and reconnects do not alter cooldowns.

8. **Responsive map and drawers**
   - Select edge and central districts with long building/operator names in all four viewports.
   - Exercise buttons, keyboard shortcuts, pinch, pan, double-tap reset, and Fit at min/max zoom.
   - Open Operative Reserves, Leaderboard, Market, Inventory, and District Actions. Escape, scrim, close button, and mobile swipe dismiss them and return focus to the opener without navigation.

9. **Admin boundary**
   - Test signed-out, verified non-admin, each of the two admins, unverified matching email, stale grant, wrong password, rate-limit, and eight-hour expiry.
   - Admin data never reaches unauthorized clients. Rotation of a password invalidates the old value. Audit events are append-only and contain the acting account.
   - Regress both implemented moderation choices: the 15-minute temporary lock and three-day extended lock.

10. **Global chat**
    - Verify account/profile/room gates, 280-character boundary, Unicode, five messages per 30 seconds, reconnect behavior, seven-day expiry, mute/report, and admin moderation.
    - Reject URLs/uploads, control characters, impersonation markup, and cross-site payloads. Gemini disabled/timeout must not block safe gameplay.

11. **Dodo commerce**
    - Create checkout only from an authenticated account and approved SKU. Never expose a Dodo secret in browser requests or bundles.
    - Reject forged callbacks; replay the same signed webhook; process success, refund, and dispute out of order; confirm exactly-once entitlement state.
    - Return/cancel URLs do not grant ownership. Game UI calls real-money purchases USD and in-game balance City Credits.

12. **Ads and consent**
    - Verify slots appear only on `/` and `/lobby`, collapse without consent/config/inventory, and never load an ad script on `/game`, `/guide`, `/operator/*`, `/store`, or `/admin`.

13. **Failure and recovery**
    - Exercise offline boot, dropped SpacetimeDB connection, expired Supabase token, blocked storage, WebGL failure/context loss, Dodo timeout, QR error, and chat moderation outage.
    - Each state has a clear recovery action; no failure grants state, loses an existing character, duplicates payment, or traps keyboard focus.

14. **Policy and deletion routes**
    - Open `/privacy`, `/terms`, `/refund`, and `/moderation` signed in and signed out; confirm each is directly addressable and survives a hard refresh.
    - Verify advertising consent, chat retention/reporting, Dodo refund/revocation, data export, and account deletion language matches implemented behavior.
    - Request account deletion and confirm a reauthentication/confirmation boundary, entitlement audit preservation without public identity, game-data minimization, and no silent destructive action.

## Visual comparison anchors

- Desktop composition source: `qa/approved-reference-1440.png` and the user-provided objective/district/header screenshots.
- Current implementation baseline: `qa/implementation-1440.png`, `qa/tablet-768.png`, and `qa/mobile-390.png`.
- The checked-in 390px images are historical V1 comparison anchors. Fresh authenticated V2 captures must still prove that the map, current objective, primary action, zoom/hint controls, and selected-district status are understandable without page zoom.
