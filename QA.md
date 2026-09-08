# Runtime QA

Validated against SpacetimeDB 2.10.0 and the React client on 2026-09-05.

| Check | Result |
| --- | --- |
| TypeScript client check | Pass |
| Vite production build | Pass |
| SpacetimeDB module build | Pass |
| Local publish/migration | Pass |
| Exact world seed | Pass: 19 tiles |
| Private schedules | Pass: one Tick and one Pulse interval. Source now adds one private one-shot expiry row per active blackout; live migration verification is pending publish. |
| Offline simulation | Pass: counters advance with no player action |
| First build path | Pass: starter cache builds Shelter atomically |
| New-player economy | Source contract: a newly inserted economy starts at 50 credits; existing economy rows are returned unchanged. Live verification is pending publish. |
| Admin unlock boundary | Source contract: password validation and per-identity 8-hour grants live only in SpacetimeDB; five failures inside five minutes lock that identity for 15 minutes. Live verification is pending publish. |
| Admin event privacy | Source contract: raw `WorldEvent` rows are private; unauthorized `AdminEventLog` views are empty and `MyAdminAccess` exposes only the requesting identity's status. Live verification is pending publish. |
| One-move rule | Pass: action locks until the next authoritative world tick. Source cadence is now 10 minutes; live cadence verification is pending publish. |
| Shared replication | Pass: second identity sees building and live presence |
| Trade escrow/cancel | Pass: resources lock and refund atomically |
| Cross-player trade | Pass: two inventories settle in one transaction |
| Reconnect identity | Pass: same browser origin restores the same player |
| Return briefing | Pass: authoritative deltas are limited to the offline interval |
| Browser console | Pass: no errors or warnings in either player session |
| Screenshot-matched desktop composition | Pass: connected header, expanded 19-district stage, mission, inspector, command deck, and event ledger |
| Responsive layout | Pass: 1398×1300, 1440×900, and 390×844 with no horizontal overflow |
| Tactical / Street switch | Pass: `E` switches both directions while the game surface is focused |
| Street inspection authority | Pass: local movement remains inside the selected district and never writes game location |
| Operator personalization | Pass: callsign, role, suit color, and three crest controls are available |
| WebGL fallback | Pass: controls remain available if the 3D renderer cannot initialize |

Two issues found during real-browser QA were fixed and retested:

- the market action overflowed beneath the right rail at a desktop breakpoint;
- return summaries used the join-time checkpoint instead of the actual offline interval.

The expanded visual pass was also checked against the approved Living Night City reference. Decorative municipal fabric is visually subordinate to server-authored player buildings, vacant permits remain labelled as vacant, and no concept-only vehicle, pulse, or crisis controls are present.

The local test world is intentionally persistent, so its resources and age continue changing while the database server runs.

## Leave and admin-kick lifecycle — 2026-09-06

The lifecycle suite was rerun against a fresh isolated local database,
`afterhours-leave-kick-qa-20260906-0601`, using
`qa/leave-kick-smoke.ts`. The complete adversarial suite passed.

| Check | Result |
| --- | --- |
| Voluntary leave across multiple tabs | Pass: access state replicates to every connection for the identity and all presence rows are removed. |
| Immediate action denial after leave | Pass: reducers reject actions from both still-open sockets. |
| Leave escrow safety | Pass: every active trade offer is cancelled and escrowed resources are refunded atomically. |
| Leave capacity release | Pass: a full 10-player world accepts the next player immediately without requiring the leaving sockets to close. |
| Capacity-failed re-entry | Pass: rejection leaves the operator offline with no partial presence or access-state mutation. |
| Explicit same-identity re-entry | Pass: the saved token restores the same operator only after `reenterWorld`; profile, USD, inventory, economy, buildings and cooldown data remain intact. |
| Unauthorized admin kick | Pass: an identity without a current admin grant is rejected. |
| Self-kick and unknown target | Pass: both requests are rejected transactionally. |
| Duplicate kick | Pass: an already-kicked target cannot be kicked again. |
| Revoked admin grant | Pass: a formerly authorized identity cannot kick after locking its admin session. |
| Kick action/reconnect denial | Pass: all current sockets lose action authority immediately; direct join, explicit re-entry and a fresh connection with the same token cannot bypass the lock. |
| Kick capacity release | Pass: the online slot is released immediately while the kicked sockets remain open. |
| Kick escrow and persistence | Pass: active offers refund atomically; operator, USD, inventory, economy and buildings are preserved. |
| Exact kick duration | Pass: `kickedUntil - kickedAt = 900,000,000` microseconds, and the private expiry schedule is set to the same timestamp. |

Real-browser QA used a second fresh database,
`afterhours-leave-kick-browser-20260906-qa1`, at a unique Vite origin. It
confirmed the leave confirmation dialog and keyboard focus, physical client
disconnect, exited state across reload with the same auth token, explicit
same-identity re-entry, password-gated `/admin` kick confirmation, live slot
release, authoritative event-log update, exact `15:00` admin lock label, and
the kicked player's disabled countdown across reload. The only console request
failure was the pre-existing missing favicon (`/favicon.ico`); no application
runtime error was observed.
