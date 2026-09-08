import {
  ScheduleAt,
  SenderError,
  schema,
  table,
  t,
  type InferSchema,
  type ReducerCtx,
} from "spacetimedb/server";
import {
  Identity,
  Timestamp,
  type ScheduleAt as ScheduleAtValue,
} from "spacetimedb";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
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
const PLAYER_EXTENDED_LOCK_MICROS = 259_200_000_000n;
const SESSION_COUNT = GAME_CONFIG.sessions.count;
const SESSION_CAPACITY = GAME_CONFIG.sessions.capacity;
const QR_CLAIM_LIFETIME_MICROS = 900_000_000n;
const CHAT_RETENTION_MICROS = GAME_CONFIG.chat.retentionMicros;
const CHAT_MAINTENANCE_INTERVAL_MICROS = 3_600_000_000n;
const ANALYTICS_RETENTION_MICROS = 2_592_000_000_000n;
const DAY_MICROS = 86_400_000_000n;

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
  "architect",
  "cultivator",
  "engineer",
  "operator",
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
  { public: false },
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
    sessionId: t.u8().default(1),
  },
);

const operatorProfile = table(
  { public: false },
  {
    identity: t.identity().primaryKey(),
    role: t.string(),
    suitColor: t.string(),
    crest: t.string(),
    updatedAt: t.timestamp(),
  },
);

const playerLocation = table(
  { public: false },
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
    sessionId: t.u8().default(1),
  },
);

const inventory = table(
  { public: false },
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
  { name: "player_economy", public: false },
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
  { public: false },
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
  { public: false },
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
  { public: false },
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
  { public: false },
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
    sessionId: t.u8().default(1),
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
  { name: "regional_blackout", public: false },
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
    sessionId: t.u8().default(1),
  },
);

const blackout_contribution = table(
  { name: "blackout_contribution", public: false },
  {
    id: t.u64().primaryKey().autoInc(),
    blackoutSequence: t.u64().index(),
    playerIdentity: t.identity().index(),
    resource: t.string(),
    amount: t.u32(),
    createdAt: t.timestamp(),
    sessionId: t.u8().default(1),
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
    sessionId: t.u8().default(1),
  },
);

