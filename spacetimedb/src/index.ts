import {
  ScheduleAt,
  SenderError,
  schema,
  table,
  t,
  type InferSchema,
  type ReducerCtx,
} from "spacetimedb/server";
import { Timestamp, type ScheduleAt as ScheduleAtValue } from "spacetimedb";
import { ADMIN_PASSWORD } from "./admin_config";
import { GAME_CONFIG } from "./game_config";

const WORLD_ID = GAME_CONFIG.worldId;
const WORLD_TICK_INTERVAL_MICROS = GAME_CONFIG.worldTickIntervalMicros;
const WORLD_PULSE_INTERVAL_MICROS = GAME_CONFIG.worldPulseIntervalMicros;
const BLACKOUT_RESPONSE_MINUTES = Number(
  GAME_CONFIG.blackout.durationMicros / 60_000_000n,
);
const TRADE_EXPIRY_MICROS = GAME_CONFIG.trade.expiryMicros;
const TRADE_COOLDOWN_MICROS = GAME_CONFIG.trade.cooldownMicros;
const MAX_EVENT_ROWS = GAME_CONFIG.maxEventRows;
const MAX_RESOURCE_AMOUNT = GAME_CONFIG.maxResourceAmount;
const ADMIN_SESSION_MICROS = 28_800_000_000n;
const ADMIN_FAILURE_WINDOW_MICROS = 300_000_000n;
const ADMIN_LOCKOUT_MICROS = 900_000_000n;
const ADMIN_MAX_FAILED_ATTEMPTS = 5;
const PLAYER_KICK_DURATION_MICROS = 900_000_000n;

const resourceTypes = [
  "materials",
  "water",
  "tech",
  "energy",
  "supply",
] as const;
type ResourceType = (typeof resourceTypes)[number];

const buildingKinds = [
  "shelter",
  "farm",
  "reactor",
  "medbay",
  "defense",
] as const;
type BuildingKind = (typeof buildingKinds)[number];

const operatorRoles = [
  "gridkeeper",
  "builder",
  "quartermaster",
  "medic",
  "watch",
] as const;
type OperatorRole = (typeof operatorRoles)[number];

const operatorCrests = ["hex", "aid", "arc"] as const;
type OperatorCrest = (typeof operatorCrests)[number];

const buildingCosts: Record<
  BuildingKind,
  Partial<Record<ResourceType, number>>
> = {
  shelter: { materials: 2, water: 1 },
  farm: { materials: 1, water: 2 },
  reactor: { materials: 2, water: 1, tech: 2 },
  medbay: { water: 1, tech: 1, supply: 1 },
  defense: { materials: 2, tech: 1, energy: 1 },
};

const player = table(
  { public: true },
  {
    identity: t.identity().primaryKey(),
    displayName: t.string(),
    homeTileId: t.u32(),
    joinedAt: t.timestamp(),
    lastSeenAt: t.timestamp(),
    lastActionAt: t.timestamp(),
    lastTradeAtMicros: t.u64(),
    canAct: t.bool(),
    online: t.bool(),
    actionsTaken: t.u64(),
  },
);

const operatorProfile = table(
  { public: true },
  {
    identity: t.identity().primaryKey(),
    role: t.string(),
    suitColor: t.string(),
    crest: t.string(),
    updatedAt: t.timestamp(),
  },
);

const playerLocation = table(
  { public: true },
  {
    identity: t.identity().primaryKey(),
    tileId: t.u32(),
    inTaxi: t.bool(),
    updatedAt: t.timestamp(),
  },
);

const presence = table(
  { public: false },
  {
    connectionId: t.connectionId().primaryKey(),
    playerIdentity: t.identity().index(),
    connectedAt: t.timestamp(),
  },
);

const inventory = table(
  { public: true },
  {
    identity: t.identity().primaryKey(),
    materials: t.u32(),
    water: t.u32(),
    tech: t.u32(),
    energy: t.u32(),
    supply: t.u32(),
  },
);

const player_economy = table(
  { name: "player_economy", public: true },
  {
    identity: t.identity().primaryKey(),
    credits: t.u32(),
    legacy: t.u32(),
    reputation: t.i32(),
    heat: t.u32(),
    newPlayerProtectionUntil: t.timestamp(),
    updatedAt: t.timestamp(),
  },
);

const world = table(
  { public: true },
  {
    id: t.u8().primaryKey(),
    population: t.u32(),
    populationCap: t.u32(),
    food: t.u32(),
    power: t.u32(),
    stability: t.u32(),
    activeBuildings: t.u32(),
    ageTicks: t.u64(),
    tickCount: t.u64(),
    pulseCount: t.u64(),
    tradeCount: t.u64(),
    blackoutCount: t.u64(),
    structuresBuilt: t.u64(),
    lastPulseDieOne: t.u8(),
    lastPulseDieTwo: t.u8(),
    lastPulseTotal: t.u8(),
    lastTickAt: t.timestamp(),
    lastPulseAt: t.timestamp(),
    blackoutActive: t.bool(),
    blackoutDistrict: t.string(),
    blackoutStartedAt: t.timestamp(),
  },
);

const tile = table(
  { public: true },
  {
    id: t.u32().primaryKey(),
    q: t.i32(),
    r: t.i32(),
    resource: t.string(),
    pulseNumber: t.u8(),
    district: t.string(),
    online: t.bool(),
    structureCount: t.u16(),
  },
);

const building = table(
  { public: true },
  {
    id: t.u64().primaryKey().autoInc(),
    tileId: t.u32().index(),
    kind: t.string(),
    ownerIdentity: t.identity().index(),
    health: t.u16(),
    maxHealth: t.u16(),
    createdAt: t.timestamp(),
    updatedAt: t.timestamp(),
  },
);

const tradeOffer = table(
  { public: true },
  {
    id: t.u64().primaryKey().autoInc(),
    creatorIdentity: t.identity().index(),
    giveResource: t.string(),
    giveAmount: t.u32(),
    wantResource: t.string(),
    wantAmount: t.u32(),
    status: t.string(),
    createdAt: t.timestamp(),
    expiresAtMicros: t.u64(),
    acceptedBy: t.identity().optional(),
    acceptedAt: t.timestamp().optional(),
  },
);

const market_price = table(
  { name: "market_price", public: true },
  {
    resource: t.string().primaryKey(),
    baseBuyPrice: t.u32(),
    baseSellPrice: t.u32(),
    buyPrice: t.u32(),
    sellPrice: t.u32(),
    scarcityActive: t.bool(),
    updatedAt: t.timestamp(),
  },
);

const regional_blackout = table(
  { name: "regional_blackout", public: true },
  {
    id: t.u8().primaryKey(),
    sequence: t.u64(),
    active: t.bool(),
    district: t.string(),
    resource: t.string(),
    startedAt: t.timestamp(),
    expiresAt: t.timestamp(),
    energyRequired: t.u32(),
    techRequired: t.u32(),
    energyContributed: t.u32(),
    techContributed: t.u32(),
    contributorCount: t.u32(),
    restoredAt: t.timestamp().optional(),
    restoredBy: t.identity().optional(),
    resolution: t.string(),
  },
);

const blackout_contribution = table(
  { name: "blackout_contribution", public: true },
  {
    id: t.u64().primaryKey().autoInc(),
    blackoutSequence: t.u64().index(),
    playerIdentity: t.identity().index(),
    resource: t.string(),
    amount: t.u32(),
    createdAt: t.timestamp(),
  },
);

const worldEvent = table(
  { public: false },
  {
    id: t.u64().primaryKey().autoInc(),
    kind: t.string(),
    message: t.string(),
    actorIdentity: t.identity().optional(),
    createdAt: t.timestamp(),
    tick: t.u64(),
    pulse: t.u64(),
  },
);

const playerCheckpoint = table(
  { public: true },
  {
    playerIdentity: t.identity().primaryKey(),
    checkpointAt: t.timestamp(),
    population: t.u32(),
    tickCount: t.u64(),
    pulseCount: t.u64(),
    tradeCount: t.u64(),
    blackoutCount: t.u64(),
    structuresBuilt: t.u64(),
  },
);

const returnSummary = table(
  { public: true },
  {
    playerIdentity: t.identity().primaryKey(),
    awaySince: t.timestamp(),
    returnedAt: t.timestamp(),
    awayMicros: t.u64(),
    populationBefore: t.u32(),
    populationAfter: t.u32(),
    tickDelta: t.u64(),
    pulseDelta: t.u64(),
    tradeDelta: t.u64(),
    blackoutDelta: t.u64(),
    structuresBuiltDelta: t.u64(),
    acknowledged: t.bool(),
  },
);

const worldTickSchedule = table(
  {},
  {
    id: t.u64().primaryKey().autoInc(),
    scheduledAt: t.scheduleAt(),
  },
);

const worldPulseSchedule = table(
  {},
  {
    id: t.u64().primaryKey().autoInc(),
    scheduledAt: t.scheduleAt(),
  },
);

const regionalBlackoutExpirySchedule = table(
  {},
  {
    id: t.u64().primaryKey().autoInc(),
    scheduledAt: t.scheduleAt(),
    blackoutSequence: t.u64(),
  },
);

const admin_access = table(
  { name: "admin_access", public: false },
  {
    identity: t.identity().primaryKey(),
    authorized: t.bool(),
    grantedAt: t.timestamp().optional(),
    expiresAt: t.timestamp().optional(),
    failedAttempts: t.u8(),
    failureWindowStartedAt: t.timestamp().optional(),
    lockedUntil: t.timestamp().optional(),
    lastResult: t.string(),
    updatedAt: t.timestamp(),
  },
);

const adminAccessExpirySchedule = table(
  {},
  {
    id: t.u64().primaryKey().autoInc(),
    scheduledAt: t.scheduleAt(),
    adminIdentity: t.identity().index(),
    expectedExpiresAt: t.timestamp(),
  },
);

const player_access_state = table(
  { name: "player_access_state", public: false },
  {
    identity: t.identity().primaryKey(),
    state: t.string(),
    kickedAt: t.timestamp().optional(),
    kickedUntil: t.timestamp().optional(),
    kickedBy: t.identity().optional(),
    updatedAt: t.timestamp(),
  },
);

const playerKickExpirySchedule = table(
  {},
  {
    id: t.u64().primaryKey().autoInc(),
    scheduledAt: t.scheduleAt(),
    playerIdentity: t.identity().index(),
    expectedKickedUntil: t.timestamp(),
  },
);

const spacetimedb = schema({
  player,
  operatorProfile,
  playerLocation,
  presence,
  inventory,
  player_economy,
  world,
  tile,
  building,
  tradeOffer,
  market_price,
  regional_blackout,
  blackout_contribution,
  worldEvent,
  playerCheckpoint,
  returnSummary,
  worldTickSchedule,
  worldPulseSchedule,
  regionalBlackoutExpirySchedule,
  admin_access,
  adminAccessExpirySchedule,
  player_access_state,
  playerKickExpirySchedule,
});

export default spacetimedb;

type GameCtx = ReducerCtx<InferSchema<typeof spacetimedb>>;
type PlayerRow = NonNullable<
  ReturnType<GameCtx["db"]["player"]["identity"]["find"]>
>;
type InventoryRow = NonNullable<
  ReturnType<GameCtx["db"]["inventory"]["identity"]["find"]>
>;
type PlayerEconomyRow = NonNullable<
  ReturnType<GameCtx["db"]["player_economy"]["identity"]["find"]>
>;
type RegionalBlackoutRow = NonNullable<
  ReturnType<GameCtx["db"]["regional_blackout"]["id"]["find"]>
>;
type AdminAccessRow = NonNullable<
  ReturnType<GameCtx["db"]["admin_access"]["identity"]["find"]>
>;
type PlayerAccessStateRow = NonNullable<
  ReturnType<GameCtx["db"]["player_access_state"]["identity"]["find"]>
>;

