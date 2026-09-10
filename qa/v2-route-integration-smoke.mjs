#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

function walk(path) {
  if (!existsSync(path)) return [];
  try {
    return readdirSync(path).flatMap(name => walk(join(path, name)));
  } catch {
    return [path];
  }
}

function read(path) {
  return existsSync(resolve(root, path)) ? readFileSync(resolve(root, path), 'utf8') : '';
}

const router = read('src/routes/UnifiedAppRouter.tsx');
const main = read('src/main.tsx');
const productRuntime = read('src/ProductRuntime.tsx');
const runtime = `${main}\n${productRuntime}`;
const game = read('src/App.tsx');
const supabase = read('src/lib/supabase.ts');
const appearance = read('src/lib/appearance.ts');
const indexHtml = read('index.html');
const viteConfig = read('vite.config.ts');
const vercelConfig = read('vercel.json');
const posterRuntime = read('upstream/marketing/src/interactive-poster.ts');
const clientCss = walk(resolve(root, 'src'))
  .filter(path => extname(path) === '.css')
  .map(path => readFileSync(path, 'utf8'))
  .join('\n');
const serverFiles = [
  ...walk(resolve(root, 'api')),
  ...walk(resolve(root, 'src/api')),
  ...walk(resolve(root, 'spacetimedb/src')),
].filter(path => ['.ts', '.tsx', '.js', '.mjs'].includes(extname(path)));
const serverEntries = serverFiles.map(path => ({
  path: relative(root, path),
  text: readFileSync(path, 'utf8'),
}));
const server = serverEntries.map(entry => `\n/* ${entry.path} */\n${entry.text}`).join('\n');
const inviteMaxLength = Number(router.match(/id=['"]invite-code['"][^>]*maxLength=\{(\d+)\}/)?.[1] ?? 0);
const joinSessionBlock = (productRuntime.match(/function joinSession\([\s\S]*?\n  return \(/) ?? [''])[0];
const queueNavigationEffect = (productRuntime.match(/useEffect\(\(\)\s*=>\s*\{[\s\S]{0,320}window\.location\.assign\(['"]\/game['"]\)[\s\S]{0,120}\},\s*\[[^\]]+\]\);/) ?? [''])[0];
const landingBlock = (router.match(/function LandingPage[\s\S]*?function QrSignal/) ?? [''])[0];
const posterBlock = (router.match(/function PosterPage[\s\S]*?const GUIDE_CHAPTERS/) ?? [''])[0];
const linkFlowStart = productRuntime.indexOf('linkAccount({ token })');
const linkFlowEnd = linkFlowStart < 0 ? -1 : productRuntime.indexOf('\n  }, [authenticated', linkFlowStart);
const linkFlow = linkFlowStart < 0 ? '' : productRuntime.slice(linkFlowStart, linkFlowEnd < 0 ? undefined : linkFlowEnd);
const failures = [];
const passes = [];

function check(id, condition, message) {
  (condition ? passes : failures).push({ id, message });
}

const requiredRoutes = [
  '/',
  '/poster',
  '/login',
  '/auth/callback',
  '/guide',
  '/lobby',
  '/game',
  '/claim/:token',
  '/operator/:slug',
  '/store',
  '/admin',
  '/privacy',
  '/terms',
  '/refund',
  '/moderation',
];
for (const path of requiredRoutes) {
  const routePattern = new RegExp(`path=["']${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`);
  check(`ROUTE-${path}`, routePattern.test(router), `SPA route ${path} is declared.`);
}
check(
  'ROUTER-MOUNT',
  /<UnifiedAppRouter\b/.test(runtime) && /<ProductRuntime\b/.test(main),
  'The unified SPA router is mounted through the application entrypoint.',
);
check(
  'FLOATING-CITY-FIRST',
  /pathname\s*===\s*['"]\/['"][^\n]*poster\.html/.test(viteConfig) &&
    /"source"\s*:\s*"\/"[\s\S]{0,120}"destination"\s*:\s*"\/upstream\/marketing\/poster\.html"/.test(vercelConfig) &&
    /shift:\s*oneOf\([^\n]+['"]dusk['"]\)/.test(posterRuntime),
  'The floating-city signal opens first at / with the approved dusk/stable/critical composition.',
);
check(
  'MOBILE-ROOT-WIDTH',
  /body\s*(?:,\s*#root\s*)?\{[^}]*margin\s*:\s*0(?:px)?\b/is.test(clientCss) ||
    /(?:html|body)[^{]*\{[^}]*margin\s*:\s*0(?:px)?\b/is.test(clientCss),
  'Global browser body margins are reset so a 320px route cannot become 328px wide.',
);
check(
  'BRAND-FAVICON',
  /<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["']\/brand\/[^"']+\.svg["']/i.test(indexHtml) &&
    existsSync(resolve(root, 'public/brand/afterhours-mark.svg')),
  'The improved brand mark is declared as the browser favicon.',
);
check(
  'AUTH-FORM-WIRED',
  /onRequestMagicLink/.test(router) &&
    /signInWithOtp|signInWithPassword|signInWithMagicLink|signUpWithPassword/.test(runtime) &&
    /getVerifiedSession|onAuthStateChange/.test(runtime),
  'Login and callback screens execute the verified Supabase Auth flow instead of showing a static receipt.',
);
check(
  'AUTH-RETURN-SAFETY',
  /safeReturn|sanitize.*(?:next|return)|startsWith\(['"]\/['"]\)/i.test(router),
  'Post-auth return paths are restricted to same-origin application routes.',
);
check(
  'WORKFLOW-SEQUENCE',
  /campaignLink\(['"]\/poster['"],\s*role\)/.test(landingBlock) &&
    !/campaignLink\(['"]\/login['"],\s*role\)/.test(landingBlock) &&
    /\/claim\//.test(router) &&
    /Continue to lobby/.test(router),
  'Landing role selection follows poster → account/claim → lobby rather than bypassing personalization.',
);
check(
  'QR-CLAIM-WIRED',
  /reducers\.issueQrClaim|useReducer\(reducers\.issueQrClaim\)/.test(runtime) &&
    /reducers\.redeemQrClaim|useReducer\(reducers\.redeemQrClaim\)/.test(runtime) &&
    /onIssueClaim=\{issueClaim\}/.test(productRuntime) &&
    /onRedeemClaim=/.test(productRuntime),
  'QR issue and redemption screens call server-authoritative operations.',
);
check(
  'QR-SELECTION-INTEGRITY',
  /setClaimUrl\(['"]['"]\)/.test(posterBlock) &&
    /\[\s*role\s*,\s*shift\s*,\s*grid\s*,\s*pressure\s*\]/.test(posterBlock),
  'Changing poster personalization invalidates any previously issued role-bound QR.',
);
check(
  'LOBBY-LIVE-DATA',
  !/const\s+sessions\s*=\s*\[\s*8\s*,\s*10\s*,\s*6\s*,\s*9\s*,\s*4\s*\]/.test(router) &&
    /sessions\?:\s*readonly\s+CitySessionView\[\]/.test(router) &&
    /sessions\.map\(/.test(router) &&
    /messages=\{messages\}/.test(router),
  'Lobby occupancy and messages have authoritative data seams rather than fixed demonstration values.',
);
check(
  'INVITE-TOKEN-CONTRACT',
  inviteMaxLength >= 24 && inviteMaxLength <= 256,
  'Lobby accepts the server-required 24-256 character opaque invite token.',
);
check(
  'QUEUE-NAVIGATION',
  /admissionStatus\s*===\s*['"]assigned['"]/.test(productRuntime) &&
    !/requestSessionAdmission\([^)]*\)[\s\S]{0,180}\.then\(\(\)\s*=>\s*window\.location\.assign\(['"]\/game['"]\)/.test(joinSessionBlock) &&
    (!/setJoinRequested\(true\)[\s\S]{0,220}requestSessionAdmission/.test(joinSessionBlock) ||
      /resolved|settled|completed/i.test(joinSessionBlock + queueNavigationEffect)),
  'The client waits for subscribed assigned status and keeps queued operator 51 in the lobby.',
);
const linkRemoveIndex = linkFlow.indexOf('removeItem(ACCOUNT_LINK_KEY)');
const linkCatchIndex = linkFlow.indexOf('.catch');
check(
  'ACCOUNT-LINK-RETRY',
  linkRemoveIndex >= 0 &&
    linkCatchIndex >= 0 &&
    linkRemoveIndex < linkCatchIndex &&
    /linking\.current\s*=\s*false/.test(linkFlow.slice(linkCatchIndex)),
  'A transient legacy-account link failure retains the one-time token and permits retry.',
);
check(
  'PROFILE-LIVE-DATA',
  /publicProfiles\?:\s*readonly\s+PublicOperatorProfileView\[\]/.test(router) &&
    /PublicProfilePage\s+profiles=\{publicProfiles\}/.test(router) &&
    !/const\s+profile\s*=\s*\{/.test((router.match(/function PublicProfilePage[\s\S]*?function AdminAnalyticsPreview/) ?? [''])[0]),
  'Public operator pages accept authoritative safe-profile data without live-looking fallback fixtures.',
);
check(
  'PROFILE-ACTIVITY-INTEGRITY',
  !/online:\s*false/.test(productRuntime),
  'Public profile activity is authoritative or omitted instead of always reporting an invented off-duty state.',
);
check(
  'GAME-IDENTITY-SYNC',
  /tables\.myActiveCharacter/.test(game) &&
    /characterLabel=\{activeCharacter\?\.displayName\}/.test(game) &&
    /operator-character/.test(read('src/components/OperatorProfileDrawer.tsx')) &&
    /const\s+cleanRole\s*=\s*selectedCharacter[\s\S]{0,160}selectedCharacter\.role/.test(server),
  'The live game and server derive profile identity from the equipped character.',
);
check(
  'ANALYTICS-LIVE-DATA',
  !/const\s+metrics\s*=\s*\[\s*\['"]Room occupancy['"]\s*,\s*['"]37 \/ 50['"]/.test(router) &&
    /adminMetrics\?:\s*readonly\s+AdminMetricView\[\]/.test(router) &&
    /AdminShellPage\s+metrics=\{adminMetrics\}/.test(router),
  'Admin analytics accept authoritative aggregate data without hardcoded demonstration numbers.',
);

check(
  'ADS-NOT-GAME',
  !/AdSlot|adsbygoogle|googlesyndication/i.test(game),
  'The live game bundle surface contains no ad slot or ad-network call.',
);
check(
  'ADS-LIMITED',
  /AdSlot|ad-slot/i.test(router) && /LandingPage[\s\S]*AdSlot/i.test(router) && /LobbyPage[\s\S]*AdSlot/i.test(router),
  'AdSlot is used on landing and lobby routes.',
);

const dodoCode = serverEntries
  .filter(entry => /dodo|checkout|webhook|payment_receipt|paymentReceipt/i.test(entry.text))
  .map(entry => entry.text)
  .join('\n');
const dodoImplemented = /dodo/i.test(dodoCode) && /checkout/i.test(dodoCode) && /(?:export\s+(?:default\s+)?(?:async\s+)?function|spacetimedb\.(?:procedure|httpHandler)|new\s+DodoPayments)/i.test(dodoCode);
check('DODO-SERVER', dodoImplemented, 'Dodo checkout is implemented in server-only code.');
check(
  'DODO-CATALOG-MAPPING',
  /backendKey/.test(dodoCode) &&
    /afterhours_product_key:\s*item\.backendKey/.test(dodoCode) &&
    /createPaymentAttempt\(\{[\s\S]{0,180}productKey:\s*item\.backendKey/.test(dodoCode),
  'Dodo UI catalog keys map explicitly to the immutable backend product keys.',
);
check(
  'DODO-METHODS',
  dodoImplemented && (dodoCode.match(/request\.method\s*!==\s*['"]POST['"]/g)?.length ?? 0) >= 2 && /405|METHOD_NOT_ALLOWED/.test(dodoCode),
  'Checkout and webhook endpoints reject non-POST requests.',
);
check(
  'DODO-AUTH',
  dodoImplemented && /getUser|getVerifiedSession|requireVerifiedAccount|senderAuth|email_verified/i.test(dodoCode) && /401|unauthori[sz]ed|verified account/i.test(dodoCode),
  'Checkout rejects unauthenticated or unverified callers.',
);
check(
  'DODO-SIGNATURE',
  dodoImplemented && /webhook-signature|webhook-id|webhooks?\.(?:verify|unwrap)|verifyWebhook|standardwebhooks/i.test(dodoCode) && /400|401|invalid signature|INVALID_WEBHOOK|signature required/i.test(dodoCode),
  'Webhook rejects missing or invalid signatures.',
);
check(
  'DODO-IDEMPOTENCY',
  dodoImplemented && /payment_receipt|paymentReceipt|receiptId|webhook-id/i.test(dodoCode) && /duplicate|idempoten|already processed|\.find\(/i.test(dodoCode),
  'Webhook receipt processing has an idempotency guard.',
);
check(
  'DODO-REVOCATION',
  dodoImplemented && /refund|dispute/i.test(dodoCode) && /revoke|revokedAt|delete/i.test(dodoCode),
  'Refund and dispute events revoke the affected entitlement.',
);

check(
  'SUPABASE-PKCE',
  /flowType:\s*['"]pkce['"]/.test(supabase) && /email_confirmed_at|getVerifiedSession/.test(supabase),
  'Supabase client uses PKCE and exposes a verified-email session gate.',
);
check(
  'SUPABASE-SINGLE-EXCHANGE',
  /detectSessionInUrl:\s*false/.test(supabase) &&
    /authCallbackPromise/.test(supabase) &&
    /exchangeCodeForSession\(code\)/.test(supabase) &&
    /verifyOtp\(\{[\s\S]{0,180}token_hash:\s*tokenHash/.test(supabase),
  'Email callbacks perform one explicit PKCE exchange and also accept the documented token-hash confirmation flow.',
);
check(
  'AUTH-CONTEXT-CONTINUITY',
  /callback\.searchParams\.set\(['"]role['"]/.test(supabase) &&
    /callback\.searchParams\.set\(['"]next['"]/.test(supabase) &&
    /consumeAuthReturnPath\(callbackNext\)/.test(productRuntime),
  'Role and safe next-route context survive the email handoff without relying only on one browser storage origin.',
);
check(
  'PALETTE-CONTINUITY',
  /applyStoredAppearance/.test(main) &&
    /dataset\.signalRole/.test(appearance) &&
    /return\s+['"]dark['"]/.test(appearance) &&
    /data-signal-role/.test(clientCss),
  'Unauthenticated screens default to the floating-city dark palette and retain the selected role accent.',
);
check(
  'SUPABASE-WIRED',
  /getVerifiedSession|onAuthStateChange/.test(runtime) && /access_token/.test(runtime),
  'Verified Supabase session state controls the SpacetimeDB connection token.',
);
check(
  'PROTECTED-ROUTES',
  /RequireAuth|RequireAccount|ProtectedRoute|verifiedSession|isVerified/i.test(router) &&
    /path=['"]\/game['"][^\n]*RequireAccount/.test(router) &&
    /path=['"]\/lobby['"][^\n]*RequireAccount/.test(router) &&
    /path=['"]\/admin['"][^\n]*RequireAccount/.test(router) &&
    /requireVerifiedAccount/.test(dodoCode),
  'Game, lobby, store purchase, and admin routes enforce verified account state.',
);
check(
  'SERVER-VERIFIED-EMAIL',
  (server.match(/requireVerifiedAccount\s*\(/g)?.length ?? 0) > 1 && /email_verified/.test(server),
  'Account-sensitive reducers validate verified OIDC claims server-side.',
);

for (const result of passes) console.log(`PASS ${result.id}: ${result.message}`);
for (const result of failures) console.error(`FAIL ${result.id}: ${result.message}`);
if (failures.length > 0) {
  console.error(`\nRoute/integration gate failed with ${failures.length} finding(s).`);
  process.exitCode = 1;
}
