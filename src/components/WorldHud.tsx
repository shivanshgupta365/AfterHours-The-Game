import type { HudMetric, WorldCondition } from './types';

export interface WorldHudProps {
  cityName?: string;
  cycleLabel: string;
  condition: WorldCondition;
  connected: boolean;
  onlinePlayers: number;
  metrics: HudMetric[];
  onOpenBriefing?: () => void;
}

const conditionLabels: Record<WorldCondition, string> = {
  stable: 'City stable',
  strained: 'Systems strained',
  critical: 'Critical pressure',
  blackout: 'Blackout active',
};

export function WorldHud({
  cityName = 'Afterhours',
  cycleLabel,
  condition,
  connected,
  onlinePlayers,
  metrics,
  onOpenBriefing,
}: WorldHudProps) {
  return (
    <header className="ah-world-hud">
      <div className="ah-brand-lockup">
        <span className="ah-brand-mark" aria-hidden="true">
          AH
        </span>
        <div>
          <p className="ah-eyebrow">Persistent civic network · {cycleLabel}</p>
          <h1>{cityName}</h1>
        </div>
      </div>

      <dl className="ah-hud-metrics" aria-label="Current city status">
        {metrics.map(metric => (
          <div className={`ah-hud-metric is-${metric.tone ?? 'neutral'}`} key={metric.id}>
            <dt>{metric.label}</dt>
            <dd>
              {metric.value}
              {metric.detail ? <small>{metric.detail}</small> : null}
            </dd>
          </div>
        ))}
      </dl>

      <div className="ah-hud-presence">
        <div
          className={`ah-condition-chip is-${condition}`}
          role="status"
          aria-live="polite"
        >
          <span className="ah-status-light" aria-hidden="true" />
          {conditionLabels[condition]}
        </div>
        <p className="ah-presence-copy">
          <span className={connected ? 'is-connected' : 'is-offline'} aria-hidden="true" />
          {connected ? `${onlinePlayers} ${onlinePlayers === 1 ? 'operator' : 'operators'} online` : 'Reconnecting to city'}
        </p>
        {onOpenBriefing ? (
          <button className="ah-text-button" type="button" onClick={onOpenBriefing}>
            Open briefing
          </button>
        ) : null}
      </div>
    </header>
  );
}