const AdminAccessStatusRow = t.row("AdminAccessStatusRow", {
  identity: t.identity().primaryKey(),
  authorized: t.bool(),
  grantedAt: t.timestamp().optional(),
  expiresAt: t.timestamp().optional(),
  failedAttempts: t.u8(),
  lockedUntil: t.timestamp().optional(),
  lastResult: t.string(),
});

const PlayerAccessStatusRow = t.row("PlayerAccessStatusRow", {
  identity: t.identity().primaryKey(),
  state: t.string(),
  kickedUntil: t.timestamp().optional(),
  updatedAt: t.timestamp(),
});

const AdminPlayerAccessRow = t.row("AdminPlayerAccessRow", {
  identity: t.identity().primaryKey(),
  state: t.string(),
  kickedAt: t.timestamp().optional(),
  kickedUntil: t.timestamp().optional(),
  kickedBy: t.identity().optional(),
  updatedAt: t.timestamp(),
});

type TileSeed = {
  id: number;
  q: number;
  r: number;
  resource: string;
  pulseNumber: number;
  district: string;
};

// Axial coordinates form a radius-2 hex. The order matches the published board.
const tileSeeds: readonly TileSeed[] = [
  {
    id: 1,
    q: 0,
    r: -2,
    resource: "materials",
    pulseNumber: 5,
    district: "north",
  },
  { id: 2, q: 1, r: -2, resource: "supply", pulseNumber: 8, district: "north" },
  { id: 3, q: 2, r: -2, resource: "energy", pulseNumber: 4, district: "east" },
  { id: 4, q: -1, r: -1, resource: "water", pulseNumber: 6, district: "west" },
  { id: 5, q: 0, r: -1, resource: "tech", pulseNumber: 9, district: "north" },
  {
    id: 6,
    q: 1,
    r: -1,
    resource: "supply",
    pulseNumber: 10,
    district: "north",
  },
  {
    id: 7,
    q: 2,
    r: -1,
    resource: "materials",
    pulseNumber: 9,
    district: "east",
  },
  { id: 8, q: -2, r: 0, resource: "energy", pulseNumber: 8, district: "west" },
  {
    id: 9,
    q: -1,
    r: 0,
    resource: "materials",
    pulseNumber: 5,
    district: "west",
  },
  { id: 10, q: 0, r: 0, resource: "civic", pulseNumber: 0, district: "core" },
  { id: 11, q: 1, r: 0, resource: "water", pulseNumber: 9, district: "east" },
  { id: 12, q: 2, r: 0, resource: "tech", pulseNumber: 6, district: "east" },
  { id: 13, q: -2, r: 1, resource: "tech", pulseNumber: 6, district: "west" },
  {
    id: 14,
    q: -1,
    r: 1,
    resource: "supply",
    pulseNumber: 4,
    district: "south",
  },
  {
    id: 15,
    q: 0,
    r: 1,
    resource: "energy",
    pulseNumber: 10,
    district: "south",
  },
  { id: 16, q: 1, r: 1, resource: "water", pulseNumber: 8, district: "east" },
  {
    id: 17,
    q: -2,
    r: 2,
    resource: "materials",
    pulseNumber: 9,
    district: "south",
  },
  { id: 18, q: -1, r: 2, resource: "water", pulseNumber: 8, district: "south" },
  { id: 19, q: 0, r: 2, resource: "tech", pulseNumber: 5, district: "south" },
];

const resourceTileIds = tileSeeds
  .filter((seed) => seed.resource !== "civic")
  .map((seed) => seed.id);

function fail(message: string): never {
  throw new SenderError(message);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function safeDelta(current: bigint, before: bigint): bigint {
  return current >= before ? current - before : 0n;
}

function asResource(value: string): ResourceType {
  if (!resourceTypes.includes(value as ResourceType)) {
    fail(`Unknown resource '${value}'.`);
  }
  return value as ResourceType;
}

function asBuildingKind(value: string): BuildingKind {
  if (!buildingKinds.includes(value as BuildingKind)) {
    fail(`Unknown building type '${value}'.`);
  }
  return value as BuildingKind;
}

function asOperatorRole(value: string): OperatorRole {
  if (!operatorRoles.includes(value as OperatorRole)) {
    fail(`Unknown operator role '${value}'.`);
  }
  return value as OperatorRole;
}

function asOperatorCrest(value: string): OperatorCrest {
  if (!operatorCrests.includes(value as OperatorCrest)) {
    fail(`Unknown operator crest '${value}'.`);
  }
  return value as OperatorCrest;
}

function asSuitColor(value: string): string {
  const color = value.trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(color)) {
    fail("Suit signal must be a six-digit hexadecimal color.");
  }
  return color;
}

function effectivePlayerAccessState(
  ctx: GameCtx,
  access: PlayerAccessStateRow | null | undefined,
): "active" | "left" | "kicked" {
  if (!access) return "active";
  if (access.state !== "kicked") {
    return access.state === "left" ? "left" : "active";
  }
  if (
    access.kickedUntil &&
    ctx.timestamp.microsSinceUnixEpoch <
      access.kickedUntil.microsSinceUnixEpoch
  ) {
    return "kicked";
  }
  return "left";
}

function storedPlayerAccessState(
  access: PlayerAccessStateRow | null | undefined,
): "active" | "left" | "kicked" {
  if (access?.state === "left" || access?.state === "kicked") {
    return access.state;
  }
  return "active";
}

function writePlayerAccessState(
  ctx: GameCtx,
  row: PlayerAccessStateRow,
): void {
  const existing = ctx.db.player_access_state.identity.find(row.identity);
  if (existing) ctx.db.player_access_state.identity.update(row);
  else ctx.db.player_access_state.insert(row);
}

function clearPlayerKickExpirySchedules(
  ctx: GameCtx,
  identity: GameCtx["sender"],
): void {
  for (const schedule of [
    ...ctx.db.playerKickExpirySchedule.playerIdentity.filter(identity),
  ]) {
    ctx.db.playerKickExpirySchedule.id.delete(schedule.id);
  }
}

function removePlayerPresence(
  ctx: GameCtx,
  identity: GameCtx["sender"],
): void {
  for (const connected of [
    ...ctx.db.presence.playerIdentity.filter(identity),
  ]) {
    ctx.db.presence.connectionId.delete(connected.connectionId);
  }
}

function ensureCurrentPresence(ctx: GameCtx): void {
  if (
    ctx.connectionId &&
    !ctx.db.presence.connectionId.find(ctx.connectionId)
  ) {
    ctx.db.presence.insert({
      connectionId: ctx.connectionId,
      playerIdentity: ctx.sender,
      connectedAt: ctx.timestamp,
    });
  }
}

function requireAuthorizedAdmin(ctx: GameCtx): AdminAccessRow {
  const access = ctx.db.admin_access.identity.find(ctx.sender);
  if (
    !access?.authorized ||
    !access.expiresAt ||
    ctx.timestamp.microsSinceUnixEpoch >=
      access.expiresAt.microsSinceUnixEpoch
  ) {
    fail("Unlock the protected admin console before moderating players.");
  }
  return access;
}

function requirePlayer(ctx: GameCtx) {
  const row = ctx.db.player.identity.find(ctx.sender);
  const access = ctx.db.player_access_state.identity.find(ctx.sender);
  if (
    !row ||
    !row.online ||
    effectivePlayerAccessState(ctx, access) !== "active"
  ) {
    fail("Join the world before taking an action.");
  }
  return row;
}

function requireMove(ctx: GameCtx) {
  const row = requirePlayer(ctx);
  if (!row.canAct) {
    fail("You already used this world-tick move. Wait for the next tick.");
  }
  return row;
}

function consumeMove(ctx: GameCtx): void {
  const row = requirePlayer(ctx);
  ctx.db.player.identity.update({
    ...row,
    canAct: false,
    lastActionAt: ctx.timestamp,
    actionsTaken: row.actionsTaken + 1n,
  });
}

function requireWorld(ctx: GameCtx) {
  const row = ctx.db.world.id.find(WORLD_ID);
  if (!row) fail("The world has not been initialized.");
  return row;
}

function requireInventory(ctx: GameCtx, identity = ctx.sender): InventoryRow {
  const row = ctx.db.inventory.identity.find(identity);
  if (!row) fail("Inventory not found. Join the world first.");
  return row;
}

function timestampAfter(timestamp: GameCtx["timestamp"], delta: bigint): Timestamp {
  return new Timestamp(timestamp.microsSinceUnixEpoch + delta);
}

function clearAdminAccessExpirySchedules(
  ctx: GameCtx,
  identity: GameCtx["sender"],
): void {
  for (const schedule of [
    ...ctx.db.adminAccessExpirySchedule.adminIdentity.filter(identity),
  ]) {
    ctx.db.adminAccessExpirySchedule.id.delete(schedule.id);
  }
}

function writeAdminAccess(ctx: GameCtx, row: AdminAccessRow): void {
  const existing = ctx.db.admin_access.identity.find(row.identity);
  if (existing) ctx.db.admin_access.identity.update(row);
  else ctx.db.admin_access.insert(row);
}

function connectedPlayerCount(ctx: GameCtx): number {
  const identities: GameCtx["sender"][] = [];
  for (const connected of ctx.db.presence.iter()) {
    const joinedPlayer = ctx.db.player.identity.find(connected.playerIdentity);
    if (!joinedPlayer?.online) continue;
    const access = ctx.db.player_access_state.identity.find(
      connected.playerIdentity,
    );
    if (effectivePlayerAccessState(ctx, access) !== "active") continue;
    if (
      !identities.some((identity) =>
        identity.isEqual(connected.playerIdentity),
      )
    ) {
      identities.push(connected.playerIdentity);
    }
  }
  return identities.length;
}

function ensurePlayerEconomy(
  ctx: GameCtx,
  identity = ctx.sender,
): PlayerEconomyRow {
  const existing = ctx.db.player_economy.identity.find(identity);
  if (existing) return existing;
  const owner = ctx.db.player.identity.find(identity);
  if (!owner) fail("Player economy not found. Join the world first.");
  return ctx.db.player_economy.insert({
    identity,
    credits: GAME_CONFIG.starterCredits,
    legacy: 0,
    reputation: 0,
    heat: 0,
    newPlayerProtectionUntil: timestampAfter(
      owner.joinedAt,
      GAME_CONFIG.newPlayerProtectionMicros,
    ),
    updatedAt: ctx.timestamp,
  });
}

function updatePlayerEconomy(
  ctx: GameCtx,
  identity: GameCtx["sender"],
  changes: {
    creditsDelta?: number;
    legacyDelta?: number;
    reputationDelta?: number;
    heatDelta?: number;
  },
): PlayerEconomyRow {
  const current = ensurePlayerEconomy(ctx, identity);
  const credits = current.credits + (changes.creditsDelta ?? 0);
  if (credits < 0 || credits > GAME_CONFIG.maxCredits) {
    fail("USD balance would exceed the allowed range.");
  }
  const next = {
    ...current,
    credits,
    legacy: clamp(
      current.legacy + (changes.legacyDelta ?? 0),
      0,
      4_294_967_295,
    ),
    reputation: clamp(
      current.reputation + (changes.reputationDelta ?? 0),
      -1_000_000,
      1_000_000,
    ),
    heat: clamp(current.heat + (changes.heatDelta ?? 0), 0, 100),
    updatedAt: ctx.timestamp,
  };
  ctx.db.player_economy.identity.update(next);
  return next;
}

function marketValues(resource: ResourceType, scarce: boolean) {
  const base = GAME_CONFIG.market.prices[resource];
  const multiplier = GAME_CONFIG.market.scarcityMultiplierPercent;
  return {
    baseBuyPrice: base.buy,
    baseSellPrice: base.sell,
    buyPrice: scarce ? Math.ceil((base.buy * multiplier) / 100) : base.buy,
    sellPrice: scarce
      ? Math.ceil((base.sell * multiplier) / 100)
      : base.sell,
  };
}

