# Source provenance

AFTERHOURS V2 consolidates two authorized code lines in one private repository.

- Canonical game source: `shivanshgupta365/AfterHours-The-Game`, V1 baseline
  tagged `v1-pre-v2-2026-09-08` at commit `e5a90b7`.
- Authorized campaign source: the `marketing/` subtree of
  `Samarthjo/AFTERHOURS` at commit `6c0ca16`.
- The campaign subtree is preserved under `upstream/marketing` with its filtered
  Git history. The separate Express/WebSocket prototype is intentionally not
  imported because SpacetimeDB is the authoritative game backend.

The repository was made private before the campaign source was imported. The
project owner confirmed permission to copy, modify, and privately redistribute
the campaign source on 2026-09-08.

## Local V1 preservation

Before attaching the local working tree to Git, a recoverable archive was saved
outside the repository:

`/Users/ssg/Desktop/AfterHours-preservation-2026-09-08.tar.gz`

SHA-256:

`5f7a6e23985a724d5b05f78164b551143b84cbe53c38d9a52ce72f99318bc1e9`

Dependency directories and generated build output were excluded; source,
configuration, QA evidence, and media sources remain in the archive.
