#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const server = readFileSync(resolve(root, 'spacetimedb/src/index.ts'), 'utf8');
const bindings = readFileSync(resolve(root, 'src/module_bindings/index.ts'), 'utf8');
const failures = [];
const passes = [];

function functionBlock(anchor) {
  const start = server.indexOf(anchor);
  if (start < 0) return '';
  const end = server.indexOf('\nexport const ', start + anchor.length);
  return server.slice(start, end < 0 ? undefined : end);
}

function check(id, condition, message) {
  (condition ? passes : failures).push({ id, message });
}

const join = functionBlock('export const joinWorld');
const worldTick = functionBlock('export const worldTick');
const worldPulse = functionBlock('export const worldPulse');
const blackoutExpiry = functionBlock('export const expireRegionalBlackoutOnSchedule');
const paymentReceipt = functionBlock('export const applyPaymentReceipt');
const accountDeletion = functionBlock('export const requestAccountDeletion');
const kickPlayer = functionBlock('export const kickPlayer');
const updatePreferences = functionBlock('export const updateAccountPreferences');
const characterSeedsStart = server.indexOf('const characterSeeds');
const characterSeedsEnd = server.indexOf('const freeCharacterKeys', characterSeedsStart);
const characterSeedBlock = characterSeedsStart < 0
  ? ''
  : server.slice(characterSeedsStart, characterSeedsEnd < 0 ? undefined : characterSeedsEnd);
check('ROOM-JOIN', /ensureSessionAssignment/.test(join) && /sessionId/.test(join), 'joinWorld derives and stores the authoritative session assignment.');
check('ROOM-CAPACITY', !/connectedPlayerCount\(ctx\)\s*>=\s*GAME_CONFIG\.maxPlayers/.test(join), 'joinWorld does not use the legacy global ten-player capacity gate.');
check('ROOM-WORLD', /function requireWorld\([^)]*(?:sessionId|identity)/.test(server), 'World lookup is session-derived rather than hardcoded to room one.');
check('ROOM-BLACKOUT', /const regional_blackout[\s\S]*?sessionId:\s*t\.u8/.test(server), 'Blackout rows carry an explicit session key.');
check('ROOM-TICK', /SESSION_COUNT|game_session/.test(worldTick) && /sessionId/.test(worldTick), 'Scheduled world ticks explicitly simulate all five sessions.');
check('ROOM-PULSE', /SESSION_COUNT|game_session/.test(worldPulse) && /sessionId/.test(worldPulse), 'Scheduled resource pulses explicitly simulate all five sessions.');
check('ROOM-BLACKOUT-EXPIRY', /sessionId/.test(blackoutExpiry), 'Blackout expiry identifies the scheduled session instead of defaulting to room one.');
check(
  'ROOM-TILE-IDENTIFIERS',
  /sessionId\s*===\s*1\s*\?\s*baseId\s*:\s*\(sessionId\s*-\s*1\)\s*\*\s*100\s*\+\s*baseId/.test(server),
  'Room one retains tile ids 1-19 while rooms two-five use the required 100-offset ranges.',
);
check(
  'ROOM-PREFERENCE',
  /roomPreference/.test(server) &&
    /accountPreference\.roomPreference/.test(server) &&
    /roomPreference:\s*__t\.u8/.test(readFileSync(resolve(root, 'src/module_bindings/update_account_preferences_reducer.ts'), 'utf8')),
  'Account-backed room preference participates in authoritative future-session assignment.',
);
check(
  'MODERATION-DURATIONS',
  /PLAYER_KICK_DURATION_MICROS\s*=\s*900_000_000n/.test(server) &&
    /PLAYER_EXTENDED_LOCK_MICROS\s*=\s*259_200_000_000n/.test(server) &&
    /temporary/.test(kickPlayer) && /extended/.test(kickPlayer) && /durationMicros/.test(kickPlayer),
  'Admin moderation supports server-allowlisted 15-minute and three-day re-entry locks.',
);

