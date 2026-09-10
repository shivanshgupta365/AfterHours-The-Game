export type SignalRole =
  | 'architect'
  | 'cultivator'
  | 'engineer'
  | 'operator'
  | 'medic';

export type StoredThemePreference = 'dark' | 'light' | 'system';

export const THEME_STORAGE_KEY = 'afterhours-theme';
export const SIGNAL_ROLE_STORAGE_KEY = 'afterhours.signal-role.v2';

const SIGNAL_ROLES: readonly SignalRole[] = [
  'architect',
  'cultivator',
  'engineer',
  'operator',
  'medic',
];

function isSignalRole(value: string | null): value is SignalRole {
  return SIGNAL_ROLES.includes(value as SignalRole);
}

export function storedThemePreference(): StoredThemePreference {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' || value === 'system'
      ? value
      : 'dark';
  } catch {
    return 'dark';
  }
}

export function resolveTheme(preference: StoredThemePreference): 'dark' | 'light' {
  if (preference !== 'system') return preference;
  return window.matchMedia('(prefers-color-scheme: light)').matches
    ? 'light'
    : 'dark';
}

export function applyThemePreference(preference = storedThemePreference()) {
  const theme = resolveTheme(preference);
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  return theme;
}

export function readSignalRole(search = window.location.search): SignalRole {
  const requested = new URLSearchParams(search).get('role');
  if (isSignalRole(requested)) return requested;

  for (const storage of [window.sessionStorage, window.localStorage]) {
    try {
      const stored = storage.getItem(SIGNAL_ROLE_STORAGE_KEY);
      if (isSignalRole(stored)) return stored;
    } catch {
      // URL state and the Architect default keep the visual handoff usable.
    }
  }
  return 'architect';
}

export function applySignalRole(search = window.location.search): SignalRole {
  const role = readSignalRole(search);
  document.documentElement.dataset.signalRole = role;
  for (const storage of [window.sessionStorage, window.localStorage]) {
    try {
      storage.setItem(SIGNAL_ROLE_STORAGE_KEY, role);
    } catch {
      // Storage can be disabled; the role remains explicit in campaign URLs.
    }
  }
  return role;
}

export function applyStoredAppearance(search = window.location.search) {
  applyThemePreference();
  applySignalRole(search);
}