function ensureMarketPrices(
  ctx: GameCtx,
  scarcityResource?: ResourceType,
): void {
  for (const resource of resourceTypes) {
    const scarce = resource === scarcityResource;
    const values = marketValues(resource, scarce);
    const existing = ctx.db.market_price.resource.find(resource);
    const next = {
      resource,
      ...values,
      scarcityActive: scarce,
      updatedAt: ctx.timestamp,
    };
    if (!existing) {
      ctx.db.market_price.insert(next);
    } else if (
      existing.baseBuyPrice !== next.baseBuyPrice ||
      existing.baseSellPrice !== next.baseSellPrice ||
      existing.buyPrice !== next.buyPrice ||
      existing.sellPrice !== next.sellPrice ||
      existing.scarcityActive !== next.scarcityActive
    ) {
      ctx.db.market_price.resource.update(next);
    }
  }
}

function ensureRegionalBlackout(ctx: GameCtx): RegionalBlackoutRow {
  const existing = ctx.db.regional_blackout.id.find(WORLD_ID);
  if (existing) return existing;
  const currentWorld = requireWorld(ctx);
  const district = currentWorld.blackoutActive
    ? currentWorld.blackoutDistrict
    : "";
  const linkedSeed = tileSeeds.find(
    (seed) => seed.district === district && seed.resource === "tech",
  );
  const startedAt = currentWorld.blackoutActive
    ? currentWorld.blackoutStartedAt
    : ctx.timestamp;
  return ctx.db.regional_blackout.insert({
    id: WORLD_ID,
    sequence:
      currentWorld.blackoutActive && currentWorld.blackoutCount > 0n
        ? currentWorld.blackoutCount
        : 0n,
    active: currentWorld.blackoutActive,
    district,
    resource: currentWorld.blackoutActive
      ? (linkedSeed?.resource ?? "tech")
      : "",
    startedAt,
    expiresAt: timestampAfter(startedAt, GAME_CONFIG.blackout.durationMicros),
    energyRequired: GAME_CONFIG.blackout.recoveryEnergy,
    techRequired: GAME_CONFIG.blackout.recoveryTech,
    energyContributed: 0,
    techContributed: 0,
    contributorCount: 0,
    restoredAt: undefined,
    restoredBy: undefined,
    resolution: currentWorld.blackoutActive ? "active" : "none",
  });
}

function scheduleHasInterval(
  scheduledAt: ScheduleAtValue,
  interval: bigint,
): boolean {
  return scheduledAt.tag === "Interval" && scheduledAt.value.micros === interval;
}

function scheduleHasTime(
  scheduledAt: ScheduleAtValue,
  microsSinceUnixEpoch: bigint,
): boolean {
  return (
    scheduledAt.tag === "Time" &&
    scheduledAt.value.microsSinceUnixEpoch === microsSinceUnixEpoch
  );
}

function clearBlackoutExpirySchedules(ctx: GameCtx): void {
  for (const schedule of [
    ...ctx.db.regionalBlackoutExpirySchedule.iter(),
  ]) {
    ctx.db.regionalBlackoutExpirySchedule.id.delete(schedule.id);
  }
}

function ensureSchedules(ctx: GameCtx): void {
  const tickSchedules = [...ctx.db.worldTickSchedule.iter()];
  if (tickSchedules.length === 0) {
    ctx.db.worldTickSchedule.insert({
      id: 0n,
      scheduledAt: ScheduleAt.interval(WORLD_TICK_INTERVAL_MICROS),
    });
  } else {
    for (const schedule of tickSchedules) {
      if (!scheduleHasInterval(schedule.scheduledAt, WORLD_TICK_INTERVAL_MICROS)) {
        ctx.db.worldTickSchedule.id.update({
          ...schedule,
          scheduledAt: ScheduleAt.interval(WORLD_TICK_INTERVAL_MICROS),
        });
      }
    }
  }
  const pulseSchedules = [...ctx.db.worldPulseSchedule.iter()];
  if (pulseSchedules.length === 0) {
    ctx.db.worldPulseSchedule.insert({
      id: 0n,
      scheduledAt: ScheduleAt.interval(WORLD_PULSE_INTERVAL_MICROS),
    });
  } else {
    for (const schedule of pulseSchedules) {
      if (!scheduleHasInterval(schedule.scheduledAt, WORLD_PULSE_INTERVAL_MICROS)) {
        ctx.db.worldPulseSchedule.id.update({
          ...schedule,
          scheduledAt: ScheduleAt.interval(WORLD_PULSE_INTERVAL_MICROS),
        });
      }
    }
  }
}

function reconcileBlackoutResponseWindow(
  ctx: GameCtx,
  blackout: RegionalBlackoutRow,
): RegionalBlackoutRow {
  const expirySchedules = [
    ...ctx.db.regionalBlackoutExpirySchedule.iter(),
  ];
  if (!blackout.active) {
    clearBlackoutExpirySchedules(ctx);
    return blackout;
  }

  const expectedExpiryMicros =
    blackout.startedAt.microsSinceUnixEpoch +
    GAME_CONFIG.blackout.durationMicros;
  let reconciled = blackout;
  if (blackout.expiresAt.microsSinceUnixEpoch !== expectedExpiryMicros) {
    reconciled = {
      ...blackout,
      expiresAt: new Timestamp(expectedExpiryMicros),
    };
    ctx.db.regional_blackout.id.update(reconciled);
  }

  if (ctx.timestamp.microsSinceUnixEpoch >= expectedExpiryMicros) {
    restoreRegionalBlackout(ctx, "expired");
    return ensureRegionalBlackout(ctx);
  }

  let matchingScheduleFound = false;
  for (const schedule of expirySchedules) {
    const matches =
      schedule.blackoutSequence === reconciled.sequence &&
      scheduleHasTime(schedule.scheduledAt, expectedExpiryMicros);
    if (matches && !matchingScheduleFound) {
      matchingScheduleFound = true;
      continue;
    }
    ctx.db.regionalBlackoutExpirySchedule.id.delete(schedule.id);
  }
  if (!matchingScheduleFound) {
    ctx.db.regionalBlackoutExpirySchedule.insert({
      id: 0n,
      scheduledAt: ScheduleAt.time(expectedExpiryMicros),
      blackoutSequence: reconciled.sequence,
    });
  }
  return reconciled;
}

function ensureP0State(ctx: GameCtx): RegionalBlackoutRow {
  for (const currentPlayer of ctx.db.player.iter()) {
    ensurePlayerEconomy(ctx, currentPlayer.identity);
  }
  const blackout = reconcileBlackoutResponseWindow(
    ctx,
    ensureRegionalBlackout(ctx),
  );
  const scarcityResource = blackout.active
    ? asResource(blackout.resource)
    : undefined;
  ensureMarketPrices(ctx, scarcityResource);
  ensureSchedules(ctx);
  return blackout;
}

function setDistrictOnline(ctx: GameCtx, district: string, online: boolean): void {
  for (const targetTile of [...ctx.db.tile.iter()]) {
    if (targetTile.district === district && targetTile.online !== online) {
      ctx.db.tile.id.update({ ...targetTile, online });
    }
  }
}

function startRegionalBlackout(
  ctx: GameCtx,
  district: string,
  resource: ResourceType,
): void {
  const blackout = ensureRegionalBlackout(ctx);
  if (blackout.active) return;
  const currentWorld = requireWorld(ctx);
  const nextBlackout = {
    ...blackout,
    sequence: blackout.sequence + 1n,
    active: true,
    district,
    resource,
    startedAt: ctx.timestamp,
    expiresAt: timestampAfter(ctx.timestamp, GAME_CONFIG.blackout.durationMicros),
    energyRequired: GAME_CONFIG.blackout.recoveryEnergy,
    techRequired: GAME_CONFIG.blackout.recoveryTech,
    energyContributed: 0,
    techContributed: 0,
    contributorCount: 0,
    restoredAt: undefined,
    restoredBy: undefined,
    resolution: "active",
  };
  ctx.db.regional_blackout.id.update(nextBlackout);
  reconcileBlackoutResponseWindow(ctx, nextBlackout);
  setDistrictOnline(ctx, district, false);
  ensureMarketPrices(ctx, resource);
  ctx.db.world.id.update({
    ...currentWorld,
    power: clamp(currentWorld.power - 15, 0, 1000),
    stability: clamp(currentWorld.stability - 8, 0, 100),
    blackoutActive: true,
    blackoutDistrict: district,
    blackoutStartedAt: ctx.timestamp,
    blackoutCount: currentWorld.blackoutCount + 1n,
  });
  const market = ctx.db.market_price.resource.find(resource);
  recordEvent(
    ctx,
    "blackout_started",
    `${district.toUpperCase()} ${resource.toUpperCase()} blackout: production offline; market buy now ${market ? `$${market.buyPrice} USD` : "scarce"}. Shared response window: ${BLACKOUT_RESPONSE_MINUTES} minutes.`,
  );
}

function restoreRegionalBlackout(
  ctx: GameCtx,
  resolution: "cooperative" | "expired",
  actorIdentity?: GameCtx["sender"],
): void {
  const blackout = ensureRegionalBlackout(ctx);
  if (!blackout.active) return;
  setDistrictOnline(ctx, blackout.district, true);
  ctx.db.regional_blackout.id.update({
    ...blackout,
    active: false,
    restoredAt: ctx.timestamp,
    restoredBy: actorIdentity,
    resolution,
  });
  clearBlackoutExpirySchedules(ctx);
  ensureMarketPrices(ctx);
  const currentWorld = requireWorld(ctx);
  ctx.db.world.id.update({
    ...currentWorld,
    power: clamp(currentWorld.power + 20, 0, 1000),
    stability: clamp(currentWorld.stability + 12, 0, 100),
    blackoutActive: false,
    blackoutDistrict: "",
  });
  if (actorIdentity) {
    updatePlayerEconomy(ctx, actorIdentity, {
      legacyDelta: GAME_CONFIG.legacy.blackoutCompletion,
      reputationDelta: GAME_CONFIG.reputation.blackoutCompletion,
    });
  }
  recordEvent(
    ctx,
    "blackout_resolved",
    resolution === "cooperative"
      ? `${blackout.contributorCount} operator${blackout.contributorCount === 1 ? "" : "s"} restored the ${blackout.district} ${blackout.resource} grid early.`
      : `The ${blackout.district} ${blackout.resource} blackout expired; production and market prices normalized.`,
    actorIdentity,
  );
}

function retainedPopulationCapacity(ctx: GameCtx): number {
  let capacity = GAME_CONFIG.worldStart.basePopulationCap;
  for (const structure of ctx.db.building.iter()) {
    if (
      structure.kind !== "shelter" ||
      structure.health === 0 ||
      structure.maxHealth === 0
    ) {
      continue;
    }
    capacity += Math.floor((25 * structure.health) / structure.maxHealth);
  }
  return capacity;
}

function startNextNightShift(
  ctx: GameCtx,
  collapsedWorld: ReturnType<typeof requireWorld>,
  nextTick: bigint,
): void {
  for (const currentTile of [...ctx.db.tile.iter()]) {
    if (!currentTile.online) {
      ctx.db.tile.id.update({ ...currentTile, online: true });
    }
  }
  const blackout = ensureRegionalBlackout(ctx);
  if (blackout.active) {
    ctx.db.regional_blackout.id.update({
      ...blackout,
      active: false,
      restoredAt: ctx.timestamp,
      restoredBy: undefined,
      resolution: "shift_reset",
    });
  }
  ensureMarketPrices(ctx);
  const populationCap = retainedPopulationCapacity(ctx);
  const population = Math.min(
    GAME_CONFIG.worldStart.population,
    populationCap,
  );
  ctx.db.world.id.update({
    ...collapsedWorld,
    population,
    populationCap,
    food: GAME_CONFIG.worldStart.food,
    power: GAME_CONFIG.worldStart.power,
    stability: GAME_CONFIG.worldStart.stability,
    ageTicks: 0n,
    tickCount: nextTick,
    lastTickAt: ctx.timestamp,
    blackoutActive: false,
    blackoutDistrict: "",
  });
  recordEvent(
    ctx,
    "night_shift_reset",
    `The previous Night Shift collapsed after ${collapsedWorld.ageTicks + 1n} ticks. A new shift began at population ${population}/${populationCap}, food ${GAME_CONFIG.worldStart.food}, power ${GAME_CONFIG.worldStart.power}, stability ${GAME_CONFIG.worldStart.stability}.`,
  );
}

