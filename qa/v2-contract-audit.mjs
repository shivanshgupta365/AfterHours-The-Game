#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const strict = process.argv.includes('--strict');
const json = process.argv.includes('--json');
const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.css', '.html', '.md']);
const sourceRoots = [
  'src',
  'spacetimedb/src',
  'api',
  'upstream/marketing/src',
  'upstream/marketing/api',
];
const rootFiles = [
  'index.html',
  'script.js',
  'styles.css',
  'vercel.json',
  'SECURITY.md',
  'docs/DATA_RETENTION.md',
  'docs/RELEASE_RUNBOOK.md',
  'docs/SOURCE_PROVENANCE.md',
];

function collect(path) {
  if (!existsSync(path)) return [];
  const stat = readdirSafe(path);
  if (stat === null) return [path];
  return stat.flatMap(name => collect(join(path, name)));
}

function readdirSafe(path) {
  try {
    return readdirSync(path);
  } catch {
    return null;
  }
}

const files = [
  ...sourceRoots.flatMap(path => collect(join(root, path))),
  ...rootFiles.map(path => join(root, path)).filter(existsSync),
].filter(path => sourceExtensions.has(extname(path)));

const sources = new Map(
  files.map(path => [relative(root, path), readFileSync(path, 'utf8')]),
);
const combined = [...sources.entries()]
  .map(([path, text]) => `\n/* ${path} */\n${text}`)
  .join('\n');
const server = [...sources.entries()]
  .filter(([path]) => path.startsWith('spacetimedb/src/'))
  .map(([, text]) => text)
  .join('\n');
const client = [...sources.entries()]
  .filter(([path]) => path.startsWith('src/'))
  .map(([, text]) => text)
  .join('\n');
const app = sources.get('src/App.tsx') ?? '';
const main = sources.get('src/main.tsx') ?? '';
const productRuntime = sources.get('src/ProductRuntime.tsx') ?? '';
const router = sources.get('src/routes/UnifiedAppRouter.tsx') ?? '';
const mapComponent = sources.get('src/components/RadialCityMap.tsx') ?? '';
const joinWorldStart = server.indexOf('export const joinWorld');
const joinWorldEnd = joinWorldStart < 0 ? -1 : server.indexOf('\nexport const ', joinWorldStart + 20);
const joinWorldBody = joinWorldStart < 0 ? '' : server.slice(joinWorldStart, joinWorldEnd < 0 ? undefined : joinWorldEnd);

const has = (pattern, text = combined) => pattern.test(text);
const hasAll = (patterns, text = combined) => patterns.every(pattern => has(pattern, text));
const stage = (foundation, complete) => complete ? 'present' : foundation ? 'partial' : 'missing';
const exportedV2Operation = /export\s+const\s+\w*(?:session|invite|character|claim|hint|chat|analytics|metric|payment|entitlement|accountLink)\w*\s*=\s*spacetimedb\.(?:reducer|view|anonymousView|procedure|httpHandler)/i;

