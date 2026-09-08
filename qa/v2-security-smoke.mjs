#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const codeExtensions = new Set(['.ts', '.tsx', '.js', '.jsx']);
const roots = ['src', 'spacetimedb/src', 'marketing/src', 'marketing/api'];

function filesBelow(path) {
  if (!existsSync(path)) return [];
  try {
    return readdirSync(path).flatMap(name => filesBelow(join(path, name)));
  } catch {
    return [path];
  }
}

const files = roots
  .flatMap(path => filesBelow(join(root, path)))
  .filter(path => codeExtensions.has(extname(path)));
const entries = files.map(path => ({
  path: relative(root, path),
  text: readFileSync(path, 'utf8'),
}));
const server = entries
  .filter(entry => entry.path.startsWith('spacetimedb/src/'))
  .map(entry => entry.text)
  .join('\n');
const client = entries
  .filter(entry => entry.path.startsWith('src/'))
  .map(entry => entry.text)
  .join('\n');
const qaScripts = filesBelow(join(root, 'qa'))
  .filter(path => ['.ts', '.js', '.mjs'].includes(extname(path)))
  .map(path => ({ path: relative(root, path), text: readFileSync(path, 'utf8') }));

const failures = [];
const warnings = [];
const passes = [];

function fail(id, message) {
  failures.push({ id, message });
}

function pass(id, message) {
  passes.push({ id, message });
}