function expireRegionalBlackout(ctx: GameCtx): boolean {
  const blackout = ensureRegionalBlackout(ctx);
  if (
    blackout.active &&
    ctx.timestamp.microsSinceUnixEpoch >=
      blackout.expiresAt.microsSinceUnixEpoch
  ) {
    restoreRegionalBlackout(ctx, "expired");
    return true;
  }
  return false;
}

function recordBlackoutContribution(
  ctx: GameCtx,
  sequence: bigint,
  resource: "energy" | "tech",
  amount: number,
): void {
  const rows = [...ctx.db.blackout_contribution.iter()];
  const maxRows = Number(GAME_CONFIG.maxContributionRows);
  if (rows.length >= maxRows) {
    rows.sort((left, right) => {
      const leftMicros = left.createdAt.microsSinceUnixEpoch;
      const rightMicros = right.createdAt.microsSinceUnixEpoch;
      if (leftMicros < rightMicros) return -1;
      if (leftMicros > rightMicros) return 1;
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    });
    for (const row of rows.slice(0, rows.length - maxRows + 1)) {
      ctx.db.blackout_contribution.id.delete(row.id);
    }
  }
  ctx.db.blackout_contribution.insert({
    id: 0n,
    blackoutSequence: sequence,
    playerIdentity: ctx.sender,
    resource,
    amount,
    createdAt: ctx.timestamp,
  });
}

function applyBlackoutContribution(
  ctx: GameCtx,
  energyAmount: number,
  techAmount: number,
): void {
  requireMove(ctx);
  const blackout = ensureP0State(ctx);
  if (!blackout.active) fail("There is no active blackout.");
  if (
    ctx.timestamp.microsSinceUnixEpoch >=
    blackout.expiresAt.microsSinceUnixEpoch
  ) {
    fail("Blackout contribution window expired.");
  }
  if (energyAmount < 0 || techAmount < 0 || energyAmount + techAmount < 1) {
    fail("A blackout contribution must include Energy or Tech.");
  }
  const energyRemaining =
    blackout.energyRequired - blackout.energyContributed;
  const techRemaining = blackout.techRequired - blackout.techContributed;
  if (energyAmount > energyRemaining || techAmount > techRemaining) {
    fail("Contribution exceeds the remaining blackout requirement.");
  }
  spendResources(ctx, { energy: energyAmount, tech: techAmount });
  let contributedBefore = false;
  for (const contribution of ctx.db.blackout_contribution.playerIdentity.filter(
    ctx.sender,
  )) {
    if (contribution.blackoutSequence === blackout.sequence) {
      contributedBefore = true;
      break;
    }
  }
  if (energyAmount > 0) {
    recordBlackoutContribution(ctx, blackout.sequence, "energy", energyAmount);
  }
  if (techAmount > 0) {
    recordBlackoutContribution(ctx, blackout.sequence, "tech", techAmount);
  }
  const nextBlackout = {
    ...blackout,
    energyContributed: blackout.energyContributed + energyAmount,
    techContributed: blackout.techContributed + techAmount,
    contributorCount: blackout.contributorCount + (contributedBefore ? 0 : 1),
  };
  ctx.db.regional_blackout.id.update(nextBlackout);
  updatePlayerEconomy(ctx, ctx.sender, {
    legacyDelta: GAME_CONFIG.legacy.blackoutContribution,
    reputationDelta: GAME_CONFIG.reputation.blackoutContribution,
  });
  consumeMove(ctx);
  recordEvent(
    ctx,
    "blackout_contribution",
    `${requirePlayer(ctx).displayName} contributed ${energyAmount} Energy and ${techAmount} Tech; shared recovery is ${nextBlackout.energyContributed}/${nextBlackout.energyRequired} Energy, ${nextBlackout.techContributed}/${nextBlackout.techRequired} Tech.`,
    ctx.sender,
  );
  if (
    nextBlackout.energyContributed >= nextBlackout.energyRequired &&
    nextBlackout.techContributed >= nextBlackout.techRequired
  ) {
    restoreRegionalBlackout(ctx, "cooperative", ctx.sender);
  }
}

function ensureOperatorState(ctx: GameCtx, homeTileId: number): void {
  if (!ctx.db.operatorProfile.identity.find(ctx.sender)) {
    ctx.db.operatorProfile.insert({
      identity: ctx.sender,
      role: "gridkeeper",
      suitColor: "#e6ff57",
      crest: "hex",
      updatedAt: ctx.timestamp,
    });
  }
  const location = ctx.db.playerLocation.identity.find(ctx.sender);
  if (!location) {
    ctx.db.playerLocation.insert({
      identity: ctx.sender,
      tileId: homeTileId,
      inTaxi: false,
      updatedAt: ctx.timestamp,
    });
  } else if (!ctx.db.tile.id.find(location.tileId) || location.inTaxi) {
    ctx.db.playerLocation.identity.update({
      ...location,
      tileId: ctx.db.tile.id.find(location.tileId)
        ? location.tileId
        : homeTileId,
      inTaxi: false,
      updatedAt: ctx.timestamp,
    });
  }
}

function withResource(
  row: InventoryRow,
  resource: ResourceType,
  delta: number,
): InventoryRow {
  const next = clamp(row[resource] + delta, 0, MAX_RESOURCE_AMOUNT);
  switch (resource) {
    case "materials":
      return { ...row, materials: next };
    case "water":
      return { ...row, water: next };
    case "tech":
      return { ...row, tech: next };
    case "energy":
      return { ...row, energy: next };
    case "supply":
      return { ...row, supply: next };
  }
}

function spendResources(
  ctx: GameCtx,
  costs: Partial<Record<ResourceType, number>>,
  identity = ctx.sender,
): void {
  let row = requireInventory(ctx, identity);
  for (const resource of resourceTypes) {
    const cost = costs[resource] ?? 0;
    if (!Number.isInteger(cost) || cost < 0) fail("Invalid resource cost.");
    if (row[resource] < cost) {
      fail(`Not enough ${resource}: need ${cost}, have ${row[resource]}.`);
    }
  }
  for (const resource of resourceTypes) {
    row = withResource(row, resource, -(costs[resource] ?? 0));
  }
  ctx.db.inventory.identity.update(row);
}

function activeEscrowAmount(
  ctx: GameCtx,
  identity: GameCtx["sender"],
  resource: ResourceType,
): number {
  let amount = 0;
  for (const offer of ctx.db.tradeOffer.creatorIdentity.filter(identity)) {
    if (offer.status === "active" && offer.giveResource === resource) {
      amount += offer.giveAmount;
    }
  }
  return amount;
}

function canReceiveResource(
  ctx: GameCtx,
  identity: GameCtx["sender"],
  resource: ResourceType,
  amount: number,
): boolean {
  const row = requireInventory(ctx, identity);
  return (
    row[resource] + activeEscrowAmount(ctx, identity, resource) + amount <=
    MAX_RESOURCE_AMOUNT
  );
}

function grantResource(
  ctx: GameCtx,
  identity: GameCtx["sender"],
  resource: ResourceType,
  amount: number,
): void {
  if (!Number.isInteger(amount) || amount < 0) {
    fail("Invalid resource grant.");
  }
  const row = requireInventory(ctx, identity);
  if (!canReceiveResource(ctx, identity, resource, amount)) {
    fail("Inventory capacity would be exceeded.");
  }
  ctx.db.inventory.identity.update(withResource(row, resource, amount));
}

function recordEvent(
  ctx: GameCtx,
  kind: string,
  message: string,
  actorIdentity?: GameCtx["sender"],
): void {
  const currentEvents = [...ctx.db.worldEvent.iter()];
  const maxRows = Number(MAX_EVENT_ROWS);
  if (currentEvents.length >= maxRows) {
    currentEvents.sort((left, right) => {
      const leftMicros = left.createdAt.microsSinceUnixEpoch;
      const rightMicros = right.createdAt.microsSinceUnixEpoch;
      if (leftMicros < rightMicros) return -1;
      if (leftMicros > rightMicros) return 1;
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    });
    const removeCount = currentEvents.length - maxRows + 1;
    for (const event of currentEvents.slice(0, removeCount)) {
      ctx.db.worldEvent.id.delete(event.id);
    }
  }
  const currentWorld = ctx.db.world.id.find(WORLD_ID);
  ctx.db.worldEvent.insert({
    id: 0n,
    kind,
    message,
    actorIdentity,
    createdAt: ctx.timestamp,
    tick: currentWorld?.tickCount ?? 0n,
    pulse: currentWorld?.pulseCount ?? 0n,
  });
}

function expireTrades(ctx: GameCtx): void {
  const now = ctx.timestamp.microsSinceUnixEpoch;
  const expiring = [...ctx.db.tradeOffer.iter()].filter(
    (offer) => offer.status === "active" && now >= offer.expiresAtMicros,
  );
  for (const offer of expiring) {
    const creatorInventory = ctx.db.inventory.identity.find(
      offer.creatorIdentity,
    );
    const resource = asResource(offer.giveResource);
    if (creatorInventory) {
      ctx.db.tradeOffer.id.update({ ...offer, status: "expired" });
      grantResource(ctx, offer.creatorIdentity, resource, offer.giveAmount);
    } else {
      ctx.db.tradeOffer.id.update({ ...offer, status: "expired" });
    }
    recordEvent(ctx, "trade_expired", `Trade #${offer.id} expired.`);
  }
}

function cancelActiveTradesForPlayer(
  ctx: GameCtx,
  identity: GameCtx["sender"],
): number {
  const offers = [
    ...ctx.db.tradeOffer.creatorIdentity.filter(identity),
  ].filter((offer) => offer.status === "active");
  for (const offer of offers) {
    ctx.db.tradeOffer.id.update({ ...offer, status: "cancelled" });
    if (ctx.db.inventory.identity.find(identity)) {
      grantResource(
        ctx,
        identity,
        asResource(offer.giveResource),
        offer.giveAmount,
      );
    }
  }
  return offers.length;
}

function starterInventory(ctx: GameCtx): Omit<InventoryRow, "identity"> {
  const values: Record<ResourceType, number> = {
    ...GAME_CONFIG.starterInventory,
  };
  const specialties: readonly ResourceType[] = GAME_CONFIG.starterSpecialties;
  const specialty =
    specialties[ctx.random.integerInRange(0, specialties.length - 1)];
  values[specialty] = 1;
  return values;
}

function writeReturnSummary(
  ctx: GameCtx,
  previousLastSeen: GameCtx["timestamp"],
): void {
  const currentWorld = requireWorld(ctx);
  const checkpoint = ctx.db.playerCheckpoint.playerIdentity.find(ctx.sender);
  if (!checkpoint) return;
  const awayMicrosRaw =
    ctx.timestamp.microsSinceUnixEpoch - previousLastSeen.microsSinceUnixEpoch;
  const summary = {
    playerIdentity: ctx.sender,
    awaySince: previousLastSeen,
    returnedAt: ctx.timestamp,
    awayMicros: awayMicrosRaw > 0n ? awayMicrosRaw : 0n,
    populationBefore: checkpoint.population,
    populationAfter: currentWorld.population,
    tickDelta: safeDelta(currentWorld.tickCount, checkpoint.tickCount),
    pulseDelta: safeDelta(currentWorld.pulseCount, checkpoint.pulseCount),
    tradeDelta: safeDelta(currentWorld.tradeCount, checkpoint.tradeCount),
    blackoutDelta: safeDelta(
      currentWorld.blackoutCount,
      checkpoint.blackoutCount,
    ),
    structuresBuiltDelta: safeDelta(
      currentWorld.structuresBuilt,
      checkpoint.structuresBuilt,
    ),
    acknowledged: false,
  };
  const existing = ctx.db.returnSummary.playerIdentity.find(ctx.sender);
  if (existing) ctx.db.returnSummary.playerIdentity.update(summary);
  else ctx.db.returnSummary.insert(summary);
}

