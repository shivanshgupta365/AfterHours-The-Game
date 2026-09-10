import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import {
  applyThemePreference,
  resolveTheme,
  storedThemePreference,
  THEME_STORAGE_KEY,
} from '../lib/appearance';

export type ThemePreference = 'dark' | 'light' | 'system';

export function ThemeToggle({
  compact = false,
  preference,
  onPreferenceChange,
}: {
  compact?: boolean;
  preference?: ThemePreference;
  onPreferenceChange?: (preference: ThemePreference) => void;
}) {
  const [localPreference, setLocalPreference] = useState<ThemePreference>(storedThemePreference);
  const activePreference = preference ?? localPreference;
  const [theme, setTheme] = useState(() => resolveTheme(activePreference));

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      const next = applyThemePreference(activePreference);
      setTheme(next);
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [activePreference]);

  function toggleTheme() {
    const next: ThemePreference = theme === 'dark' ? 'light' : 'dark';
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // The visible theme still changes when persistent storage is unavailable.
    }
    applyThemePreference(next);
    setLocalPreference(next);
    onPreferenceChange?.(next);
  }

  return (
    <button
      className={`ah-theme-toggle${compact ? ' is-compact' : ''}`}
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
      title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
    >
      {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
      {compact ? null : <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>}
    </button>
  );
}
