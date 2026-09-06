# BUILD STATUS

Last updated: 2026-09-06 06:09 IST

## DEMO READY

- Locked Radial Boroughs UI is implemented as the production React/Vite stage: a readable 2.5D circular canal-and-park city with 19 selectable hex districts. The existing AFTERHOURS HUD, profile, mission, inspector, inventory, command bar, trade, market, and recovery surfaces are preserved; operator standings remain in the game while the operational roster/log is route-separated to `/admin`.
- SpacetimeDB 2.10 is the only authoritative backend and database. The browser reads state through generated bindings and subscriptions and mutates it only through reducers.
- Shared-world P0 is implemented: player join/presence, inventory, structures, atomic escrow trade, City Market credits and buy/sell prices, regional blackout scarcity, cooperative 4 Energy + 2 Tech recovery, scheduled ticks/pulses, return recap, and the private latest-50 persistent WorldEvent log.
- Two-browser live play was proven locally without refresh: join/presence, build, repair, escrow trade, market settlement, blackout contribution progress, blackout recovery, normalized prices, inventories, and events converged in both clients.
- The isolated systems smoke passed: exactly one of two concurrent accepts settled an escrow trade; the duplicate was rejected; two market purchases replicated; the forced East/Tech blackout disabled only tiles 3, 7, 11, 12, and 16; Tech changed from 5/3 to 8/5; two players restored it with exact 4 Energy + 2 Tech contribution rows; all tiles and prices normalized; reconnect restored identity, inventory, credits, and advanced world state.
- The isolated capacity smoke passed with 10 simultaneous SDK clients: all clients replicated the same 10 players/inventories/economies, the 11th distinct join was rejected without partial Player/Inventory/PlayerEconomy writes, same-identity reconnect at capacity worked, and a released slot admitted the waiting identity.
- Public production gameplay is live at https://afterhours-dun.vercel.app. A real public identity `LAUNCH-01` joined Maincloud and built a Shelter; the shared world, structure, cap, player, and event rows persisted.
- Returning same-origin players now restore their persisted SpacetimeDB token and callsign through a dedicated synchronization screen; reloads and new tabs no longer flash the new-player name form or create a duplicate identity from a callsign alone.
- Radial map navigation is simplified: drag/pan and wheel interception are removed. Zoom is available through visible `−` / `+` / `Fit` controls and scoped `Cmd/Ctrl + −` shortcuts while the map is focused, without hijacking browser shortcuts elsewhere.
- All operations-drawer tabs now use a readable 12px minimum for labels and controls, 13px body copy, 16–22px headings, 40–42px controls, and higher-contrast disabled states. District Command, Reserves, Market/Exchange, and Dispatch retain the locked layout and scroll safely.
- The player footer is 13px and exposes Guide, Market, and a top-10 Operator Leaderboard ranked by Legacy, Reputation, then callsign. It contains no admin control or event-log feed.
- Authoritative live cadence is 10 minutes per World Tick and 12 minutes per Resource Pulse. Every active regional blackout gets one exact private expiry scheduled for `startedAt + 15 minutes`.
- Newly created player economies start at $50 USD. Existing economies are preserved without top-up or reset.
- The stable `/admin` route is server-gated by SpacetimeDB identity. Raw WorldEvent and access rows are private; an unauthorized identity receives only its own access status and an empty AdminEventLog view. The admin password literal is absent from the frontend JavaScript.
- Players can leave from Operator Profile through a confirmation step. The authoritative reducer checkpoints their progress, removes every live presence row, marks them offline/left, and cancels plus refunds active offers before the browser disconnects. Returning requires an explicit Re-enter city action; inventory, credits, buildings, profile, and progression remain preserved.
- An unlocked `/admin` console can remove another operator for 15 minutes. The protected reducer rejects self-removal, checkpoints the target, removes their presence, cancels/refunds active offers, and creates a private exact-expiry schedule. Expiry changes the target to `left`, so the player must explicitly re-enter rather than being silently reconnected.

## WORKING