function writeCheckpointForPlayer(
  ctx: GameCtx,
  identity: GameCtx["sender"],
): void {
  const currentWorld = requireWorld(ctx);
  const checkpoint = {
    playerIdentity: identity,
    checkpointAt: ctx.timestamp,
    population: currentWorld.population,
    tickCount: currentWorld.tickCount,
    pulseCount: currentWorld.pulseCount,
    tradeCount: currentWorld.tradeCount,
    blackoutCount: currentWorld.blackoutCount,
    structuresBuilt: currentWorld.structuresBuilt,
  };
  const existing = ctx.db.playerCheckpoint.playerIdentity.find(identity);
  if (existing) ctx.db.playerCheckpoint.playerIdentity.update(checkpoint);
  else ctx.db.playerCheckpoint.insert(checkpoint);
}

function writeCheckpoint(ctx: GameCtx): void {
  writeCheckpointForPlayer(ctx, ctx.sender);
}

export const myAdminAccess = spacetimedb.view(
  { name: "my_admin_access", public: true },
  t.array(AdminAccessStatusRow),
  (ctx) => {
    const access = ctx.db.admin_access.identity.find(ctx.sender);
    return [
      {
        identity: ctx.sender,
        authorized: access?.authorized ?? false,
        grantedAt: access?.grantedAt,
        expiresAt: access?.expiresAt,
        failedAttempts: access?.failedAttempts ?? 0,
        lockedUntil: access?.lockedUntil,
        lastResult: access?.lastResult ?? "not_unlocked",
      },
    ];
  },
);

export const adminEventLog = spacetimedb.view(
  { name: "admin_event_log", public: true },
  t.array(worldEvent.rowType),
  (ctx) => {
    const access = ctx.db.admin_access.identity.find(ctx.sender);
    if (!access?.authorized) return [];
    return [...ctx.db.worldEvent.iter()];
  },
);

export const myPlayerAccessStatus = spacetimedb.view(
  { name: "my_player_access_status", public: true },
  t.array(PlayerAccessStatusRow),
  (ctx) => {
    const access = ctx.db.player_access_state.identity.find(ctx.sender);
    const playerRow = ctx.db.player.identity.find(ctx.sender);
    const state = storedPlayerAccessState(access);
    return [
      {
        identity: ctx.sender,
        state,
        kickedUntil: state === "kicked" ? access?.kickedUntil : undefined,
        updatedAt:
          access?.updatedAt ?? playerRow?.lastSeenAt ?? new Timestamp(0n),
      },
    ];
  },
);

export const adminPlayerAccess = spacetimedb.view(
  { name: "admin_player_access", public: true },
  t.array(AdminPlayerAccessRow),
  (ctx) => {
    const adminAccess = ctx.db.admin_access.identity.find(ctx.sender);
    if (!adminAccess?.authorized) return [];
    return [...ctx.db.player.iter()].map((playerRow) => {
      const access = ctx.db.player_access_state.identity.find(
        playerRow.identity,
      );
      const state = storedPlayerAccessState(access);
      return {
        identity: playerRow.identity,
        state,
        kickedAt: state === "kicked" ? access?.kickedAt : undefined,
        kickedUntil: state === "kicked" ? access?.kickedUntil : undefined,
        kickedBy: state === "kicked" ? access?.kickedBy : undefined,
        updatedAt: access?.updatedAt ?? playerRow.lastSeenAt,
      };
    });
  },
);

export const unlockAdmin = spacetimedb.reducer(
  { password: t.string() },
  (ctx, { password }) => {
    const existing = ctx.db.admin_access.identity.find(ctx.sender);
    const nowMicros = ctx.timestamp.microsSinceUnixEpoch;
    const lockedUntilMicros = existing?.lockedUntil?.microsSinceUnixEpoch;
    if (
      existing &&
      lockedUntilMicros !== undefined &&
      nowMicros < lockedUntilMicros
    ) {
      writeAdminAccess(ctx, {
        ...existing,
        lastResult: "rate_limited",
        updatedAt: ctx.timestamp,
      });
      return;
    }

    if (password !== ADMIN_PASSWORD) {
      const windowStartedAt = existing?.failureWindowStartedAt;
      const insideFailureWindow =
        windowStartedAt !== undefined &&
        nowMicros - windowStartedAt.microsSinceUnixEpoch <
          ADMIN_FAILURE_WINDOW_MICROS;
      const failedAttempts = insideFailureWindow
        ? Math.min((existing?.failedAttempts ?? 0) + 1, 255)
        : 1;
      const shouldLock = failedAttempts >= ADMIN_MAX_FAILED_ATTEMPTS;
      clearAdminAccessExpirySchedules(ctx, ctx.sender);
      writeAdminAccess(ctx, {
        identity: ctx.sender,
        authorized: false,
        grantedAt: existing?.grantedAt,
        expiresAt: ctx.timestamp,
        failedAttempts,
        failureWindowStartedAt: insideFailureWindow
          ? windowStartedAt
          : ctx.timestamp,
        lockedUntil: shouldLock
          ? timestampAfter(ctx.timestamp, ADMIN_LOCKOUT_MICROS)
          : undefined,
        lastResult: shouldLock ? "rate_limited" : "denied",
        updatedAt: ctx.timestamp,
      });
      return;
    }

    const expiresAt = timestampAfter(ctx.timestamp, ADMIN_SESSION_MICROS);
    clearAdminAccessExpirySchedules(ctx, ctx.sender);
    writeAdminAccess(ctx, {
      identity: ctx.sender,
      authorized: true,
      grantedAt: ctx.timestamp,
      expiresAt,
      failedAttempts: 0,
      failureWindowStartedAt: undefined,
      lockedUntil: undefined,
      lastResult: "granted",
      updatedAt: ctx.timestamp,
    });
    ctx.db.adminAccessExpirySchedule.insert({
      id: 0n,
      scheduledAt: ScheduleAt.time(expiresAt.microsSinceUnixEpoch),
      adminIdentity: ctx.sender,
      expectedExpiresAt: expiresAt,
    });
  },
);

export const lockAdmin = spacetimedb.reducer((ctx) => {
  clearAdminAccessExpirySchedules(ctx, ctx.sender);
  const existing = ctx.db.admin_access.identity.find(ctx.sender);
  if (!existing) return;
  writeAdminAccess(ctx, {
    ...existing,
    authorized: false,
    expiresAt: ctx.timestamp,
    lastResult: "locked",
    updatedAt: ctx.timestamp,
  });
});

function assertPlayerMayEnter(
  ctx: GameCtx,
  access: PlayerAccessStateRow | null | undefined,
  explicitReentry: boolean,
): void {
  const state = effectivePlayerAccessState(ctx, access);
  if (state === "kicked") {
    const remainingMicros =
      (access?.kickedUntil?.microsSinceUnixEpoch ??
        ctx.timestamp.microsSinceUnixEpoch) -
      ctx.timestamp.microsSinceUnixEpoch;
    const remainingMinutes = Math.max(
      1,
      Math.ceil(Number(remainingMicros) / 60_000_000),
    );
    fail(
      `This operator was removed by an admin. Re-entry unlocks in about ${remainingMinutes} minute${remainingMinutes === 1 ? "" : "s"}.`,
    );
  }
  if (explicitReentry && state !== "left") {
    fail("This operator has not voluntarily left the city.");
  }
  if (!explicitReentry && state === "left") {
    fail("Use Re-enter city to return after leaving.");
  }
}

function activateExistingPlayer(
  ctx: GameCtx,
  existing: PlayerRow,
  displayName: string,
  explicitReentry: boolean,
): void {
  const access = ctx.db.player_access_state.identity.find(ctx.sender);
  assertPlayerMayEnter(ctx, access, explicitReentry);
  if (
    !existing.online &&
    connectedPlayerCount(ctx) >= GAME_CONFIG.maxPlayers
  ) {
    fail(
      `City capacity reached: at most ${GAME_CONFIG.maxPlayers} connected operators may join.`,
    );
  }
  ensureP0State(ctx);
  let connectionCount = 0;
  for (const row of ctx.db.presence.playerIdentity.filter(ctx.sender)) {
    if (row.playerIdentity.isEqual(ctx.sender)) connectionCount += 1;
  }
  if (connectionCount <= 1) {
    writeReturnSummary(ctx, existing.lastSeenAt);
  }
  ensureCurrentPresence(ctx);
  ctx.db.player.identity.update({
    ...existing,
    displayName,
    lastSeenAt: ctx.timestamp,
    online: true,
  });
  clearPlayerKickExpirySchedules(ctx, ctx.sender);
  writePlayerAccessState(ctx, {
    identity: ctx.sender,
    state: "active",
    kickedAt: undefined,
    kickedUntil: undefined,
    kickedBy: undefined,
    updatedAt: ctx.timestamp,
  });
  ensureOperatorState(ctx, existing.homeTileId);
}

export const init = spacetimedb.init((ctx) => {
  if (!ctx.db.world.id.find(WORLD_ID)) {
    ctx.db.world.insert({
      id: WORLD_ID,
      population: GAME_CONFIG.worldStart.population,
      populationCap: GAME_CONFIG.worldStart.basePopulationCap,
      food: GAME_CONFIG.worldStart.food,
      power: GAME_CONFIG.worldStart.power,
      stability: GAME_CONFIG.worldStart.stability,
      activeBuildings: 0,
      ageTicks: 0n,
      tickCount: 0n,
      pulseCount: 0n,
      tradeCount: 0n,
      blackoutCount: 0n,
      structuresBuilt: 0n,
      lastPulseDieOne: 0,
      lastPulseDieTwo: 0,
      lastPulseTotal: 0,
      lastTickAt: ctx.timestamp,
      lastPulseAt: ctx.timestamp,
      blackoutActive: false,
      blackoutDistrict: "",
      blackoutStartedAt: ctx.timestamp,
    });
  }
  const validTileIds = new Set(tileSeeds.map((seed) => seed.id));
  for (const existing of [...ctx.db.tile.iter()]) {
    if (!validTileIds.has(existing.id)) ctx.db.tile.id.delete(existing.id);
  }
  for (const seed of tileSeeds) {
    if (!ctx.db.tile.id.find(seed.id)) {
      ctx.db.tile.insert({ ...seed, online: true, structureCount: 0 });
    }
  }
  ensureP0State(ctx);
  recordEvent(ctx, "world_initialized", "AFTERHOURS is alive.");
});

export const onConnect = spacetimedb.clientConnected((ctx) => {
  const access = ctx.db.player_access_state.identity.find(ctx.sender);
  if (effectivePlayerAccessState(ctx, access) !== "active") return;
  if (
    ctx.connectionId &&
    !ctx.db.presence.connectionId.find(ctx.connectionId)
  ) {
    ctx.db.presence.insert({
      connectionId: ctx.connectionId,
      playerIdentity: ctx.sender,
      connectedAt: ctx.timestamp,
    });
  }
});

export const onDisconnect = spacetimedb.clientDisconnected((ctx) => {
  if (ctx.connectionId) ctx.db.presence.connectionId.delete(ctx.connectionId);
  const existing = ctx.db.player.identity.find(ctx.sender);
  if (!existing) return;
  let stillConnected = false;
  for (const row of ctx.db.presence.playerIdentity.filter(ctx.sender)) {
    if (row.playerIdentity.isEqual(ctx.sender)) {
      stillConnected = true;
      break;
    }
  }
  const stillOnline = existing.online && stillConnected;
  if (existing.online && !stillOnline) writeCheckpoint(ctx);
  ctx.db.player.identity.update({
    ...existing,
    online: stillOnline,
    lastSeenAt: stillOnline ? existing.lastSeenAt : ctx.timestamp,
  });
});

