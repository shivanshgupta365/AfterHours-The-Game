const RAW_HOST = import.meta.env.VITE_SPACETIMEDB_HOST ?? 'ws://localhost:3000';
const DB_NAME = import.meta.env.VITE_SPACETIMEDB_DB_NAME ?? 'afterhours';
const NORMALIZED_HOST = RAW_HOST.replace(/\/+$/, '');

export const CALLSIGN_KEY = 'afterhours:display-name';
export const TOKEN_KEY = `${NORMALIZED_HOST}/${DB_NAME}/auth_token`;
const TUTORIAL_KEY_PREFIX = `${NORMALIZED_HOST}/${DB_NAME}/tutorial:v1:`;
const INTENTIONAL_EXIT_KEY_PREFIX = `${NORMALIZED_HOST}/${DB_NAME}/intentional-exit:v1:`;
const REENTRY_KEY_PREFIX = `${NORMALIZED_HOST}/${DB_NAME}/reentry:v1:`;
const TUTORIAL_STEP_COUNT = 8;

export interface TutorialProgress {
  status: 'pending' | 'completed';
  step: number;
}

const LEGACY_TOKEN_KEYS = [
  `${RAW_HOST}/${DB_NAME}/auth_token`,
  'auth_token',
].filter((key, index, keys) => keys.indexOf(key) === index && key !== TOKEN_KEY);

function canUseLocalStorage() {
  try {
    const probeKey = 'afterhours:storage-probe';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

export const persistentStorageAvailable = canUseLocalStorage();

export function readStoredValue(key: string) {
  if (!persistentStorageAvailable) return undefined;
  try {
    return window.localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

export function writeStoredValue(key: string, value: string) {
  if (!persistentStorageAvailable) return false;
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function readStoredToken() {
  const currentToken = readStoredValue(TOKEN_KEY);
  if (currentToken) return currentToken;

  for (const legacyKey of LEGACY_TOKEN_KEYS) {
    const legacyToken = readStoredValue(legacyKey);
    if (!legacyToken) continue;
    writeStoredValue(TOKEN_KEY, legacyToken);
    return legacyToken;
  }

  return undefined;
}

export function storeToken(token: string) {
  return writeStoredValue(TOKEN_KEY, token);
}

export function readStoredCallsign() {
  return readStoredValue(CALLSIGN_KEY) ?? '';
}

export function storeCallsign(callsign: string) {
  return writeStoredValue(CALLSIGN_KEY, callsign);
}

function tutorialStorageKey(identityHex: string) {
  const normalizedIdentity = identityHex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedIdentity)) return undefined;
  return `${TUTORIAL_KEY_PREFIX}${normalizedIdentity}`;
}

function identityStorageKey(prefix: string, identityHex: string) {
  const normalizedIdentity = identityHex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedIdentity)) return undefined;
  return `${prefix}${normalizedIdentity}`;
}

export function readIntentionalExit(identityHex: string) {
  const key = identityStorageKey(INTENTIONAL_EXIT_KEY_PREFIX, identityHex);
  return Boolean(key && readStoredValue(key) === '1');
}

export function storeIntentionalExit(identityHex: string) {
  const key = identityStorageKey(INTENTIONAL_EXIT_KEY_PREFIX, identityHex);
  return key ? writeStoredValue(key, '1') : false;
}

export function clearIntentionalExit(identityHex: string) {
  const key = identityStorageKey(INTENTIONAL_EXIT_KEY_PREFIX, identityHex);
  if (!key || !persistentStorageAvailable) return false;
  try {
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function requestReentry(identityHex: string) {
  const key = identityStorageKey(REENTRY_KEY_PREFIX, identityHex);
  if (!key) return false;
  try {
    window.sessionStorage.setItem(key, '1');
    return true;
  } catch {
    return false;
  }
}

export function readReentryRequested(identityHex: string) {
  const key = identityStorageKey(REENTRY_KEY_PREFIX, identityHex);
  if (!key) return false;
  try {
    return window.sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

export function clearReentryRequest(identityHex: string) {
  const key = identityStorageKey(REENTRY_KEY_PREFIX, identityHex);
  if (!key) return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // A disabled session store is harmless; the server access row remains authoritative.
  }
}

export function readTutorialProgress(identityHex: string): TutorialProgress | undefined {
  const key = tutorialStorageKey(identityHex);
  if (!key) return undefined;
  const raw = readStoredValue(key);
  if (!raw) return undefined;

  try {
    const parsed = JSON.parse(raw) as Partial<TutorialProgress>;
    if (parsed.status !== 'pending' && parsed.status !== 'completed') return undefined;
    if (
      typeof parsed.step !== 'number' ||
      !Number.isInteger(parsed.step) ||
      parsed.step < 0 ||
      parsed.step >= TUTORIAL_STEP_COUNT
    ) {
      return undefined;
    }
    return { status: parsed.status, step: parsed.step };
  } catch {
    return undefined;
  }
}

export function storeTutorialPending(identityHex: string, step: number) {
  const key = tutorialStorageKey(identityHex);
  if (!key) return false;
  const normalizedStep = Number.isFinite(step) ? Math.trunc(step) : 0;
  const safeStep = Math.max(
    0,
    Math.min(TUTORIAL_STEP_COUNT - 1, normalizedStep),
  );
  return writeStoredValue(
    key,
    JSON.stringify({ status: 'pending', step: safeStep } satisfies TutorialProgress),
  );
}

export function storeTutorialCompleted(identityHex: string) {
  const key = tutorialStorageKey(identityHex);
  if (!key) return false;
  return writeStoredValue(
    key,
    JSON.stringify({
      status: 'completed',
      step: TUTORIAL_STEP_COUNT - 1,
    } satisfies TutorialProgress),
  );
}

// Captured before the connection callback can mint a token for a first-time
// visitor. This lets the UI distinguish a real returning session from a new
// anonymous identity without trusting client data for game authorization.
export const sessionAtBoot = Object.freeze({
  hadToken: Boolean(readStoredToken()),
  callsign: readStoredCallsign(),
});