const checks = [
  ['1', 'Unified landing-to-game workflow', stage(has(/campaign/i), /<ProductRuntime\b/.test(main) && /<UnifiedAppRouter\b/.test(productRuntime) && /campaignLink\(['"]\/poster['"],\s*role\)/.test(router) && !/campaignLink\(['"]\/login['"],\s*role\)/.test(router) && hasAll([/['"]\/poster['"]/, /['"]\/lobby['"]/, /['"]\/game['"]/, /utm_|campaign/i], router))],
  ['2', 'Five persistent ten-player sessions', stage(hasAll([/game_session|gameSession/, /session_presence|sessionPresence/, /ensureSessionAssignment|chooseLeastFullSession/], server), /ensureSessionAssignment/.test(joinWorldBody) && /sessionId/.test(joinWorldBody) && !/connectedPlayerCount\(ctx\)\s*>=\s*GAME_CONFIG\.maxPlayers/.test(joinWorldBody) && /requireWorld\([^)]*(?:session|identity)/i.test(server))],
  ['3', 'Light/dark/system theme', stage(has(/ThemeToggle|data-theme|color-scheme/i, client), hasAll([/system/i, /\[data-theme=['"]?light|data-theme.*light/i, /tables\.myAccountPreferences/, /reducers\.updateAccountPreferences/], client))],
  ['4', 'Dedicated guide opened in a new tab', stage(has(/OperatorTutorial|GUIDE_CHAPTERS/i), hasAll([/['"]\/guide['"]/, /target\s*=\s*['"]_blank['"]/i, /tables\.myAccountPreferences/, /reducers\.updateAccountPreferences/], client) && /<ProductRuntime\b/.test(main))],
  ['5', 'Signed one-use character QR claim', stage(has(/qr_claim|qrClaim/, server), hasAll([/export\s+const\s+\w*claim\w*\s*=\s*spacetimedb\.reducer/i, /expiresAt/, /claimedAt/], server))],
  ['6', 'Public safe operator profile with permanent QR', stage(has(/public_operator_profile|publicOperatorProfile/, server), hasAll([/operator.*slug|profileSlug/i, /qr/i, /updateOperatorProfile/, /selectCharacter/, /unpublishOperatorProfile/], client) && /['"]\/operator\//.test(router + app))],
  ['7', 'Two-email and password-gated admin access', stage(has(/admin_policy|passwordVerifier|admin.*allowlist/i, server), hasAll([/primaryEmailHash/, /secondaryEmailHash/, /passwordVerifier/, /requireVerifiedAccount|hasVerifiedJwt/], server) && !has(/const\s+ADMIN_PASSWORD\s*=\s*['"]/i, server) && /getVerifiedSession|onAuthStateChange/.test(main))],
  ['8', 'Improved multi-size logo assets', stage(
    has(/BrandLockup/i) || existsSync(join(root, 'public/brand/afterhours-mark.svg')),
    /<BrandLockup\b/.test(router + app + main) &&
      existsSync(join(root, 'public/brand/afterhours-mark.svg')) &&
      existsSync(join(root, 'public/brand/afterhours-og-card.svg')) &&
      has(/afterhours-mark\.svg/i),
  )],
  ['9', 'Mobile building/font overlap repair', null],
  ['10', 'Landing/lobby-only provider-neutral ads', stage(has(/AdSlot|ad-slot|adsbygoogle/i), hasAll([/AdSlot|ad-slot/i, /consent/i]) && !/AdSlot|ad-slot/i.test(app))],
  ['11', 'Ten balanced character definitions', stage(hasAll([/character_definition|characterDefinition/, /owned_character|ownedCharacter/, /active_character|activeCharacter/], server), /export\s+const\s+\w*(?:equip|character)\w*\s*=\s*spacetimedb\.(?:reducer|view)/i.test(server) && /character/i.test(app))],
  ['12', 'Gated global community chat', stage(hasAll([/chat_message|chatMessage/, /chat_report|chatReport/, /chat_mute|chatMute/], server), /export\s+const\s+\w*(?:chat|message|report|mute)\w*\s*=\s*spacetimedb\.(?:reducer|view)/i.test(server) && /<CommunityChatPanel\b/.test(router) && /tables\.myChatFeed/.test(productRuntime) && /sendChatMessage/.test(productRuntime))],
  ['13', 'Dodo-backed idempotent character commerce', stage(hasAll([/payment_receipt|paymentReceipt/, /entitlement|owned_character|ownedCharacter/], server), hasAll([/dodo/i, /webhook/i, /payment\.succeeded/i]))],
  ['14', 'Mobile pinch/pan/double-tap zoom', stage(has(/zoomIn|zoomOut|Fit/i, mapComponent), hasAll([/onTouchMove|onPointerMove|pointermove/i, /touches|pointerId/i, /onDoubleClick|double|dblclick/i, /Math\.(?:min|max)/i], mapComponent))],
  ['15', 'Built-in admin analytics', stage(hasAll([/analytics_event|analyticsEvent/, /daily_metric|dailyMetric/], server), /export\s+const\s+\w*(?:analytics|metric)\w*\s*=\s*spacetimedb\.(?:view|anonymousView|procedure)/i.test(server) && /tables\.adminAnalytics/.test(productRuntime) && hasAll([/room|session/i, /onboard|account|qr/i, /chat|moderation/i, /payment|refund|commerce/i, /ad_/i], server))],
  ['16', 'Reference-aligned objective and district overlays', hasAll([/FirstShiftObjective/, /DistrictSummary/], app) ? 'present' : 'missing'],
  ['17', 'In-place reserves and leaderboard drawers', stage(hasAll([/ah-game-drawer/, /leaderboard/i, /reserves/i], app), hasAll([/ah-game-drawer/, /leaderboard/i, /reserves/i, /onTouchStart|onPointerDown|swipe/i], app))],
  ['18', 'Larger header with proportional statistic bars', stage(has(/CityHeader|city-header/i, app), has(/progressbar|aria-valuenow|metric.*bar/i, app + (sources.get('src/components/CityHeader.tsx') ?? '')))],
  ['19', 'Three-charge one-hour hint system', stage(hasAll([/hint_state|hintState/, /hint_use|hintUse/], server), /export\s+const\s+\w*hint\w*\s*=\s*spacetimedb\.(?:reducer|view)/i.test(server) && /<HintControl\b/.test(app))],
  ['A', 'Private-source preservation/provenance', null],
  ['B', 'Supabase OIDC and V1 account migration', stage(hasAll([/supabase/i, /account_link|accountLink/]), /getVerifiedSession|onAuthStateChange/.test(main) && /export\s+const\s+\w*accountLink\w*\s*=\s*spacetimedb\.reducer/i.test(server))],
  ['C', 'Accessibility and reduced motion', hasAll([/prefers-reduced-motion/i, /aria-|role=/i, /focus-visible/i], client) ? 'partial' : 'missing'],
  ['D', 'Privacy, terms, refund, moderation and deletion controls', stage(hasAll([/['"]\/privacy['"]/, /['"]\/terms['"]/, /['"]\/refund['"]/, /['"]\/moderation['"]/]), hasAll([/['"]\/privacy['"]/, /['"]\/terms['"]/, /['"]\/refund['"]/, /['"]\/moderation['"]/, /api\/account\/delete|requestAccountDeletion/], client) && /requestAccountDeletion/.test(server))],
  ['E', 'Structured observability and feature flags', stage(has(/feature.?flag/i), hasAll([/feature.?flag/i, /release.*(?:id|version)|structured.*error/i]) && /featureFlags/.test(app + main + productRuntime))],
  ['F', 'Room-scoped subscriptions and 50-client soak', stage(hasAll([/sessionId|session_id/, /subscriptionBuilder/]), /tables\.\w+\.where\([^)]*sessionId|SELECT[^;]+session_id/i.test(app) && /ensureSessionAssignment/.test(joinWorldBody))],
  ['G', 'Staging, migration and rollback controls', stage(has(/staging|backup/i), false)],
];

const results = checks.map(([id, name, result]) => ({
  id,
  name,
  status: result === null ? 'manual' : typeof result === 'string' ? result : result ? 'present' : 'missing',
}));

if (json) {
  console.log(JSON.stringify({ filesScanned: sources.size, results }, null, 2));
} else {
  console.log(`AFTERHOURS V2 contract audit (${sources.size} source files)`);
  for (const result of results) {
    const marker = result.status === 'present' ? 'PASS' : result.status === 'partial' ? 'PART' : result.status === 'manual' ? 'MANUAL' : 'MISS';
    console.log(`${marker.padEnd(6)} ${String(result.id).padEnd(2)} ${result.name}`);
  }
}

const incomplete = results.filter(result => result.status === 'missing' || result.status === 'partial');
if (strict && incomplete.length > 0) {
  console.error(`\nStrict gate failed: ${incomplete.length} contract checks are incomplete.`);
  process.exitCode = 1;
}
