# AFTERHOURS V2 release runbook

Production promotion is intentionally gated. A green build alone is not release approval.

## 1. Preserve and inspect

1. Confirm the V1 archive checksum and the `v1-pre-v2-*` tag.
2. Confirm the GitHub repository is private in an anonymous browser session.
3. Run secret scans against both Git history and the current worktree.
4. Review source provenance and dependency licenses. Regenerate the CycloneDX SBOM after any dependency change.

## 2. Build and test

1. Run `npm ci` and `npm run verify` at the repository root.
2. Run `npm ci` and `spacetime build` in `spacetimedb/`.
3. Regenerate client bindings and require a clean regeneration diff.
4. Run reducer authorization, room isolation, invite race, reconnect, multi-tab, QR replay, chat abuse, and payment replay tests.
5. Run a 50-client staging soak and prove client 51 is queued rather than admitted.

## 3. Stage safely

1. Back up the production SpacetimeDB schema and record counts.
2. Publish to a separate staging database with test credentials only.
3. Rehearse the V1-to-V2 migration on the backup and compare counts and room-one tile identifiers.
4. Verify every Vercel preview route signed out, then verify the account, poster, claim, room, store, and admin flows signed in.
5. Exercise Dodo test-mode checkout, duplicate signed webhook delivery, refund, and dispute revocation.

## 4. Visual and accessibility gate

Compare the reference and implementation side-by-side at 1440×900, 768px, 390×844, and 320×568. Check keyboard order, visible focus, screen-reader names, reduced motion, dark/light themes, safe areas, touch targets, map gestures, and that ads never render on `/game`.

## 5. Promote

1. Record the migration identifier, application commit, database module hash, and rollback flags.
2. Publish the compatible database schema without deleting data.
3. Promote the tested Vercel deployment to `afterhours-dun.vercel.app`.
4. Re-run the anonymous route checks against the production alias.
5. Monitor room occupancy, reducer rejections, client errors, webhook failures, and sign-in conversion for at least one pulse window.

## Rollback

- Disable the affected feature flag first when the database schema remains compatible.
- Roll the application alias back to the last verified deployment if the fault is client-side.
- Do not downgrade or delete production data. Restore from the captured schema backup only after impact review and an explicit owner decision.
- Pause checkout before any payment rollback that could grant incorrect entitlements; replay verified receipts after recovery.
