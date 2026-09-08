# AFTERHOURS V2 QA and error-finder report

Audit snapshot: 2026-09-08. This is a source and existing-evidence audit; no production state was mutated.

## Release decision

**Do not publish the inspected backend as V2.** The V1 game remains a functioning baseline, and the canonical GitHub repository is now private, but the account, session, QR, commerce, chat, analytics, and most V2 contracts are not implemented. The existing admin boundary has a critical credential/authorization flaw that must be remediated before any broader release.

## P0 findings

### P0-01 — Published admin authority is recoverable from source

- **Location:** `spacetimedb/src/index.ts`, `ADMIN_PASSWORD` and `unlockAdmin`.
- **Meaning:** A plaintext admin password is compiled into the server module and was present in repository history. The unlock reducer has no verified-email allowlist, so any authenticated/anonymous Spacetime identity knowing that value can obtain an eight-hour grant.
- **Impact:** Unauthorized users can access protected admin views and remove players. Making the repository private does not rotate an already disclosed secret or change a deployed module.
- **Required fix:** Treat the value as compromised. Replace plaintext comparison with a server-held password verifier, require one of exactly two verified OIDC accounts before password evaluation, rotate the credential, republish, and prove the old value is rejected. Purge it from tests/docs/history where practical without losing the preservation backup.

## P1 findings

### P1-01 — Required account gate and verified identity do not exist

- **Location:** `src/main.tsx` connection builder and `src/session.ts`.
- **Meaning:** The app restores an anonymous SpacetimeDB token directly from local storage and connects before Supabase authentication.
- **Impact:** Account-required entry, admin email authorization, cross-device profile recovery, paid entitlements, and trustworthy QR claims cannot be enforced.
- **Required fix:** Land Supabase OIDC and the explicit V1 account-link migration before rooms, claims, chat, payments, or admin V2.

### P1-02 — Private player state is replicated globally

- **Location:** public SpacetimeDB tables `inventory`, `player_economy`, `playerCheckpoint`, and `returnSummary`.
- **Meaning:** Every subscriber can receive every player’s resource balance, economy/heat, offline checkpoint, and return summary keyed by persistent identity.
- **Impact:** This exposes unnecessary behavioral/economic data, increases the cost of five-room scale, and violates the V2 safe-profile boundary.
- **Required fix:** Make owner-specific state private and expose per-sender views; expose only intentionally public leaderboard/profile aggregates. Scope room state subscriptions by admitted session.

### P1-03 — Admin views can outlive the eight-hour grant

- **Location:** `adminEventLog` and `adminPlayerAccess` views.
- **Meaning:** Reducer authorization checks current time against `expiresAt`, but both views check only the stored `authorized` boolean and depend on the scheduled expiry reducer running promptly.
- **Impact:** A delayed/failed schedule can continue exposing event and player-access data after the intended grant expiry.
- **Required fix:** Apply the same `authorized && expiresAt > ctx.timestamp` predicate inside every admin view.

### P1-04 — Marketing role handoff is incompatible and ignored

- **Location:** Samarth marketing `src/main.ts` `gameDestination`; game `src/App.tsx` and `src/components/types.ts`.
- **Meaning:** Marketing emits builder/grower/engineer/operator/medic while the game accepts gridkeeper/builder/quartermaster/medic/watch, and the game does not consume the incoming role query during join.
- **Impact:** Four of five campaign selections do not resolve to the intended in-game identity; a user can complete a personalized poster flow and arrive as the default Gridkeeper.
- **Required fix:** Introduce one shared role/character registry and a validated, persisted handoff contract used by landing, poster, lobby, profile, and reducers.

### P1-05 — V2 scale is blocked by global singleton schema/subscriptions

