import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export type ThemePreference = 'dark' | 'light' | 'system';

const STORAGE_KEY = 'afterhours-theme';

function storedTheme(): ThemePreference {
  const value = window.localStorage.getItem(STORAGE_KEY);
  return value === 'light' || value === 'dark' || value === 'system'
    ? value
    : 'system';
}

function resolvedTheme(preference: ThemePreference) {
  if (preference !== 'system') return preference;
  return window.matchMedia('(prefers-color-scheme: light)').matches
    ? 'light'
    : 'dark';
}

export function ThemeToggle({
  compact = false,
  preference,
  onPreferenceChange,
}: {
  compact?: boolean;
  preference?: ThemePreference;
  onPreferenceChange?: (preference: ThemePreference) => void;
}) {
  const [localPreference, setLocalPreference] = useState<ThemePreference>(storedTheme);
  const activePreference = preference ?? localPreference;
  const [theme, setTheme] = useState(() => resolvedTheme(activePreference));

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      const next = resolvedTheme(activePreference);
      document.documentElement.dataset.theme = next;
      document.documentElement.style.colorScheme = next;
      setTheme(next);
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [activePreference]);

  function toggleTheme() {
    const next: ThemePreference = theme === 'dark' ? 'light' : 'dark';
    window.localStorage.setItem(STORAGE_KEY, next);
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
