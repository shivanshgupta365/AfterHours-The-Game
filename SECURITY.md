# AFTERHOURS security policy

AFTERHOURS is currently developed in a private repository. Do not open a public issue for a suspected vulnerability or include credentials, identity tokens, payment identifiers, or private player data in screenshots and logs.

## Reporting

Repository administrators should use GitHub's private vulnerability reporting channel. If that channel is unavailable, contact the repository owner privately and include:

- the affected route, reducer, or deployment;
- a minimal reproduction with secrets removed;
- the expected and observed authorization boundary;
- the potential impact.

## Supported release

Only the currently deployed production release is supported. Preview deployments and the `v2/afterhours-unified` branch are pre-release environments and must not use live payment credentials.

## Security boundaries

- SpacetimeDB reducers derive the caller from `ctx.sender`; clients never supply an owner identity.
- Supabase is limited to verified account authentication. It is not the gameplay database.
- Dodo checkout secrets and webhook verification keys are server-only. An entitlement is granted only after a signature-verified, idempotently stored success receipt.
- Admin access requires a verified allowlisted account, a password verifier, rate limiting, an expiring grant, and an audit event.
- Raw email addresses and integration secrets must not be written to analytics or public tables.

## Secret handling

Use local ignored environment files and deployment secret stores. Rotate any value that appears in Git history, logs, screenshots, browser bundles, or a public preview. Production publishing requires a clean history scan and worktree scan.
