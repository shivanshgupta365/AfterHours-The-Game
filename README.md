# AFTERHOURS

AFTERHOURS is a persistent, real-time civic survival game. Every player joins the same 19-hex city, stewards one production district, receives one civic move per 10-minute world tick, and trades resources without pausing the simulation.

This repository is a playable P0/P1 vertical slice built with React, TypeScript, and SpacetimeDB 2.10.

## What is playable

- Persistent 19-hex shared city with live population, food, power, stability, and blackout state
- Server-derived player identity, callsign, online presence, home district, and inventory
- New operators receive a $50 USD starting balance; returning balances persist unchanged
- Expanded Living Night City diorama with rain, wet streets, district lighting, and persistent structures
- Tactical and street-level inspection views in one WebGL scene; press `E` to switch and use `WASD` within the selected district
- Persistent operator personalization for callsign, civic role, suit signal color, and crest
- One civic move per world tick, enforced on the server
- Shelter, Farm, Reactor, Medbay, and Defense construction with resource costs
- Repair, feed, power, defend, sabotage, and a 15-minute cooperative blackout-recovery window
- Deterministic 10-minute world ticks and 12-minute two-dice resource pulses
- Atomic player-to-player trading with escrow, acceptance, cancellation, expiry, and cooldowns
- Private server-authored event journal exposed only through an identity-scoped admin view
- Password-gated admin access validated inside SpacetimeDB, with an 8-hour grant and failed-attempt lockout
- Offline progression and an accurate “While you were gone” return briefing
- Responsive control-room UI with keyboard-accessible controls

## Run locally

Requirements:

- Node.js 22.12 or newer
- SpacetimeDB CLI 2.10.x

Install dependencies:

```bash
npm install
npm --prefix spacetimedb install
```

Start the local database in terminal 1:

```bash
spacetime start
```

Publish the game module and regenerate the typed client bindings in terminal 2:

```bash
npm run spacetime:publish:local
npm run generate
```

Start the web client:

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). To simulate two independent players on one machine, open one session at `localhost:5173` and another at `127.0.0.1:5173`.

## Build and verify

```bash
npm run check
npm run build
spacetime build
```

Useful runtime checks:

```bash
spacetime sql afterhours "SELECT * FROM world" --server local
spacetime sql afterhours "SELECT * FROM tile" --server local
spacetime logs afterhours -n 100 --server local
```

The verified behavior matrix is in [QA.md](./QA.md).

## Architecture

```text
React UI
  ├─ subscribes to public game tables
  └─ calls typed reducers for player intent
          │
          ▼
SpacetimeDB authoritative module
  ├─ validates identity, resources, cooldowns, and one-move rule
  ├─ validates admin unlocks server-side and keeps the raw event journal private
  ├─ commits each action as one atomic transaction
  ├─ runs private 10m Tick, 12m Pulse, and exact one-shot 15m blackout-expiry schedules
  └─ replicates public game rows broadly and protected event rows only to an authorized admin identity
```

There is no trusted game state in React. The client sends intent; reducers decide whether it is legal. Randomness and time come only from the SpacetimeDB reducer context, so simulation results stay authoritative and reproducible.

Core server code lives in `spacetimedb/src/index.ts`. The client integration is in `src/App.tsx`, reusable UI is in `src/components`, the 3D experience is in `src/experience`, and generated bindings are in `src/module_bindings`.

## Game loop

1. Join and receive a home production district plus a starter cache.
2. Spend one move to build infrastructure or stabilize the shared city.
3. Resource pulses reward stewards whose district number matches the dice total.
4. Trade missing resources through the escrowed night market.
5. Coordinate around scarcity and blackouts before population and stability collapse.
6. Return later and receive a summary limited to what happened while offline.

## Deployment

Publish the authoritative module to SpacetimeDB Maincloud:

```bash
spacetime login
npm run spacetime:publish
```

Then build the frontend with:

```bash
VITE_SPACETIMEDB_HOST=wss://maincloud.spacetimedb.com \
VITE_SPACETIMEDB_DB_NAME=afterhours \
npm run build
```

Deploy `dist/` to any static host. Keep database mutations in reducers; never add a direct write path from the client.

## AI engineer track

The shipped slice establishes the safe simulation boundary the AI layer needs. The next AI work is not “put an LLM in the reducer.” It is an external director and evaluation service that proposes bounded incidents, forecasts collapse risk, powers believable civic briefings, and stress-tests balance; every proposal must still pass deterministic reducer validation.

See [AI_ENGINEERING.md](./AI_ENGINEERING.md) for the implementation sequence, contracts, metrics, and interview/demo narrative.
