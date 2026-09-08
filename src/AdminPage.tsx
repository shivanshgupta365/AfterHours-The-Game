import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { ArrowLeft, LockKeyhole, ShieldAlert, UserMinus } from 'lucide-react';
import { useReducer, useSpacetimeDB, useTable } from 'spacetimedb/react';
import { reducers, tables } from './module_bindings';
import type { WorldEvent } from './module_bindings/types';
import {
  EventFeed,
  OperatorRoster,
  type OperatorPresenceView,
  type WorldEventKind,
  type WorldEventView,
} from './components';
import { AdminAnalyticsPreview, type AdminMetricView } from './routes';

function titleCase(value: string) {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, letter => letter.toUpperCase());
}

function relativeTime(date: Date, now: number) {
  const seconds = Math.max(0, Math.floor((now - date.getTime()) / 1_000));
  if (seconds < 5) return 'now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

function kickRemainingLabel(date: Date, now: number) {
  const seconds = Math.max(0, Math.ceil((date.getTime() - now) / 1_000));
  if (seconds === 0) return 'lock expired';
  if (seconds >= 24 * 60 * 60) {
    const days = Math.floor(seconds / (24 * 60 * 60));
    const hours = Math.floor((seconds % (24 * 60 * 60)) / 3600);
    return `locked ${days}d ${hours}h`;
  }
  if (seconds >= 60 * 60) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return `locked ${hours}h ${minutes}m`;
  }
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `locked ${minutes}:${String(remainder).padStart(2, '0')}`;
}

function classifyEvent(kind: string): WorldEventKind {
  if (kind.includes('blackout')) return 'blackout';
  if (kind.includes('market') || kind.includes('trade')) return 'trade';
  if (kind.includes('building_built')) return 'build';
  if (kind.includes('repair')) return 'repair';
  if (kind.includes('pulse')) return 'pulse';
  if (kind.includes('joined') || kind.includes('reentered')) return 'arrival';
  if (kind.includes('fed')) return 'feed';
  if (kind.includes('powered')) return 'power';
  if (kind.includes('defended')) return 'defend';
  if (kind.includes('sabotage')) return 'sabotage';
  return 'system';
}

function eventTitle(kind: string) {
  const titles: Record<string, string> = {
    world_initialized: 'City simulation online',
    world_tick: 'World state advanced',
    world_pulse: 'Resource pulse resolved',
    player_joined: 'Operator arrived',
    building_built: 'Infrastructure commissioned',
    building_repaired: 'Infrastructure repaired',
    city_fed: 'Supply routed to city',
    city_powered: 'Energy routed to grid',
    district_defended: 'District reinforced',
    blackout_started: 'Blackout detected',
    blackout_contribution: 'Recovery contribution received',
    blackout_continues: 'Blackout unresolved',
    blackout_resolved: 'Grid restored',
    market_buy: 'City Market purchase settled',
    market_sell: 'City Market sale settled',
    trade_created: 'Exchange offer posted',
    trade_accepted: 'Exchange completed',
    trade_cancelled: 'Offer withdrawn',
    trade_expired: 'Offer expired',
    sabotage: 'Infrastructure disrupted',
    player_left: 'Operator left game',
    player_kicked: 'Operator removed',
    player_reentered: 'Operator returned',
  };
  return titles[kind] ?? titleCase(kind);
}

function eventView(event: WorldEvent, now: number): WorldEventView {
  return {
    id: event.id.toString(),
    kind: classifyEvent(event.kind),
    title: eventTitle(event.kind),
    detail: event.message,
    timeLabel: relativeTime(event.createdAt.toDate(), now),
  };
}