export const joinWorld = spacetimedb.reducer(
  { displayName: t.string() },
  (ctx, { displayName }) => {
    const cleanName = displayName.trim().replace(/\s+/g, " ");
    if (cleanName.length < 1 || cleanName.length > 24) {
      fail("Display name must be between 1 and 24 characters.");
    }
    const existing = ctx.db.player.identity.find(ctx.sender);
    if (existing) {
      activateExistingPlayer(ctx, existing, cleanName, false);
      return;
    }
    if (connectedPlayerCount(ctx) >= GAME_CONFIG.maxPlayers) {
      fail(
        `City capacity reached: at most ${GAME_CONFIG.maxPlayers} connected operators may join.`,
      );
    }
    const playerNumber = Number(ctx.db.player.count());
    const homeTileId = resourceTileIds[playerNumber % resourceTileIds.length];
    ctx.db.player.insert({
      identity: ctx.sender,
      displayName: cleanName,
      homeTileId,
      joinedAt: ctx.timestamp,
      lastSeenAt: ctx.timestamp,
      lastActionAt: ctx.timestamp,
      lastTradeAtMicros: 0n,
      canAct: true,
      online: true,
      actionsTaken: 0n,
    });
    ensureCurrentPresence(ctx);
    writePlayerAccessState(ctx, {
      identity: ctx.sender,
      state: "active",
      kickedAt: undefined,
      kickedUntil: undefined,
      kickedBy: undefined,
      updatedAt: ctx.timestamp,
    });
    ensureOperatorState(ctx, homeTileId);
    ctx.db.inventory.insert({ identity: ctx.sender, ...starterInventory(ctx) });
    ensurePlayerEconomy(ctx);
    ensureP0State(ctx);
    writeCheckpoint(ctx);
    const currentWorld = requireWorld(ctx);
    ctx.db.returnSummary.insert({
      playerIdentity: ctx.sender,
      awaySince: ctx.timestamp,
      returnedAt: ctx.timestamp,
      awayMicros: 0n,
      populationBefore: currentWorld.population,
      populationAfter: currentWorld.population,
      tickDelta: 0n,
      pulseDelta: 0n,
      tradeDelta: 0n,
      blackoutDelta: 0n,
      structuresBuiltDelta: 0n,
      acknowledged: true,
    });
    recordEvent(
      ctx,
      "player_joined",
      `${cleanName} joined district stewardship on hex ${homeTileId}.`,
      ctx.sender,
    );
  },
);

export const reenterWorld = spacetimedb.reducer((ctx) => {
  const existing = ctx.db.player.identity.find(ctx.sender);
  if (!existing) fail("Join the city before attempting to re-enter it.");
  activateExistingPlayer(
    ctx,
    existing,
    existing.displayName,
    true,
  );
  recordEvent(
    ctx,
    "player_reentered",
    `${existing.displayName} re-entered the city.`,
    ctx.sender,
  );
});

export const leaveWorld = spacetimedb.reducer((ctx) => {
  const actor = requirePlayer(ctx);
  writeCheckpointForPlayer(ctx, ctx.sender);
  const cancelledTradeCount = cancelActiveTradesForPlayer(ctx, ctx.sender);
  removePlayerPresence(ctx, ctx.sender);
  ctx.db.player.identity.update({
    ...actor,
    online: false,
    lastSeenAt: ctx.timestamp,
  });
  clearPlayerKickExpirySchedules(ctx, ctx.sender);
  writePlayerAccessState(ctx, {
    identity: ctx.sender,
    state: "left",
    kickedAt: undefined,
    kickedUntil: undefined,
    kickedBy: undefined,
    updatedAt: ctx.timestamp,
  });
  recordEvent(
    ctx,
    "player_left",
    `${actor.displayName} left the city${
      cancelledTradeCount > 0
        ? `; ${cancelledTradeCount} active trade${cancelledTradeCount === 1 ? " was" : "s were"} cancelled and refunded`
        : ""
    }.`,
    ctx.sender,
  );
});

export const kickPlayer = spacetimedb.reducer(
  { playerIdentity: t.identity() },
  (ctx, { playerIdentity }) => {
    requireAuthorizedAdmin(ctx);
    if (playerIdentity.isEqual(ctx.sender)) {
      fail("You cannot remove your own operator session.");
    }
    const target = ctx.db.player.identity.find(playerIdentity);
    if (!target) fail("Player not found.");
    const existingAccess =
      ctx.db.player_access_state.identity.find(playerIdentity);
    if (effectivePlayerAccessState(ctx, existingAccess) === "kicked") {
      fail("That player is already in the 15-minute re-entry lock.");
    }

    writeCheckpointForPlayer(ctx, playerIdentity);
    const cancelledTradeCount = cancelActiveTradesForPlayer(
      ctx,
      playerIdentity,
    );
    removePlayerPresence(ctx, playerIdentity);
    ctx.db.player.identity.update({
      ...target,
      online: false,
      lastSeenAt: ctx.timestamp,
    });

    const kickedUntil = timestampAfter(
      ctx.timestamp,
      PLAYER_KICK_DURATION_MICROS,
    );
    clearPlayerKickExpirySchedules(ctx, playerIdentity);
    writePlayerAccessState(ctx, {
      identity: playerIdentity,
      state: "kicked",
      kickedAt: ctx.timestamp,
      kickedUntil,
      kickedBy: ctx.sender,
      updatedAt: ctx.timestamp,
    });
    ctx.db.playerKickExpirySchedule.insert({
      id: 0n,
      scheduledAt: ScheduleAt.time(kickedUntil.microsSinceUnixEpoch),
      playerIdentity,
      expectedKickedUntil: kickedUntil,
    });
    recordEvent(
      ctx,
      "player_kicked",
      `${target.displayName} was removed for 15 minutes${
        cancelledTradeCount > 0
          ? `; ${cancelledTradeCount} active trade${cancelledTradeCount === 1 ? " was" : "s were"} cancelled and refunded`
          : ""
      }.`,
      ctx.sender,
    );
  },
);

export const updateOperatorProfile = spacetimedb.reducer(
  {
    displayName: t.string(),
    role: t.string(),
    suitColor: t.string(),
    crest: t.string(),
  },
  (ctx, { displayName, role, suitColor, crest }) => {
    const actor = requirePlayer(ctx);
    const cleanName = displayName.trim().replace(/\s+/g, " ");
    if (cleanName.length < 2 || cleanName.length > 20) {
      fail("Callsign must be between 2 and 20 characters.");
    }
    const cleanRole = asOperatorRole(role);
    const cleanColor = asSuitColor(suitColor);
    const cleanCrest = asOperatorCrest(crest);
    const nextProfile = {
      identity: ctx.sender,
      role: cleanRole,
      suitColor: cleanColor,
      crest: cleanCrest,
      updatedAt: ctx.timestamp,
    };
    const existingProfile = ctx.db.operatorProfile.identity.find(ctx.sender);
    if (existingProfile) {
      ctx.db.operatorProfile.identity.update(nextProfile);
    } else {
      ctx.db.operatorProfile.insert(nextProfile);
    }
    ctx.db.player.identity.update({ ...actor, displayName: cleanName });
  },
);

export const updatePlayerLocation = spacetimedb.reducer(
  { tileId: t.u32(), inTaxi: t.bool() },
  (ctx, { tileId, inTaxi }) => {
    const actor = requirePlayer(ctx);
    const destination = ctx.db.tile.id.find(tileId);
    if (!destination) fail("Taxi destination not found.");
    const nextLocation = {
      identity: ctx.sender,
      tileId,
      inTaxi,
      updatedAt: ctx.timestamp,
    };
    const existingLocation = ctx.db.playerLocation.identity.find(ctx.sender);
    if (existingLocation) {
      if (inTaxi) {
        if (existingLocation.inTaxi) fail("A taxi trip is already active.");
        if (existingLocation.tileId !== tileId) {
          fail("Taxi pickup must begin in your current district.");
        }
      } else if (!existingLocation.inTaxi && existingLocation.tileId !== tileId) {
        fail("Call a taxi before changing districts.");
      }
      ctx.db.playerLocation.identity.update(nextLocation);
    } else {
      ctx.db.playerLocation.insert({
        ...nextLocation,
        tileId: actor.homeTileId,
      });
    }
  },
);

export const acknowledgeReturnSummary = spacetimedb.reducer((ctx) => {
  requirePlayer(ctx);
  writeCheckpoint(ctx);
  const summary = ctx.db.returnSummary.playerIdentity.find(ctx.sender);
  if (summary) {
    ctx.db.returnSummary.playerIdentity.update({
      ...summary,
      acknowledged: true,
    });
  }
});

export const build = spacetimedb.reducer(
  { tileId: t.u32(), buildingKind: t.string() },
  (ctx, { tileId, buildingKind }) => {
    requireMove(ctx);
    const kind = asBuildingKind(buildingKind);
    const targetTile = ctx.db.tile.id.find(tileId);
    if (!targetTile) fail("Tile not found.");
    if (targetTile.resource === "civic")
      fail("The Civic Core cannot be built on.");
    if (!targetTile.online)
      fail("That district is offline during the blackout.");
    if (targetTile.structureCount >= 2) fail("This MVP tile is already full.");
    for (const existing of ctx.db.building.tileId.filter(tileId)) {
      if (existing.kind === kind) fail(`This tile already has a ${kind}.`);
    }
    spendResources(ctx, buildingCosts[kind]);
    ctx.db.building.insert({
      id: 0n,
      tileId,
      kind,
      ownerIdentity: ctx.sender,
      health: 100,
      maxHealth: 100,
      createdAt: ctx.timestamp,
      updatedAt: ctx.timestamp,
    });
    ctx.db.tile.id.update({
      ...targetTile,
      structureCount: targetTile.structureCount + 1,
    });
    const currentWorld = requireWorld(ctx);
    let populationCap = currentWorld.populationCap;
    let food = currentWorld.food;
    let powerValue = currentWorld.power;
    let stability = currentWorld.stability;
    if (kind === "shelter") populationCap += 25;
    if (kind === "farm") food = clamp(food + 5, 0, 1000);
    if (kind === "reactor") powerValue = clamp(powerValue + 10, 0, 1000);
    if (kind === "medbay") stability = clamp(stability + 3, 0, 100);
    if (kind === "defense") stability = clamp(stability + 5, 0, 100);
    ctx.db.world.id.update({
      ...currentWorld,
      populationCap,
      food,
      power: powerValue,
      stability,
      activeBuildings: currentWorld.activeBuildings + 1,
      structuresBuilt: currentWorld.structuresBuilt + 1n,
    });
    updatePlayerEconomy(ctx, ctx.sender, {
      legacyDelta: GAME_CONFIG.legacy.build,
    });
    consumeMove(ctx);
    recordEvent(
      ctx,
      "building_built",
      `${requirePlayer(ctx).displayName} built a ${kind} on hex ${tileId}.`,
      ctx.sender,
    );
  },
);

export const repair = spacetimedb.reducer(
  { buildingId: t.u64() },
  (ctx, { buildingId }) => {
    requireMove(ctx);
    const target = ctx.db.building.id.find(buildingId);
    if (!target) fail("Building not found.");
    const targetTile = ctx.db.tile.id.find(target.tileId);
    if (!targetTile?.online) fail("That building is in an offline district.");
    if (target.health >= target.maxHealth)
      fail("That building is already healthy.");
    spendResources(ctx, { tech: 1 });
    ctx.db.building.id.update({
      ...target,
      health: Math.min(target.maxHealth, target.health + 35),
      updatedAt: ctx.timestamp,
    });
    const currentWorld = requireWorld(ctx);
    ctx.db.world.id.update({
      ...currentWorld,
      power:
        target.kind === "reactor"
          ? clamp(currentWorld.power + 12, 0, 1000)
          : currentWorld.power,
      stability: clamp(currentWorld.stability + 1, 0, 100),
    });
    updatePlayerEconomy(ctx, ctx.sender, {
      legacyDelta: GAME_CONFIG.legacy.repair,
      reputationDelta: GAME_CONFIG.reputation.repair,
    });
    consumeMove(ctx);
    recordEvent(
      ctx,
      "building_repaired",
      `${requirePlayer(ctx).displayName} repaired the ${target.kind}.`,
      ctx.sender,
    );
  },
);

