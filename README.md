# AFTERHOURS — The Game

A persistent, real-time multiplayer civic-survival game. Up to ten operators share one living 19-hex city: build infrastructure, trade scarce resources, recover blackout zones, and keep the population and stability from collapsing.

[**Play the live game**](https://afterhours-dun.vercel.app)

![AFTERHOURS radial borough city](docs/images/afterhours-gameplay.jpg)

## The game

- One authoritative shared city with population, food, power, stability, structures, markets, and blackout state
- A 2.5D radial borough map with 19 selectable hex districts
- Up to 10 live operators with persistent identity, callsign, role, crest, home district, inventory, and leaderboard standing
- New operators start with $50; returning balances and progression remain saved
- One civic action per 10-minute World Tick
- One server-resolved two-dice Resource Pulse every 12 minutes
- Shelter, Farm, Reactor, Medbay, and Defense construction
- Repair, feed, charge, reinforce, disrupt, and cooperative blackout recovery actions
- Atomic player-to-player exchange with escrow, expiry, cancellation, and refund guarantees
- City Market buy/sell pricing with crisis scarcity
- Exact 15-minute blackout response windows
- Return briefings for changes that happened while a player was away
- Voluntary leave/re-entry and protected moderation without deleting player progress

## How to play

1. Enter a callsign and complete the eight-step in-game Guide.
2. Select your home district and build a Shelter with the starter cache.
3. Spend each civic move on construction, repair, city supplies, or crisis response.
4. Use the Market and player Exchange when you are missing a resource.
5. Coordinate blackout contributions before the response window expires.
6. Protect Food, Power, Residents, and Stability. If Residents or Stability reaches zero, the shared Night Shift is lost and a fresh shift begins; operator progress remains saved.

### Controls

- Click a district to select it.
- Press `E` to inspect the selected district.
- Use the visible `-`, `+`, and `Fit` controls to frame the city.
- While the map is focused, `Cmd/Ctrl + -` and `Cmd/Ctrl + +` control map zoom.
- Open the Operator Profile to personalize your operator or leave the current session. Re-entry restores the same saved identity.

## Architecture

```text
React + TypeScript client
  ├─ subscribes to generated SpacetimeDB tables and sender-scoped views
  └─ sends typed reducer intents
             │
             ▼
SpacetimeDB TypeScript module
  ├─ authenticates every action with ctx.sender
  ├─ validates moves, resources, prices, cooldowns, escrow, and capacity
  ├─ commits each accepted action transactionally
  ├─ runs private Tick, Pulse, blackout-expiry, and access-expiry schedules
  └─ replicates authoritative state to every subscribed client
```

SpacetimeDB is both the backend and database. React never owns trusted game state, reducers never trust a client-supplied identity, and all reducer time/randomness comes from the deterministic reducer context.

- Core module: `spacetimedb/src/index.ts`
- Client integration: `src/App.tsx`
- 2.5D city: `src/components/RadialCityMap.tsx`
- Generated bindings: `src/module_bindings`


Apache-2.0. See [LICENSE](LICENSE).
