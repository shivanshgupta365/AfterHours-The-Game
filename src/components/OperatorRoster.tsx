import type { OperatorPresenceView } from './types';
import { UserMinus } from 'lucide-react';

export interface OperatorRosterProps {
  operators: readonly OperatorPresenceView[];
  kickPendingId?: string;
  onKickRequest?: (operator: OperatorPresenceView) => void;
}

export function OperatorRoster({
  operators,
  kickPendingId,
  onKickRequest,
}: OperatorRosterProps) {
  return (
    <section className="ah-panel ah-operator-roster" aria-labelledby="operator-roster-title">
      <div className="ah-panel-heading">
        <div>
          <p className="ah-kicker">Shared city presence · max 10</p>
          <h2 id="operator-roster-title">Operators</h2>
        </div>
        <span className="ah-live-label is-live"><i /> {operators.filter(item => item.online).length} live</span>
      </div>
      {operators.length ? (
        <ol className="ah-operator-list">
          {operators.slice(0, 10).map(operator => (
            <li className={`${operator.online ? 'is-online' : ''}${operator.isSelf ? ' is-self' : ''}${onKickRequest ? ' has-admin-action' : ''}`} key={operator.id}>
              <span className="ah-operator-signal" aria-hidden="true" />
              <div className="ah-operator-copy">
                <strong>{operator.displayName}{operator.isSelf ? ' · you' : ''}</strong>
                <small>
                  {operator.role} ·{' '}
                  {operator.accessState === 'kicked'
                    ? operator.accessDetail ?? 'removed'
                    : operator.accessState === 'left'
                      ? 'left game'
                      : operator.online
                        ? 'online'
                        : operator.lastSeenLabel}
                </small>
              </div>
              <dl>
                <div><dt>LEG</dt><dd>{operator.legacy}</dd></div>
                <div><dt>REP</dt><dd>{operator.reputation}</dd></div>
                <div><dt>HEAT</dt><dd>{operator.heat}</dd></div>
              </dl>
              {onKickRequest ? (
                <button
                  className="ah-admin-kick-button"
                  type="button"
                  onClick={() => onKickRequest(operator)}
                  disabled={
                    Boolean(kickPendingId) ||
                    operator.isSelf ||
                    operator.accessState === 'kicked'
                  }
                  aria-label={
                    operator.isSelf
                      ? `${operator.displayName} is the current admin operator`
                      : operator.accessState === 'kicked'
                        ? `${operator.displayName} is already locked from re-entry`
                        : `Kick ${operator.displayName} from the game`
                  }
                >
                  <UserMinus size={14} aria-hidden="true" />
                  {kickPendingId === operator.id
                    ? 'Kicking…'
                    : operator.isSelf
                      ? 'You'
                      : operator.accessState === 'kicked'
                        ? 'Locked'
                        : 'Kick'}
                </button>
              ) : null}
            </li>
          ))}
        </ol>
      ) : <p className="ah-no-offers">No operator presence is available yet.</p>}
    </section>
  );
}
