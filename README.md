# AFTERHOURS V2

AFTERHOURS is a persistent, real-time civic survival game. Operators choose a role through the floating-city campaign and one-use QR signal, verify an account, join one of five shared cities, make one useful move, and return later to the consequences.

This is the private unified product repository. It combines the authorized Samarth marketing experience with the existing React/SpacetimeDB game while keeping SpacetimeDB as the only gameplay authority.

## Product surfaces

- `/` and `/poster` — original floating-city/QR studio, now the first screen and issuing server-authoritative 15-minute character claims
- `/landing` — preserved long-form campaign story and role selector
- `/login` and `/auth/callback` — verified Supabase email authentication
- `/guide` — interactive account-synced field guide, designed to open in a new tab
- `/lobby` — five live sessions, secure invites, queueing, and gated global chat
- `/game` — persistent city simulation and in-map drawers
- `/claim/:token` — one-use character claim and equip flow
- `/operator/:slug` — privacy-safe public operator profile and permanent QR destination
- `/store` — balanced premium character sidegrades with optional Dodo checkout
- `/admin` — two-account, password-verifier-gated operations and analytics
- `/privacy`, `/terms`, `/refund`, and `/moderation` — product policies and controls

## Implemented V2 capabilities

- Five persistent sessions with 19 districts and ten unique concurrent operators each
- Least-full assignment, sticky/account room preference, crew invites, multi-tab deduplication, and a queue for operator 51
- Five free role characters and five premium alternatives, each with a server-enforced `+10%` capability and matching `-10%` trade-off
- Signed, hashed, single-use QR claims with a 15-minute expiry and replay/rate controls
- Callsign, character, suit, crest, public slug, permanent personal QR, room preference, and dark/light/system account preferences
- Three deterministic hint charges with independent one-hour refill schedules
- Verified/profile-complete/admitted global chat with rate limits, retention, report, mute, and admin moderation
- Hashed two-email admin policy, password verifier, lockout, eight-hour grant expiry, immutable audit events, and 15-minute or three-day player locks
- Server-bound Dodo catalog, checkout attempts, idempotent receipts, refund/dispute revocation, and account-deletion race protection
- Landing/lobby-only provider-neutral ads; `/game` remains ad-free
- Privacy-safe analytics, structured client errors, release metadata, policy pages, consent, and confirmed account deletion
- Mobile map zoom/pan/reset/Fit, responsive objective/district overlays, proportional header metrics, and in-context swipe/keyboard drawers

## Authority and privacy

React reads data only through public catalog rows and sender-scoped SpacetimeDB views. The client submits intent; reducers derive authorization from `ctx.sender`, validate state atomically, and do not trust client-supplied ownership, prices, roles, or identities.

Supabase is used only for verified account authentication. Gameplay, profiles, sessions, chat, hints, entitlements, moderation, and analytics remain in SpacetimeDB. Emails, full identities, payment identifiers, integration secrets, and raw admin data are private.

## Local development

Requirements: Node.js 22.12+ and SpacetimeDB CLI 2.10.x.

```bash
npm ci
npm --prefix spacetimedb ci
spacetime start
npm run spacetime:publish:local
npm run generate
npm run dev
```

Copy `.env.example` to `.env.local`. Configure a local Supabase project for account flows, or use public marketing routes while auth remains unavailable. Dodo, ads, and optional Gemini moderation default off.

Configure the callback allowlist and cross-browser token-hash email templates in `docs/SUPABASE_AUTH_SETUP.md` before testing real confirmation emails.

## Verification

```bash
npm run verify
spacetime build -p spacetimedb
node qa/v2-route-integration-smoke.mjs
node qa/open-source-dependency-audit.mjs
```

The V2 suite covers route wiring, OIDC boundaries, private data scope, five-room rules, characters, QR claims, hints, chat, admin grants, both moderation durations, commerce replay/refunds, account deletion, and dependency licenses. The historical V1 smoke scripts target old globally public bindings and are not V2 release evidence.

See `qa/v2-requirements-traceability.md`, `qa/v2-browser-scenarios.md`, and `docs/RELEASE_RUNBOOK.md` for the evidence matrix and release gates.

## Deployment safety

V2 must be published to a separate staging SpacetimeDB database and Vercel preview first. Production promotion requires:

1. Supabase callback/JWKS and verified-email proof.
2. A rotated admin policy for exactly two configured email hashes.
3. A real 50-client/51st-client staging soak.
4. Authenticated desktop/mobile, keyboard, reduced-motion, and light/dark browser acceptance.
5. Dodo test-mode signed-webhook replay/refund proof before enabling checkout.
6. Schema backup, migration rehearsal, and rollback verification.

Do not publish with `--delete-data=always`. Keep Dodo, Supabase service-role, Spacetime service, admin, and ad-network secrets out of browser variables and source.

## Provenance

The original marketing history and source are retained under `upstream/marketing/`. Authorization and import details are documented in `docs/SOURCE_PROVENANCE.md`. The earlier prototype server was intentionally excluded so it cannot compete with the authoritative SpacetimeDB simulation.
