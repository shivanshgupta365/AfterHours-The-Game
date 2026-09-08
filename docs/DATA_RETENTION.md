# Data retention and deletion

This document defines the V2 product defaults. Deployment owners must verify provider-level settings before production promotion.

| Data | Default retention | Purpose | Deletion behavior |
| --- | ---: | --- | --- |
| Account authentication | Until account deletion | Sign-in, recovery, verified-email gate | Deleted through the account deletion workflow after re-authentication |
| Public operator profile | Until edited or account deletion | Callsign, character, crest, safe public stats | Removed or anonymized when the account is deleted |
| Gameplay state | Active lifetime of the world | Persistent city simulation and owned state | Ownership is deleted or irreversibly anonymized according to world-integrity rules |
| Global chat messages | 7 days | Gated community communication | Automatically expires; reported evidence may be retained only for an active moderation case |
| Moderation reports and grants | 90 days | Abuse handling and appeal evidence | Access restricted to authorized admins; identifiers are minimized |
| Product analytics events | 90 days | Reliability, funnel, and balancing metrics | Uses a privacy-safe actor digest; daily aggregates may be retained without a reversible identity |
| Daily aggregate metrics | 13 months | Season-over-season operations | Contains no raw email or full account identity |
| Payment attempts and receipts | 7 years or the locally required accounting period | Entitlement proof, refunds, disputes, and tax records | Financial records are restricted rather than immediately erased where legal retention applies |
| Integration secrets | Until rotation | Webhook and provider verification | Replaced on rotation; never exposed to clients or analytics |
| Operational logs | 30 days | Error diagnosis and abuse prevention | Tokens and raw emails are redacted before ingestion |

## Account deletion

Deletion requires a recent authenticated session and an explicit confirmation. The workflow revokes active sessions, removes public profile data, revokes non-financial personal entitlements, and schedules identity minimization. Payment records that must be retained are detached from the public profile and kept in private storage.

## Analytics minimization

Analytics stores event names, coarse route or room context, release identifiers, and a one-way actor digest when needed for de-duplication. It does not store message contents, raw email, access tokens, QR claim tokens, admin passwords, or integration secrets.
