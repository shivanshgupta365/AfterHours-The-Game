import { useMemo } from 'react';
import type { OperatorPresenceView } from './types';
import './OperatorLeaderboard.css';

export interface OperatorLeaderboardEntry extends OperatorPresenceView {
  /** Optional authoritative location copy supplied by the integrating view. */
  homeLabel?: string;
}

export interface OperatorLeaderboardProps {
  operators: readonly OperatorLeaderboardEntry[];
}

function normalizedCallsign(operator: OperatorLeaderboardEntry) {
  return operator.displayName.trim().toLocaleLowerCase('en-US');
}

function compareOperators(
  left: OperatorLeaderboardEntry,
  right: OperatorLeaderboardEntry,
) {
  if (left.legacy !== right.legacy) return right.legacy - left.legacy;
  if (left.reputation !== right.reputation) {
    return right.reputation - left.reputation;
  }

  const leftCallsign = normalizedCallsign(left);
  const rightCallsign = normalizedCallsign(right);
  if (leftCallsign < rightCallsign) return -1;
  if (leftCallsign > rightCallsign) return 1;
  if (left.displayName < right.displayName) return -1;
  if (left.displayName > right.displayName) return 1;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

function formatStanding(value: number) {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(
    value,
  );
}

export function OperatorLeaderboard({
  operators,
}: OperatorLeaderboardProps) {
  const rankedOperators = useMemo(
    () => [...operators].sort(compareOperators).slice(0, 10),
    [operators],
  );
  const onlineCount = rankedOperators.filter(operator => operator.online).length;

  return (
    <section
      className="ah-panel ah-operator-leaderboard"
      aria-labelledby="operator-leaderboard-title"
    >
      <header className="ah-leaderboard-heading">
        <div>
          <p className="ah-leaderboard-kicker">City standings · top 10</p>
          <h2 id="operator-leaderboard-title">Operator leaderboard</h2>
        </div>
        <span className="ah-leaderboard-live" aria-label={`${onlineCount} online`}>
          <i aria-hidden="true" />
          {onlineCount} online
        </span>
      </header>

      <p className="ah-leaderboard-rule">
        Ranked by Legacy, then Reputation. Callsign breaks a tie.
      </p>

      {rankedOperators.length ? (
        <ol className="ah-leaderboard-list" aria-label="Operator standings">
          {rankedOperators.map((operator, index) => {
            const rank = index + 1;
            return (
              <li
                className={`${rank <= 3 ? 'is-podium' : ''}${operator.isSelf ? ' is-self' : ''}`}
                key={operator.id}
                aria-current={operator.isSelf ? 'true' : undefined}
              >
                <span className="ah-leaderboard-rank" aria-label={`Rank ${rank}`}>
                  <small>#</small>
                  {rank.toString().padStart(2, '0')}
                </span>

                <div className="ah-leaderboard-operator">
                  <strong>
                    {operator.displayName}
                    {operator.isSelf ? <em>You</em> : null}
                  </strong>
                  <p>
                    <span>{operator.role}</span>
                    {operator.homeLabel ? (
                      <>
                        <i aria-hidden="true">·</i>
                        <span>Home {operator.homeLabel}</span>
                      </>
                    ) : null}
                    <i aria-hidden="true">·</i>
                    <span
                      className={operator.online ? 'is-online' : undefined}
                    >
                      <b aria-hidden="true" />
                      {operator.online ? 'Online' : operator.lastSeenLabel}
                    </span>
                  </p>
                </div>

                <dl className="ah-leaderboard-score">
                  <div>
                    <dt>Legacy</dt>
                    <dd>{formatStanding(operator.legacy)}</dd>
                  </div>
                  <div>
                    <dt>Reputation</dt>
                    <dd>{formatStanding(operator.reputation)}</dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="ah-leaderboard-empty">
          No operator standings are available yet.
        </p>
      )}
    </section>
  );
}
