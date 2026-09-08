import { LogIn, ShieldAlert, WifiOff } from 'lucide-react';

export interface ExitPanelProps {
  reason: 'left' | 'kicked';
  displayName: string;
  connected: boolean;
  returning?: boolean;
  kickedUntil?: Date;
  now: number;
  error?: string;
  onReenter: () => void;
}

function remainingLabel(until: Date | undefined, now: number) {
  if (!until) return undefined;
  const seconds = Math.max(0, Math.ceil((until.getTime() - now) / 1_000));
  if (seconds <= 0) return 'Re-entry is available now.';
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `Re-entry available in ${minutes}:${String(remainder).padStart(2, '0')}.`;
}

export function ExitPanel({
  reason,
  displayName,
  connected,
  returning = false,
  kickedUntil,
  now,
  error,
  onReenter,
}: ExitPanelProps) {
  const kickedRemaining = kickedUntil
    ? kickedUntil.getTime() > now
    : reason === 'kicked';
  const Icon = reason === 'kicked' ? ShieldAlert : WifiOff;

  return (
    <div className="afterhours-app">
      <main className="ah-exit-shell" aria-labelledby="exit-title">
        <div className={`ah-exit-signal is-${reason}`} aria-hidden="true">
          <Icon size={30} />
        </div>
        <p>{reason === 'kicked' ? 'Server access paused' : 'Shift exited safely'}</p>
        <h1 id="exit-title">
          {reason === 'kicked' ? 'You were removed from this shift' : 'You left the night shift'}
        </h1>
        <span>
          {reason === 'kicked'
            ? `${displayName || 'Your operator'} is offline and no longer occupies a live player slot. Your saved progress was not deleted.`
            : `${displayName || 'Your operator'} is offline and the player slot has been released. Your City Credits, reserves, buildings and long-term progress remain saved.`}
        </span>
        {reason === 'kicked' ? (
          <strong className="ah-exit-countdown" role="status">
            {remainingLabel(kickedUntil, now) ?? 'Re-entry is temporarily locked.'}
          </strong>
        ) : null}
        {error ? <p className="ah-exit-error" role="alert">{error}</p> : null}
        <button
          type="button"
          onClick={onReenter}
          disabled={returning || kickedRemaining}
        >
          <LogIn size={16} aria-hidden="true" />
          {returning
            ? connected ? 'Re-entering…' : 'Reconnecting…'
            : connected ? 'Re-enter city' : 'Reconnect and re-enter'}
        </button>
        <small>
          Re-entry resumes this same operator identity. Leaving does not reset the shared city.
        </small>
      </main>
    </div>
  );
}