if (/const\s+ADMIN_PASSWORD\s*=\s*['"]/i.test(server)) {
  fail('ADMIN-SECRET', 'Admin authorization contains a plaintext source credential.');
} else {
  pass('ADMIN-SECRET', 'No plaintext ADMIN_PASSWORD constant was found.');
}

for (const entry of qaScripts) {
  const deprecatedSecret = ['00', '07'].join('');
  if (entry.text.includes(deprecatedSecret)) {
    fail('QA-ADMIN-SECRET', `${entry.path} contains the deprecated plaintext admin test credential.`);
  }
  const literalAssignment = /(?:TEST_ADMIN_PASSWORD|testAdminPassword)\s*=\s*['"]([^'"]+)['"]/g;
  for (const match of entry.text.matchAll(literalAssignment)) {
    if (!/^(?:wrong|invalid|incorrect|test-invalid)$/i.test(match[1])) {
      fail('QA-ADMIN-SECRET', `${entry.path} assigns a plaintext admin test credential.`);
    }
  }
  const literalUnlock = /unlockAdmin\s*\(\s*\{\s*password:\s*['"]([^'"]+)['"]/g;
  for (const match of entry.text.matchAll(literalUnlock)) {
    if (!/^(?:wrong|invalid|incorrect|test-invalid)$/i.test(match[1])) {
      fail('QA-ADMIN-SECRET', `${entry.path} embeds a non-negative-test admin password literal.`);
    }
  }
}
if (!failures.some(result => result.id === 'QA-ADMIN-SECRET')) {
  pass('QA-ADMIN-SECRET', 'Admin smoke tests require TEST_ADMIN_PASSWORD instead of embedding a usable value.');
}

if (!/ADMIN_EMAIL_(?:1|2)|admin.*(?:allowlist|email)/i.test(server)) {
  fail('ADMIN-ALLOWLIST', 'Admin authorization has no server-side two-email allowlist.');
} else {
  pass('ADMIN-ALLOWLIST', 'A server-side admin email allowlist marker is present.');
}

const scheduledAdminExpiry =
  /adminAccessExpirySchedule/.test(server) &&
  /export const expireAdminAccessOnSchedule/.test(server) &&
  /expectedExpiresAt/.test(server) &&
  /authorized:\s*false/.test(server) &&
  /lastResult:\s*['"]expired['"]/.test(server);
const privateVerifiedAttestation =
  /const\s+verified_account\s*=\s*table\(\s*\{[^}]*public:\s*false/s.test(server) &&
  /ctx\.db\.verified_account\.(?:identity\.)?(?:insert|update)/.test(server) &&
  /requireVerifiedAccount/.test(server) &&
  /email_verified/.test(server);

if (scheduledAdminExpiry && privateVerifiedAttestation) {
  pass('ADMIN-GRANT-LIFECYCLE', 'Admin grants expire atomically on schedule and verified-account attestation remains private.');
} else {
  fail('ADMIN-GRANT-LIFECYCLE', 'Admin access lacks scheduled atomic expiry or private verified-account attestation.');
}

for (const viewName of [
  'myAdminAccess',
  'adminEventLog',
  'adminAnalytics',
  'adminChatModerationQueue',
  'adminPlayerAccess',
]) {
  const start = server.indexOf(`export const ${viewName}`);
  const end = start < 0 ? -1 : server.indexOf('\nexport const ', start + 20);
  const body = start < 0 ? '' : server.slice(start, end < 0 ? undefined : end);
  if (
    !scheduledAdminExpiry ||
    !privateVerifiedAttestation ||
    !/authorized/.test(body) ||
    !/expiresAt/.test(body) ||
    !/lastResult/.test(body)
  ) {
    fail('ADMIN-VIEW-EXPIRY', `${viewName} does not couple grant fields to scheduled expiry and verified-account attestation.`);
  } else {
    pass('ADMIN-VIEW-EXPIRY', `${viewName} uses the scheduled-expiry grant contract supported by private account attestation.`);
  }
}

const sensitivePublicTables = [
  ['inventory', /const\s+inventory\s*=\s*table\(\s*\{[^}]*public:\s*true/s],
  ['player_economy', /const\s+player_economy\s*=\s*table\(\s*\{[^}]*public:\s*true/s],
  ['playerCheckpoint', /const\s+playerCheckpoint\s*=\s*table\(\s*\{[^}]*public:\s*true/s],
  ['returnSummary', /const\s+returnSummary\s*=\s*table\(\s*\{[^}]*public:\s*true/s],
];
for (const [name, pattern] of sensitivePublicTables) {
  if (pattern.test(server)) {
    fail('PLAYER-DATA-SCOPE', `${name} is globally public instead of owner/admin scoped.`);
  }
}
if (!sensitivePublicTables.some(([, pattern]) => pattern.test(server))) {
  pass('PLAYER-DATA-SCOPE', 'Known player-private tables are not globally public.');
}

const roomScopedTables = [
  ['player', /const\s+player\s*=\s*table\(\s*\{[^}]*public:\s*true/s],
  ['operatorProfile', /const\s+operatorProfile\s*=\s*table\(\s*\{[^}]*public:\s*true/s],
  ['playerLocation', /const\s+playerLocation\s*=\s*table\(\s*\{[^}]*public:\s*true/s],
  ['building', /const\s+building\s*=\s*table\(\s*\{[^}]*public:\s*true/s],
  ['tradeOffer', /const\s+tradeOffer\s*=\s*table\(\s*\{[^}]*public:\s*true/s],
];
for (const [name, pattern] of roomScopedTables) {
  if (pattern.test(server)) {
    fail('ROOM-DATA-SCOPE', `${name} is globally public instead of admitted-session scoped.`);
  }
}
if (!roomScopedTables.some(([, pattern]) => pattern.test(server))) {
  pass('ROOM-DATA-SCOPE', 'Identity-bearing room state is not globally public.');
}

const chatPublic = /const\s+chat_message\s*=\s*table\(\s*\{[^}]*public:\s*true/s.test(server);
const chatViewStart = server.indexOf('export const myChatFeed');
const chatViewEnd = chatViewStart < 0 ? -1 : server.indexOf('\nexport const ', chatViewStart + 20);
const chatView = chatViewStart < 0 ? '' : server.slice(chatViewStart, chatViewEnd < 0 ? undefined : chatViewEnd);
if (
  chatPublic ||
  !privateVerifiedAttestation ||
  !/verified_account/.test(chatView) ||
  !/operator_public_profile_owner/.test(chatView) ||
  !/playerRow\?\.online/.test(chatView) ||
  !/player_access_state/.test(chatView)
) {
  fail('CHAT-GATE', 'Global chat can be subscribed without proving a verified, profiled, admitted operator.');
} else {
  pass('CHAT-GATE', 'Global chat feed is limited to verified, profiled, admitted operators.');
}

const main = entries.find(entry => entry.path === 'src/main.tsx')?.text ?? '';
if (
  /withToken\(readStoredToken\(\)\)/.test(main) &&
  !/getVerifiedSession|onAuthStateChange|supabase\.auth/.test(main)
) {
  fail('ACCOUNT-GATE', 'Client bootstraps an anonymous saved SpacetimeDB token without the required account gate.');
} else {
  pass('ACCOUNT-GATE', 'Client authentication is not the legacy anonymous-token-only path.');
}

const leakedServiceKey = entries.find(entry =>
  entry.path.startsWith('src/') && /SUPABASE_SERVICE_ROLE_KEY|DODO_PAYMENTS_API_KEY|DODO_WEBHOOK_KEY/.test(entry.text),
);
if (leakedServiceKey) {
  fail('CLIENT-SECRETS', `A server-only integration secret name appears in browser source (${leakedServiceKey.path}).`);
} else {
  pass('CLIENT-SECRETS', 'No known server-only integration secret names appear in browser source.');
}

if (/console\.log\([\s\S]{0,120}identity\.toHexString\(\)/.test(client)) {
  warnings.push({
    id: 'IDENTITY-LOGGING',
    message: 'The browser logs the complete persistent player identity; remove or truncate it for production.',
  });
}

for (const result of passes) console.log(`PASS ${result.id}: ${result.message}`);
for (const result of warnings) console.warn(`WARN ${result.id}: ${result.message}`);
for (const result of failures) console.error(`FAIL ${result.id}: ${result.message}`);

if (failures.length > 0) {
  console.error(`\nSecurity gate failed with ${failures.length} finding(s).`);
  process.exitCode = 1;
}