for (const [id, expression, message] of [
  ['INVITE-OPS', /export const \w*(?:create|redeem|revoke)\w*Invite\w*\s*=\s*spacetimedb\.reducer/i, 'Session invites have a reducer interface.'],
  ['CHARACTER-OPS', /export const \w*(?:equip|select)\w*Character\w*\s*=\s*spacetimedb\.reducer/i, 'Character equipment is server-authoritative.'],
  ['CHARACTER-EFFECTS', /function\s+\w*character\w*(?:modifier|effect|impact)|active_character[\s\S]{0,240}(?:boonPercent|tradeoffPercent)/i, 'Selected character boon and trade-off affect authoritative gameplay calculations.'],
  ['QR-OPS', /export const \w*(?:create|issue)\w*Qr\w*\s*=\s*spacetimedb\.(?:reducer|procedure)/i.test(server) && /export const \w*(?:claim|redeem)\w*Qr\w*\s*=\s*spacetimedb\.reducer/i.test(server), 'QR issue and redemption operations both exist.'],
  ['QR-RETENTION', /export const \w*(?:expire|cleanup|maintain)\w*Qr\w*\s*=\s*spacetimedb\.reducer|qr.*(?:rate|limit).*table/i, 'Expired QR claims are bounded by cleanup or issuance rate limiting.'],
  ['HINT-OPS', /export const \w*(?:use|request)\w*Hint\w*\s*=\s*spacetimedb\.reducer/i, 'Hint use is enforced by a reducer.'],
  ['CHAT-OPS', /export const \w*(?:send|post)\w*(?:Chat|Message)\w*\s*=\s*spacetimedb\.reducer/i.test(server) && /export const \w*report\w*(?:Chat|Message)\w*\s*=\s*spacetimedb\.reducer/i.test(server), 'Chat send and report operations exist.'],
  ['CHAT-RETENTION', /export const \w*(?:cleanup|maintain|expire)\w*Chat\w*\s*=\s*spacetimedb\.reducer/i, 'Seven-day chat retention is enforced by a scheduled reducer.'],
  ['ANALYTICS-VIEW', /export const \w*(?:analytics|metric)\w*\s*=\s*spacetimedb\.(?:view|anonymousView)/i, 'Analytics are exposed through an authorized view.'],
  ['COMMERCE-OPS', /export const \w*(?:checkout|payment|receipt|entitlement)\w*\s*=\s*spacetimedb\.(?:reducer|procedure|httpHandler)/i, 'Commerce has a server operation rather than schema-only placeholders.'],
  ['ACCOUNT-LINK', /export const \w*(?:accountLink|linkAccount)\w*\s*=\s*spacetimedb\.reducer/i, 'V1 account linking has a one-time reducer interface.'],
]) {
  check(id, expression instanceof RegExp ? expression.test(server) : expression, message);
}

check(
  'CHARACTER-ROSTER',
  [
    /['"]architect['"]\s*,\s*['"]Architect['"]\s*,\s*['"]architect['"]\s*,\s*false/,
    /['"]cultivator['"]\s*,\s*['"]Cultivator['"]\s*,\s*['"]cultivator['"]\s*,\s*false/,
    /['"]systems-engineer['"]\s*,\s*['"]Systems Engineer['"]\s*,\s*['"]engineer['"]\s*,\s*false/,
    /['"]grid-operator['"]\s*,\s*['"]Grid Operator['"]\s*,\s*['"]operator['"]\s*,\s*false/,
    /['"]civic-medic['"]\s*,\s*['"]Civic Medic['"]\s*,\s*['"]medic['"]\s*,\s*false/,
  ].every(pattern => pattern.test(server)) &&
    (characterSeedBlock.match(/,\s*true\s*,/g)?.length ?? 0) >= 5,
  'The five campaign roles map to five free characters and at least five premium alternatives.',
);

check(
  'PAYMENT-AUTH',
  /integration_secret/.test(paymentReceipt) && /hashValue\(/.test(paymentReceipt) && /authentication failed/i.test(paymentReceipt),
  'Payment receipt mutation requires a server-held integration proof.',
);
check(
  'PAYMENT-IDEMPOTENCY',
  /payment_receipt\.receiptId\.find/.test(paymentReceipt) &&
    /payloadDigest/.test(paymentReceipt) &&
    /return;/.test(paymentReceipt) &&
    /replayed with different data/i.test(paymentReceipt),
  'Payment receipts are idempotent only for an identical signed event and reject conflicting replay.',
);
check(
  'PAYMENT-AMOUNT-BINDING',
  /paidProductId/.test(paymentReceipt) &&
    /paidAmountMinor/.test(paymentReceipt) &&
    /paidCurrency/.test(paymentReceipt) &&
    /immutable checkout attempt/i.test(paymentReceipt),
  'Signed product, amount, and currency are matched against the immutable checkout attempt.',
);
check(
  'PAYMENT-REVOCATION',
  /refund|dispute/.test(paymentReceipt) &&
    /revokedAt:\s*ctx\.timestamp/.test(paymentReceipt) &&
    /owned_character/.test(paymentReceipt),
  'Refund and dispute events revoke both entitlement and paid character ownership.',
);
check(
  'PAYMENT-DELETION-RACE',
  /payment_attempt\.ownerIdentity\.filter/.test(accountDeletion) &&
    /status:\s*['"]account_deleted['"]/.test(accountDeletion) &&
    /ownerAccountExists/.test(paymentReceipt) &&
    /succeeded_after_account_deletion/.test(paymentReceipt) &&
    /successful\s*&&\s*ownerAccountExists/.test(paymentReceipt),
  'A late payment success after account deletion is receipted without recreating entitlement or character data.',
);

const requiredBindingMarkers = [
  'mySessionStatus',
  'myCharacters',
  'myHintStatus',
  'publicOperatorProfile',
];
check(
  'BINDINGS',
  requiredBindingMarkers.every(marker => bindings.includes(marker)),
  'Generated client bindings expose the new V2 views.',
);

for (const result of passes) console.log(`PASS ${result.id}: ${result.message}`);
for (const result of failures) console.error(`FAIL ${result.id}: ${result.message}`);
if (failures.length > 0) {
  console.error(`\nBackend V2 gate failed with ${failures.length} finding(s).`);
  process.exitCode = 1;
}
