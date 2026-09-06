import type { FormEvent } from 'react';

export interface JoinPanelProps {
  callsign: string;
  onCallsignChange: (callsign: string) => void;
  onJoin: () => void;
  isConnected: boolean;
  isJoining?: boolean;
  error?: string;
  returningIdentity?: string;
  isResuming?: boolean;
  isIdentityRecovery?: boolean;
  persistentStorageAvailable?: boolean;
}

export function JoinPanel({
  callsign,
  onCallsignChange,
  onJoin,
  isConnected,
  isJoining = false,
  error,
  returningIdentity,
  isResuming = false,
  isIdentityRecovery = false,
  persistentStorageAvailable = true,
}: JoinPanelProps) {
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (callsign.trim() && isConnected && !isJoining) onJoin();
  };

  return (
    <section className="ah-join" aria-labelledby="join-title">
      <div className="ah-join-grid" aria-hidden="true" />
      <div className="ah-join-signal" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="ah-join-copy">
        <p className="ah-eyebrow">City link · Identity channel</p>
        <h1 id="join-title">
          {isResuming
            ? 'Restoring your night shift.'
            : 'The city kept moving without you.'}
        </h1>
        <p>
          {isResuming
            ? isIdentityRecovery
              ? 'Your saved SpacetimeDB identity is reconnecting to the persistent city. No callsign is required again.'
              : 'Your saved callsign is opening with a new SpacetimeDB identity because no recoverable identity token was found.'
            : 'Take a callsign, claim your cache, and enter the shared night shift. Every action becomes part of the same persistent city.'}
        </p>
      </div>

      {isResuming ? (
        <div className="ah-join-form ah-session-resume" aria-live="polite" aria-busy="true">
          <label>Returning operator</label>
          <div className="ah-input-wrap" aria-label={`Restoring ${callsign || 'saved operator'}`}>
            <span aria-hidden="true">ID</span>
            <strong>{callsign || 'Saved operator'}</strong>
          </div>
          <p className="ah-field-note">
            {isIdentityRecovery ? 'Identity recovered' : 'New identity assigned'}
            {returningIdentity ? ` · ${returningIdentity}` : ''}. Synchronizing city state…
          </p>
          <button className="ah-primary-button" type="button" disabled>
            <span>Restoring saved shift…</span>
            <b aria-hidden="true">↻</b>
          </button>
        </div>
      ) : (
      <form className="ah-join-form" onSubmit={handleSubmit}>
        <label htmlFor="callsign">Operator callsign</label>
        <div className="ah-input-wrap">
          <span aria-hidden="true">ID</span>
          <input
            id="callsign"
            name="callsign"
            type="text"
            value={callsign}
            onChange={event => onCallsignChange(event.target.value)}
            autoComplete="nickname"
            maxLength={24}
            placeholder="e.g. Nightshifter"
            aria-describedby={error ? 'join-error' : 'callsign-hint'}
            disabled={isJoining}
            required
          />
        </div>
        <p id="callsign-hint" className="ah-field-note">
          {!persistentStorageAvailable
            ? 'Browser storage is blocked. This identity lasts only for this open session.'
            : returningIdentity
              ? `New identity · ${returningIdentity}. Private windows, cleared site data, or a different browser cannot recover an earlier anonymous identity.`
              : 'This browser and URL will resume automatically. Private windows or cleared site data create a new anonymous identity.'}
        </p>
        {error ? (
          <p className="ah-form-error" id="join-error" role="alert">
            {error}
          </p>
        ) : null}
        <button
          className="ah-primary-button"
          type="submit"
          disabled={!callsign.trim() || !isConnected || isJoining}
        >
          <span>{isJoining ? 'Opening channel…' : isConnected ? 'Enter the city' : 'Waiting for network'}</span>
          <b aria-hidden="true">↗</b>
        </button>
      </form>
      )}

      <footer className="ah-join-footer">
        <span><i className={isConnected ? 'is-live' : ''} /> {isConnected ? 'Main grid reachable' : 'City link unavailable'}</span>
        <span>Persistent world · Real-time civic co-op</span>
      </footer>
    </section>
  );
}