const playerCheckpoint = table(
  { public: false },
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
  { public: false },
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
    sessionId: t.u8().default(1),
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

const game_session = table(
  { name: "game_session", public: true },
  {
    id: t.u8().primaryKey(),
    label: t.string(),
    capacity: t.u8(),
    status: t.string(),
    createdAt: t.timestamp(),
    updatedAt: t.timestamp(),
  },
);

const session_presence = table(
  { name: "session_presence", public: false },
  {
    connectionId: t.connectionId().primaryKey(),
    playerIdentity: t.identity().index("btree"),
    sessionId: t.u8().index("btree"),
    connectedAt: t.timestamp(),
  },
);

const preferred_session = table(
  { name: "preferred_session", public: false },
  {
    identity: t.identity().primaryKey(),
    sessionId: t.u8(),
    status: t.string(),
    source: t.string(),
    queueRequestedAt: t.timestamp().optional(),
    updatedAt: t.timestamp(),
  },
);

const session_invite = table(
  { name: "session_invite", public: false },
  {
    codeHash: t.string().primaryKey(),
    sessionId: t.u8().index("btree"),
    createdBy: t.identity().index("btree"),
    createdAt: t.timestamp(),
    expiresAt: t.timestamp(),
    maxUses: t.u8(),
    useCount: t.u8(),
    revoked: t.bool(),
  },
);

const character_definition = table(
  { name: "character_definition", public: true },
  {
    key: t.string().primaryKey(),
    displayName: t.string(),
    role: t.string(),
    premium: t.bool(),
    boonStat: t.string(),
    boonPercent: t.i16(),
    tradeoffStat: t.string(),
    tradeoffPercent: t.i16(),
    priceCents: t.u32(),
    enabled: t.bool(),
  },
);

const owned_character = table(
  { name: "owned_character", public: false },
  {
    ownershipKey: t.string().primaryKey(),
    ownerIdentity: t.identity().index("btree"),
    characterKey: t.string().index("btree"),
    source: t.string(),
    grantedAt: t.timestamp(),
    revokedAt: t.timestamp().optional(),
  },
);

const active_character = table(
  { name: "active_character", public: false },
  {
    identity: t.identity().primaryKey(),
    characterKey: t.string(),
    updatedAt: t.timestamp(),
  },
);

const operator_public_profile_owner = table(
  { name: "operator_public_profile_owner", public: false },
  {
    identity: t.identity().primaryKey(),
    slug: t.string().unique(),
  },
);

const public_operator_profile = table(
  { name: "public_operator_profile", public: true },
  {
    slug: t.string().primaryKey(),
    displayName: t.string(),
    role: t.string(),
    characterKey: t.string(),
    crest: t.string(),
    sessionId: t.u8(),
    legacy: t.u32(),
    updatedAt: t.timestamp(),
  },
);

const qr_claim = table(
  { name: "qr_claim", public: false },
  {
    tokenHash: t.string().primaryKey(),
    issuedBy: t.identity().index("btree"),
    characterKey: t.string(),
    createdAt: t.timestamp(),
    expiresAt: t.timestamp(),
    claimedBy: t.identity().optional(),
    claimedAt: t.timestamp().optional(),
    revoked: t.bool(),
  },
);

const qr_issue_rate = table(
  { name: "qr_issue_rate", public: false },
  {
    identity: t.identity().primaryKey(),
    windowStartedAt: t.timestamp(),
    issueCount: t.u8(),
  },
);

const hint_state = table(
  { name: "hint_state", public: false },
  {
    identity: t.identity().primaryKey(),
    charges: t.u8(),
    nextRefillAt: t.timestamp().optional(),
    updatedAt: t.timestamp(),
  },
);

const hint_use = table(
  { name: "hint_use", public: false },
  {
    id: t.u64().primaryKey().autoInc(),
    playerIdentity: t.identity().index("btree"),
    context: t.string(),
    hintKey: t.string(),
    usedAt: t.timestamp(),
    refilledAt: t.timestamp().optional(),
  },
);

const hintRefillSchedule = table(
  { name: "hint_refill_schedule" },
  {
    id: t.u64().primaryKey().autoInc(),
    scheduledAt: t.scheduleAt(),
    hintUseId: t.u64().unique(),
    playerIdentity: t.identity().index("btree"),
  },
);

const chat_message = table(
  { name: "chat_message", public: false },
  {
    id: t.u64().primaryKey().autoInc(),
    authorSlug: t.string().index("btree"),
    displayName: t.string(),
    content: t.string(),
    sessionId: t.u8(),
    createdAt: t.timestamp(),
  },
);

const chat_message_owner = table(
  { name: "chat_message_owner", public: false },
  {
    messageId: t.u64().primaryKey(),
    ownerIdentity: t.identity().index("btree"),
  },
);

const chat_moderation_queue = table(
  { name: "chat_moderation_queue", public: false },
  {
    id: t.u64().primaryKey().autoInc(),
    authorIdentity: t.identity().index("btree"),
    authorSlug: t.string(),
    content: t.string(),
    reason: t.string(),
    status: t.string(),
    sessionId: t.u8().default(1),
    createdAt: t.timestamp(),
    reviewedAt: t.timestamp().optional(),
    reviewedBy: t.identity().optional(),
  },
);

const chat_report = table(
  { name: "chat_report", public: false },
  {
    id: t.u64().primaryKey().autoInc(),
    messageId: t.u64().index("btree"),
    reporterIdentity: t.identity().index("btree"),
    reason: t.string(),
    createdAt: t.timestamp(),
  },
);

const chat_mute = table(
  { name: "chat_mute", public: false },
  {
    muteKey: t.string().primaryKey(),
    ownerIdentity: t.identity().index("btree"),
    mutedSlug: t.string(),
    createdAt: t.timestamp(),
  },
);

const chat_rate_state = table(
  { name: "chat_rate_state", public: false },
  {
    identity: t.identity().primaryKey(),
    windowStartedAt: t.timestamp(),
    messageCount: t.u8(),
  },
);

const chatMaintenanceSchedule = table(
  { name: "chat_maintenance_schedule" },
  {
    id: t.u64().primaryKey().autoInc(),
    scheduledAt: t.scheduleAt(),
  },
);

const analytics_event = table(
  { name: "analytics_event", public: false },
  {
    id: t.u64().primaryKey().autoInc(),
    name: t.string().index("btree"),
    actorHash: t.string(),
    sessionId: t.u8().index("btree"),
    surface: t.string(),
    value: t.i64(),
    createdAt: t.timestamp(),
  },
);

const daily_metric = table(
  { name: "daily_metric", public: false },
  {
    key: t.string().primaryKey(),
    day: t.u64().index("btree"),
    metric: t.string().index("btree"),
    sessionId: t.u8(),
    count: t.u64(),
    value: t.i64(),
    updatedAt: t.timestamp(),
  },
);

const admin_policy = table(
  { name: "admin_policy", public: false },
  {
    id: t.u8().primaryKey(),
    primaryEmailHash: t.string(),
    secondaryEmailHash: t.string(),
    passwordSalt: t.string(),
    passwordVerifier: t.string(),
    configuredAt: t.timestamp(),
    configuredBy: t.identity(),
  },
);

const integration_secret = table(
  { name: "integration_secret", public: false },
  {
    key: t.string().primaryKey(),
    secretHash: t.string(),
    updatedAt: t.timestamp(),
    updatedBy: t.identity(),
  },
);

const commerce_product = table(
  { name: "commerce_product", public: true },
  {
    key: t.string().primaryKey(),
    displayName: t.string(),
    priceCents: t.u32(),
    currency: t.string(),
    providerProductId: t.string().default(""),
    characterKey: t.string().optional(),
    bundleKeys: t.string(),
    enabled: t.bool(),
  },
);

const player_entitlement = table(
  { name: "player_entitlement", public: false },
  {
    entitlementKey: t.string().primaryKey(),
    ownerIdentity: t.identity().index("btree"),
    productKey: t.string(),
    sourceReceiptId: t.string(),
    grantedAt: t.timestamp(),
    revokedAt: t.timestamp().optional(),
  },
);

const payment_attempt = table(
  { name: "payment_attempt", public: false },
  {
    checkoutId: t.string().primaryKey(),
    ownerIdentity: t.identity().index("btree"),
    productKey: t.string(),
    amountCents: t.u32(),
    currency: t.string(),
    providerProductId: t.string().default(""),
    status: t.string(),
    createdAt: t.timestamp(),
    updatedAt: t.timestamp(),
  },
);

const payment_receipt = table(
  { name: "payment_receipt", public: false },
  {
    receiptId: t.string().primaryKey(),
    checkoutId: t.string().index("btree"),
    eventType: t.string(),
    payloadDigest: t.string(),
    processedAt: t.timestamp(),
    processedBy: t.identity(),
  },
);

const account_link = table(
  { name: "account_link", public: false },
  {
    codeHash: t.string().primaryKey(),
    legacyIdentity: t.identity().index("btree"),
    createdAt: t.timestamp(),
    expiresAt: t.timestamp(),
    claimedBy: t.identity().optional(),
    claimedAt: t.timestamp().optional(),
  },
);

const account_deletion_audit = table(
  { name: "account_deletion_audit", public: false },
  {
    id: t.u64().primaryKey().autoInc(),
    subjectHash: t.string().index("btree"),
    sessionId: t.u8(),
    requestedAt: t.timestamp(),
    disposition: t.string(),
  },
);

const verified_account = table(
  { name: "verified_account", public: false },
  {
    identity: t.identity().primaryKey(),
    issuer: t.string(),
    emailHash: t.string(),
    lastVerifiedAt: t.timestamp(),
  },
);

const account_preferences = table(
  { name: "account_preferences", public: false },
  {
    identity: t.identity().primaryKey(),
    theme: t.string(),
    guideStep: t.u8(),
    guideCompleted: t.bool(),
    updatedAt: t.timestamp(),
    roomPreference: t.u8().default(0),
  },
);

const module_config = table(
  { name: "module_config", public: false },
  {
    id: t.u8().primaryKey(),
    ownerIdentity: t.identity(),
    initializedAt: t.timestamp(),
  },
);

const auth_policy = table(
  { name: "auth_policy", public: false },
  {
    id: t.u8().primaryKey(),
    issuer: t.string(),
    audience: t.string(),
    configuredAt: t.timestamp(),
    configuredBy: t.identity(),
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
  game_session,
  session_presence,
  preferred_session,
  session_invite,
  character_definition,
  owned_character,
  active_character,
  operator_public_profile_owner,
  public_operator_profile,
  qr_claim,
  qr_issue_rate,
  hint_state,
  hint_use,
  hintRefillSchedule,
  chat_message,
  chat_message_owner,
  chat_moderation_queue,
  chat_report,
  chat_mute,
  chat_rate_state,
  chatMaintenanceSchedule,
  analytics_event,
  daily_metric,
  admin_policy,
  integration_secret,
  commerce_product,
  player_entitlement,
  payment_attempt,
  payment_receipt,
  account_link,
  account_deletion_audit,
  verified_account,
  account_preferences,
  module_config,
  auth_policy,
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
type PreferredSessionRow = NonNullable<
  ReturnType<GameCtx["db"]["preferred_session"]["identity"]["find"]>
>;
type HintStateRow = NonNullable<
  ReturnType<GameCtx["db"]["hint_state"]["identity"]["find"]>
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

const SessionStatusRow = t.row("SessionStatusRow", {
  id: t.u8().primaryKey(),
  label: t.string(),
  capacity: t.u8(),
  onlineCount: t.u8(),
  status: t.string(),
  preferred: t.bool(),
  admissionStatus: t.string(),
  admissionUpdatedAt: t.timestamp().optional(),
});

const HintStatusRow = t.row("HintStatusRow", {
  identity: t.identity().primaryKey(),
  charges: t.u8(),
  nextRefillAt: t.timestamp().optional(),
  lastHintKey: t.string(),
  lastHintContext: t.string(),
});

const PublicLeaderboardRow = t.row("PublicLeaderboardRow", {
  slug: t.string().primaryKey(),
  displayName: t.string(),
  characterKey: t.string(),
  legacy: t.u32(),
  reputation: t.i32(),
  sessionId: t.u8(),
});

const AdminOperatorRosterRow = t.row("AdminOperatorRosterRow", {
  identity: t.identity().primaryKey(),
  displayName: t.string(),
  role: t.string(),
  online: t.bool(),
  lastSeenAt: t.timestamp(),
  credits: t.u32(),
  legacy: t.u32(),
  reputation: t.i32(),
  heat: t.u32(),
  protectionUntil: t.timestamp(),
  accessState: t.string(),
  kickedUntil: t.timestamp().optional(),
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

// Keep each catalog row on one line so the role/price contract is easy to audit.
// prettier-ignore
const characterSeeds = [
  ["architect", "Architect", "architect", false, "structure", "repair", 0],
  ["cultivator", "Cultivator", "cultivator", false, "food", "power", 0],
  ["systems-engineer", "Systems Engineer", "engineer", false, "repair", "cooldown", 0],
  ["grid-operator", "Grid Operator", "operator", false, "power", "food", 0],
  ["civic-medic", "Civic Medic", "medic", false, "defense", "production", 0],
  ["retrofit-architect", "Retrofit Architect", "architect", true, "shelter", "reactor", 299],
  ["night-garden-cultivator", "Night-Garden Cultivator", "cultivator", true, "food", "power", 299],
  ["relay-engineer", "Relay Engineer", "engineer", true, "repair", "cooldown", 299],
  ["storm-operator", "Storm Operator", "operator", true, "power", "food", 299],
  ["field-medic", "Field Medic", "medic", true, "defense", "repair", 299],
] as const;

const freeCharacterKeys = characterSeeds
  .filter((seed) => !seed[3])
  .map((seed) => seed[0]);

const allowedAnalyticsEvents = [
  "landing_view",
  "poster_opened",
  "role_selected",
  "auth_started",
  "auth_completed",
  "guide_started",
  "guide_completed",
  "lobby_entered",
  "qr_claimed",
  "store_viewed",
  "ad_impression",
  "ad_clicked",
] as const;

function hashValue(value: string): string {
  return bytesToHex(sha256(utf8ToBytes(value)));
}

function identityKey(identity: GameCtx["sender"]): string {
  return identity.toHexString();
}

function ownedCharacterKey(
  identity: GameCtx["sender"],
  characterKey: string,
): string {
  return hashValue(`${identityKey(identity)}|character|${characterKey}`);
}

function entitlementKey(
  identity: GameCtx["sender"],
  productKey: string,
): string {
  return hashValue(`${identityKey(identity)}|entitlement|${productKey}`);
}

function muteKey(identity: GameCtx["sender"], slug: string): string {
  return hashValue(`${identityKey(identity)}|mute|${slug}`);
}

function validSessionId(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= SESSION_COUNT;
}

function tileIdForSession(baseId: number, sessionId: number): number {
  return sessionId === 1 ? baseId : (sessionId - 1) * 100 + baseId;
}

function sessionIdForTile(tileId: number): number {
  if (tileId >= 1 && tileId <= 19) return 1;
  const sessionId = Math.floor(tileId / 100) + 1;
  return validSessionId(sessionId) ? sessionId : 0;
}

function sessionIdForIdentity(ctx: GameCtx, identity = ctx.sender): number {
  const joined = ctx.db.player.identity.find(identity);
  if (joined && validSessionId(joined.sessionId)) return joined.sessionId;
  const preferred = ctx.db.preferred_session.identity.find(identity);
  return preferred && validSessionId(preferred.sessionId)
    ? preferred.sessionId
    : WORLD_ID;
}

function jwtEmail(ctx: GameCtx): string | undefined {
  const value = ctx.senderAuth.jwt?.fullPayload.email;
  if (typeof value !== "string") return undefined;
  const email = value.trim().toLowerCase();
  return email.length > 3 && email.includes("@") ? email : undefined;
}

function hasVerifiedJwt(ctx: GameCtx): boolean {
  if (!ctx.senderAuth.hasJWT || !ctx.senderAuth.jwt) return false;
  const verified = ctx.senderAuth.jwt.fullPayload.email_verified;
  return verified === true || verified === "true";
}

function requireVerifiedAccount(ctx: GameCtx): string {
  const email = jwtEmail(ctx);
  const jwt = ctx.senderAuth.jwt;
  const policy = ctx.db.auth_policy.id.find(1);
  if (
    !email ||
    !hasVerifiedJwt(ctx) ||
    !jwt ||
    !policy ||
    jwt.issuer !== policy.issuer ||
    !jwt.audience.includes(policy.audience)
  ) {
    fail("A verified account is required for this action.");
  }
  const existing = ctx.db.verified_account.identity.find(ctx.sender);
  const next = {
    identity: ctx.sender,
    issuer: jwt.issuer,
    emailHash: hashValue(email),
    lastVerifiedAt: ctx.timestamp,
  };
  if (existing) ctx.db.verified_account.identity.update(next);
  else ctx.db.verified_account.insert(next);
  return email;
}

function requireDatabaseOwner(ctx: GameCtx): void {
  const config = ctx.db.module_config.id.find(1);
  if (!config || !ctx.sender.isEqual(config.ownerIdentity)) {
    fail("Only the database owner may configure this policy.");
  }
}

function validateSha256(value: string, label: string): string {
  const normalized = value.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalized)) {
    fail(`${label} must be a lowercase SHA-256 digest.`);
  }
  return normalized;
}

function cleanOpaqueToken(value: string, label: string): string {
  const token = value.trim();
  if (token.length < 24 || token.length > 256) {
    fail(`${label} must contain between 24 and 256 characters.`);
  }
  return token;
}

function cleanSlug(value: string): string {
  const slug = value.trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/.test(slug)) {
    fail(
      "Public profile slug must contain 3-32 lowercase letters, numbers, or hyphens.",
    );
  }
  return slug;
}

function cleanReason(value: string): string {
  const reason = value.trim().replace(/\s+/g, " ");
  if (reason.length < 3 || reason.length > 160) {
    fail("Reason must contain between 3 and 160 characters.");
  }
  return reason;
}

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
    ctx.timestamp.microsSinceUnixEpoch < access.kickedUntil.microsSinceUnixEpoch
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

function writePlayerAccessState(ctx: GameCtx, row: PlayerAccessStateRow): void {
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

function removePlayerPresence(ctx: GameCtx, identity: GameCtx["sender"]): void {
  const freedSessions: number[] = [];
  for (const connected of [
    ...ctx.db.presence.playerIdentity.filter(identity),
  ]) {
    ctx.db.presence.connectionId.delete(connected.connectionId);
  }
  for (const connected of [
    ...ctx.db.session_presence.playerIdentity.filter(identity),
  ]) {
    if (!freedSessions.includes(connected.sessionId)) {
      freedSessions.push(connected.sessionId);
    }
    ctx.db.session_presence.connectionId.delete(connected.connectionId);
  }
  for (const sessionId of freedSessions) promoteSessionQueue(ctx, sessionId);
}

function ensureCurrentPresence(ctx: GameCtx): void {
  const sessionId = sessionIdForIdentity(ctx);
  if (
    ctx.connectionId &&
    !ctx.db.presence.connectionId.find(ctx.connectionId)
  ) {
    ctx.db.presence.insert({
      connectionId: ctx.connectionId,
      playerIdentity: ctx.sender,
      connectedAt: ctx.timestamp,
      sessionId,
    });
  }
  ensureSessionPresence(ctx, sessionId);
}

function requireAuthorizedAdmin(ctx: GameCtx): AdminAccessRow {
  const access = ctx.db.admin_access.identity.find(ctx.sender);
  const policy = ctx.db.admin_policy.id.find(1);
  const email = jwtEmail(ctx);
  const emailHash = email ? hashValue(email) : "";
  const configuredIdentity =
    policy !== null &&
    hasVerifiedJwt(ctx) &&
    (emailHash === policy.primaryEmailHash ||
      emailHash === policy.secondaryEmailHash);
  if (
    !configuredIdentity ||
    !access?.authorized ||
    !access.expiresAt ||
    ctx.timestamp.microsSinceUnixEpoch >= access.expiresAt.microsSinceUnixEpoch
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

function requireWorld(ctx: GameCtx, sessionId = sessionIdForIdentity(ctx)) {
  const row = ctx.db.world.id.find(sessionId);
  if (!row) fail("The world has not been initialized.");
  return row;
}

function requireInventory(ctx: GameCtx, identity = ctx.sender): InventoryRow {
  const row = ctx.db.inventory.identity.find(identity);
  if (!row) fail("Inventory not found. Join the world first.");
  return row;
}

function timestampAfter(
  timestamp: GameCtx["timestamp"],
  delta: bigint,
): Timestamp {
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
      !identities.some((identity) => identity.isEqual(connected.playerIdentity))
    ) {
      identities.push(connected.playerIdentity);
    }
  }
  return identities.length;
}

function connectedSessionPlayerCount(ctx: GameCtx, sessionId: number): number {
  const identities: string[] = [];
  for (const connected of ctx.db.session_presence.sessionId.filter(sessionId)) {
    const access = ctx.db.player_access_state.identity.find(
      connected.playerIdentity,
    );
    if (effectivePlayerAccessState(ctx, access) !== "active") continue;
    const key = identityKey(connected.playerIdentity);
    if (!identities.includes(key)) identities.push(key);
  }
  return identities.length;
}

function writePreferredSession(ctx: GameCtx, row: PreferredSessionRow): void {
  const existing = ctx.db.preferred_session.identity.find(row.identity);
  if (existing) ctx.db.preferred_session.identity.update(row);
  else ctx.db.preferred_session.insert(row);
}

function chooseLeastFullSession(ctx: GameCtx): number {
  let selected = 0;
  let smallest = SESSION_CAPACITY + 1;
  for (let id = 1; id <= SESSION_COUNT; id += 1) {
    const session = ctx.db.game_session.id.find(id);
    if (!session || session.status !== "open") continue;
    const count = connectedSessionPlayerCount(ctx, id);
    if (count < session.capacity && count < smallest) {
      selected = id;
      smallest = count;
    }
  }
  return selected;
}

function promoteSessionQueue(ctx: GameCtx, sessionId: number): void {
  const session = ctx.db.game_session.id.find(sessionId);
  if (
    !session ||
    session.status !== "open" ||
    connectedSessionPlayerCount(ctx, sessionId) >= session.capacity
  )
    return;
  const queued = [...ctx.db.preferred_session.iter()]
    .filter(
      (row) =>
        row.status === "queued" &&
        (row.sessionId === sessionId || row.sessionId === 0) &&
        row.queueRequestedAt !== undefined,
    )
    .sort((left, right) => {
      const leftAt = left.queueRequestedAt?.microsSinceUnixEpoch ?? 0n;
      const rightAt = right.queueRequestedAt?.microsSinceUnixEpoch ?? 0n;
      if (leftAt < rightAt) return -1;
      if (leftAt > rightAt) return 1;
      return identityKey(left.identity) < identityKey(right.identity) ? -1 : 1;
    })[0];
  if (!queued) return;
  ctx.db.preferred_session.identity.update({
    ...queued,
    sessionId,
    status: "assigned",
    source: queued.source === "invite" ? "invite" : "queue",
    queueRequestedAt: undefined,
    updatedAt: ctx.timestamp,
  });
}

function ensureSessionAssignment(ctx: GameCtx, inviteToken?: string): number {
  ensureV2State(ctx);
  const existingPlayer = ctx.db.player.identity.find(ctx.sender);
  const existingPreference = ctx.db.preferred_session.identity.find(ctx.sender);
  const accountPreference = ctx.db.account_preferences.identity.find(ctx.sender);
  let selected = 0;
  let source = "auto";
  let invite: ReturnType<GameCtx["db"]["session_invite"]["codeHash"]["find"]> =
    null;

  if (inviteToken && inviteToken.trim().length > 0) {
    const cleanToken = cleanOpaqueToken(inviteToken, "Invite code");
    invite = ctx.db.session_invite.codeHash.find(hashValue(cleanToken));
    if (
      !invite ||
      invite.revoked ||
      invite.useCount >= invite.maxUses ||
      ctx.timestamp.microsSinceUnixEpoch >=
        invite.expiresAt.microsSinceUnixEpoch
    ) {
      fail("This session invite is invalid or expired.");
    }
    selected = invite.sessionId;
    source = "invite";
  } else if (existingPlayer?.online && validSessionId(existingPlayer.sessionId)) {
    selected = existingPlayer.sessionId;
    source = "sticky";
  } else if (
    accountPreference &&
    validSessionId(accountPreference.roomPreference)
  ) {
    selected = accountPreference.roomPreference;
    source = "account";
  } else if (
    existingPreference &&
    validSessionId(existingPreference.sessionId)
  ) {
    selected = existingPreference.sessionId;
    source = existingPreference.source === "invite" ? "invite" : "sticky";
  } else if (existingPlayer && validSessionId(existingPlayer.sessionId)) {
    selected = existingPlayer.sessionId;
    source = "sticky";
  } else {
    selected = chooseLeastFullSession(ctx);
  }

  const alreadyOccupiesSelected =
    existingPlayer?.online === true && existingPlayer.sessionId === selected;
  const selectedSession = selected
    ? ctx.db.game_session.id.find(selected)
    : undefined;
  if (
    !selectedSession ||
    selectedSession.status !== "open" ||
    (!alreadyOccupiesSelected &&
      connectedSessionPlayerCount(ctx, selected) >= selectedSession.capacity)
  ) {
    writePreferredSession(ctx, {
      identity: ctx.sender,
      sessionId: validSessionId(selected) ? selected : 0,
      status: "queued",
      source,
      queueRequestedAt: ctx.timestamp,
      updatedAt: ctx.timestamp,
    });
    return 0;
  }

  writePreferredSession(ctx, {
    identity: ctx.sender,
    sessionId: selected,
    status: "assigned",
    source,
    queueRequestedAt: undefined,
    updatedAt: ctx.timestamp,
  });
  if (invite) {
    ctx.db.session_invite.codeHash.update({
      ...invite,
      useCount: invite.useCount + 1,
    });
  }
  return selected;
}

function ensureSessionPresence(ctx: GameCtx, sessionId: number): void {
  if (!ctx.connectionId) return;
  const existing = ctx.db.session_presence.connectionId.find(ctx.connectionId);
  const next = {
    connectionId: ctx.connectionId,
    playerIdentity: ctx.sender,
    sessionId,
    connectedAt: ctx.timestamp,
  };
  if (existing) ctx.db.session_presence.connectionId.update(next);
  else ctx.db.session_presence.insert(next);
}

function seedWorld(ctx: GameCtx, sessionId: number): void {
  if (!ctx.db.world.id.find(sessionId)) {
    ctx.db.world.insert({
      id: sessionId,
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
}

function ensureV2State(ctx: GameCtx): void {
  for (let sessionId = 1; sessionId <= SESSION_COUNT; sessionId += 1) {
    if (!ctx.db.game_session.id.find(sessionId)) {
      ctx.db.game_session.insert({
        id: sessionId,
        label: `Night Shift ${String(sessionId).padStart(2, "0")}`,
        capacity: SESSION_CAPACITY,
        status: "open",
        createdAt: ctx.timestamp,
        updatedAt: ctx.timestamp,
      });
    }
    seedWorld(ctx, sessionId);
    for (const seed of tileSeeds) {
      const id = tileIdForSession(seed.id, sessionId);
      if (!ctx.db.tile.id.find(id)) {
        ctx.db.tile.insert({
          ...seed,
          id,
          online: true,
          structureCount: 0,
        });
      }
    }
  }

  for (const seed of characterSeeds) {
    if (ctx.db.character_definition.key.find(seed[0])) continue;
    ctx.db.character_definition.insert({
      key: seed[0],
      displayName: seed[1],
      role: seed[2],
      premium: seed[3],
      boonStat: seed[4],
      boonPercent: 10,
      tradeoffStat: seed[5],
      tradeoffPercent: -10,
      priceCents: seed[6],
      enabled: true,
    });
    if (seed[3]) {
      ctx.db.commerce_product.insert({
        key: `character:${seed[0]}`,
        displayName: seed[1],
        priceCents: seed[6],
        currency: "USD",
        providerProductId: "",
        characterKey: seed[0],
        bundleKeys: "",
        enabled: true,
      });
    }
  }
  if (!ctx.db.commerce_product.key.find("bundle:premium-five")) {
    ctx.db.commerce_product.insert({
      key: "bundle:premium-five",
      displayName: "Premium Operator Five-Pack",
      priceCents: 999,
      currency: "USD",
      providerProductId: "",
      characterKey: undefined,
      bundleKeys: characterSeeds
        .filter((seed) => seed[3])
        .map((seed) => seed[0])
        .join(","),
      enabled: true,
    });
  }
  if (ctx.db.chatMaintenanceSchedule.count() === 0n) {
    ctx.db.chatMaintenanceSchedule.insert({
      id: 0n,
      scheduledAt: ScheduleAt.interval(CHAT_MAINTENANCE_INTERVAL_MICROS),
    });
  }
}

function grantCharacter(
  ctx: GameCtx,
  identity: GameCtx["sender"],
  characterKey: string,
  source: string,
): void {
  const definition = ctx.db.character_definition.key.find(characterKey);
  if (!definition?.enabled) fail("Character is unavailable.");
  const key = ownedCharacterKey(identity, characterKey);
  const existing = ctx.db.owned_character.ownershipKey.find(key);
  if (existing && !existing.revokedAt) return;
  const row = {
    ownershipKey: key,
    ownerIdentity: identity,
    characterKey,
    source,
    grantedAt: ctx.timestamp,
    revokedAt: undefined,
  };
  if (existing) ctx.db.owned_character.ownershipKey.update(row);
  else ctx.db.owned_character.insert(row);
}

function ensureCharacterState(ctx: GameCtx, identity = ctx.sender): void {
  ensureV2State(ctx);
  for (const characterKey of freeCharacterKeys) {
    grantCharacter(ctx, identity, characterKey, "base_roster");
  }
  if (!ctx.db.active_character.identity.find(identity)) {
    const profile = ctx.db.operatorProfile.identity.find(identity);
    const defaultCharacter =
      profile?.role === "builder" || profile?.role === "architect"
        ? "architect"
        : profile?.role === "quartermaster" || profile?.role === "cultivator"
          ? "cultivator"
          : profile?.role === "engineer"
            ? "systems-engineer"
            : profile?.role === "medic"
              ? "civic-medic"
              : "grid-operator";
    ctx.db.active_character.insert({
      identity,
      characterKey: defaultCharacter,
      updatedAt: ctx.timestamp,
    });
  }
  if (!ctx.db.hint_state.identity.find(identity)) {
    ctx.db.hint_state.insert({
      identity,
      charges: GAME_CONFIG.hints.maxCharges,
      nextRefillAt: undefined,
      updatedAt: ctx.timestamp,
    });
  }
}

function characterModifierPercent(
  ctx: GameCtx,
  stat: string,
  identity = ctx.sender,
): number {
  const active = ctx.db.active_character.identity.find(identity);
  if (!active) return 0;
  const definition = ctx.db.character_definition.key.find(active.characterKey);
  if (!definition?.enabled) return 0;
  let modifier = 0;
  if (definition.boonStat === stat) modifier += definition.boonPercent;
  if (definition.tradeoffStat === stat) modifier += definition.tradeoffPercent;
  return clamp(modifier, -50, 50);
}

function characterAdjustedAmount(
  ctx: GameCtx,
  stat: string,
  base: number,
  identity = ctx.sender,
): number {
  const percent = characterModifierPercent(ctx, stat, identity);
  const adjusted = (base * (100 + percent)) / 100;
  return Math.max(0, percent >= 0 ? Math.ceil(adjusted) : Math.floor(adjusted));
}

function characterAdjustedDuration(
  ctx: GameCtx,
  stat: string,
  baseMicros: bigint,
  beneficialWhenLonger: boolean,
): bigint {
  const modifier = characterModifierPercent(ctx, stat);
  const effective = beneficialWhenLonger ? modifier : -modifier;
  return (baseMicros * BigInt(100 + effective)) / 100n;
}

function syncPublicProfile(ctx: GameCtx, identity = ctx.sender): void {
  const owner = ctx.db.operator_public_profile_owner.identity.find(identity);
  if (!owner) return;
  const playerRow = ctx.db.player.identity.find(identity);
  const operator = ctx.db.operatorProfile.identity.find(identity);
  const active = ctx.db.active_character.identity.find(identity);
  const economy = ctx.db.player_economy.identity.find(identity);
  if (!playerRow || !operator || !active || !economy) return;
  const next = {
    slug: owner.slug,
    displayName: playerRow.displayName,
    role: operator.role,
    characterKey: active.characterKey,
    crest: operator.crest,
    sessionId: playerRow.sessionId,
    legacy: economy.legacy,
    updatedAt: ctx.timestamp,
  };
  const existing = ctx.db.public_operator_profile.slug.find(owner.slug);
  if (existing) ctx.db.public_operator_profile.slug.update(next);
  else ctx.db.public_operator_profile.insert(next);
}

function writeHintState(ctx: GameCtx, row: HintStateRow): void {
  const existing = ctx.db.hint_state.identity.find(row.identity);
  if (existing) ctx.db.hint_state.identity.update(row);
  else ctx.db.hint_state.insert(row);
}

function recordAnalytics(
  ctx: GameCtx,
  name: string,
  surface: string,
  value: bigint = 1n,
  sessionId = sessionIdForIdentity(ctx),
  actorIdentity: GameCtx["sender"] | undefined = ctx.sender,
): void {
  const actorHash = actorIdentity
    ? hashValue(`afterhours-analytics-v2|${identityKey(actorIdentity)}`)
    : "";
  ctx.db.analytics_event.insert({
    id: 0n,
    name,
    actorHash,
    sessionId: validSessionId(sessionId) ? sessionId : 0,
    surface,
    value,
    createdAt: ctx.timestamp,
  });
  const day = ctx.timestamp.microsSinceUnixEpoch / DAY_MICROS;
  const metricKey = `${day}:${name}:${sessionId}`;
  const metric = ctx.db.daily_metric.key.find(metricKey);
  const next = {
    key: metricKey,
    day,
    metric: name,
    sessionId: validSessionId(sessionId) ? sessionId : 0,
    count: (metric?.count ?? 0n) + 1n,
    value: (metric?.value ?? 0n) + value,
    updatedAt: ctx.timestamp,
  };
  if (metric) ctx.db.daily_metric.key.update(next);
  else ctx.db.daily_metric.insert(next);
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
    fail("City Credits balance would exceed the allowed range.");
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
  syncPublicProfile(ctx, identity);
  return next;
}

function marketValues(resource: ResourceType, scarce: boolean) {
  const base = GAME_CONFIG.market.prices[resource];
  const multiplier = GAME_CONFIG.market.scarcityMultiplierPercent;
  return {
    baseBuyPrice: base.buy,
    baseSellPrice: base.sell,
    buyPrice: scarce ? Math.ceil((base.buy * multiplier) / 100) : base.buy,
    sellPrice: scarce ? Math.ceil((base.sell * multiplier) / 100) : base.sell,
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

function ensureRegionalBlackout(
  ctx: GameCtx,
  sessionId = sessionIdForIdentity(ctx),
): RegionalBlackoutRow {
  const existing = ctx.db.regional_blackout.id.find(sessionId);
  if (existing) return existing;
  const currentWorld = requireWorld(ctx, sessionId);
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
    id: sessionId,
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
    sessionId,
  });
}

function scheduleHasInterval(
  scheduledAt: ScheduleAtValue,
  interval: bigint,
): boolean {
  return (
    scheduledAt.tag === "Interval" && scheduledAt.value.micros === interval
  );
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

function clearBlackoutExpirySchedules(
  ctx: GameCtx,
  sessionId = sessionIdForIdentity(ctx),
): void {
  for (const schedule of [...ctx.db.regionalBlackoutExpirySchedule.iter()]) {
    if (schedule.sessionId === sessionId) {
      ctx.db.regionalBlackoutExpirySchedule.id.delete(schedule.id);
    }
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
      if (
        !scheduleHasInterval(schedule.scheduledAt, WORLD_TICK_INTERVAL_MICROS)
      ) {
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
      if (
        !scheduleHasInterval(schedule.scheduledAt, WORLD_PULSE_INTERVAL_MICROS)
      ) {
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
  ].filter((schedule) => schedule.sessionId === blackout.id);
  if (!blackout.active) {
    clearBlackoutExpirySchedules(ctx, blackout.id);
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
    restoreRegionalBlackout(ctx, "expired", undefined, blackout.id);
    return ensureRegionalBlackout(ctx, blackout.id);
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
      sessionId: blackout.id,
    });
  }
  return reconciled;
}

function ensureP0State(
  ctx: GameCtx,
  sessionId = sessionIdForIdentity(ctx),
): RegionalBlackoutRow {
  for (const currentPlayer of ctx.db.player.iter()) {
    ensurePlayerEconomy(ctx, currentPlayer.identity);
  }
  const blackout = reconcileBlackoutResponseWindow(
    ctx,
    ensureRegionalBlackout(ctx, sessionId),
  );
  const scarcityResource = blackout.active
    ? asResource(blackout.resource)
    : undefined;
  if (sessionId === WORLD_ID) ensureMarketPrices(ctx, scarcityResource);
  ensureSchedules(ctx);
  return blackout;
}

function setDistrictOnline(
  ctx: GameCtx,
  sessionId: number,
  district: string,
  online: boolean,
): void {
  for (const targetTile of [...ctx.db.tile.iter()]) {
    if (
      sessionIdForTile(targetTile.id) === sessionId &&
      targetTile.district === district &&
      targetTile.online !== online
    ) {
      ctx.db.tile.id.update({ ...targetTile, online });
    }
  }
}

function startRegionalBlackout(
  ctx: GameCtx,
  sessionId: number,
  district: string,
  resource: ResourceType,
): void {
  const blackout = ensureRegionalBlackout(ctx, sessionId);
  if (blackout.active) return;
  const currentWorld = requireWorld(ctx, sessionId);
  const nextBlackout = {
    ...blackout,
    sequence: blackout.sequence + 1n,
    active: true,
    district,
    resource,
    startedAt: ctx.timestamp,
    expiresAt: timestampAfter(
      ctx.timestamp,
      GAME_CONFIG.blackout.durationMicros,
    ),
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
  setDistrictOnline(ctx, sessionId, district, false);
  if (sessionId === WORLD_ID) ensureMarketPrices(ctx, resource);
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
    `${district.toUpperCase()} ${resource.toUpperCase()} blackout: production offline; market buy now ${market ? `${market.buyPrice} City Credits` : "scarce"}. Shared response window: ${BLACKOUT_RESPONSE_MINUTES} minutes.`,
    undefined,
    sessionId,
  );
}

function restoreRegionalBlackout(
  ctx: GameCtx,
  resolution: "cooperative" | "expired",
  actorIdentity?: GameCtx["sender"],
  sessionId = actorIdentity
    ? sessionIdForIdentity(ctx, actorIdentity)
    : sessionIdForIdentity(ctx),
): void {
  const blackout = ensureRegionalBlackout(ctx, sessionId);
  if (!blackout.active) return;
  setDistrictOnline(ctx, sessionId, blackout.district, true);
  ctx.db.regional_blackout.id.update({
    ...blackout,
    active: false,
    restoredAt: ctx.timestamp,
    restoredBy: actorIdentity,
    resolution,
  });
  clearBlackoutExpirySchedules(ctx, sessionId);
  if (sessionId === WORLD_ID) ensureMarketPrices(ctx);
  const currentWorld = requireWorld(ctx, sessionId);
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
    sessionId,
  );
}

function retainedPopulationCapacity(
  ctx: GameCtx,
  sessionId = sessionIdForIdentity(ctx),
): number {
  let capacity = GAME_CONFIG.worldStart.basePopulationCap;
  for (const structure of ctx.db.building.iter()) {
    if (sessionIdForTile(structure.tileId) !== sessionId) continue;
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
    if (
      sessionIdForTile(currentTile.id) === collapsedWorld.id &&
      !currentTile.online
    ) {
      ctx.db.tile.id.update({ ...currentTile, online: true });
    }
  }
  const blackout = ensureRegionalBlackout(ctx, collapsedWorld.id);
  if (blackout.active) {
    ctx.db.regional_blackout.id.update({
      ...blackout,
      active: false,
      restoredAt: ctx.timestamp,
      restoredBy: undefined,
      resolution: "shift_reset",
    });
  }
  if (collapsedWorld.id === WORLD_ID) ensureMarketPrices(ctx);
  const populationCap = retainedPopulationCapacity(ctx, collapsedWorld.id);
  const population = Math.min(GAME_CONFIG.worldStart.population, populationCap);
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
    undefined,
    collapsedWorld.id,
  );
}

function expireRegionalBlackout(
  ctx: GameCtx,
  sessionId = sessionIdForIdentity(ctx),
): boolean {
  const blackout = ensureRegionalBlackout(ctx, sessionId);
  if (
    blackout.active &&
    ctx.timestamp.microsSinceUnixEpoch >=
      blackout.expiresAt.microsSinceUnixEpoch
  ) {
    restoreRegionalBlackout(ctx, "expired", undefined, sessionId);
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
    sessionId: sessionIdForIdentity(ctx),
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
  const energyRemaining = blackout.energyRequired - blackout.energyContributed;
  const techRemaining = blackout.techRequired - blackout.techContributed;
  if (energyAmount > energyRemaining || techAmount > techRemaining) {
    fail("Contribution exceeds the remaining blackout requirement.");
  }
  spendResources(ctx, { energy: energyAmount, tech: techAmount });
  let contributedBefore = false;
  for (const contribution of ctx.db.blackout_contribution.playerIdentity.filter(
    ctx.sender,
  )) {
    if (
      contribution.sessionId === blackout.sessionId &&
      contribution.blackoutSequence === blackout.sequence
    ) {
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
  } else if (
    !ctx.db.tile.id.find(location.tileId) ||
    location.inTaxi ||
    sessionIdForTile(location.tileId) !== sessionIdForTile(homeTileId)
  ) {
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
  sessionId = actorIdentity
    ? sessionIdForIdentity(ctx, actorIdentity)
    : sessionIdForIdentity(ctx),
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
  const currentWorld = ctx.db.world.id.find(sessionId);
  ctx.db.worldEvent.insert({
    id: 0n,
    kind,
    message,
    actorIdentity,
    createdAt: ctx.timestamp,
    tick: currentWorld?.tickCount ?? 0n,
    pulse: currentWorld?.pulseCount ?? 0n,
    sessionId,
  });
  recordAnalytics(ctx, kind, "game", 1n, sessionId, actorIdentity);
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
  const offers = [...ctx.db.tradeOffer.creatorIdentity.filter(identity)].filter(
    (offer) => offer.status === "active",
  );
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

export const mySessionPlayers = spacetimedb.view(
  { name: "my_session_players", public: true },
  t.array(player.rowType),
  (ctx) => {
    const actor = ctx.db.player.identity.find(ctx.sender);
    if (!actor) return [];
    return [...ctx.db.player.iter()].filter(
      (row) => row.sessionId === actor.sessionId,
    );
  },
);

export const mySessionOperatorProfiles = spacetimedb.view(
  { name: "my_session_operator_profiles", public: true },
  t.array(operatorProfile.rowType),
  (ctx) => {
    const actor = ctx.db.player.identity.find(ctx.sender);
    if (!actor) return [];
    const memberIds = new Set(
      [...ctx.db.player.iter()]
        .filter((row) => row.sessionId === actor.sessionId)
        .map((row) => row.identity.toHexString()),
    );
    return [...ctx.db.operatorProfile.iter()].filter((row) =>
      memberIds.has(row.identity.toHexString()),
    );
  },
);

export const mySessionPlayerLocations = spacetimedb.view(
  { name: "my_session_player_locations", public: true },
  t.array(playerLocation.rowType),
  (ctx) => {
    const actor = ctx.db.player.identity.find(ctx.sender);
    if (!actor) return [];
    const memberIds = new Set(
      [...ctx.db.player.iter()]
        .filter((row) => row.sessionId === actor.sessionId)
        .map((row) => row.identity.toHexString()),
    );
    return [...ctx.db.playerLocation.iter()].filter((row) =>
      memberIds.has(row.identity.toHexString()),
    );
  },
);

export const mySessionWorld = spacetimedb.view(
  { name: "my_session_world", public: true },
  t.array(world.rowType),
  (ctx) => {
    const actor = ctx.db.player.identity.find(ctx.sender);
    if (!actor) return [];
    const row = ctx.db.world.id.find(actor.sessionId);
    return row ? [row] : [];
  },
);

export const mySessionTiles = spacetimedb.view(
  { name: "my_session_tiles", public: true },
  t.array(tile.rowType),
  (ctx) => {
    const actor = ctx.db.player.identity.find(ctx.sender);
    if (!actor) return [];
    return [...ctx.db.tile.iter()].filter(
      (row) => sessionIdForTile(row.id) === actor.sessionId,
    );
  },
);

export const mySessionBuildings = spacetimedb.view(
  { name: "my_session_buildings", public: true },
  t.array(building.rowType),
  (ctx) => {
    const actor = ctx.db.player.identity.find(ctx.sender);
    if (!actor) return [];
    return [...ctx.db.building.iter()].filter(
      (row) => sessionIdForTile(row.tileId) === actor.sessionId,
    );
  },
);

export const mySessionTradeOffers = spacetimedb.view(
  { name: "my_session_trade_offers", public: true },
  t.array(tradeOffer.rowType),
  (ctx) => {
    const actor = ctx.db.player.identity.find(ctx.sender);
    if (!actor) return [];
    return [...ctx.db.tradeOffer.iter()].filter(
      (row) => row.sessionId === actor.sessionId,
    );
  },
);

export const mySessionBlackout = spacetimedb.view(
  { name: "my_session_blackout", public: true },
  t.array(regional_blackout.rowType),
  (ctx) => {
    const actor = ctx.db.player.identity.find(ctx.sender);
    if (!actor) return [];
    const row = ctx.db.regional_blackout.id.find(actor.sessionId);
    return row ? [row] : [];
  },
);

export const mySessionBlackoutContributions = spacetimedb.view(
  { name: "my_session_blackout_contributions", public: true },
  t.array(blackout_contribution.rowType),
  (ctx) => {
    const actor = ctx.db.player.identity.find(ctx.sender);
    if (!actor) return [];
    return [...ctx.db.blackout_contribution.iter()].filter(
      (row) => row.sessionId === actor.sessionId,
    );
  },
);

export const myInventory = spacetimedb.view(
  { name: "my_inventory", public: true },
  t.array(inventory.rowType),
  (ctx) => {
    const row = ctx.db.inventory.identity.find(ctx.sender);
    return row ? [row] : [];
  },
);

export const myPlayerEconomy = spacetimedb.view(
  { name: "my_player_economy", public: true },
  t.array(player_economy.rowType),
  (ctx) => {
    const row = ctx.db.player_economy.identity.find(ctx.sender);
    return row ? [row] : [];
  },
);

export const myPlayerCheckpoint = spacetimedb.view(
  { name: "my_player_checkpoint", public: true },
  t.array(playerCheckpoint.rowType),
  (ctx) => {
    const row = ctx.db.playerCheckpoint.playerIdentity.find(ctx.sender);
    return row ? [row] : [];
  },
);

export const myReturnSummary = spacetimedb.view(
  { name: "my_return_summary", public: true },
  t.array(returnSummary.rowType),
  (ctx) => {
    const row = ctx.db.returnSummary.playerIdentity.find(ctx.sender);
    return row ? [row] : [];
  },
);

export const publicLeaderboard = spacetimedb.anonymousView(
  { name: "public_leaderboard", public: true },
  t.array(PublicLeaderboardRow),
  (ctx) => {
    const rows: Array<{
      slug: string;
      displayName: string;
      characterKey: string;
      legacy: number;
      reputation: number;
      sessionId: number;
    }> = [];
    for (const profile of ctx.db.public_operator_profile.iter()) {
      const owner = [...ctx.db.operator_public_profile_owner.iter()].find(
        (entry) => entry.slug === profile.slug,
      );
      if (!owner) continue;
      const economy = ctx.db.player_economy.identity.find(owner.identity);
      if (!economy) continue;
      rows.push({
        slug: profile.slug,
        displayName: profile.displayName,
        characterKey: profile.characterKey,
        legacy: economy.legacy,
        reputation: economy.reputation,
        sessionId: profile.sessionId,
      });
    }
    return rows;
  },
);

export const mySessionStatus = spacetimedb.view(
  { name: "my_session_status", public: true },
  t.array(SessionStatusRow),
  (ctx) => {
    const preference = ctx.db.preferred_session.identity.find(ctx.sender);
    const counts = new Map<number, Set<string>>();
    for (const presenceRow of ctx.db.session_presence.iter()) {
      const members = counts.get(presenceRow.sessionId) ?? new Set<string>();
      members.add(presenceRow.playerIdentity.toHexString());
      counts.set(presenceRow.sessionId, members);
    }
    return [...ctx.db.game_session.iter()].map((session) => ({
      id: session.id,
      label: session.label,
      capacity: session.capacity,
      onlineCount: Math.min(255, counts.get(session.id)?.size ?? 0),
      status: session.status,
      preferred: preference?.sessionId === session.id,
      admissionStatus:
        preference?.sessionId === session.id ? preference.status : "available",
      admissionUpdatedAt:
        preference?.sessionId === session.id ? preference.updatedAt : undefined,
    }));
  },
);

export const myCharacters = spacetimedb.view(
  { name: "my_characters", public: true },
  t.array(owned_character.rowType),
  (ctx) => [...ctx.db.owned_character.ownerIdentity.filter(ctx.sender)],
);

export const myActiveCharacter = spacetimedb.view(
  { name: "my_active_character", public: true },
  t.array(active_character.rowType),
  (ctx) => {
    const row = ctx.db.active_character.identity.find(ctx.sender);
    return row ? [row] : [];
  },
);

export const myHintStatus = spacetimedb.view(
  { name: "my_hint_status", public: true },
  t.array(HintStatusRow),
  (ctx) => {
    const state = ctx.db.hint_state.identity.find(ctx.sender);
    const lastUse = [...ctx.db.hint_use.playerIdentity.filter(ctx.sender)].sort(
      (left, right) =>
        left.usedAt.microsSinceUnixEpoch > right.usedAt.microsSinceUnixEpoch
          ? -1
          : 1,
    )[0];
    return [
      {
        identity: ctx.sender,
        charges: state?.charges ?? GAME_CONFIG.hints.maxCharges,
        nextRefillAt: state?.nextRefillAt,
        lastHintKey: lastUse?.hintKey ?? "",
        lastHintContext: lastUse?.context ?? "",
      },
    ];
  },
);

export const myChatMutes = spacetimedb.view(
  { name: "my_chat_mutes", public: true },
  t.array(chat_mute.rowType),
  (ctx) => [...ctx.db.chat_mute.ownerIdentity.filter(ctx.sender)],
);

export const myChatFeed = spacetimedb.view(
  { name: "my_chat_feed", public: true },
  t.array(chat_message.rowType),
  (ctx) => {
    const playerRow = ctx.db.player.identity.find(ctx.sender);
    const access = ctx.db.player_access_state.identity.find(ctx.sender);
    const published = ctx.db.operator_public_profile_owner.identity.find(
      ctx.sender,
    );
    const verified = ctx.db.verified_account.identity.find(ctx.sender);
    if (
      !playerRow?.online ||
      !published ||
      !verified ||
      (access && access.state !== "active")
    )
      return [];
    const muted = new Set(
      [...ctx.db.chat_mute.ownerIdentity.filter(ctx.sender)].map(
        (entry) => entry.mutedSlug,
      ),
    );
    return [...ctx.db.chat_message.iter()].filter(
      (message) => !muted.has(message.authorSlug),
    );
  },
);

export const myEntitlements = spacetimedb.view(
  { name: "my_entitlements", public: true },
  t.array(player_entitlement.rowType),
  (ctx) => [...ctx.db.player_entitlement.ownerIdentity.filter(ctx.sender)],
);

export const myPaymentAttempts = spacetimedb.view(
  { name: "my_payment_attempts", public: true },
  t.array(payment_attempt.rowType),
  (ctx) => [...ctx.db.payment_attempt.ownerIdentity.filter(ctx.sender)],
);

export const mySessionInvites = spacetimedb.view(
  { name: "my_session_invites", public: true },
  t.array(session_invite.rowType),
  (ctx) => [...ctx.db.session_invite.createdBy.filter(ctx.sender)],
);

export const myAccountLinks = spacetimedb.view(
  { name: "my_account_links", public: true },
  t.array(account_link.rowType),
  (ctx) =>
    [...ctx.db.account_link.iter()].filter(
      (row) =>
        row.legacyIdentity.isEqual(ctx.sender) ||
        (row.claimedBy?.isEqual(ctx.sender) ?? false),
    ),
);

export const myQrClaims = spacetimedb.view(
  { name: "my_qr_claims", public: true },
  t.array(qr_claim.rowType),
  (ctx) => [...ctx.db.qr_claim.issuedBy.filter(ctx.sender)],
);

export const myPublicOperatorProfile = spacetimedb.view(
  { name: "my_public_operator_profile", public: true },
  t.array(public_operator_profile.rowType),
  (ctx) => {
    const owner = ctx.db.operator_public_profile_owner.identity.find(
      ctx.sender,
    );
    if (!owner) return [];
    const profile = ctx.db.public_operator_profile.slug.find(owner.slug);
    return profile ? [profile] : [];
  },
);

export const myAccountPreferences = spacetimedb.view(
  { name: "my_account_preferences", public: true },
  t.array(account_preferences.rowType),
  (ctx) => {
    const row = ctx.db.account_preferences.identity.find(ctx.sender);
    return row ? [row] : [];
  },
);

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
    const verified = ctx.db.verified_account.identity.find(ctx.sender);
    if (
      !verified ||
      !access?.authorized ||
      !access.expiresAt ||
      access.lastResult !== "granted"
    )
      return [];
    return [...ctx.db.worldEvent.iter()];
  },
);

export const adminAnalytics = spacetimedb.view(
  { name: "admin_analytics", public: true },
  t.array(daily_metric.rowType),
  (ctx) => {
    const access = ctx.db.admin_access.identity.find(ctx.sender);
    const verified = ctx.db.verified_account.identity.find(ctx.sender);
    if (
      !verified ||
      !access?.authorized ||
      !access.expiresAt ||
      access.lastResult !== "granted"
    )
      return [];
    return [...ctx.db.daily_metric.iter()];
  },
);

export const adminChatModerationQueue = spacetimedb.view(
  { name: "admin_chat_moderation_queue", public: true },
  t.array(chat_moderation_queue.rowType),
  (ctx) => {
    const access = ctx.db.admin_access.identity.find(ctx.sender);
    const verified = ctx.db.verified_account.identity.find(ctx.sender);
    if (
      !verified ||
      !access?.authorized ||
      !access.expiresAt ||
      access.lastResult !== "granted"
    )
      return [];
    return [...ctx.db.chat_moderation_queue.iter()];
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
    const verified = ctx.db.verified_account.identity.find(ctx.sender);
    if (
      !verified ||
      !adminAccess?.authorized ||
      !adminAccess.expiresAt ||
      adminAccess.lastResult !== "granted"
    )
      return [];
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

export const adminOperatorRoster = spacetimedb.view(
  { name: "admin_operator_roster", public: true },
  t.array(AdminOperatorRosterRow),
  (ctx) => {
    const grant = ctx.db.admin_access.identity.find(ctx.sender);
    const verified = ctx.db.verified_account.identity.find(ctx.sender);
    if (
      !verified ||
      !grant?.authorized ||
      !grant.expiresAt ||
      grant.lastResult !== "granted"
    )
      return [];
    return [...ctx.db.player.iter()].map((playerRow) => {
      const profile = ctx.db.operatorProfile.identity.find(playerRow.identity);
      const economy = ctx.db.player_economy.identity.find(playerRow.identity);
      const access = ctx.db.player_access_state.identity.find(
        playerRow.identity,
      );
      return {
        identity: playerRow.identity,
        displayName: playerRow.displayName,
        role: profile?.role ?? "gridkeeper",
        online: playerRow.online,
        lastSeenAt: playerRow.lastSeenAt,
        credits: economy?.credits ?? 0,
        legacy: economy?.legacy ?? 0,
        reputation: economy?.reputation ?? 0,
        heat: economy?.heat ?? 0,
        protectionUntil: economy?.newPlayerProtectionUntil ?? new Timestamp(0n),
        accessState: storedPlayerAccessState(access),
        kickedUntil:
          access?.state === "kicked" ? access.kickedUntil : undefined,
      };
    });
  },
);

export const getAdminEventLog = spacetimedb.procedure(
  {},
  t.array(worldEvent.rowType),
  (ctx) =>
    ctx.withTx((tx) => {
      requireAuthorizedAdmin(tx);
      return [...tx.db.worldEvent.iter()];
    }),
);

export const getAdminAnalytics = spacetimedb.procedure(
  {},
  t.array(daily_metric.rowType),
  (ctx) =>
    ctx.withTx((tx) => {
      requireAuthorizedAdmin(tx);
      return [...tx.db.daily_metric.iter()];
    }),
);

export const getAdminChatModerationQueue = spacetimedb.procedure(
  {},
  t.array(chat_moderation_queue.rowType),
  (ctx) =>
    ctx.withTx((tx) => {
      requireAuthorizedAdmin(tx);
      return [...tx.db.chat_moderation_queue.iter()];
    }),
);

export const getAdminOperatorRoster = spacetimedb.procedure(
  {},
  t.array(AdminOperatorRosterRow),
  (ctx) =>
    ctx.withTx((tx) => {
      requireAuthorizedAdmin(tx);
      return [...tx.db.player.iter()].map((playerRow) => {
        const profile = tx.db.operatorProfile.identity.find(playerRow.identity);
        const economy = tx.db.player_economy.identity.find(playerRow.identity);
        const access = tx.db.player_access_state.identity.find(
          playerRow.identity,
        );
        return {
          identity: playerRow.identity,
          displayName: playerRow.displayName,
          role: profile?.role ?? "gridkeeper",
          online: playerRow.online,
          lastSeenAt: playerRow.lastSeenAt,
          credits: economy?.credits ?? 0,
          legacy: economy?.legacy ?? 0,
          reputation: economy?.reputation ?? 0,
          heat: economy?.heat ?? 0,
          protectionUntil:
            economy?.newPlayerProtectionUntil ?? new Timestamp(0n),
          accessState: storedPlayerAccessState(access),
          kickedUntil:
            access?.state === "kicked" ? access.kickedUntil : undefined,
        };
      });
    }),
);

export const configureAuthPolicy = spacetimedb.reducer(
  { issuer: t.string(), audience: t.string() },
  (ctx, { issuer, audience }) => {
    requireDatabaseOwner(ctx);
    const cleanIssuer = issuer.trim().replace(/\/$/, "");
    const cleanAudience = audience.trim();
    if (!cleanIssuer.startsWith("https://") || cleanIssuer.length > 240) {
      fail("OIDC issuer must be a valid HTTPS issuer URL.");
    }
    if (cleanAudience.length < 2 || cleanAudience.length > 160) {
      fail("OIDC audience is invalid.");
    }
    const existing = ctx.db.auth_policy.id.find(1);
    const next = {
      id: 1,
      issuer: cleanIssuer,
      audience: cleanAudience,
      configuredAt: ctx.timestamp,
      configuredBy: ctx.sender,
    };
    if (existing) ctx.db.auth_policy.id.update(next);
    else ctx.db.auth_policy.insert(next);
    for (const verified of [...ctx.db.verified_account.iter()]) {
      ctx.db.verified_account.identity.delete(verified.identity);
    }
    for (const access of [...ctx.db.admin_access.iter()]) {
      clearAdminAccessExpirySchedules(ctx, access.identity);
      ctx.db.admin_access.identity.update({
        ...access,
        authorized: false,
        expiresAt: ctx.timestamp,
        lastResult: "auth_policy_rotated",
        updatedAt: ctx.timestamp,
      });
    }
  },
);

export const configureAdminPolicy = spacetimedb.reducer(
  {
    primaryEmailHash: t.string(),
    secondaryEmailHash: t.string(),
    passwordSalt: t.string(),
    passwordVerifier: t.string(),
  },
  (
    ctx,
    { primaryEmailHash, secondaryEmailHash, passwordSalt, passwordVerifier },
  ) => {
    requireDatabaseOwner(ctx);
    const primary = validateSha256(
      primaryEmailHash,
      "Primary admin email hash",
    );
    const secondary = validateSha256(
      secondaryEmailHash,
      "Secondary admin email hash",
    );
    const verifier = validateSha256(
      passwordVerifier,
      "Admin password verifier",
    );
    const salt = passwordSalt.trim();
    if (primary === secondary)
      fail("Configure two distinct administrator emails.");
    if (salt.length < 16 || salt.length > 128) {
      fail("Admin password salt must contain between 16 and 128 characters.");
    }
    const existing = ctx.db.admin_policy.id.find(1);
    const next = {
      id: 1,
      primaryEmailHash: primary,
      secondaryEmailHash: secondary,
      passwordSalt: salt,
      passwordVerifier: verifier,
      configuredAt: ctx.timestamp,
      configuredBy: ctx.sender,
    };
    if (existing) ctx.db.admin_policy.id.update(next);
    else ctx.db.admin_policy.insert(next);
    for (const access of [...ctx.db.admin_access.iter()]) {
      clearAdminAccessExpirySchedules(ctx, access.identity);
      ctx.db.admin_access.identity.update({
        ...access,
        authorized: false,
        expiresAt: ctx.timestamp,
        lastResult: "policy_rotated",
        updatedAt: ctx.timestamp,
      });
    }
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

    const policy = ctx.db.admin_policy.id.find(1);
    const email = jwtEmail(ctx);
    const emailHash = email ? hashValue(email) : "";
    const configuredEmail =
      policy !== null &&
      hasVerifiedJwt(ctx) &&
      (emailHash === policy.primaryEmailHash ||
        emailHash === policy.secondaryEmailHash);
    const suppliedVerifier = policy
      ? hashValue(`${policy.passwordSalt}|${password}`)
      : "";
    if (
      !policy ||
      !configuredEmail ||
      suppliedVerifier !== policy.passwordVerifier
    ) {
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

    requireVerifiedAccount(ctx);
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
  const assignedSession = ensureSessionAssignment(ctx);
  if (assignedSession === 0) {
    fail(
      "All five Night Shift sessions are full; this operator remains queued.",
    );
  }
  if (
    !existing.online &&
    connectedSessionPlayerCount(ctx, assignedSession) >= SESSION_CAPACITY
  ) {
    fail(
      `Night Shift ${assignedSession} capacity reached: at most ${SESSION_CAPACITY} connected operators may join.`,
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
  const oldBaseTileId =
    existing.sessionId === 1
      ? existing.homeTileId
      : existing.homeTileId - (existing.sessionId - 1) * 100;
  const homeTileId = tileIdForSession(
    resourceTileIds.includes(oldBaseTileId)
      ? oldBaseTileId
      : resourceTileIds[0],
    assignedSession,
  );
  ctx.db.player.identity.update({
    ...existing,
    displayName,
    sessionId: assignedSession,
    homeTileId,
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
  ensureOperatorState(ctx, homeTileId);
  ensureCharacterState(ctx);
  syncPublicProfile(ctx);
}

export const init = spacetimedb.init((ctx) => {
  if (!ctx.db.module_config.id.find(1)) {
    ctx.db.module_config.insert({
      id: 1,
      ownerIdentity: ctx.sender,
      initializedAt: ctx.timestamp,
    });
  }
  ensureV2State(ctx);
  const validTileIds = new Set(
    Array.from({ length: SESSION_COUNT }, (_, index) => index + 1).flatMap(
      (sessionId) =>
        tileSeeds.map((seed) => tileIdForSession(seed.id, sessionId)),
    ),
  );
  for (const existing of [...ctx.db.tile.iter()]) {
    if (!validTileIds.has(existing.id)) ctx.db.tile.id.delete(existing.id);
  }
  ensureP0State(ctx);
  recordEvent(ctx, "world_initialized", "AFTERHOURS is alive.");
});

export const onConnect = spacetimedb.clientConnected((ctx) => {
  const access = ctx.db.player_access_state.identity.find(ctx.sender);
  if (effectivePlayerAccessState(ctx, access) !== "active") return;
  const joinedPlayer = ctx.db.player.identity.find(ctx.sender);
  if (!joinedPlayer?.online) return;
  if (
    ctx.connectionId &&
    !ctx.db.presence.connectionId.find(ctx.connectionId)
  ) {
    ctx.db.presence.insert({
      connectionId: ctx.connectionId,
      playerIdentity: ctx.sender,
      connectedAt: ctx.timestamp,
      sessionId: joinedPlayer.sessionId,
    });
  }
  ensureSessionPresence(ctx, joinedPlayer.sessionId);
});

export const onDisconnect = spacetimedb.clientDisconnected((ctx) => {
  const disconnectedSession = ctx.connectionId
    ? ctx.db.session_presence.connectionId.find(ctx.connectionId)
    : null;
  if (ctx.connectionId) ctx.db.presence.connectionId.delete(ctx.connectionId);
  if (ctx.connectionId) {
    ctx.db.session_presence.connectionId.delete(ctx.connectionId);
  }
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
  if (!stillOnline && disconnectedSession) {
    promoteSessionQueue(ctx, disconnectedSession.sessionId);
  }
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
    const sessionId = ensureSessionAssignment(ctx);
    if (sessionId === 0) {
      fail(
        "All five Night Shift sessions are full; request admission again when a slot opens.",
      );
    }
    const playerNumber = [...ctx.db.player.iter()].filter(
      (row) => row.sessionId === sessionId,
    ).length;
    const baseHomeTileId =
      resourceTileIds[playerNumber % resourceTileIds.length];
    const homeTileId = tileIdForSession(baseHomeTileId, sessionId);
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
      sessionId,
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
    ensureCharacterState(ctx);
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

export const requestSessionAdmission = spacetimedb.reducer(
  { inviteToken: t.string() },
  (ctx, { inviteToken }) => {
    const playerRow = ctx.db.player.identity.find(ctx.sender);
    if (playerRow?.online && inviteToken.trim().length > 0) {
      fail("Leave the current Night Shift before joining another by invite.");
    }
    const sessionId = ensureSessionAssignment(ctx, inviteToken);
    recordAnalytics(
      ctx,
      sessionId === 0 ? "session_queued" : "session_assigned",
      "lobby",
      1n,
      sessionId,
    );
  },
);

export const createSessionInvite = spacetimedb.reducer(
  { token: t.string(), lifetimeMinutes: t.u16(), maxUses: t.u8() },
  (ctx, { token, lifetimeMinutes, maxUses }) => {
    const actor = requirePlayer(ctx);
    const cleanToken = cleanOpaqueToken(token, "Invite token");
    if (lifetimeMinutes < 5 || lifetimeMinutes > 10_080) {
      fail("Invite lifetime must be between 5 minutes and 7 days.");
    }
    if (maxUses < 1 || maxUses > SESSION_CAPACITY) {
      fail(`Invite uses must be between 1 and ${SESSION_CAPACITY}.`);
    }
    const codeHash = hashValue(cleanToken);
    if (ctx.db.session_invite.codeHash.find(codeHash)) {
      fail("Invite token already exists.");
    }
    ctx.db.session_invite.insert({
      codeHash,
      sessionId: actor.sessionId,
      createdBy: ctx.sender,
      createdAt: ctx.timestamp,
      expiresAt: timestampAfter(
        ctx.timestamp,
        BigInt(lifetimeMinutes) * 60_000_000n,
      ),
      maxUses,
      useCount: 0,
      revoked: false,
    });
  },
);

export const revokeSessionInvite = spacetimedb.reducer(
  { token: t.string() },
  (ctx, { token }) => {
    const invite = ctx.db.session_invite.codeHash.find(
      hashValue(cleanOpaqueToken(token, "Invite token")),
    );
    if (!invite || !invite.createdBy.isEqual(ctx.sender)) {
      fail("Invite was not found or does not belong to this operator.");
    }
    ctx.db.session_invite.codeHash.update({ ...invite, revoked: true });
  },
);

export const reenterWorld = spacetimedb.reducer((ctx) => {
  const existing = ctx.db.player.identity.find(ctx.sender);
  if (!existing) fail("Join the city before attempting to re-enter it.");
  activateExistingPlayer(ctx, existing, existing.displayName, true);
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
  { playerIdentity: t.identity(), duration: t.string() },
  (ctx, { playerIdentity, duration }) => {
    requireAuthorizedAdmin(ctx);
    const cleanDuration = duration.trim().toLowerCase();
    if (cleanDuration !== "temporary" && cleanDuration !== "extended") {
      fail("Kick duration must be temporary or extended.");
    }
    const durationMicros =
      cleanDuration === "extended"
        ? PLAYER_EXTENDED_LOCK_MICROS
        : PLAYER_KICK_DURATION_MICROS;
    const durationLabel =
      cleanDuration === "extended" ? "3 days" : "15 minutes";
    if (playerIdentity.isEqual(ctx.sender)) {
      fail("You cannot remove your own operator session.");
    }
    const target = ctx.db.player.identity.find(playerIdentity);
    if (!target) fail("Player not found.");
    const existingAccess =
      ctx.db.player_access_state.identity.find(playerIdentity);
    if (effectivePlayerAccessState(ctx, existingAccess) === "kicked") {
      fail("That player is already in an active re-entry lock.");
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
      durationMicros,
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
      `${target.displayName} was removed for ${durationLabel}${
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
    ensureCharacterState(ctx);
    const cleanName = displayName.trim().replace(/\s+/g, " ");
    if (cleanName.length < 2 || cleanName.length > 20) {
      fail("Callsign must be between 2 and 20 characters.");
    }
    const requestedRole = asOperatorRole(role);
    const active = ctx.db.active_character.identity.find(ctx.sender);
    const selectedCharacter = active
      ? ctx.db.character_definition.key.find(active.characterKey)
      : undefined;
    const cleanRole = selectedCharacter
      ? asOperatorRole(selectedCharacter.role)
      : requestedRole;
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
    syncPublicProfile(ctx);
  },
);

export const selectCharacter = spacetimedb.reducer(
  { characterKey: t.string() },
  (ctx, { characterKey }) => {
    requirePlayer(ctx);
    ensureCharacterState(ctx);
    const key = characterKey.trim().toLowerCase();
    const definition = ctx.db.character_definition.key.find(key);
    if (!definition?.enabled) fail("Character is unavailable.");
    const owned = ctx.db.owned_character.ownershipKey.find(
      ownedCharacterKey(ctx.sender, key),
    );
    if (!owned || owned.revokedAt) fail("This character is not owned.");
    const current = ctx.db.active_character.identity.find(ctx.sender);
    const next = {
      identity: ctx.sender,
      characterKey: key,
      updatedAt: ctx.timestamp,
    };
    if (current) ctx.db.active_character.identity.update(next);
    else ctx.db.active_character.insert(next);
    const profile = ctx.db.operatorProfile.identity.find(ctx.sender);
    if (profile) {
      ctx.db.operatorProfile.identity.update({
        ...profile,
        role: definition.role,
        updatedAt: ctx.timestamp,
      });
    }
    syncPublicProfile(ctx);
    recordAnalytics(ctx, "character_selected", "profile");
  },
);

export const publishOperatorProfile = spacetimedb.reducer(
  { slug: t.string() },
  (ctx, { slug }) => {
    requireVerifiedAccount(ctx);
    requirePlayer(ctx);
    ensureCharacterState(ctx);
    const clean = cleanSlug(slug);
    const slugOwner = ctx.db.operator_public_profile_owner.slug.find(clean);
    if (slugOwner && !slugOwner.identity.isEqual(ctx.sender)) {
      fail("That public profile slug is already taken.");
    }
    const existing = ctx.db.operator_public_profile_owner.identity.find(
      ctx.sender,
    );
    if (existing && existing.slug !== clean) {
      ctx.db.public_operator_profile.slug.delete(existing.slug);
    }
    const next = { identity: ctx.sender, slug: clean };
    if (existing) ctx.db.operator_public_profile_owner.identity.update(next);
    else ctx.db.operator_public_profile_owner.insert(next);
    syncPublicProfile(ctx);
  },
);

export const unpublishOperatorProfile = spacetimedb.reducer((ctx) => {
  const owner = ctx.db.operator_public_profile_owner.identity.find(ctx.sender);
  if (!owner) return;
  ctx.db.public_operator_profile.slug.delete(owner.slug);
  ctx.db.operator_public_profile_owner.identity.delete(ctx.sender);
});

export const issueQrClaim = spacetimedb.reducer(
  { token: t.string(), characterKey: t.string() },
  (ctx, { token, characterKey }) => {
    ensureV2State(ctx);
    const rate = ctx.db.qr_issue_rate.identity.find(ctx.sender);
    const insideWindow =
      rate &&
      ctx.timestamp.microsSinceUnixEpoch -
        rate.windowStartedAt.microsSinceUnixEpoch <
        3_600_000_000n;
    if (insideWindow && rate.issueCount >= 10) {
      fail(
        "QR claim issuance limit reached. Try again after the hourly window.",
      );
    }
    const cleanToken = cleanOpaqueToken(token, "QR claim token");
    const key = characterKey.trim().toLowerCase();
    const definition = ctx.db.character_definition.key.find(key);
    if (!definition?.enabled || definition.premium) {
      fail("QR claims may issue only enabled free characters.");
    }
    const tokenHash = hashValue(cleanToken);
    if (ctx.db.qr_claim.tokenHash.find(tokenHash)) {
      fail("QR claim token already exists.");
    }
    ctx.db.qr_claim.insert({
      tokenHash,
      issuedBy: ctx.sender,
      characterKey: key,
      createdAt: ctx.timestamp,
      expiresAt: timestampAfter(ctx.timestamp, QR_CLAIM_LIFETIME_MICROS),
      claimedBy: undefined,
      claimedAt: undefined,
      revoked: false,
    });
    const nextRate = {
      identity: ctx.sender,
      windowStartedAt: insideWindow ? rate.windowStartedAt : ctx.timestamp,
      issueCount: insideWindow ? rate.issueCount + 1 : 1,
    };
    if (rate) ctx.db.qr_issue_rate.identity.update(nextRate);
    else ctx.db.qr_issue_rate.insert(nextRate);
  },
);

export const redeemQrClaim = spacetimedb.reducer(
  { token: t.string() },
  (ctx, { token }) => {
    requireVerifiedAccount(ctx);
    ensureCharacterState(ctx);
    const claim = ctx.db.qr_claim.tokenHash.find(
      hashValue(cleanOpaqueToken(token, "QR claim token")),
    );
    if (
      !claim ||
      claim.revoked ||
      claim.claimedAt ||
      ctx.timestamp.microsSinceUnixEpoch >= claim.expiresAt.microsSinceUnixEpoch
    ) {
      fail("QR claim is invalid, expired, or already redeemed.");
    }
    grantCharacter(ctx, ctx.sender, claim.characterKey, "qr_claim");
    ctx.db.active_character.identity.update({
      identity: ctx.sender,
      characterKey: claim.characterKey,
      updatedAt: ctx.timestamp,
    });
    const definition = ctx.db.character_definition.key.find(claim.characterKey);
    const profile = ctx.db.operatorProfile.identity.find(ctx.sender);
    if (definition && profile) {
      ctx.db.operatorProfile.identity.update({
        ...profile,
        role: definition.role,
        updatedAt: ctx.timestamp,
      });
    }
    ctx.db.qr_claim.tokenHash.update({
      ...claim,
      claimedBy: ctx.sender,
      claimedAt: ctx.timestamp,
    });
    syncPublicProfile(ctx);
    recordAnalytics(ctx, "qr_claimed", "claim");
  },
);

export const revokeQrClaim = spacetimedb.reducer(
  { token: t.string() },
  (ctx, { token }) => {
    const claim = ctx.db.qr_claim.tokenHash.find(
      hashValue(cleanOpaqueToken(token, "QR claim token")),
    );
    if (!claim || !claim.issuedBy.isEqual(ctx.sender) || claim.claimedAt) {
      fail("Unclaimed QR claim was not found for this issuer.");
    }
    ctx.db.qr_claim.tokenHash.update({ ...claim, revoked: true });
  },
);

export const useHint = spacetimedb.reducer(
  { context: t.string() },
  (ctx, { context }) => {
    requirePlayer(ctx);
    ensureCharacterState(ctx);
    const cleanContext = context.trim().toLowerCase();
    if (!/^[a-z0-9_-]{2,48}$/.test(cleanContext)) {
      fail("Hint context must be a short action identifier.");
    }
    const state = ctx.db.hint_state.identity.find(ctx.sender);
    if (!state || state.charges < 1) fail("All hint charges are recharging.");
    const hintOptions = [
      `${cleanContext}:objective`,
      `${cleanContext}:resource`,
      `${cleanContext}:cooperate`,
    ];
    const hintKey =
      hintOptions[ctx.random.integerInRange(0, hintOptions.length - 1)];
    const inserted = ctx.db.hint_use.insert({
      id: 0n,
      playerIdentity: ctx.sender,
      context: cleanContext,
      hintKey,
      usedAt: ctx.timestamp,
      refilledAt: undefined,
    });
    const refillAt = timestampAfter(
      ctx.timestamp,
      GAME_CONFIG.hints.refillMicros,
    );
    ctx.db.hintRefillSchedule.insert({
      id: 0n,
      scheduledAt: ScheduleAt.time(refillAt.microsSinceUnixEpoch),
      hintUseId: inserted.id,
      playerIdentity: ctx.sender,
    });
    writeHintState(ctx, {
      ...state,
      charges: state.charges - 1,
      nextRefillAt: state.nextRefillAt ?? refillAt,
      updatedAt: ctx.timestamp,
    });
    recordAnalytics(ctx, "hint_used", "game");
  },
);

export const refillHintOnSchedule = spacetimedb.reducer(
  { onSchedule: hintRefillSchedule },
  { scheduledRefill: hintRefillSchedule.rowType },
  (ctx, { scheduledRefill }) => {
    const use = ctx.db.hint_use.id.find(scheduledRefill.hintUseId);
    if (!use || use.refilledAt) return;
    ctx.db.hint_use.id.update({ ...use, refilledAt: ctx.timestamp });
    const state = ctx.db.hint_state.identity.find(
      scheduledRefill.playerIdentity,
    );
    if (!state) return;
    const pending = [
      ...ctx.db.hintRefillSchedule.playerIdentity.filter(
        scheduledRefill.playerIdentity,
      ),
    ]
      .filter((row) => row.id !== scheduledRefill.id)
      .map((row) =>
        row.scheduledAt.tag === "Time" ? row.scheduledAt.value : undefined,
      )
      .filter((value): value is Timestamp => value !== undefined)
      .sort((left, right) =>
        left.microsSinceUnixEpoch < right.microsSinceUnixEpoch ? -1 : 1,
      );
    writeHintState(ctx, {
      ...state,
      charges: Math.min(GAME_CONFIG.hints.maxCharges, state.charges + 1),
      nextRefillAt: pending[0],
      updatedAt: ctx.timestamp,
    });
  },
);

function chatScreenReason(content: string): string | undefined {
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io)\b/i.test(content)) {
    return "links_not_allowed";
  }
  const lowered = content.toLowerCase();
  const blockedTerms = ["kill yourself", "doxx", "credit card", "password"];
  if (blockedTerms.some((term) => lowered.includes(term))) {
    return "safety_review";
  }
  if (/(.)\1{9,}/.test(content)) return "spam_pattern";
  return undefined;
}

function consumeChatRateLimit(ctx: GameCtx): void {
  const current = ctx.db.chat_rate_state.identity.find(ctx.sender);
  const now = ctx.timestamp.microsSinceUnixEpoch;
  const insideWindow =
    current &&
    now - current.windowStartedAt.microsSinceUnixEpoch <
      GAME_CONFIG.chat.rateWindowMicros;
  if (
    insideWindow &&
    current.messageCount >= GAME_CONFIG.chat.maxMessagesPerWindow
  ) {
    fail("Global chat rate limit reached. Wait before sending again.");
  }
  const next = {
    identity: ctx.sender,
    windowStartedAt: insideWindow ? current.windowStartedAt : ctx.timestamp,
    messageCount: insideWindow ? current.messageCount + 1 : 1,
  };
  if (current) ctx.db.chat_rate_state.identity.update(next);
  else ctx.db.chat_rate_state.insert(next);
}

export const sendChatMessage = spacetimedb.reducer(
  { content: t.string() },
  (ctx, { content }) => {
    requireVerifiedAccount(ctx);
    const actor = requirePlayer(ctx);
    const owner = ctx.db.operator_public_profile_owner.identity.find(
      ctx.sender,
    );
    if (!owner) fail("Publish a completed operator profile before using chat.");
    const clean = content.trim().replace(/\s+/g, " ");
    if (clean.length < 1 || clean.length > GAME_CONFIG.chat.maxLength) {
      fail(
        `Chat messages must contain 1-${GAME_CONFIG.chat.maxLength} characters.`,
      );
    }
    consumeChatRateLimit(ctx);
    const reason = chatScreenReason(clean);
    if (reason) {
      ctx.db.chat_moderation_queue.insert({
        id: 0n,
        authorIdentity: ctx.sender,
        authorSlug: owner.slug,
        content: clean,
        reason,
        status: "pending",
        sessionId: actor.sessionId,
        createdAt: ctx.timestamp,
        reviewedAt: undefined,
        reviewedBy: undefined,
      });
      recordAnalytics(ctx, "chat_quarantined", "chat");
      return;
    }
    const inserted = ctx.db.chat_message.insert({
      id: 0n,
      authorSlug: owner.slug,
      displayName: actor.displayName,
      content: clean,
      sessionId: actor.sessionId,
      createdAt: ctx.timestamp,
    });
    ctx.db.chat_message_owner.insert({
      messageId: inserted.id,
      ownerIdentity: ctx.sender,
    });
    recordAnalytics(ctx, "chat_message_sent", "chat");
  },
);

export const reportChatMessage = spacetimedb.reducer(
  { messageId: t.u64(), reason: t.string() },
  (ctx, { messageId, reason }) => {
    requireVerifiedAccount(ctx);
    requirePlayer(ctx);
    if (!ctx.db.operator_public_profile_owner.identity.find(ctx.sender)) {
      fail("Publish a completed operator profile before reporting chat.");
    }
    if (!ctx.db.chat_message.id.find(messageId))
      fail("Chat message not found.");
    for (const existing of ctx.db.chat_report.messageId.filter(messageId)) {
      if (existing.reporterIdentity.isEqual(ctx.sender)) {
        fail("You already reported this message.");
      }
    }
    ctx.db.chat_report.insert({
      id: 0n,
      messageId,
      reporterIdentity: ctx.sender,
      reason: cleanReason(reason),
      createdAt: ctx.timestamp,
    });
    recordAnalytics(ctx, "chat_message_reported", "chat");
  },
);

export const muteChatOperator = spacetimedb.reducer(
  { slug: t.string() },
  (ctx, { slug }) => {
    requireVerifiedAccount(ctx);
    requirePlayer(ctx);
    const clean = cleanSlug(slug);
    if (!ctx.db.public_operator_profile.slug.find(clean)) {
      fail("Operator profile not found.");
    }
    const key = muteKey(ctx.sender, clean);
    if (ctx.db.chat_mute.muteKey.find(key)) return;
    ctx.db.chat_mute.insert({
      muteKey: key,
      ownerIdentity: ctx.sender,
      mutedSlug: clean,
      createdAt: ctx.timestamp,
    });
  },
);

export const unmuteChatOperator = spacetimedb.reducer(
  { slug: t.string() },
  (ctx, { slug }) => {
    ctx.db.chat_mute.muteKey.delete(muteKey(ctx.sender, cleanSlug(slug)));
  },
);

export const moderateQueuedChat = spacetimedb.reducer(
  { queueId: t.u64(), action: t.string() },
  (ctx, { queueId, action }) => {
    requireAuthorizedAdmin(ctx);
    const row = ctx.db.chat_moderation_queue.id.find(queueId);
    if (!row || row.status !== "pending")
      fail("Moderation item is unavailable.");
    if (action !== "approve" && action !== "reject") {
      fail("Moderation action must be approve or reject.");
    }
    if (action === "approve") {
      const author = ctx.db.player.identity.find(row.authorIdentity);
      if (author) {
        const inserted = ctx.db.chat_message.insert({
          id: 0n,
          authorSlug: row.authorSlug,
          displayName: author.displayName,
          content: row.content,
          sessionId: row.sessionId,
          createdAt: row.createdAt,
        });
        ctx.db.chat_message_owner.insert({
          messageId: inserted.id,
          ownerIdentity: row.authorIdentity,
        });
      }
    }
    ctx.db.chat_moderation_queue.id.update({
      ...row,
      status: action === "approve" ? "approved" : "rejected",
      reviewedAt: ctx.timestamp,
      reviewedBy: ctx.sender,
    });
  },
);

export const removeChatMessage = spacetimedb.reducer(
  { messageId: t.u64(), reason: t.string() },
  (ctx, { messageId, reason }) => {
    requireAuthorizedAdmin(ctx);
    const message = ctx.db.chat_message.id.find(messageId);
    if (!message) fail("Chat message not found.");
    cleanReason(reason);
    ctx.db.chat_message.id.delete(messageId);
    ctx.db.chat_message_owner.messageId.delete(messageId);
    for (const report of [...ctx.db.chat_report.messageId.filter(messageId)]) {
      ctx.db.chat_report.id.delete(report.id);
    }
    recordAnalytics(
      ctx,
      "chat_message_removed",
      "admin",
      1n,
      message.sessionId,
    );
  },
);

export const maintainChatOnSchedule = spacetimedb.reducer(
  { onSchedule: chatMaintenanceSchedule },
  { maintenance: chatMaintenanceSchedule.rowType },
  (ctx, _payload) => {
    const cutoff = ctx.timestamp.microsSinceUnixEpoch - CHAT_RETENTION_MICROS;
    for (const message of [...ctx.db.chat_message.iter()]) {
      if (message.createdAt.microsSinceUnixEpoch >= cutoff) continue;
      ctx.db.chat_message.id.delete(message.id);
      ctx.db.chat_message_owner.messageId.delete(message.id);
      for (const report of [
        ...ctx.db.chat_report.messageId.filter(message.id),
      ]) {
        ctx.db.chat_report.id.delete(report.id);
      }
    }
    for (const queueItem of [...ctx.db.chat_moderation_queue.iter()]) {
      if (queueItem.createdAt.microsSinceUnixEpoch < cutoff) {
        ctx.db.chat_moderation_queue.id.delete(queueItem.id);
      }
    }
    for (const claim of [...ctx.db.qr_claim.iter()]) {
      if (
        claim.expiresAt.microsSinceUnixEpoch <
        ctx.timestamp.microsSinceUnixEpoch
      ) {
        ctx.db.qr_claim.tokenHash.delete(claim.tokenHash);
      }
    }
    for (const link of [...ctx.db.account_link.iter()]) {
      if (
        link.expiresAt.microsSinceUnixEpoch < ctx.timestamp.microsSinceUnixEpoch
      ) {
        ctx.db.account_link.codeHash.delete(link.codeHash);
      }
    }
    for (const invite of [...ctx.db.session_invite.iter()]) {
      if (
        invite.expiresAt.microsSinceUnixEpoch <
          ctx.timestamp.microsSinceUnixEpoch ||
        invite.revoked
      ) {
        ctx.db.session_invite.codeHash.delete(invite.codeHash);
      }
    }
    const analyticsCutoff =
      ctx.timestamp.microsSinceUnixEpoch - ANALYTICS_RETENTION_MICROS;
    for (const event of [...ctx.db.analytics_event.iter()]) {
      if (event.createdAt.microsSinceUnixEpoch < analyticsCutoff) {
        ctx.db.analytics_event.id.delete(event.id);
      }
    }
  },
);

export const recordClientAnalytics = spacetimedb.reducer(
  { name: t.string(), surface: t.string(), value: t.i64() },
  (ctx, { name, surface, value }) => {
    const cleanName = name.trim().toLowerCase();
    if (
      !allowedAnalyticsEvents.includes(
        cleanName as (typeof allowedAnalyticsEvents)[number],
      )
    ) {
      fail("Analytics event is not allowlisted.");
    }
    const cleanSurface = surface.trim().toLowerCase();
    if (!/^[a-z0-9_-]{1,32}$/.test(cleanSurface)) {
      fail("Analytics surface is invalid.");
    }
    if (value < -1_000_000n || value > 1_000_000n) {
      fail("Analytics value is outside the allowed range.");
    }
    recordAnalytics(ctx, cleanName, cleanSurface, value);
  },
);

export const updateAccountPreferences = spacetimedb.reducer(
  {
    theme: t.string(),
    guideStep: t.u8(),
    guideCompleted: t.bool(),
    roomPreference: t.u8(),
  },
  (ctx, { theme, guideStep, guideCompleted, roomPreference }) => {
    requireVerifiedAccount(ctx);
    const cleanTheme = theme.trim().toLowerCase();
    if (!["dark", "light", "system"].includes(cleanTheme)) {
      fail("Theme must be dark, light, or system.");
    }
    if (guideStep > 32) fail("Guide step is outside the supported range.");
    if (roomPreference > SESSION_COUNT) {
      fail(`Room preference must be automatic or Night Shift 1-${SESSION_COUNT}.`);
    }
    const existing = ctx.db.account_preferences.identity.find(ctx.sender);
    const next = {
      identity: ctx.sender,
      theme: cleanTheme,
      guideStep,
      guideCompleted,
      updatedAt: ctx.timestamp,
      roomPreference,
    };
    if (existing) ctx.db.account_preferences.identity.update(next);
    else ctx.db.account_preferences.insert(next);
    if (guideCompleted && !existing?.guideCompleted) {
      recordAnalytics(ctx, "guide_completed", "guide");
    }
  },
);

export const bootstrapV2 = spacetimedb.reducer((ctx) => {
  requireDatabaseOwner(ctx);
  ensureV2State(ctx);
  for (const currentPlayer of ctx.db.player.iter()) {
    ensureCharacterState(ctx, currentPlayer.identity);
    if (!ctx.db.preferred_session.identity.find(currentPlayer.identity)) {
      ctx.db.preferred_session.insert({
        identity: currentPlayer.identity,
        sessionId: validSessionId(currentPlayer.sessionId)
          ? currentPlayer.sessionId
          : WORLD_ID,
        status: "assigned",
        source: "v1_migration",
        queueRequestedAt: undefined,
        updatedAt: ctx.timestamp,
      });
    }
  }
});

export const createAccountLink = spacetimedb.reducer(
  { token: t.string() },
  (ctx, { token }) => {
    const legacyPlayer = ctx.db.player.identity.find(ctx.sender);
    if (!legacyPlayer) fail("Legacy operator profile not found.");
    if (legacyPlayer.online) {
      fail("Leave the city before linking this legacy operator to an account.");
    }
    const cleanToken = cleanOpaqueToken(token, "Account-link token");
    for (const previous of [
      ...ctx.db.account_link.legacyIdentity.filter(ctx.sender),
    ]) {
      if (!previous.claimedAt)
        ctx.db.account_link.codeHash.delete(previous.codeHash);
    }
    const codeHash = hashValue(cleanToken);
    if (ctx.db.account_link.codeHash.find(codeHash)) {
      fail("Account-link token already exists.");
    }
    ctx.db.account_link.insert({
      codeHash,
      legacyIdentity: ctx.sender,
      createdAt: ctx.timestamp,
      expiresAt: timestampAfter(ctx.timestamp, QR_CLAIM_LIFETIME_MICROS),
      claimedBy: undefined,
      claimedAt: undefined,
    });
  },
);

export const linkAccount = spacetimedb.reducer(
  { token: t.string() },
  (ctx, { token }) => {
    requireVerifiedAccount(ctx);
    const link = ctx.db.account_link.codeHash.find(
      hashValue(cleanOpaqueToken(token, "Account-link token")),
    );
    if (
      !link ||
      link.claimedAt ||
      ctx.timestamp.microsSinceUnixEpoch >= link.expiresAt.microsSinceUnixEpoch
    ) {
      fail("Account-link token is invalid, expired, or already claimed.");
    }
    if (link.legacyIdentity.isEqual(ctx.sender)) {
      fail("Legacy and authenticated identities are already the same.");
    }
    if (ctx.db.player.identity.find(ctx.sender)) {
      fail("Authenticated account already owns an operator profile.");
    }
    const legacyPlayer = ctx.db.player.identity.find(link.legacyIdentity);
    if (!legacyPlayer || legacyPlayer.online) {
      fail("Legacy operator must exist and be offline before migration.");
    }

    removePlayerPresence(ctx, link.legacyIdentity);
    ctx.db.player.insert({
      ...legacyPlayer,
      identity: ctx.sender,
      online: false,
      lastSeenAt: ctx.timestamp,
    });
    ctx.db.player.identity.delete(link.legacyIdentity);

    const legacyProfile = ctx.db.operatorProfile.identity.find(
      link.legacyIdentity,
    );
    if (legacyProfile) {
      ctx.db.operatorProfile.insert({ ...legacyProfile, identity: ctx.sender });
      ctx.db.operatorProfile.identity.delete(link.legacyIdentity);
    }
    const legacyLocation = ctx.db.playerLocation.identity.find(
      link.legacyIdentity,
    );
    if (legacyLocation) {
      ctx.db.playerLocation.insert({ ...legacyLocation, identity: ctx.sender });
      ctx.db.playerLocation.identity.delete(link.legacyIdentity);
    }
    const legacyInventory = ctx.db.inventory.identity.find(link.legacyIdentity);
    if (legacyInventory) {
      ctx.db.inventory.insert({ ...legacyInventory, identity: ctx.sender });
      ctx.db.inventory.identity.delete(link.legacyIdentity);
    }
    const legacyEconomy = ctx.db.player_economy.identity.find(
      link.legacyIdentity,
    );
    if (legacyEconomy) {
      ctx.db.player_economy.insert({ ...legacyEconomy, identity: ctx.sender });
      ctx.db.player_economy.identity.delete(link.legacyIdentity);
    }
    const legacyCheckpoint = ctx.db.playerCheckpoint.playerIdentity.find(
      link.legacyIdentity,
    );
    if (legacyCheckpoint) {
      ctx.db.playerCheckpoint.insert({
        ...legacyCheckpoint,
        playerIdentity: ctx.sender,
      });
      ctx.db.playerCheckpoint.playerIdentity.delete(link.legacyIdentity);
    }
    const legacySummary = ctx.db.returnSummary.playerIdentity.find(
      link.legacyIdentity,
    );
    if (legacySummary) {
      ctx.db.returnSummary.insert({
        ...legacySummary,
        playerIdentity: ctx.sender,
      });
      ctx.db.returnSummary.playerIdentity.delete(link.legacyIdentity);
    }
    const legacyAccess = ctx.db.player_access_state.identity.find(
      link.legacyIdentity,
    );
    if (legacyAccess) {
      ctx.db.player_access_state.insert({
        ...legacyAccess,
        identity: ctx.sender,
      });
      ctx.db.player_access_state.identity.delete(link.legacyIdentity);
    }
    for (const schedule of [
      ...ctx.db.playerKickExpirySchedule.playerIdentity.filter(
        link.legacyIdentity,
      ),
    ]) {
      ctx.db.playerKickExpirySchedule.id.update({
        ...schedule,
        playerIdentity: ctx.sender,
      });
    }
    const legacyPreference = ctx.db.preferred_session.identity.find(
      link.legacyIdentity,
    );
    if (legacyPreference) {
      ctx.db.preferred_session.insert({
        ...legacyPreference,
        identity: ctx.sender,
      });
      ctx.db.preferred_session.identity.delete(link.legacyIdentity);
    }
    const legacyActive = ctx.db.active_character.identity.find(
      link.legacyIdentity,
    );
    if (legacyActive) {
      ctx.db.active_character.insert({ ...legacyActive, identity: ctx.sender });
      ctx.db.active_character.identity.delete(link.legacyIdentity);
    }
    const legacyHint = ctx.db.hint_state.identity.find(link.legacyIdentity);
    if (legacyHint) {
      ctx.db.hint_state.insert({ ...legacyHint, identity: ctx.sender });
      ctx.db.hint_state.identity.delete(link.legacyIdentity);
    }
    const legacyPreferences = ctx.db.account_preferences.identity.find(
      link.legacyIdentity,
    );
    if (legacyPreferences) {
      ctx.db.account_preferences.insert({
        ...legacyPreferences,
        identity: ctx.sender,
      });
      ctx.db.account_preferences.identity.delete(link.legacyIdentity);
    }
    const publicOwner = ctx.db.operator_public_profile_owner.identity.find(
      link.legacyIdentity,
    );
    if (publicOwner) {
      ctx.db.operator_public_profile_owner.insert({
        ...publicOwner,
        identity: ctx.sender,
      });
      ctx.db.operator_public_profile_owner.identity.delete(link.legacyIdentity);
    }

    for (const row of [
      ...ctx.db.owned_character.ownerIdentity.filter(link.legacyIdentity),
    ]) {
      const nextKey = ownedCharacterKey(ctx.sender, row.characterKey);
      if (!ctx.db.owned_character.ownershipKey.find(nextKey)) {
        ctx.db.owned_character.insert({
          ...row,
          ownershipKey: nextKey,
          ownerIdentity: ctx.sender,
        });
      }
      ctx.db.owned_character.ownershipKey.delete(row.ownershipKey);
    }
    for (const row of [
      ...ctx.db.building.ownerIdentity.filter(link.legacyIdentity),
    ]) {
      ctx.db.building.id.update({ ...row, ownerIdentity: ctx.sender });
    }
    for (const row of [...ctx.db.tradeOffer.iter()]) {
      const creator = row.creatorIdentity.isEqual(link.legacyIdentity);
      const accepted = row.acceptedBy?.isEqual(link.legacyIdentity) ?? false;
      if (creator || accepted) {
        ctx.db.tradeOffer.id.update({
          ...row,
          creatorIdentity: creator ? ctx.sender : row.creatorIdentity,
          acceptedBy: accepted ? ctx.sender : row.acceptedBy,
        });
      }
    }
    for (const row of [
      ...ctx.db.blackout_contribution.playerIdentity.filter(
        link.legacyIdentity,
      ),
    ]) {
      ctx.db.blackout_contribution.id.update({
        ...row,
        playerIdentity: ctx.sender,
      });
    }
    for (const blackout of [...ctx.db.regional_blackout.iter()]) {
      if (blackout.restoredBy?.isEqual(link.legacyIdentity)) {
        ctx.db.regional_blackout.id.update({
          ...blackout,
          restoredBy: ctx.sender,
        });
      }
    }
    for (const row of [...ctx.db.worldEvent.iter()]) {
      if (row.actorIdentity?.isEqual(link.legacyIdentity)) {
        ctx.db.worldEvent.id.update({ ...row, actorIdentity: ctx.sender });
      }
    }
    for (const row of [
      ...ctx.db.session_invite.createdBy.filter(link.legacyIdentity),
    ]) {
      ctx.db.session_invite.codeHash.update({ ...row, createdBy: ctx.sender });
    }
    for (const row of [...ctx.db.qr_claim.iter()]) {
      const issued = row.issuedBy.isEqual(link.legacyIdentity);
      const claimed = row.claimedBy?.isEqual(link.legacyIdentity) ?? false;
      if (issued || claimed) {
        ctx.db.qr_claim.tokenHash.update({
          ...row,
          issuedBy: issued ? ctx.sender : row.issuedBy,
          claimedBy: claimed ? ctx.sender : row.claimedBy,
        });
      }
    }
    for (const row of [
      ...ctx.db.hint_use.playerIdentity.filter(link.legacyIdentity),
    ]) {
      ctx.db.hint_use.id.update({ ...row, playerIdentity: ctx.sender });
    }
    for (const row of [
      ...ctx.db.hintRefillSchedule.playerIdentity.filter(link.legacyIdentity),
    ]) {
      ctx.db.hintRefillSchedule.id.update({
        ...row,
        playerIdentity: ctx.sender,
      });
    }
    for (const row of [
      ...ctx.db.chat_message_owner.ownerIdentity.filter(link.legacyIdentity),
    ]) {
      ctx.db.chat_message_owner.messageId.update({
        ...row,
        ownerIdentity: ctx.sender,
      });
    }
    for (const row of [...ctx.db.chat_moderation_queue.iter()]) {
      if (row.authorIdentity.isEqual(link.legacyIdentity)) {
        ctx.db.chat_moderation_queue.id.update({
          ...row,
          authorIdentity: ctx.sender,
        });
      }
    }
    for (const row of [...ctx.db.chat_report.iter()]) {
      if (row.reporterIdentity.isEqual(link.legacyIdentity)) {
        ctx.db.chat_report.id.update({ ...row, reporterIdentity: ctx.sender });
      }
    }
    for (const row of [
      ...ctx.db.chat_mute.ownerIdentity.filter(link.legacyIdentity),
    ]) {
      const nextKey = muteKey(ctx.sender, row.mutedSlug);
      if (!ctx.db.chat_mute.muteKey.find(nextKey)) {
        ctx.db.chat_mute.insert({
          ...row,
          muteKey: nextKey,
          ownerIdentity: ctx.sender,
        });
      }
      ctx.db.chat_mute.muteKey.delete(row.muteKey);
    }
    for (const row of [
      ...ctx.db.player_entitlement.ownerIdentity.filter(link.legacyIdentity),
    ]) {
      const nextKey = entitlementKey(ctx.sender, row.productKey);
      if (!ctx.db.player_entitlement.entitlementKey.find(nextKey)) {
        ctx.db.player_entitlement.insert({
          ...row,
          entitlementKey: nextKey,
          ownerIdentity: ctx.sender,
        });
      }
      ctx.db.player_entitlement.entitlementKey.delete(row.entitlementKey);
    }
    for (const row of [
      ...ctx.db.payment_attempt.ownerIdentity.filter(link.legacyIdentity),
    ]) {
      ctx.db.payment_attempt.checkoutId.update({
        ...row,
        ownerIdentity: ctx.sender,
      });
    }

    ctx.db.account_link.codeHash.update({
      ...link,
      claimedBy: ctx.sender,
      claimedAt: ctx.timestamp,
    });
    ensureCharacterState(ctx);
    syncPublicProfile(ctx);
    recordAnalytics(ctx, "account_linked", "auth", 1n, legacyPlayer.sessionId);
  },
);

export const requestAccountDeletion = spacetimedb.reducer(
  { confirmation: t.string() },
  (ctx, { confirmation }) => {
    requireVerifiedAccount(ctx);
    if (confirmation !== "DELETE") {
      fail("Account deletion confirmation must exactly equal DELETE.");
    }
    const actor = ctx.db.player.identity.find(ctx.sender);
    if (!actor) fail("Operator account not found.");
    const sessionId = actor.sessionId;
    const subjectHash = hashValue(
      `afterhours-deletion-v2|${identityKey(ctx.sender)}`,
    );
    recordAnalytics(
      ctx,
      "account_deletion_requested",
      "account",
      1n,
      sessionId,
    );
    ctx.db.account_deletion_audit.insert({
      id: 0n,
      subjectHash,
      sessionId,
      requestedAt: ctx.timestamp,
      disposition: "profile_removed_financial_records_restricted",
    });

    cancelActiveTradesForPlayer(ctx, ctx.sender);
    removePlayerPresence(ctx, ctx.sender);
    clearPlayerKickExpirySchedules(ctx, ctx.sender);
    clearAdminAccessExpirySchedules(ctx, ctx.sender);

    const publicOwner = ctx.db.operator_public_profile_owner.identity.find(
      ctx.sender,
    );
    if (publicOwner) {
      ctx.db.public_operator_profile.slug.delete(publicOwner.slug);
      ctx.db.operator_public_profile_owner.identity.delete(ctx.sender);
    }
    for (const ownership of [
      ...ctx.db.owned_character.ownerIdentity.filter(ctx.sender),
    ]) {
      ctx.db.owned_character.ownershipKey.delete(ownership.ownershipKey);
    }
    for (const entitlement of [
      ...ctx.db.player_entitlement.ownerIdentity.filter(ctx.sender),
    ]) {
      ctx.db.player_entitlement.entitlementKey.delete(
        entitlement.entitlementKey,
      );
    }
    for (const attempt of [
      ...ctx.db.payment_attempt.ownerIdentity.filter(ctx.sender),
    ]) {
      ctx.db.payment_attempt.checkoutId.update({
        ...attempt,
        status: "account_deleted",
        updatedAt: ctx.timestamp,
      });
    }
    for (const ownedMessage of [
      ...ctx.db.chat_message_owner.ownerIdentity.filter(ctx.sender),
    ]) {
      ctx.db.chat_message.id.delete(ownedMessage.messageId);
      ctx.db.chat_message_owner.messageId.delete(ownedMessage.messageId);
      for (const report of [
        ...ctx.db.chat_report.messageId.filter(ownedMessage.messageId),
      ]) {
        ctx.db.chat_report.id.delete(report.id);
      }
    }
    for (const queueItem of [
      ...ctx.db.chat_moderation_queue.authorIdentity.filter(ctx.sender),
    ]) {
      ctx.db.chat_moderation_queue.id.delete(queueItem.id);
    }
    for (const report of [
      ...ctx.db.chat_report.reporterIdentity.filter(ctx.sender),
    ]) {
      ctx.db.chat_report.id.delete(report.id);
    }
    for (const mute of [...ctx.db.chat_mute.ownerIdentity.filter(ctx.sender)]) {
      ctx.db.chat_mute.muteKey.delete(mute.muteKey);
    }
    for (const hintUse of [
      ...ctx.db.hint_use.playerIdentity.filter(ctx.sender),
    ]) {
      ctx.db.hint_use.id.delete(hintUse.id);
    }
    for (const refill of [
      ...ctx.db.hintRefillSchedule.playerIdentity.filter(ctx.sender),
    ]) {
      ctx.db.hintRefillSchedule.id.delete(refill.id);
    }
    for (const invite of [
      ...ctx.db.session_invite.createdBy.filter(ctx.sender),
    ]) {
      ctx.db.session_invite.codeHash.delete(invite.codeHash);
    }
    for (const claim of [...ctx.db.qr_claim.iter()]) {
      if (claim.issuedBy.isEqual(ctx.sender)) {
        ctx.db.qr_claim.tokenHash.delete(claim.tokenHash);
      } else if (claim.claimedBy?.isEqual(ctx.sender)) {
        ctx.db.qr_claim.tokenHash.update({
          ...claim,
          claimedBy: undefined,
          claimedAt: undefined,
          revoked: true,
        });
      }
    }
    for (const link of [...ctx.db.account_link.iter()]) {
      if (
        link.legacyIdentity.isEqual(ctx.sender) ||
        (link.claimedBy?.isEqual(ctx.sender) ?? false)
      ) {
        ctx.db.account_link.codeHash.delete(link.codeHash);
      }
    }
    for (const structure of [
      ...ctx.db.building.ownerIdentity.filter(ctx.sender),
    ]) {
      ctx.db.building.id.update({
        ...structure,
        ownerIdentity: Identity.zero(),
      });
    }
    for (const offer of [...ctx.db.tradeOffer.iter()]) {
      if (offer.creatorIdentity.isEqual(ctx.sender)) {
        ctx.db.tradeOffer.id.delete(offer.id);
      } else if (offer.acceptedBy?.isEqual(ctx.sender)) {
        ctx.db.tradeOffer.id.update({ ...offer, acceptedBy: undefined });
      }
    }
    for (const contribution of [
      ...ctx.db.blackout_contribution.playerIdentity.filter(ctx.sender),
    ]) {
      ctx.db.blackout_contribution.id.update({
        ...contribution,
        playerIdentity: Identity.zero(),
      });
    }
    for (const blackout of [...ctx.db.regional_blackout.iter()]) {
      if (blackout.restoredBy?.isEqual(ctx.sender)) {
        ctx.db.regional_blackout.id.update({
          ...blackout,
          restoredBy: undefined,
        });
      }
    }
    for (const event of [...ctx.db.worldEvent.iter()]) {
      if (event.actorIdentity?.isEqual(ctx.sender)) {
        ctx.db.worldEvent.id.update({ ...event, actorIdentity: undefined });
      }
    }

    ctx.db.operatorProfile.identity.delete(ctx.sender);
    ctx.db.playerLocation.identity.delete(ctx.sender);
    ctx.db.inventory.identity.delete(ctx.sender);
    ctx.db.player_economy.identity.delete(ctx.sender);
    ctx.db.playerCheckpoint.playerIdentity.delete(ctx.sender);
    ctx.db.returnSummary.playerIdentity.delete(ctx.sender);
    ctx.db.preferred_session.identity.delete(ctx.sender);
    ctx.db.active_character.identity.delete(ctx.sender);
    ctx.db.hint_state.identity.delete(ctx.sender);
    ctx.db.chat_rate_state.identity.delete(ctx.sender);
    ctx.db.qr_issue_rate.identity.delete(ctx.sender);
    ctx.db.player_access_state.identity.delete(ctx.sender);
    ctx.db.admin_access.identity.delete(ctx.sender);
    ctx.db.verified_account.identity.delete(ctx.sender);
    ctx.db.account_preferences.identity.delete(ctx.sender);
    ctx.db.player.identity.delete(ctx.sender);
  },
);

export const configureIntegrationSecret = spacetimedb.reducer(
  { key: t.string(), secretHash: t.string() },
  (ctx, { key, secretHash }) => {
    requireDatabaseOwner(ctx);
    const cleanKey = key.trim().toLowerCase();
    if (!/^[a-z0-9_-]{3,48}$/.test(cleanKey)) {
      fail("Integration secret key is invalid.");
    }
    const digest = validateSha256(secretHash, "Integration secret hash");
    const existing = ctx.db.integration_secret.key.find(cleanKey);
    const next = {
      key: cleanKey,
      secretHash: digest,
      updatedAt: ctx.timestamp,
      updatedBy: ctx.sender,
    };
    if (existing) ctx.db.integration_secret.key.update(next);
    else ctx.db.integration_secret.insert(next);
  },
);

export const configureCommerceProduct = spacetimedb.reducer(
  { productKey: t.string(), providerProductId: t.string(), enabled: t.bool() },
  (ctx, { productKey, providerProductId, enabled }) => {
    requireDatabaseOwner(ctx);
    ensureV2State(ctx);
    const product = ctx.db.commerce_product.key.find(productKey.trim());
    if (!product) fail("Commerce product not found.");
    const providerId = providerProductId.trim();
    if (providerId.length < 3 || providerId.length > 160) {
      fail("Dodo product identifier is invalid.");
    }
    ctx.db.commerce_product.key.update({
      ...product,
      providerProductId: providerId,
      enabled,
    });
  },
);

export const createPaymentAttempt = spacetimedb.reducer(
  { checkoutId: t.string(), productKey: t.string() },
  (ctx, { checkoutId, productKey }) => {
    requireVerifiedAccount(ctx);
    requirePlayer(ctx);
    ensureV2State(ctx);
    const cleanCheckoutId = checkoutId.trim();
    if (cleanCheckoutId.length < 6 || cleanCheckoutId.length > 160) {
      fail("Checkout identifier is invalid.");
    }
    if (ctx.db.payment_attempt.checkoutId.find(cleanCheckoutId)) {
      fail("Checkout identifier is already registered.");
    }
    const product = ctx.db.commerce_product.key.find(productKey.trim());
    if (!product?.enabled || !product.providerProductId) {
      fail("Product checkout is not configured.");
    }
    ctx.db.payment_attempt.insert({
      checkoutId: cleanCheckoutId,
      ownerIdentity: ctx.sender,
      productKey: product.key,
      amountCents: product.priceCents,
      currency: product.currency,
      providerProductId: product.providerProductId,
      status: "pending",
      createdAt: ctx.timestamp,
      updatedAt: ctx.timestamp,
    });
  },
);

function productCharacterKeys(
  product: NonNullable<
    ReturnType<GameCtx["db"]["commerce_product"]["key"]["find"]>
  >,
): string[] {
  if (product.characterKey) return [product.characterKey];
  return product.bundleKeys
    .split(",")
    .map((key) => key.trim())
    .filter((key) => key.length > 0);
}

function ownerHasActiveCharacterEntitlement(
  ctx: GameCtx,
  identity: GameCtx["sender"],
  characterKey: string,
): boolean {
  for (const entitlement of ctx.db.player_entitlement.ownerIdentity.filter(
    identity,
  )) {
    if (entitlement.revokedAt) continue;
    const product = ctx.db.commerce_product.key.find(entitlement.productKey);
    if (product && productCharacterKeys(product).includes(characterKey))
      return true;
  }
  return false;
}

export const applyPaymentReceipt = spacetimedb.reducer(
  {
    integrationProof: t.string(),
    receiptId: t.string(),
    checkoutId: t.string(),
    eventType: t.string(),
    payloadDigest: t.string(),
    paidProductId: t.string(),
    paidAmountMinor: t.u32(),
    paidCurrency: t.string(),
  },
  (
    ctx,
    {
      integrationProof,
      receiptId,
      checkoutId,
      eventType,
      payloadDigest,
      paidProductId,
      paidAmountMinor,
      paidCurrency,
    },
  ) => {
    const integration = ctx.db.integration_secret.key.find("dodo-webhook");
    if (
      !integration ||
      hashValue(cleanOpaqueToken(integrationProof, "Integration proof")) !==
        integration.secretHash
    ) {
      fail("Payment integration authentication failed.");
    }
    const cleanReceiptId = receiptId.trim();
    const digest = validateSha256(payloadDigest, "Payment payload digest");
    const previous = ctx.db.payment_receipt.receiptId.find(cleanReceiptId);
    if (previous) {
      if (
        previous.checkoutId === checkoutId.trim() &&
        previous.eventType === eventType.trim() &&
        previous.payloadDigest === digest
      )
        return;
      fail("Payment receipt identifier was replayed with different data.");
    }
    const attempt = ctx.db.payment_attempt.checkoutId.find(checkoutId.trim());
    if (!attempt) fail("Payment attempt not found.");
    if (
      paidProductId.trim() !== attempt.providerProductId ||
      paidAmountMinor !== attempt.amountCents ||
      paidCurrency.trim().toUpperCase() !== attempt.currency.toUpperCase()
    ) {
      fail(
        "Signed payment values do not match the immutable checkout attempt.",
      );
    }
    const event = eventType.trim().toLowerCase();
    const successful = event === "payment.succeeded";
    const revoking = [
      "payment.refunded",
      "refund.succeeded",
      "payment.disputed",
      "dispute.opened",
      "dispute.lost",
    ].includes(event);
    if (!successful && !revoking) fail("Unsupported payment event type.");

    ctx.db.payment_receipt.insert({
      receiptId: cleanReceiptId,
      checkoutId: attempt.checkoutId,
      eventType: event,
      payloadDigest: digest,
      processedAt: ctx.timestamp,
      processedBy: ctx.sender,
    });
    const ownerAccountExists =
      ctx.db.player.identity.find(attempt.ownerIdentity) !== null &&
      attempt.status !== "account_deleted";
    ctx.db.payment_attempt.checkoutId.update({
      ...attempt,
      status:
        successful && !ownerAccountExists
          ? "succeeded_after_account_deletion"
          : successful
            ? "succeeded"
            : "revoked",
      updatedAt: ctx.timestamp,
    });
    const product = ctx.db.commerce_product.key.find(attempt.productKey);
    if (!product) fail("Payment product catalog entry is missing.");
    const key = entitlementKey(attempt.ownerIdentity, product.key);
    const existingEntitlement =
      ctx.db.player_entitlement.entitlementKey.find(key);
    if (successful && ownerAccountExists) {
      const nextEntitlement = {
        entitlementKey: key,
        ownerIdentity: attempt.ownerIdentity,
        productKey: product.key,
        sourceReceiptId: cleanReceiptId,
        grantedAt: ctx.timestamp,
        revokedAt: undefined,
      };
      if (existingEntitlement) {
        ctx.db.player_entitlement.entitlementKey.update(nextEntitlement);
      } else {
        ctx.db.player_entitlement.insert(nextEntitlement);
      }
      for (const characterKey of productCharacterKeys(product)) {
        grantCharacter(
          ctx,
          attempt.ownerIdentity,
          characterKey,
          `payment:${cleanReceiptId}`,
        );
      }
    } else if (
      revoking &&
      existingEntitlement &&
      !existingEntitlement.revokedAt
    ) {
      ctx.db.player_entitlement.entitlementKey.update({
        ...existingEntitlement,
        revokedAt: ctx.timestamp,
      });
      for (const characterKey of productCharacterKeys(product)) {
        if (
          !freeCharacterKeys.includes(
            characterKey as (typeof freeCharacterKeys)[number],
          ) &&
          !ownerHasActiveCharacterEntitlement(
            ctx,
            attempt.ownerIdentity,
            characterKey,
          )
        ) {
          const ownership = ctx.db.owned_character.ownershipKey.find(
            ownedCharacterKey(attempt.ownerIdentity, characterKey),
          );
          if (ownership && !ownership.revokedAt) {
            ctx.db.owned_character.ownershipKey.update({
              ...ownership,
              revokedAt: ctx.timestamp,
            });
          }
        }
      }
    }
    recordAnalytics(
      ctx,
      successful ? "payment_succeeded" : "payment_revoked",
      "commerce",
      BigInt(attempt.amountCents),
      sessionIdForIdentity(ctx, attempt.ownerIdentity),
      attempt.ownerIdentity,
    );
  },
);

export const updatePlayerLocation = spacetimedb.reducer(
  { tileId: t.u32(), inTaxi: t.bool() },
  (ctx, { tileId, inTaxi }) => {
    const actor = requirePlayer(ctx);
    const destination = ctx.db.tile.id.find(tileId);
    if (!destination) fail("Taxi destination not found.");
    if (sessionIdForTile(tileId) !== actor.sessionId) {
      fail("Taxi destination belongs to another Night Shift.");
    }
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
      } else if (
        !existingLocation.inTaxi &&
        existingLocation.tileId !== tileId
      ) {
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
    const actor = requirePlayer(ctx);
    const kind = asBuildingKind(buildingKind);
    const targetTile = ctx.db.tile.id.find(tileId);
    if (!targetTile) fail("Tile not found.");
    if (sessionIdForTile(tileId) !== actor.sessionId) {
      fail("That tile belongs to another Night Shift.");
    }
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
      health: characterAdjustedAmount(ctx, "structure", 100),
      maxHealth: characterAdjustedAmount(ctx, "structure", 100),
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
    if (kind === "shelter") {
      populationCap += characterAdjustedAmount(ctx, "shelter", 25);
    }
    if (kind === "farm") food = clamp(food + 5, 0, 1000);
    if (kind === "reactor") {
      powerValue = clamp(
        powerValue + characterAdjustedAmount(ctx, "reactor", 10),
        0,
        1000,
      );
    }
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
    const actor = requirePlayer(ctx);
    const target = ctx.db.building.id.find(buildingId);
    if (!target) fail("Building not found.");
    if (sessionIdForTile(target.tileId) !== actor.sessionId) {
      fail("That building belongs to another Night Shift.");
    }
    const targetTile = ctx.db.tile.id.find(target.tileId);
    if (!targetTile?.online) fail("That building is in an offline district.");
    if (target.health >= target.maxHealth)
      fail("That building is already healthy.");
    spendResources(ctx, { tech: 1 });
    ctx.db.building.id.update({
      ...target,
      health: Math.min(
        target.maxHealth,
        target.health + characterAdjustedAmount(ctx, "repair", 35),
      ),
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
      food: clamp(
        currentWorld.food + characterAdjustedAmount(ctx, "food", amount * 8),
        0,
        1000,
      ),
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
      power: clamp(
        currentWorld.power + characterAdjustedAmount(ctx, "power", amount * 10),
        0,
        1000,
      ),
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
    const actor = requirePlayer(ctx);
    const targetTile = ctx.db.tile.id.find(tileId);
    if (!targetTile) fail("Tile not found.");
    if (sessionIdForTile(tileId) !== actor.sessionId) {
      fail("That tile belongs to another Night Shift.");
    }
    if (!targetTile.online) fail("That district is offline.");
    const structures = [...ctx.db.building.tileId.filter(tileId)];
    if (structures.length === 0)
      fail("There is nothing to defend on that tile.");
    spendResources(ctx, { materials: 1 });
    for (const structure of structures) {
      ctx.db.building.id.update({
        ...structure,
        health: Math.min(
          structure.maxHealth,
          structure.health + characterAdjustedAmount(ctx, "defense", 10),
        ),
        updatedAt: ctx.timestamp,
      });
    }
    const currentWorld = requireWorld(ctx);
    ctx.db.world.id.update({
      ...currentWorld,
      stability: clamp(
        currentWorld.stability + characterAdjustedAmount(ctx, "stability", 4),
        0,
        100,
      ),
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
    if (sessionIdForTile(tileId) !== actor.sessionId) {
      fail("That tile belongs to another Night Shift.");
    }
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
      fail(`Not enough City Credits: need ${total}, have ${economy.credits}.`);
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
      `${actor.displayName} bought ${amount} ${selectedResource} from the City Market for ${total} City Credits.`,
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
      fail("City Credits balance would exceed the allowed range.");
    }
    ctx.db.inventory.identity.update(
      withResource(currentInventory, selectedResource, -amount),
    );
    updatePlayerEconomy(ctx, ctx.sender, { creditsDelta: total });
    recordEvent(
      ctx,
      "market_sell",
      `${actor.displayName} sold ${amount} ${selectedResource} to the City Market for ${total} City Credits.`,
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
    const effectiveTradeCooldown = characterAdjustedDuration(
      ctx,
      "cooldown",
      TRADE_COOLDOWN_MICROS,
      false,
    );
    if (
      actor.lastTradeAtMicros > 0n &&
      now - actor.lastTradeAtMicros < effectiveTradeCooldown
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
      expiresAtMicros:
        now +
        characterAdjustedDuration(ctx, "trade", TRADE_EXPIRY_MICROS, true),
      acceptedBy: undefined,
      acceptedAt: undefined,
      sessionId: actor.sessionId,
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
    if (offer.sessionId !== actor.sessionId) {
      fail("Trades cannot cross Night Shift sessions.");
    }
    const give = asResource(offer.giveResource);
    const want = asResource(offer.wantResource);
    if (!canReceiveResource(ctx, ctx.sender, give, offer.giveAmount)) {
      fail("Your inventory cannot receive the offered resources.");
    }
    if (
      !canReceiveResource(ctx, offer.creatorIdentity, want, offer.wantAmount)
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
    if (offer.sessionId !== sessionIdForIdentity(ctx)) {
      fail("Trade belongs to another Night Shift.");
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
        scheduledAt: ScheduleAt.time(access.kickedUntil.microsSinceUnixEpoch),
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
      ctx.timestamp.microsSinceUnixEpoch < access.expiresAt.microsSinceUnixEpoch
    ) {
      ctx.db.adminAccessExpirySchedule.insert({
        id: 0n,
        scheduledAt: ScheduleAt.time(access.expiresAt.microsSinceUnixEpoch),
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
    const blackout = ensureRegionalBlackout(ctx, scheduledExpiry.sessionId);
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
        scheduledAt: ScheduleAt.time(blackout.expiresAt.microsSinceUnixEpoch),
        blackoutSequence: blackout.sequence,
        sessionId: scheduledExpiry.sessionId,
      });
      return;
    }
    restoreRegionalBlackout(
      ctx,
      "expired",
      undefined,
      scheduledExpiry.sessionId,
    );
  },
);

function tickWorldSession(ctx: GameCtx, sessionId: number): void {
  ensureP0State(ctx, sessionId);
  expireRegionalBlackout(ctx, sessionId);
  const currentWorld = requireWorld(ctx, sessionId);
  const nextTick = currentWorld.tickCount + 1n;
  for (const currentPlayer of [...ctx.db.player.iter()]) {
    if (currentPlayer.sessionId !== sessionId) continue;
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
    if (sessionIdForTile(structure.tileId) !== sessionId) continue;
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
    if (structure.kind === "farm") farmProduction += Math.floor(8 * efficiency);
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
    Math.ceil(currentWorld.population / 20) + currentWorld.activeBuildings * 2,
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
  const nextStability = clamp(currentWorld.stability + stabilityDelta, 0, 100);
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
    undefined,
    sessionId,
  );
}

function pulseWorldSession(ctx: GameCtx, sessionId: number): void {
  ensureP0State(ctx, sessionId);
  expireRegionalBlackout(ctx, sessionId);
  const currentWorld = requireWorld(ctx, sessionId);
  const nextPulse = currentWorld.pulseCount + 1n;
  const forceDemoBlackout =
    !currentWorld.blackoutActive &&
    nextPulse % GAME_CONFIG.demoBlackoutEveryPulses === 0n;
  let dieOne = forceDemoBlackout ? 3 : ctx.random.integerInRange(1, 6);
  let dieTwo = forceDemoBlackout ? 4 : ctx.random.integerInRange(1, 6);
  if (
    currentWorld.blackoutCount === 0n &&
    nextPulse < GAME_CONFIG.demoBlackoutEveryPulses &&
    dieOne + dieTwo === 7
  ) {
    dieTwo += dieTwo < 6 ? 1 : -1;
  }
  const total = dieOne + dieTwo;
  const nextWorld = {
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
        startRegionalBlackout(ctx, sessionId, "east", "tech");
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
          sessionId,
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
      undefined,
      sessionId,
    );
    return;
  }
  let payouts = 0;
  for (const currentPlayer of ctx.db.player.iter()) {
    if (currentPlayer.sessionId !== sessionId) continue;
    const homeTile = ctx.db.tile.id.find(currentPlayer.homeTileId);
    if (
      !homeTile ||
      !homeTile.online ||
      homeTile.pulseNumber !== total ||
      homeTile.resource === "civic"
    )
      continue;
    const producedResource = asResource(homeTile.resource);
    const productionModifier = characterModifierPercent(
      ctx,
      "production",
      currentPlayer.identity,
    );
    if (
      productionModifier < 0 &&
      nextPulse % BigInt(Math.max(1, Math.floor(100 / -productionModifier))) ===
        0n
    ) {
      continue;
    }
    const currentInventory = ctx.db.inventory.identity.find(
      currentPlayer.identity,
    );
    if (!currentInventory) continue;
    if (!canReceiveResource(ctx, currentPlayer.identity, producedResource, 1))
      continue;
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
    undefined,
    sessionId,
  );
}

export const worldTick = spacetimedb.reducer(
  { onSchedule: worldTickSchedule },
  { scheduledTick: worldTickSchedule.rowType },
  (ctx, _payload) => {
    ensureV2State(ctx);
    expireTrades(ctx);
    for (let sessionId = 1; sessionId <= SESSION_COUNT; sessionId += 1) {
      tickWorldSession(ctx, sessionId);
    }
  },
);

export const worldPulse = spacetimedb.reducer(
  { onSchedule: worldPulseSchedule },
  { scheduledPulse: worldPulseSchedule.rowType },
  (ctx, _payload) => {
    ensureV2State(ctx);
    expireTrades(ctx);
    for (let sessionId = 1; sessionId <= SESSION_COUNT; sessionId += 1) {
      pulseWorldSession(ctx, sessionId);
    }
  },
);
