#!/usr/bin/env node

import { spawnSync } from 'node:child_process';

const database = process.env.TEST_SPACETIME_DATABASE?.trim();
const server = process.env.TEST_SPACETIME_SERVER?.trim();
const expectedIssuer = process.env.TEST_OIDC_ISSUER?.trim().replace(/\/$/, '');
const expectedAudience = process.env.TEST_OIDC_AUDIENCE?.trim();

function fail(message) {
  console.error(`FAIL OIDC-POLICY: ${message}`);
  process.exit(1);
}

if (!database) {
  fail('Set TEST_SPACETIME_DATABASE to an isolated staging database.');
}
if (!/^[a-zA-Z0-9_-]{1,128}$/.test(database)) {
  fail('TEST_SPACETIME_DATABASE contains unsupported characters.');
}

const args = [
  'sql',
  '--no-config',
  ...(server ? ['--server', server] : []),
  database,
  'SELECT issuer, audience FROM auth_policy WHERE id = 1',
];
const result = spawnSync('spacetime', args, { encoding: 'utf8' });

function decodeCell(value) {
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}

if (result.error) {
  fail(`SpacetimeDB CLI could not run: ${result.error.message}`);
}
if (result.status !== 0) {
  fail((result.stderr || result.stdout || 'SpacetimeDB SQL failed.').trim());
}

const rows = result.stdout
  .split(/\r?\n/)
  .map(line => line.trim())
  .filter(line => line.includes('|'))
  .map(line => line.split('|').map(value => decodeCell(value.trim())))
  .filter(([issuer, audience]) => issuer !== 'issuer' && Boolean(issuer || audience));

if (rows.length !== 1) {
  fail(`Expected exactly one auth_policy row in ${database}; found ${rows.length}.`);
}

const [issuer, audience] = rows[0];
let parsedIssuer;
try {
  parsedIssuer = new URL(issuer);
} catch {
  fail('Configured OIDC issuer is not a valid URL.');
}
if (parsedIssuer.protocol !== 'https:') {
  fail('Configured OIDC issuer must use HTTPS.');
}
if (!audience) {
  fail('Configured OIDC audience is empty.');
}
if (expectedIssuer && issuer.replace(/\/$/, '') !== expectedIssuer) {
  fail(`Configured issuer does not match TEST_OIDC_ISSUER.`);
}
if (expectedAudience && audience !== expectedAudience) {
  fail(`Configured audience does not match TEST_OIDC_AUDIENCE.`);
}

console.log(
  `PASS OIDC-POLICY: ${database} has one HTTPS issuer and the expected audience contract.`,
);
