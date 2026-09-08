#!/usr/bin/env node

import { existsSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const approved = new Set([
  '0BSD',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC-BY-4.0',
  'ISC',
  'MIT',
  'OFL-1.1',
  'Unlicense',
]);
const lockfiles = [
  resolve(root, 'package-lock.json'),
  resolve(root, 'spacetimedb/package-lock.json'),
];
const failures = [];
const licenses = new Map();

function installedLicense(packagePath) {
  const packageRoot = resolve(root, packagePath);
  const manifestPath = join(packageRoot, 'package.json');
  if (existsSync(manifestPath)) {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (typeof manifest.license === 'string') return manifest.license;
  }
  for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt']) {
    const path = join(packageRoot, name);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    if (/permission is hereby granted, free of charge/i.test(text)) return 'MIT';
    if (/apache license[\s\S]{0,120}version 2\.0/i.test(text)) return 'Apache-2.0';
    if (/redistribution and use in source and binary forms/i.test(text)) return 'BSD-compatible';
  }
  return undefined;
}

for (const lockfile of lockfiles) {
  if (!existsSync(lockfile)) {
    failures.push(`${basename(lockfile)} is missing.`);
    continue;
  }
  const lock = JSON.parse(readFileSync(lockfile, 'utf8'));
  for (const [packagePath, metadata] of Object.entries(lock.packages ?? {})) {
    if (!packagePath.startsWith('node_modules/')) continue;
    const packageName = packagePath.slice('node_modules/'.length);
    const license = typeof metadata.license === 'string'
      ? metadata.license
      : lockfile === lockfiles[0]
        ? installedLicense(packagePath)
        : undefined;
    if (!license) {
      failures.push(`${packageName} has no resolvable license metadata (${basename(lockfile)}).`);
      continue;
    }
    if (!approved.has(license) && license !== 'BSD-compatible') {
      failures.push(`${packageName} uses unapproved license ${license}.`);
      continue;
    }
    licenses.set(license, (licenses.get(license) ?? 0) + 1);
  }
}

for (const [license, count] of [...licenses].sort(([left], [right]) => left.localeCompare(right))) {
  console.log(`PASS LICENSE-${license}: ${count} locked package entries`);
}
for (const failure of failures) console.error(`FAIL LICENSE: ${failure}`);

if (failures.length) {
  console.error(`\nOpen-source dependency gate failed with ${failures.length} finding(s).`);
  process.exitCode = 1;
} else {
  console.log('\nOpen-source dependency gate passed for both lockfiles.');
}
