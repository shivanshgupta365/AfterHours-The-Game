# AFTERHOURS V2 QA and error-finder report

Audit snapshot: 2026-09-09. Branch `v2/afterhours-unified`, commit `1943c4c8be7b`. This refresh changed only the three V2 QA documents requested; it did not change product source, publish a module, mutate either database, or deploy Vercel.

## Release decision

**Production remains blocked.** The previously reported favicon, 320px overflow, account-preference/guide synchronization, account-deletion UI, and three-day moderation gaps are fixed in current source. The static route audit is fully green and the contract inventory has only accessibility, performance/soak, and release-safety work left partial. Production promotion still requires external credentials and configuration, authenticated end-to-end evidence, the 50-client/51st-client soak, physical/device and full accessibility QA, plus migration backup/rollback rehearsal.

## Current deployment evidence

- **SpacetimeDB staging:** `afterhours-v2-staging-0909` exists on Maincloud with identity `c200ef30d516f4afd94ba0974b05c53ba05c8c6094ae822ea4e2988fb543428f`. A read-only schema describe confirmed V2 entities including `game_session`, `request_session_admission`, `character_definition`, `kick_player`, and `request_account_deletion`.
- **Vercel preview:** **READY** at [afterhours-qzwyacoiq-shiz7s-projects.vercel.app](https://afterhours-qzwyacoiq-shiz7s-projects.vercel.app). Vercel built 2,499 modules in 59 seconds. Authenticated `vercel curl` checks returned HTTP 200 for `/`, `/poster?role=architect&utm_source=qa`, `/login`, `/guide`, `/lobby`, `/game`, `/store`, `/admin`, `/privacy`, `/terms`, `/refund`, `/moderation`, and `/api/health`.
- **Preview reachability limit:** Deployment Protection remains enabled. This is authenticated preview evidence only, not anonymous/public reachability proof.
- **Production:** unchanged and not approved for V2 promotion.

## Remaining release blockers

### 1. External account and revenue configuration

- Configure and verify the dedicated Supabase project, callback URLs, issuer/audience/JWKS, verified-email behavior, recovery, service-role deletion endpoint, and forged/expired/unverified-token rejection.
- Configure the two administrator email hashes and rotated password verifier; prove old/non-admin/unverified access fails, lockout works, and scheduled eight-hour expiry is enforced.
- Configure Dodo test products, API/webhook secrets, and signed replay/refund/dispute/out-of-order tests before enabling checkout.
- Configure AdSense/CMP identifiers only after consent and account approval; `/game` must remain ad-free.

### 2. Authenticated end-to-end and load evidence

- Exercise poster → account → claim → lobby → game with all five roles, V1 identity transfer, account-synced theme/guide/room preference, profile publish/unpublish, deletion, chat gates, hints, store, and admin flows.
- Run 50 concurrent authenticated identities across five rooms and verify unique-slot deduplication, invite/reconnect races, cross-room isolation, queue rejection for client 51, and later queue promotion.

### 3. Device, accessibility, and visual acceptance

- The refreshed public Chromium matrix has zero horizontal overflow across nine routes at 1440×900, 768×900, 390×844, and 320×568. Signed-out `/lobby`, `/game`, and `/admin` preserve safe encoded return paths.
- Authenticated game/map capture, physical touch/pinch/swipe, mobile frame rate, keyboard focus return, screen-reader output, contrast, dark/light, and reduced-motion acceptance remain outstanding.
- Requirement #9 remains a manual contract gate until long live building/operator labels are checked in the authenticated map at 390px and 320px.

### 4. Migration and rollback safety

- Rehearse V1-to-V2 schema migration against a backup, verify room-one IDs/state, exercise rollback switches and restore, record subscription/load metrics, and verify anonymous plus signed-in behavior on a production-candidate deployment before any production alias or database promotion. The current protected preview proves authenticated HTTP reachability only.

## Fixed since the previous QA snapshot

- Declared `/brand/afterhours-mark.svg` as the favicon; the favicon route gate now passes.
- Reset global root width and added heading wrapping; all tested public routes now have zero horizontal overflow at 320px.
- Wired dark/light/system theme, guide progress, and room preference through `myAccountPreferences` and `updateAccountPreferences`.
- Wired confirmed account deletion through `/api/account/delete`, the authoritative reducer, Supabase user removal, and signed-out return.
- Added server-authoritative temporary 15-minute and extended three-day kick choices, admin UI labels/actions, and backend regression coverage.

## Audit results at commit `1943c4c8be7b`

| Check | Exact result |
| --- | --- |
| `node qa/v2-route-integration-smoke.mjs` | **PASS — 44 passed, 0 failed** |
| `node qa/v2-contract-audit.mjs` | **178 files; 21 present, 2 manual, 3 partial, 0 missing** |
| Contract manual gates | `9` mobile building/font overlap; `A` private-source preservation/provenance |
| Contract partial gates | `C` accessibility; `F` performance/room-scoped subscriptions/50-client soak; `G` staging/migration/rollback |
| `node qa/v2-contract-audit.mjs --strict` | Expected exit `1`: exactly 3 partial contracts remain |
| Refreshed local Chromium public-route matrix | **PASS — 36 route/viewport combinations, zero horizontal overflow** |
| Signed-out protected routes | **PASS — `/lobby`, `/game`, `/admin` redirect to `/login` with same-origin `next`** |

The existing green TypeScript, API, Vite build, SpacetimeDB build, backend/security/rules, dependency-license, and zero-vulnerability results remain recorded release evidence; they were not redundantly rerun during this documentation-only refresh.

## Primary QA assets

- `qa/v2-requirements-traceability.md` — all requirements 1–19 and A–G.
- `qa/v2-browser-scenarios.md` — completed public matrix plus outstanding authenticated/device scenarios.
- `qa/v2-route-integration-smoke.mjs` — 44 mounted-route, workflow, auth, QR, queue, profile, ads, Dodo, Supabase, mobile-width, and favicon gates.
- `qa/v2-contract-audit.mjs` — source completion inventory and strict release gate.
- `qa/v2-security-smoke.mjs`, `qa/v2-backend-smoke.mjs`, and `qa/v2-rules-oracle.test.mjs` — security, server authority, and deterministic rules coverage.
- `qa/open-source-dependency-audit.mjs` and `qa/sbom.cdx.json` — open-source dependency and SBOM evidence.