- Maincloud database: `afterhours` — identity `c20056d8ee39623ea549d9a7e81e353aa1c40d60d6d7c242c369fb92e4dbc3f3`.
- Published schema has 23 application tables: 14 public gameplay tables and 9 private tables, including Presence, WorldEvent, AdminAccess, PlayerAccessState, and five schedule tables. MyAdminAccess, AdminEventLog, MyPlayerAccessStatus, and AdminPlayerAccess are public query surfaces with server-side sender filtering.
- Required reducers are published, including joinWorld, leaveWorld, reenterWorld, kickPlayer, build/repair/feed/power/defend/sabotage, create/accept/cancel trade, marketBuy/marketSell, contributeToBlackout, profile/location updates, return-summary acknowledgement, unlockAdmin, and lockAdmin.
- Authoritative Maincloud schedule rows are live at exactly 600,000,000µs (10-minute World Tick) and 720,000,000µs (12-minute Resource Pulse). Regional-blackout expiry uses a private one-shot schedule at the exact 900,000,000µs response boundary; no expiry row exists while no blackout is active.
- The production shift rollover is healthy: tick 24 collapsed the depleted shift, tick 25 emitted `night_shift_reset`, and the new shift started at population 48/104, food 72, power 58, stability 74, with blackout cleared. Scheduled simulation continued afterward.
- Independent anonymous probes returned HTTP 200 for `/`, `/admin`, production HTML (617 bytes), JavaScript `index-DFq566tG.js` (391,739 bytes), and CSS `index-B3U4xvfE.css` (122,619 bytes). The deployed JavaScript contains `wss://maincloud.spacetimedb.com`, targets database `afterhours`, contains no localhost/127.0.0.1 endpoint, and does not contain the admin password literal.
- Anonymous Maincloud reads returned the public gameplay rows. Direct anonymous queries for `world_event`, `admin_access`, `player_access_state`, and `player_kick_expiry_schedule` are denied. An unauthorized identity receives only its own MyPlayerAccessStatus row and zero AdminPlayerAccess rows.
- The non-destructive privacy migration retained exactly 50 owner-visible WorldEvent rows (IDs 355–404). A fresh isolated release database verified that a newly created economy receives exactly $50 while existing production balances remained unchanged.
- `npm run check`, the production client build, the SpacetimeDB module build, and SpacetimeDB binding generation pass.
- The extended adversarial capacity regression passes locally on fresh database `afterhours-p0-cap-gate-20260906-0448`: direct market/build reducer calls from a rejected offline identity now fail, while the 10-player limit, same-identity reconnect, and slot release still pass.
- The current integrity/cadence/moderation program is live on Maincloud at hash `a865a5c621d4336b2fd34ea91f75efeee9730024d4d3464abaed31b2b3de2efb`. It includes the rejected-offline reducer gate, escrow-capacity conservation, exact world cadence and blackout expiry, private WorldEvent storage, identity-scoped admin access, voluntary exit/re-entry, and exact 15-minute kick expiry.
- Post-fix full systems smoke passed on fresh database `afterhours-p0-integrity-20260906-0454`: atomic trade and duplicate rejection, market settlement, forced East/Tech blackout, exact five offline districts, 5/3 to 8/5 scarcity, cooperative 4 Energy + 2 Tech recovery, reconnect persistence, and scheduled tick advancement all passed.
- The final Vercel revision `dpl_AQzqyEBLHCLRnTRG6wA1dZRt1Gwt` is READY on the stable public alias. SHA-256: HTML (both routes) `f2a7b0b8deec3db0a4857592cbb4f44f67bcce2c5f7ad72c5a9aaf518f5fa379`, JavaScript `023218abd4bf0ce9bf7839f6169eccaa5077bf1fc9d10b1831666a17de40b317`, CSS `be78805f43f1f7844a3fd7e46e5bbfee0861fe07f6a27ed44c9bdf7ce44ed5dc`.

## IN PROGRESS

- No work remains in progress for this release. Voluntary exit/re-entry and protected 15-minute player removal are live alongside the prior cadence, economy, leaderboard, tutorial, and separated admin-log release. P1/P2 work is intentionally not started.

## BROKEN / BLOCKED

- No account, frontend deployment, database, or anonymous-reachability blocker remains.
- No production integrity blocker remains.

## CUT / HIDDEN

- Black Market and advanced role bonuses remain P2.
- Office, Heist, Safety Net, and Heat actions remain hidden behind the P0 stability gate.
- No cars/taxis, new 3D scene, chat, matchmaking, second backend, or unrelated redesign was added.
- Private browsing, cleared site data, or a different browser still creates a new anonymous SpacetimeDB identity; cross-browser recovery requires a future OIDC/account-login feature and is not simulated with a callsign.

## LAST VERIFIED TEST

- Runtime: anonymous Vercel probes for `/`, `/admin`, and hashed assets; owner/anonymous SpacetimeDB Maincloud SQL and describe checks against `afterhours`; production build comparison and secret scan; module/client compilation; reducer/view authorization source review.
- Result: PASS for READY deployment `dpl_AQzqyEBLHCLRnTRG6wA1dZRt1Gwt`, byte-identical local/live assets, Maincloud program hash `a865a5c621d4336b2fd34ea91f75efeee9730024d4d3464abaed31b2b3de2efb`, published leaveWorld/reenterWorld/kickPlayer reducers, private PlayerAccessState/kick schedule tables, sender-scoped access views, unauthorized zero-row admin roster, unchanged 10m/12m schedules, and absence of password/local endpoints from frontend JavaScript.
- Timestamp: 2026-09-06 06:09 IST.
