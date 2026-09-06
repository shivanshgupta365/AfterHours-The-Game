import {
  ChevronDown,
  Radio,
} from 'lucide-react';
import type { HudMetric, OperatorEconomyView, OperatorProfile } from './types';

export interface CityHeaderProps {
  cycleLabel: string;
  connected: boolean;
  metrics: HudMetric[];
  profile: OperatorProfile;
  homeTileId: number;
  economy?: OperatorEconomyView;
  profileOpen: boolean;
  onToggleProfile: () => void;
}

function titleRole(role: OperatorProfile['role']) {
  const labels: Record<OperatorProfile['role'], string> = {
    gridkeeper: 'Gridkeeper',
    builder: 'Builder',
    quartermaster: 'Quartermaster',
    medic: 'Medic',
    watch: 'Night Watch',
  };
  return labels[role];
}

function crestLabel(crest: OperatorProfile['crest']) {
  if (crest === 'aid') return '+';
  if (crest === 'arc') return '∩';
  return '⬡';
}

export function CityHeader({
  cycleLabel,
  connected,
  metrics,
  profile,
  homeTileId,
  economy,
  profileOpen,
  onToggleProfile,
}: CityHeaderProps) {
  return (
    <header className="ah-city-header">
      <div className="ah-city-brand">
        <span className="ah-city-brand-mark" aria-hidden="true" />
        <div>
          <strong>Afterhours</strong>
          <span>Living Night City · {cycleLabel}</span>
        </div>
      </div>

      <dl className="ah-city-metrics" aria-label="Live city status">
        {metrics.map(metric => (
          <div className={`is-${metric.tone ?? 'neutral'}`} key={metric.id}>
            <dt>{metric.label}</dt>
            <dd>
              {metric.value}
              {metric.detail ? <small>{metric.detail}</small> : null}
            </dd>
          </div>
        ))}
      </dl>

      <button
        className="ah-profile-chip"
        type="button"
        aria-expanded={profileOpen}
        aria-controls="operator-profile-drawer"
        onClick={onToggleProfile}
      >
        <span
          className="ah-profile-crest"
          style={{ '--operator-color': profile.suitColor } as React.CSSProperties}
          aria-hidden="true"
        >
          {crestLabel(profile.crest)}
        </span>
        <span className="ah-profile-copy">
          <strong>{profile.callsign}</strong>
          <small>
            {titleRole(profile.role)} · S{String(homeTileId).padStart(2, '0')}
          </small>
          {economy ? (
            <span className="ah-profile-economy">
              <b aria-label={`${economy.credits.toLocaleString()} US dollars`}>
                ${economy.credits.toLocaleString()}
              </b>
              <b>LEG {economy.legacy}</b>
              <b>HEAT {economy.heat}</b>
            </span>
          ) : null}
          <span className={`ah-profile-presence${connected ? ' is-online' : ''}`}>
            <Radio size={10} aria-hidden="true" />
            {connected ? 'Identity synchronized' : 'Synchronizing identity'}
          </span>
        </span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
    </header>
  );
}