export const feed = spacetimedb.reducer(
  { amount: t.u32() },
  (ctx, { amount }) => {
    requireMove(ctx);
    if (amount < 1 || amount > 10)
      fail("Feed amount must be between 1 and 10.");
    spendResources(ctx, { supply: amount });
    const currentWorld = requireWorld(ctx);
    ctx.db.world.id.update({
      ...currentWorld,
      food: clamp(currentWorld.food + amount * 8, 0, 1000),
      stability: clamp(currentWorld.stability + Math.ceil(amount / 2), 0, 100),
    });
    consumeMove(ctx);
    recordEvent(
      ctx,
      "city_fed",
      `${requirePlayer(ctx).displayName} supplied the city.`,
      ctx.sender,
    );
  },
);

export const power = spacetimedb.reducer(
  { amount: t.u32() },
  (ctx, { amount }) => {
    requireMove(ctx);
    if (amount < 1 || amount > 10)
      fail("Power amount must be between 1 and 10.");
    spendResources(ctx, { energy: amount });
    const currentWorld = requireWorld(ctx);
    ctx.db.world.id.update({
      ...currentWorld,
      power: clamp(currentWorld.power + amount * 10, 0, 1000),
    });
    consumeMove(ctx);
    recordEvent(
      ctx,
      "city_powered",
      `${requirePlayer(ctx).displayName} restored city power.`,
      ctx.sender,
    );
  },
);

export const defend = spacetimedb.reducer(
  { tileId: t.u32() },
  (ctx, { tileId }) => {
    requireMove(ctx);
    const targetTile = ctx.db.tile.id.find(tileId);
    if (!targetTile) fail("Tile not found.");
    if (!targetTile.online) fail("That district is offline.");
    const structures = [...ctx.db.building.tileId.filter(tileId)];
    if (structures.length === 0)
      fail("There is nothing to defend on that tile.");
    spendResources(ctx, { materials: 1 });
    for (const structure of structures) {
      ctx.db.building.id.update({
        ...structure,
        health: Math.min(structure.maxHealth, structure.health + 10),
        updatedAt: ctx.timestamp,
      });
    }
    const currentWorld = requireWorld(ctx);
    ctx.db.world.id.update({
      ...currentWorld,
      stability: clamp(currentWorld.stability + 4, 0, 100),
    });
    consumeMove(ctx);
    recordEvent(
      ctx,
      "district_defended",
      `${requirePlayer(ctx).displayName} reinforced hex ${tileId}.`,
      ctx.sender,
    );
  },
);

export const sabotage = spacetimedb.reducer(
  { tileId: t.u32() },
  (ctx, { tileId }) => {
    const actor = requireMove(ctx);
    const targetTile = ctx.db.tile.id.find(tileId);
    if (!targetTile) fail("Tile not found.");
    if (!targetTile.online || targetTile.resource === "civic") {
      fail("That tile cannot be sabotaged.");
    }
    if (actor.homeTileId === tileId) fail("You cannot sabotage your home hex.");
    const currentWorld = requireWorld(ctx);
    if (currentWorld.stability < 40) {
      fail("Sabotage is disabled while city stability is critical.");
    }
    const target = [...ctx.db.building.tileId.filter(tileId)].find(
      (structure) => !structure.ownerIdentity.isEqual(ctx.sender),
    );
    if (!target) fail("No eligible rival structure is on that tile.");
    const minimumHealth = Math.max(1, Math.ceil(target.maxHealth / 4));
    if (target.health <= minimumHealth) {
      fail("Safety limit reached; sabotage cannot destroy a structure.");
    }
    spendResources(ctx, { tech: 1 });
    ctx.db.building.id.update({
      ...target,
      health: Math.max(minimumHealth, target.health - 15),
      updatedAt: ctx.timestamp,
    });
    ctx.db.world.id.update({
      ...currentWorld,
      stability: clamp(currentWorld.stability - 2, 0, 100),
    });
    updatePlayerEconomy(ctx, ctx.sender, {
      legacyDelta: GAME_CONFIG.legacy.sabotage,
      reputationDelta: GAME_CONFIG.reputation.sabotage,
      heatDelta: GAME_CONFIG.heat.sabotage,
    });
    consumeMove(ctx);
    recordEvent(
      ctx,
      "sabotage",
      `${actor.displayName} disrupted a ${target.kind} on hex ${tileId}.`,
      ctx.sender,
    );
  },
);

export const resolveBlackout = spacetimedb.reducer((ctx) => {
  const blackout = ensureP0State(ctx);
  if (!blackout.active) fail("There is no active blackout.");
  applyBlackoutContribution(
    ctx,
    Math.min(1, blackout.energyRequired - blackout.energyContributed),
    Math.min(1, blackout.techRequired - blackout.techContributed),
  );
});

export const contributeToBlackout = spacetimedb.reducer(
  { resource: t.string(), amount: t.u32() },
  (ctx, { resource, amount }) => {
    const contributionResource = asResource(resource);
    if (contributionResource !== "energy" && contributionResource !== "tech") {
      fail("Blackout recovery accepts only Energy or Tech.");
    }
    if (amount < 1 || amount > GAME_CONFIG.blackout.recoveryEnergy) {
      fail("Blackout contribution amount is outside the allowed range.");
    }
    applyBlackoutContribution(
      ctx,
      contributionResource === "energy" ? amount : 0,
      contributionResource === "tech" ? amount : 0,
    );
  },
);

export const marketBuy = spacetimedb.reducer(
  { resource: t.string(), amount: t.u32() },
  (ctx, { resource, amount }) => {
    const actor = requirePlayer(ctx);
    ensureP0State(ctx);
    expireRegionalBlackout(ctx);
    const selectedResource = asResource(resource);
    if (amount < 1 || amount > GAME_CONFIG.market.maxTransactionAmount) {
      fail("Market amount is outside the allowed range.");
    }
    const price = ctx.db.market_price.resource.find(selectedResource);
    if (!price) fail("Market price is unavailable.");
    const total = price.buyPrice * amount;
    const economy = ensurePlayerEconomy(ctx);
    if (economy.credits < total) {
      fail(`Not enough USD: need $${total}, have $${economy.credits}.`);
    }
    const currentInventory = requireInventory(ctx);
    if (!canReceiveResource(ctx, ctx.sender, selectedResource, amount)) {
      fail("Inventory capacity would be exceeded.");
    }
    ctx.db.inventory.identity.update(
      withResource(currentInventory, selectedResource, amount),
    );
    updatePlayerEconomy(ctx, ctx.sender, { creditsDelta: -total });
    recordEvent(
      ctx,
      "market_buy",
      `${actor.displayName} bought ${amount} ${selectedResource} from the City Market for $${total} USD.`,
      ctx.sender,
    );
  },
);

export const marketSell = spacetimedb.reducer(
  { resource: t.string(), amount: t.u32() },
  (ctx, { resource, amount }) => {
    const actor = requirePlayer(ctx);
    ensureP0State(ctx);
    expireRegionalBlackout(ctx);
    const selectedResource = asResource(resource);
    if (amount < 1 || amount > GAME_CONFIG.market.maxTransactionAmount) {
      fail("Market amount is outside the allowed range.");
    }
    const price = ctx.db.market_price.resource.find(selectedResource);
    if (!price) fail("Market price is unavailable.");
    const currentInventory = requireInventory(ctx);
    if (currentInventory[selectedResource] < amount) {
      fail(
        `Not enough ${selectedResource}: need ${amount}, have ${currentInventory[selectedResource]}.`,
      );
    }
    const total = price.sellPrice * amount;
    const economy = ensurePlayerEconomy(ctx);
    if (economy.credits + total > GAME_CONFIG.maxCredits) {
      fail("USD balance would exceed the allowed range.");
    }
    ctx.db.inventory.identity.update(
      withResource(currentInventory, selectedResource, -amount),
    );
    updatePlayerEconomy(ctx, ctx.sender, { creditsDelta: total });
    recordEvent(
      ctx,
      "market_sell",
      `${actor.displayName} sold ${amount} ${selectedResource} to the City Market for $${total} USD.`,
      ctx.sender,
    );
  },
);

export const createTrade = spacetimedb.reducer(
  {
    giveResource: t.string(),
    giveAmount: t.u32(),
    wantResource: t.string(),
    wantAmount: t.u32(),
  },
  (ctx, { giveResource, giveAmount, wantResource, wantAmount }) => {
    const actor = requirePlayer(ctx);
    expireTrades(ctx);
    const give = asResource(giveResource);
    const want = asResource(wantResource);
    if (give === want) fail("A trade must exchange different resources.");
    if (
      giveAmount < 1 ||
      giveAmount > GAME_CONFIG.trade.maxAmount ||
      wantAmount < 1 ||
      wantAmount > GAME_CONFIG.trade.maxAmount
    ) {
      fail(
        `Trade amounts must be between 1 and ${GAME_CONFIG.trade.maxAmount}.`,
      );
    }
    let activeOfferCount = 0;
    for (const offer of ctx.db.tradeOffer.creatorIdentity.filter(ctx.sender)) {
      if (offer.status === "active") activeOfferCount += 1;
    }
    if (activeOfferCount >= GAME_CONFIG.trade.maxActiveOffers) {
      fail("You already have the maximum number of active offers.");
    }
    const now = ctx.timestamp.microsSinceUnixEpoch;
    if (
      actor.lastTradeAtMicros > 0n &&
      now - actor.lastTradeAtMicros < TRADE_COOLDOWN_MICROS
    ) {
      fail("Trade cooldown is still active.");
    }
    spendResources(ctx, { [give]: giveAmount });
    ctx.db.tradeOffer.insert({
      id: 0n,
      creatorIdentity: ctx.sender,
      giveResource: give,
      giveAmount,
      wantResource: want,
      wantAmount,
      status: "active",
      createdAt: ctx.timestamp,
      expiresAtMicros: now + TRADE_EXPIRY_MICROS,
      acceptedBy: undefined,
      acceptedAt: undefined,
    });
    ctx.db.player.identity.update({ ...actor, lastTradeAtMicros: now });
    recordEvent(
      ctx,
      "trade_created",
      `${actor.displayName} offered ${giveAmount} ${give} for ${wantAmount} ${want}.`,
      ctx.sender,
    );
  },
);

export const acceptTrade = spacetimedb.reducer(
  { tradeId: t.u64() },
  (ctx, { tradeId }) => {
    const actor = requirePlayer(ctx);
    expireTrades(ctx);
    const offer = ctx.db.tradeOffer.id.find(tradeId);
    if (!offer || offer.status !== "active")
      fail("Trade is no longer available.");
    if (offer.creatorIdentity.isEqual(ctx.sender)) {
      fail("You cannot accept your own trade.");
    }
    const give = asResource(offer.giveResource);
    const want = asResource(offer.wantResource);
    if (!canReceiveResource(ctx, ctx.sender, give, offer.giveAmount)) {
      fail("Your inventory cannot receive the offered resources.");
    }
    if (
      !canReceiveResource(
        ctx,
        offer.creatorIdentity,
        want,
        offer.wantAmount,
      )
    ) {
      fail("The creator's inventory cannot receive the requested resources.");
    }
    spendResources(ctx, { [want]: offer.wantAmount });
    grantResource(ctx, offer.creatorIdentity, want, offer.wantAmount);
    grantResource(ctx, ctx.sender, give, offer.giveAmount);
    ctx.db.tradeOffer.id.update({
      ...offer,
      status: "accepted",
      acceptedBy: ctx.sender,
      acceptedAt: ctx.timestamp,
    });
    const currentWorld = requireWorld(ctx);
    ctx.db.world.id.update({
      ...currentWorld,
      tradeCount: currentWorld.tradeCount + 1n,
    });
    updatePlayerEconomy(ctx, ctx.sender, {
      legacyDelta: GAME_CONFIG.legacy.trade,
      reputationDelta: GAME_CONFIG.reputation.trade,
    });
    updatePlayerEconomy(ctx, offer.creatorIdentity, {
      legacyDelta: GAME_CONFIG.legacy.trade,
      reputationDelta: GAME_CONFIG.reputation.trade,
    });
    recordEvent(
      ctx,
      "trade_accepted",
      `${actor.displayName} accepted trade #${tradeId}.`,
      ctx.sender,
    );
  },
);

