export interface PulseCountdownProps {
  secondsRemaining: number;
  totalSeconds?: number;
  sequenceNumber?: number;
  lastRoll?: number;
  paused?: boolean;
}

export function PulseCountdown({
  secondsRemaining,
  totalSeconds = 45,
  sequenceNumber,
  lastRoll,
  paused = false,
}: PulseCountdownProps) {
  const safeTotal = Math.max(1, totalSeconds);
  const safeRemaining = Math.min(safeTotal, Math.max(0, secondsRemaining));
  const progress = Math.round(((safeTotal - safeRemaining) / safeTotal) * 100);
  const displaySeconds = Math.ceil(safeRemaining);

  return (
    <section className={`ah-pulse-card${paused ? ' is-paused' : ''}`} aria-labelledby="pulse-title">
      <div className="ah-panel-heading ah-pulse-heading">
        <div>
          <p className="ah-kicker">Global event clock</p>
          <h2 id="pulse-title">World pulse</h2>
        </div>
        {sequenceNumber !== undefined ? (
          <span className="ah-sequence">SEQ {String(sequenceNumber).padStart(4, '0')}</span>
        ) : null}
      </div>

      <div className="ah-pulse-readout">
        <div className="ah-pulse-dial" style={{ '--pulse-progress': `${progress}%` } as React.CSSProperties}>
          <span className="ah-pulse-dial-sweep" aria-hidden="true" />
          <strong role="timer" aria-live="polite">
            {paused ? '—' : displaySeconds}
          </strong>
          <small>{paused ? 'SYNCING' : 'SECONDS'}</small>
        </div>
        <div className="ah-pulse-copy">
          <p>{paused ? 'Pulse clock is waiting for the authoritative world state.' : 'All numbered districts resolve together.'}</p>
          {lastRoll !== undefined ? (
            <span>
              Last roll <b>{lastRoll}</b>
            </span>
          ) : (
            <span>Awaiting first roll</span>
          )}
        </div>
      </div>

      <div className="ah-progress-track" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>
    </section>
  );
}
