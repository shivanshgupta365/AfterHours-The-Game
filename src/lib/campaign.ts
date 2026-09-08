export const CAMPAIGN_ROLES = [
  'architect',
  'cultivator',
  'engineer',
  'operator',
  'medic',
] as const;

export type CampaignRole = (typeof CAMPAIGN_ROLES)[number];

export type CampaignIntent = {
  role: CampaignRole;
  shift: string;
  grid: string;
  pressure: string;
  invite?: string;
};

const STORAGE_KEY = 'afterhours.campaign-intent.v2'; // gitleaks:allow -- browser storage label, not a credential

function safeValue(value: string | null, fallback: string) {
  return value && /^[a-z0-9_-]{1,32}$/i.test(value) ? value : fallback;
}

export function readCampaignIntent(search = window.location.search): CampaignIntent {
  const params = new URLSearchParams(search);
  const candidate = safeValue(params.get('role'), 'operator');
  const role = CAMPAIGN_ROLES.includes(candidate as CampaignRole)
    ? (candidate as CampaignRole)
    : 'operator';
  return {
    role,
    shift: safeValue(params.get('shift'), 'dusk'),
    grid: safeValue(params.get('grid'), 'stable'),
    pressure: safeValue(params.get('pressure'), 'critical'),
    invite: params.get('invite')
      ? safeValue(params.get('invite'), '') || undefined
      : undefined,
  };
}

export function rememberCampaignIntent(intent: CampaignIntent) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(intent));
  } catch {
    // Storage may be unavailable in private browsing; URL state remains usable.
  }
}

export function storedCampaignIntent(): CampaignIntent | null {
  try {
    const value = window.sessionStorage.getItem(STORAGE_KEY);
    if (!value) return null;
    return JSON.parse(value) as CampaignIntent;
  } catch {
    return null;
  }
}