export const cancelTrade = spacetimedb.reducer(
  { tradeId: t.u64() },
  (ctx, { tradeId }) => {
    requirePlayer(ctx);
    expireTrades(ctx);
    const offer = ctx.db.tradeOffer.id.find(tradeId);
    if (!offer || offer.status !== "active") fail("Trade is no longer active.");
    if (!offer.creatorIdentity.isEqual(ctx.sender)) {
      fail("Only the creator may cancel this trade.");
    }
    const give = asResource(offer.giveResource);
    ctx.db.tradeOffer.id.update({ ...offer, status: "cancelled" });
    grantResource(ctx, ctx.sender, give, offer.giveAmount);
    recordEvent(
      ctx,
      "trade_cancelled",
      `Trade #${tradeId} was cancelled.`,
      ctx.sender,
    );
  },
);

export const expirePlayerKickOnSchedule = spacetimedb.reducer(
  { onSchedule: playerKickExpirySchedule },
  { scheduledExpiry: playerKickExpirySchedule.rowType },
  (ctx, { scheduledExpiry }) => {
    const access = ctx.db.player_access_state.identity.find(
      scheduledExpiry.playerIdentity,
    );
    if (
      access?.state !== "kicked" ||
      !access.kickedUntil ||
      access.kickedUntil.microsSinceUnixEpoch !==
        scheduledExpiry.expectedKickedUntil.microsSinceUnixEpoch
    ) {
      return;
    }
    if (
      ctx.timestamp.microsSinceUnixEpoch <
      access.kickedUntil.microsSinceUnixEpoch
    ) {
      ctx.db.playerKickExpirySchedule.insert({
        id: 0n,
        scheduledAt: ScheduleAt.time(
          access.kickedUntil.microsSinceUnixEpoch,
        ),
        playerIdentity: access.identity,
        expectedKickedUntil: access.kickedUntil,
      });
      return;
    }
    writePlayerAccessState(ctx, {
      ...access,
      state: "left",
      kickedAt: undefined,
      kickedUntil: undefined,
      kickedBy: undefined,
      updatedAt: ctx.timestamp,
    });
    recordEvent(
      ctx,
      "player_kick_expired",
      "A removed operator may now choose to re-enter the city.",
    );
  },
);

export const expireAdminAccessOnSchedule = spacetimedb.reducer(
  { onSchedule: adminAccessExpirySchedule },
  { scheduledExpiry: adminAccessExpirySchedule.rowType },
  (ctx, { scheduledExpiry }) => {
    const access = ctx.db.admin_access.identity.find(
      scheduledExpiry.adminIdentity,
    );
    if (
      !access?.authorized ||
      access.expiresAt === undefined ||
      access.expiresAt.microsSinceUnixEpoch !==
        scheduledExpiry.expectedExpiresAt.microsSinceUnixEpoch
    ) {
      return;
    }
    if (
      ctx.timestamp.microsSinceUnixEpoch <
      access.expiresAt.microsSinceUnixEpoch
    ) {
      ctx.db.adminAccessExpirySchedule.insert({
        id: 0n,
        scheduledAt: ScheduleAt.time(
          access.expiresAt.microsSinceUnixEpoch,
        ),
        adminIdentity: access.identity,
        expectedExpiresAt: access.expiresAt,
      });
      return;
    }
    writeAdminAccess(ctx, {
      ...access,
      authorized: false,
      lastResult: "expired",
      updatedAt: ctx.timestamp,
    });
  },
);

export const expireRegionalBlackoutOnSchedule = spacetimedb.reducer(
  { onSchedule: regionalBlackoutExpirySchedule },
  { scheduledExpiry: regionalBlackoutExpirySchedule.rowType },
  (ctx, { scheduledExpiry }) => {
    const blackout = ensureRegionalBlackout(ctx);
    if (
      !blackout.active ||
      blackout.sequence !== scheduledExpiry.blackoutSequence
    ) {
      return;
    }
    if (
      ctx.timestamp.microsSinceUnixEpoch <
      blackout.expiresAt.microsSinceUnixEpoch
    ) {
      ctx.db.regionalBlackoutExpirySchedule.insert({
        id: 0n,
        scheduledAt: ScheduleAt.time(
          blackout.expiresAt.microsSinceUnixEpoch,
        ),
        blackoutSequence: blackout.sequence,
      });
      return;
    }
    restoreRegionalBlackout(ctx, "expired");
  },
);

export const worldTick = spacetimedb.reducer(
  { onSchedule: worldTickSchedule },
  { scheduledTick: worldTickSchedule.rowType },
  (ctx, _payload) => {
    ensureP0State(ctx);
    expireRegionalBlackout(ctx);
    expireTrades(ctx);
    const currentWorld = requireWorld(ctx);
    const nextTick = currentWorld.tickCount + 1n;
    for (const currentPlayer of [...ctx.db.player.iter()]) {
      if (!currentPlayer.canAct) {
        ctx.db.player.identity.update({ ...currentPlayer, canAct: true });
      }
      const economy = ensurePlayerEconomy(ctx, currentPlayer.identity);
      if (economy.heat > 0) {
        updatePlayerEconomy(ctx, currentPlayer.identity, {
          heatDelta: -Math.min(economy.heat, GAME_CONFIG.heat.decayPerTick),
        });
      }
    }
    let farmProduction = 0;
    let reactorProduction = 0;
    let medbayStrength = 0;
    let defenseStrength = 0;
    let shelterCapacity = 0;
    for (const structure of [...ctx.db.building.iter()]) {
      const structureTile = ctx.db.tile.id.find(structure.tileId);
      if (!structureTile?.online || structure.health === 0) continue;
      let health = structure.health;
      if (nextTick % 4n === 0n && health > 1) {
        health -= 1;
        ctx.db.building.id.update({
          ...structure,
          health,
          updatedAt: ctx.timestamp,
        });
      }
      const efficiency = health / structure.maxHealth;
      if (structure.kind === "farm")
        farmProduction += Math.floor(8 * efficiency);
      if (structure.kind === "reactor")
        reactorProduction += Math.floor(10 * efficiency);
      if (structure.kind === "medbay") medbayStrength += efficiency;
      if (structure.kind === "defense") defenseStrength += efficiency;
      if (structure.kind === "shelter")
        shelterCapacity += Math.floor(25 * efficiency);
    }
    const foodDemand = Math.max(1, Math.ceil(currentWorld.population / 15));
    const powerDemand = Math.max(
      1,
      Math.ceil(currentWorld.population / 20) +
        currentWorld.activeBuildings * 2,
    );
    const nextFood = clamp(
      currentWorld.food + farmProduction - foodDemand,
      0,
      1000,
    );
    const nextPower = clamp(
      currentWorld.power + reactorProduction - powerDemand,
      0,
      1000,
    );
    const nextPopulationCap =
      GAME_CONFIG.worldStart.basePopulationCap + shelterCapacity;
    const needsMet = nextFood > 0 && nextPower > 0;
    let nextPopulation = currentWorld.population;
    if (needsMet && nextPopulation < nextPopulationCap) {
      nextPopulation = Math.min(
        nextPopulationCap,
        nextPopulation + Math.max(1, Math.floor(nextPopulation / 25)),
      );
    } else if (!needsMet) {
      const loss = Math.max(1, 5 - Math.floor(medbayStrength * 2));
      nextPopulation = Math.max(0, nextPopulation - loss);
    }
    let stabilityDelta = needsMet ? 1 : -5;
    stabilityDelta += Math.floor(defenseStrength);
    if (currentWorld.blackoutActive) stabilityDelta -= 3;
    const nextStability = clamp(
      currentWorld.stability + stabilityDelta,
      0,
      100,
    );
    if (nextPopulation === 0 || nextStability === 0) {
      startNextNightShift(ctx, currentWorld, nextTick);
      return;
    }
    ctx.db.world.id.update({
      ...currentWorld,
      population: nextPopulation,
      populationCap: nextPopulationCap,
      food: nextFood,
      power: nextPower,
      stability: nextStability,
      ageTicks: currentWorld.ageTicks + 1n,
      tickCount: nextTick,
      lastTickAt: ctx.timestamp,
    });
    recordEvent(
      ctx,
      "world_tick",
      `Tick ${nextTick}: population ${nextPopulation}, food ${nextFood}, power ${nextPower}.`,
    );
  },
);

export const worldPulse = spacetimedb.reducer(
  { onSchedule: worldPulseSchedule },
  { scheduledPulse: worldPulseSchedule.rowType },
  (ctx, _payload) => {
    ensureP0State(ctx);
    expireRegionalBlackout(ctx);
    expireTrades(ctx);
    const currentWorld = requireWorld(ctx);
    const nextPulse = currentWorld.pulseCount + 1n;
    const forceDemoBlackout =
      !currentWorld.blackoutActive &&
      nextPulse % GAME_CONFIG.demoBlackoutEveryPulses === 0n;
    let dieOne = forceDemoBlackout
      ? 3
      : ctx.random.integerInRange(1, 6);
    let dieTwo = forceDemoBlackout
      ? 4
      : ctx.random.integerInRange(1, 6);
    if (
      currentWorld.blackoutCount === 0n &&
      nextPulse < GAME_CONFIG.demoBlackoutEveryPulses &&
      dieOne + dieTwo === 7
    ) {
      dieTwo += dieTwo < 6 ? 1 : -1;
    }
    const total = dieOne + dieTwo;
    let nextWorld = {
      ...currentWorld,
      pulseCount: nextPulse,
      lastPulseDieOne: dieOne,
      lastPulseDieTwo: dieTwo,
      lastPulseTotal: total,
      lastPulseAt: ctx.timestamp,
    };
    if (total === 7) {
      ctx.db.world.id.update(nextWorld);
      if (!currentWorld.blackoutActive) {
        if (forceDemoBlackout) {
          startRegionalBlackout(ctx, "east", "tech");
        } else {
          const targetId =
            resourceTileIds[
              ctx.random.integerInRange(0, resourceTileIds.length - 1)
            ];
          const target = tileSeeds.find((seed) => seed.id === targetId);
          if (!target || target.resource === "civic") {
            fail("Blackout target could not be selected.");
          }
          startRegionalBlackout(
            ctx,
            target.district,
            asResource(target.resource),
          );
        }
        return;
      }
      recordEvent(
        ctx,
        "blackout_continues",
        "Pulse 7: the blackout continues.",
      );
      return;
    }
    let payouts = 0;
    for (const currentPlayer of ctx.db.player.iter()) {
      const homeTile = ctx.db.tile.id.find(currentPlayer.homeTileId);
      if (
        !homeTile ||
        !homeTile.online ||
        homeTile.pulseNumber !== total ||
        homeTile.resource === "civic"
      ) {
        continue;
      }
      const producedResource = asResource(homeTile.resource);
      const currentInventory = ctx.db.inventory.identity.find(
        currentPlayer.identity,
      );
      if (!currentInventory) continue;
      if (
        !canReceiveResource(
          ctx,
          currentPlayer.identity,
          producedResource,
          1,
        )
      ) {
        continue;
      }
      ctx.db.inventory.identity.update(
        withResource(currentInventory, producedResource, 1),
      );
      payouts += 1;
    }
    ctx.db.world.id.update(nextWorld);
    recordEvent(
      ctx,
      "world_pulse",
      `Pulse ${total} paid ${payouts} district steward${payouts === 1 ? "" : "s"}.`,
    );
  },
);
