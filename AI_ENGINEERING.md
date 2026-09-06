# AI Engineering Track

## What your role owns

Your AI Engineer responsibility is the intelligence around the persistent simulation, not authority over it. The game server remains the source of truth; AI observes approved snapshots and proposes constrained actions or text.

The current build gives you the required foundation:

- an authoritative world model and event history;
- deterministic ticks, pulses, scarcity, building health, and blackouts;
- authenticated player actions and atomic trades;
- data for offline summaries and future evaluations.

## Build next, in this order

### 1. Deterministic bot harness

Create 30, 60, and 100-player bot scenarios that call the same reducers as humans. Give bots explicit policies such as builder, trader, stabilizer, selfish actor, and saboteur. Seed scenario inputs and record every decision so failures can be replayed.

Outputs:

- survival time and terminal state;
- action rejection rate by reducer and reason;
- resource distribution/Gini score;
- trade completion and expiry rates;
- blackout duration and recovery rate;
- dominant strategy and deadlock detection.

### 2. Balance evaluator

Run thousands of accelerated simulations against candidate constants. Search for a healthy band rather than one “perfect” seed:

- city survives long enough for new players to understand the loop;
- cooperation materially beats isolated play;
- every resource has recurring demand;
- sabotage is meaningful but cannot permanently grief the city;
- no building/action dominates every situation.

Treat balance changes as versioned experiment configs. Do not let a model rewrite live constants.

### 3. Bounded incident director

Build an external service that reads a compact, delayed world snapshot and chooses only from a server-owned incident catalog. A proposal should look like:

```json
{
  "incidentType": "water_main_failure",
  "district": "east",
  "severity": 2,
  "reasonCode": "stable_too_long",
  "idempotencyKey": "age-240-east-water"
}
```

The server validates cooldown, allowed district, severity range, world phase, duplicate key, and global safety budget before committing it. Free-form model output never mutates a table directly.

### 4. Grounded civic briefings

Generate flavorful incident and return-summary copy only from structured event IDs and numeric deltas. Keep the deterministic fallback text already shipped. Reject unsupported names, numbers, rewards, or claims.

Recommended output contract:

```json
{
  "headline": "South grid remains dark",
  "body": "One world tick passed while your sector was offline.",
  "sourceEventIds": [184, 185],
  "tone": "urgent"
}
```

### 5. Safety and exploit signals

Add non-punitive detection for impossible click cadence, coordinated trade laundering, repeated cancel spam, and sabotage rings. Start by producing analyst flags and replay packets; do not auto-ban players from a probabilistic score.

## System boundary

```text
Public/derived snapshot → AI worker → typed proposal
                                      │
                                      ▼
                         deterministic validator reducer
                                      │
                          accept / reject + audit event
```

Never give the AI worker a reusable player token or unrestricted database credentials. Use a narrow service identity, rate limits, idempotency keys, and an append-only proposal audit trail.

## Evaluation gates

Ship an AI feature only when it passes:

1. Schema validity: every output matches the typed contract.
2. Grounding: every textual claim maps to supplied snapshot fields or event IDs.
3. Safety: invalid, duplicate, stale, or out-of-budget proposals are rejected server-side.
4. Replayability: the input snapshot, prompt/model version, output, validation result, and committed event are traceable.
5. Balance: survival and fairness metrics stay inside the agreed bands across seeds and player counts.
6. Fallback: the game remains fully playable when the AI service is absent or slow.

## First sprint ticket list

- Define `SimulationSnapshot`, `BotIntent`, `IncidentProposal`, and `DirectorDecision` schemas.
- Add a read-only snapshot exporter that omits private identities and inventories.
- Implement five deterministic bot policies and a seeded scenario runner.
- Capture JSONL replay traces and aggregate metrics into one report.
- Add a server-owned incident catalog plus proposal validation reducer.
- Implement a rules-only director baseline before comparing any model.
- Build grounding tests for generated briefing copy.
- Create a dashboard for survival curves, resource inequality, trades, and blackouts.

## Strong demo/interview narrative

“I kept AI outside the authoritative loop. SpacetimeDB owns identity, time, randomness, inventory, and atomic state transitions. The AI layer sees a privacy-safe snapshot and emits a typed proposal; a deterministic reducer can reject it. I first built seeded bots and a rules baseline so model quality is measurable. The system still runs when the model is unavailable, and every accepted incident can be replayed and audited.”