export default function AdminPage({ metrics = [] }: { metrics?: readonly AdminMetricView[] }) {
  const connection = useSpacetimeDB();
  const [players, playersReady] = useTable(tables.adminOperatorRoster);
  const [adminEvents, eventsReady] = useTable(tables.adminEventLog);
  const [adminAccessRows, accessReady] = useTable(tables.myAdminAccess);
  const unlockAdmin = useReducer(reducers.unlockAdmin);
  const lockAdmin = useReducer(reducers.lockAdmin);
  const kickPlayer = useReducer(reducers.kickPlayer);
  const [now, setNow] = useState(() => Date.now());
  const [password, setPassword] = useState('');
  const [requestPending, setRequestPending] = useState(false);
  const [requestError, setRequestError] = useState<string>();
  const [kickCandidate, setKickCandidate] =
    useState<OperatorPresenceView>();
  const [kickPendingId, setKickPendingId] = useState<string>();
  const [kickFeedback, setKickFeedback] = useState<string>();
  const [kickError, setKickError] = useState<string>();
  const [kickDuration, setKickDuration] = useState<'temporary' | 'extended'>('temporary');
  const kickDialogRef = useRef<HTMLElement>(null);
  const kickPriorFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!kickCandidate || kickPendingId) return;
    const closeConfirmation = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setKickCandidate(undefined);
      setKickError(undefined);
    };
    window.addEventListener('keydown', closeConfirmation);
    return () => window.removeEventListener('keydown', closeConfirmation);
  }, [kickCandidate, kickPendingId]);

  useEffect(() => {
    if (!kickCandidate) return;
    kickPriorFocusRef.current = document.activeElement as HTMLElement | null;
    return () => kickPriorFocusRef.current?.focus({ preventScroll: true });
  }, [kickCandidate?.id]);

  const handleKickDialogKeyDown = (
    event: ReactKeyboardEvent<HTMLElement>,
  ) => {
    if (event.key !== 'Tab') return;
    const buttons = Array.from(
      kickDialogRef.current?.querySelectorAll<HTMLButtonElement>(
        'button:not(:disabled)',
      ) ?? [],
    );
    if (!buttons.length) return;
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const identityHex = connection.identity?.toHexString();
  const adminAccess = adminAccessRows.find(
    row => row.identity.toHexString() === identityHex,
  ) ?? adminAccessRows[0];
  const authorized = Boolean(adminAccess?.authorized);
  const operators = useMemo<OperatorPresenceView[]>(
    () =>
      [...players]
        .sort((left, right) => {
          if (left.online !== right.online) return left.online ? -1 : 1;
          return left.displayName.localeCompare(right.displayName);
        })
        .map(player => {
          const key = player.identity.toHexString();
          const protectionEnds = player.protectionUntil.toDate().getTime();
          return {
            id: key,
            displayName: player.displayName,
            role: titleCase(player.role),
            online: player.online,
            isSelf: key === identityHex,
            lastSeenLabel: relativeTime(player.lastSeenAt.toDate(), now),
            credits: player.credits,
            legacy: player.legacy,
            reputation: player.reputation,
            heat: player.heat,
            protectionLabel:
              protectionEnds > now
                ? `${Math.ceil((protectionEnds - now) / 1_000)}s protection`
                : undefined,
            accessState:
              player.accessState === 'left' || player.accessState === 'kicked'
                ? player.accessState
                : 'active',
            accessDetail:
              player.accessState === 'kicked'
                ? player.kickedUntil
                  ? kickRemainingLabel(player.kickedUntil.toDate(), now)
                  : 're-entry locked'
                : undefined,
          };
        }),
    [identityHex, now, players],
  );

  const events = useMemo(
    () =>
      [...adminEvents]
        .sort((left, right) => (left.id > right.id ? -1 : 1))
        .map(event => eventView(event, now)),
    [adminEvents, now],
  );

  const subscriptionsReady =
    accessReady &&
    playersReady &&
    eventsReady;
  const statusLabel = connection.connectionError
    ? `Connection error: ${connection.connectionError.message}`
    : authorized && connection.isActive && subscriptionsReady
      ? `Live · ${events.length} events · ${operators.filter(item => item.online).length} operators online`
    : connection.isActive
        ? authorized
          ? 'Authorized · synchronizing protected subscriptions'
          : 'Connected · admin password required'
        : 'Connecting to SpacetimeDB';

  const lockedUntil = adminAccess?.lockedUntil?.toDate().getTime();
  const isRateLimited = Boolean(lockedUntil && lockedUntil > now);
  const accessFeedback = requestError
    ?? (isRateLimited && lockedUntil
      ? `Access is temporarily locked. Try again in ${Math.ceil((lockedUntil - now) / 1_000)} seconds.`
      : adminAccess?.lastResult === 'denied'
        ? 'Password was not accepted.'
        : adminAccess?.lastResult === 'expired'
          ? 'The previous admin session expired. Enter the password again.'
          : adminAccess?.lastResult === 'locked'
            ? 'The admin session is locked.'
            : undefined);

  async function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password || requestPending || !connection.isActive || isRateLimited) {
      return;
    }
    setRequestPending(true);
    setRequestError(undefined);
    try {
      await unlockAdmin({ password });
      setPassword('');
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : String(error));
    } finally {
      setRequestPending(false);
    }
  }

  async function handleLock() {
    if (requestPending || !connection.isActive) return;
    setRequestPending(true);
    setRequestError(undefined);
    try {
      await lockAdmin();
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : String(error));
    } finally {
      setRequestPending(false);
    }
  }

  async function handleKick() {
    if (!kickCandidate || kickPendingId || !connection.isActive || !authorized) {
      return;
    }
    const target = players.find(
      player => player.identity.toHexString() === kickCandidate.id,
    );
    if (!target) {
      setKickError('That operator is no longer in the roster.');
      setKickCandidate(undefined);
      return;
    }

    setKickPendingId(kickCandidate.id);
    setKickError(undefined);
    setKickFeedback(undefined);
    try {
      await kickPlayer({ playerIdentity: target.identity, duration: kickDuration });
      setKickFeedback(
        `${kickCandidate.displayName} was removed for ${kickDuration === 'extended' ? '3 days' : '15 minutes'}. Their saved progress was preserved.`,
      );
      setKickCandidate(undefined);
    } catch (error) {
      setKickError(error instanceof Error ? error.message : String(error));
    } finally {
      setKickPendingId(undefined);
    }
  }

  return (
    <div className="afterhours-app is-living-city ah-admin-page">
      <main className="ah-admin-shell">
        <header className="ah-admin-header">
          <div>
            <p>Afterhours operations</p>
            <h1>Admin game log</h1>
            <span>
              Password-gated player controls and activity supplied by protected
              SpacetimeDB admin views.
            </span>
          </div>
          <a className="ah-admin-return" href="/">
            <ArrowLeft size={16} aria-hidden="true" /> Return to game
          </a>
        </header>

        <p
          className={`ah-admin-status${authorized && connection.isActive ? ' is-live' : ''}`}
          role="status"
        >
          <i aria-hidden="true" /> {statusLabel}
        </p>

        {!connection.isActive || !accessReady ? (
          <section className="ah-admin-access-gate" aria-live="polite">
            <LockKeyhole size={26} aria-hidden="true" />
            <h2>Synchronizing admin access</h2>
            <span>The authoritative access record is loading from SpacetimeDB.</span>
          </section>
        ) : authorized ? (
          <>
            <div className="ah-admin-sessionbar">
              <div>
                <strong>Protected event subscription active</strong>
                <span>
                  {adminAccess?.expiresAt
                    ? `Session expiry ${adminAccess.expiresAt.toDate().toLocaleString()}`
                    : 'Session expiry is managed by SpacetimeDB'}
                </span>
              </div>
              <button
                type="button"
                disabled={requestPending}
                onClick={() => void handleLock()}
              >
                <LockKeyhole size={15} aria-hidden="true" />
                {requestPending ? 'Locking…' : 'Lock / logout'}
              </button>
            </div>
            {requestError ? (
              <p className="ah-admin-access-feedback is-error" role="alert">
                {requestError}
              </p>
            ) : null}
            {kickFeedback ? (
              <p className="ah-admin-operation-feedback" role="status">
                {kickFeedback}
              </p>
            ) : null}
            {kickError && !kickCandidate ? (
              <p className="ah-admin-operation-feedback is-error" role="alert">
                {kickError}
              </p>
            ) : null}
            <AdminAnalyticsPreview metrics={metrics} />
            <div className="ah-admin-grid ah-game-drawer-content">
              <OperatorRoster
                operators={operators}
                kickPendingId={kickPendingId}
                onKickRequest={operator => {
                  setKickError(undefined);
                  setKickDuration('temporary');
                  setKickCandidate(operator);
                }}
              />
              <EventFeed
                events={events}
                live={connection.isActive && eventsReady}
                maxItems={100}
                title="WorldEvent log"
              />
            </div>
            {kickCandidate ? (
              <div className="ah-admin-confirm-layer" role="presentation">
                <section
                  className="ah-admin-confirm"
                  role="alertdialog"
                  aria-modal="true"
                  aria-labelledby="kick-player-title"
                  aria-describedby="kick-player-description"
                  ref={kickDialogRef}
                  onKeyDown={handleKickDialogKeyDown}
                >
                  <ShieldAlert size={24} aria-hidden="true" />
                  <p>Player access control</p>
                  <h2 id="kick-player-title">Kick {kickCandidate.displayName}?</h2>
                  <span id="kick-player-description">
                    This immediately releases their live slot and blocks re-entry
                    for the selected duration. Their operator, City Credits, reserves, buildings and
                    long-term progress will not be deleted.
                  </span>
                  <fieldset className="ah-admin-kick-duration">
                    <legend>Re-entry lock</legend>
                    <label>
                      <input
                        type="radio"
                        name="kick-duration"
                        value="temporary"
                        checked={kickDuration === 'temporary'}
                        onChange={() => setKickDuration('temporary')}
                      />
                      <span><b>15 minutes</b><small>Immediate cool-off</small></span>
                    </label>
                    <label>
                      <input
                        type="radio"
                        name="kick-duration"
                        value="extended"
                        checked={kickDuration === 'extended'}
                        onChange={() => setKickDuration('extended')}
                      />
                      <span><b>3 days</b><small>Extended safety lock</small></span>
                    </label>
                  </fieldset>
                  {kickError ? <strong role="alert">{kickError}</strong> : null}
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setKickCandidate(undefined);
                        setKickError(undefined);
                      }}
                      disabled={Boolean(kickPendingId)}
                      autoFocus
                    >
                      Cancel
                    </button>
                    <button
                      className="is-danger"
                      type="button"
                      onClick={() => void handleKick()}
                      disabled={Boolean(kickPendingId)}
                    >
                      <UserMinus size={15} aria-hidden="true" />
                      {kickPendingId ? 'Kicking…' : `Lock for ${kickDuration === 'extended' ? '3 days' : '15 minutes'}`}
                    </button>
                  </div>
                </section>
              </div>
            ) : null}
          </>
        ) : (
          <section className="ah-admin-access-gate">
            <LockKeyhole size={26} aria-hidden="true" />
            <p>Restricted route</p>
            <h2>Enter admin password</h2>
            <span>
              The password is verified by a SpacetimeDB reducer. Event rows are
              not exposed to this identity until access is granted.
            </span>
            <form onSubmit={event => void handleUnlock(event)}>
              <label htmlFor="admin-password">Password</label>
              <input
                id="admin-password"
                type="password"
                value={password}
                autoComplete="current-password"
                autoFocus
                disabled={requestPending || isRateLimited}
                onChange={event => setPassword(event.target.value)}
              />
              <button
                type="submit"
                disabled={
                  !password ||
                  requestPending ||
                  isRateLimited ||
                  !connection.isActive
                }
              >
                {requestPending ? 'Checking…' : 'Unlock log'}
              </button>
            </form>
            {accessFeedback ? (
              <p className="ah-admin-access-feedback" role="alert">
                {accessFeedback}
              </p>
            ) : null}
            {adminAccess && adminAccess.failedAttempts > 0 ? (
              <small>
                {adminAccess.failedAttempts} failed{' '}
                {adminAccess.failedAttempts === 1 ? 'attempt' : 'attempts'} recorded
              </small>
            ) : null}
          </section>
        )}
      </main>
    </div>
  );
}