- **Location:** singleton `world`, global tile IDs, `connectedPlayerCount`, and broad client `useTable` subscriptions.
- **Meaning:** Capacity is ten across one world; state and subscription access are not session-keyed.
- **Impact:** Raising the numeric limit would create one overloaded shared world, not five isolated sessions, and would leak/cross-apply actions without a server-derived room invariant.
- **Required fix:** Migrate room one in place, seed rooms two through five, add session IDs to all room-owned rows, derive actor session server-side, and load-test client 51 plus cross-room negative cases.

### P1-06 — Repository reconciliation introduced metadata/provenance regressions

- **Location:** current working-tree diffs in root and SpacetimeDB `package.json`, README and license files.
- **Meaning:** Package identity, author/repository metadata, license declarations, and game-currency wording differ from the prior canonical branch while imported root marketing files are ignored rather than integrated.
- **Impact:** SBOM/license output and README claims can describe the wrong ownership/license/currency; local and GitHub histories may be silently overwritten instead of reconciled.
- **Required fix:** Preserve both histories, record the Samarth source commit, restore canonical package metadata deliberately, rename virtual money to City Credits, and run a license/provenance diff before the first V2 commit.

### P1-07 — Previously requested 3-day moderation route is still absent

- **Location:** `kickPlayer`, `PLAYER_KICK_DURATION_MICROS`, admin confirmation UI and `qa/leave-kick-smoke.ts`.
- **Meaning:** Only the 15-minute route exists. Prior project context records a distinct three-day moderation lock as an uncompleted requirement.
- **Impact:** A release can regress an already stated moderation requirement while reporting the admin checkpoint complete.
- **Required fix:** Confirm it remains in scope, then model the duration as an allowlisted server-side mode and test 15-minute and three-day routes independently.

### P1-08 — New V2 routes currently present hardcoded state as live product data

- **Location:** `src/routes/UnifiedAppRouter.tsx`, lobby, public profile and admin analytics screens.
- **Meaning:** Room occupancy, community messages, profile identity and analytics values are fixed demonstration constants; login/claim pages show success copy without calling Supabase or SpacetimeDB.
- **Impact:** If mounted and deployed unchanged, arbitrary profile slugs appear valid and users see invented occupancy/analytics while account and claim actions do nothing.
- **Required fix:** Mark previews explicitly in development or, preferably, wire every screen to authenticated subscriptions/reducers before mounting the router in a production build. Add empty/loading/error states and prohibit fallback fixtures when `MODE === 'production'`.

## Existing strengths to preserve

- Reducer mutations derive the actor from `ctx.sender` and validate game actions transactionally.
- Raw world events and presence are private; admin/player access is exposed through sender-aware views.
- Atomic trade race handling, leave/re-entry, escrow refund, blackout scheduling, WebGL fallback, focus trapping, keyboard zoom, and in-context drawers already have useful smoke coverage.
- Existing screenshots give stable 1440px, 768px, and 390px comparison anchors.

## Added QA assets

- `qa/v2-requirements-traceability.md`: all 19 requirements and additions A–G mapped to current evidence and gates.
- `qa/v2-contract-audit.mjs`: deterministic source-level progress audit; `--strict` turns missing V2 contracts into a failing release gate.
- `qa/v2-security-smoke.mjs`: deterministic P0/P1 source-security gate.
- `qa/v2-backend-smoke.mjs`: deterministic session isolation and schema-to-operation/bindings gate.
- `qa/v2-route-integration-smoke.mjs`: SPA/policy route, ad isolation, Dodo authentication/signature/idempotency/revocation, and Supabase verified-email wiring gate.
- `qa/v2-rules-oracle.test.mjs`: dependency-free reference tests for five-room admission, multi-tab slot deduplication, hint refill, balanced sidegrades, and idempotent payment/refund behavior.
- `qa/v2-browser-scenarios.md`: end-to-end and visual acceptance matrix at 1440×900, 768×900, 390×844, and 320×568.

## Commands and latest results

Results are filled after executing the checks against the final concurrent working-tree snapshot.
