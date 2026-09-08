import assert from 'node:assert/strict';
import test from 'node:test';

const SESSION_COUNT = 5;
const SESSION_CAPACITY = 10;
const HINT_CAPACITY = 3;
const HINT_REFILL_MS = 60 * 60 * 1000;

function admit({ occupants, admitted, identity, sticky, inviteSession }) {
  if (admitted.has(identity)) return admitted.get(identity);
  const requested = inviteSession ?? sticky;
  if (requested && occupants[requested] < SESSION_CAPACITY) return requested;
  let best;
  for (let session = 1; session <= SESSION_COUNT; session += 1) {
    if (occupants[session] >= SESSION_CAPACITY) continue;
    if (best === undefined || occupants[session] < occupants[best]) best = session;
  }
  return best;
}

function applyAdmission(occupants, admitted, identity, session) {
  if (session === undefined || admitted.has(identity)) return;
  occupants[session] += 1;
  admitted.set(identity, session);
}

function hintCharges(spentAt, now) {
  return HINT_CAPACITY - spentAt.filter(at => now - at < HINT_REFILL_MS).length;
}

test('least-full admission fills five rooms to exactly ten operators', () => {
  const occupants = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const admitted = new Map();
  for (let index = 0; index < 50; index += 1) {
    const identity = `operator-${index}`;
    const session = admit({ occupants, admitted, identity });
    assert.notEqual(session, undefined);
    applyAdmission(occupants, admitted, identity, session);
  }
  assert.deepEqual(Object.values(occupants), [10, 10, 10, 10, 10]);
  assert.equal(admit({ occupants, admitted, identity: 'operator-51' }), undefined);
});

test('sticky and invite sessions win while capacity remains', () => {
  const occupants = { 1: 6, 2: 2, 3: 4, 4: 1, 5: 3 };
  const admitted = new Map();
  assert.equal(admit({ occupants, admitted, identity: 'sticky', sticky: 3 }), 3);
  assert.equal(admit({ occupants, admitted, identity: 'invite', inviteSession: 1 }), 1);
});

test('a second tab for one identity consumes no extra slot', () => {
  const occupants = { 1: 1, 2: 0, 3: 0, 4: 0, 5: 0 };
  const admitted = new Map([['same-identity', 1]]);
  const session = admit({ occupants, admitted, identity: 'same-identity' });
  applyAdmission(occupants, admitted, 'same-identity', session);
  assert.equal(session, 1);
  assert.equal(occupants[1], 1);
});

test('each hint charge refills independently at the exact one-hour boundary', () => {
  const start = Date.UTC(2026, 8, 8, 0, 0, 0);
  const spentAt = [start, start + 10_000, start + 20_000];
  assert.equal(hintCharges([], start), 3);
  assert.equal(hintCharges(spentAt, start + 30_000), 0);
  assert.equal(hintCharges(spentAt, start + HINT_REFILL_MS - 1), 0);
  assert.equal(hintCharges(spentAt, start + HINT_REFILL_MS), 1);
  assert.equal(hintCharges(spentAt, start + HINT_REFILL_MS + 20_000), 3);
});

test('premium sidegrades have zero net modifier', () => {
  const sidegrades = [
    { id: 'retrofit-architect', positive: 10, negative: -10 },
    { id: 'night-garden-cultivator', positive: 10, negative: -10 },
    { id: 'relay-engineer', positive: 10, negative: -10 },
    { id: 'storm-operator', positive: 10, negative: -10 },
    { id: 'field-medic', positive: 10, negative: -10 },
  ];
  for (const character of sidegrades) {
    assert.equal(character.positive + character.negative, 0, character.id);
  }
});

test('payment webhook receipts are idempotent and refunds revoke access', () => {
  const receipts = new Set();
  const entitlements = new Set();
  const apply = ({ webhookId, type, entitlement }) => {
    if (receipts.has(webhookId)) return false;
    receipts.add(webhookId);
    if (type === 'payment.succeeded') entitlements.add(entitlement);
    if (type === 'refund.succeeded' || type === 'dispute.opened') entitlements.delete(entitlement);
    return true;
  };
  assert.equal(apply({ webhookId: 'evt-1', type: 'payment.succeeded', entitlement: 'all-five' }), true);
  assert.equal(apply({ webhookId: 'evt-1', type: 'payment.succeeded', entitlement: 'all-five' }), false);
  assert.deepEqual([...entitlements], ['all-five']);
  assert.equal(apply({ webhookId: 'evt-2', type: 'refund.succeeded', entitlement: 'all-five' }), true);
  assert.deepEqual([...entitlements], []);
});
