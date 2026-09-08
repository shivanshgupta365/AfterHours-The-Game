import { ChevronDown, Cross, Hexagon, Radio, Waves } from 'lucide-react';
import type { HudMetric, OperatorEconomyView, OperatorProfile } from './types';
import { BrandLockup } from './BrandLockup';
import { ThemeToggle, type ThemePreference } from './ThemeToggle';

export interface CityHeaderProps {
  cycleLabel: string;
  connected: boolean;
  metrics: HudMetric[];
  profile: OperatorProfile;
  homeTileId: number;
  economy?: OperatorEconomyView;
  characterLabel?: string;
  profileOpen: boolean;
  onToggleProfile: () => void;
  themePreference?: ThemePreference;
  onThemePreferenceChange?: (preference: ThemePreference) => void;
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

function metricProgress(metric: HudMetric) {
  if (metric.progress !== undefined) {
    return Math.max(0, Math.min(100, metric.progress));
  }
  const current = Number(metric.value.replace(/[^0-9.-]/g, ''));
  if (!Number.isFinite(current) || metric.id === 'age') return undefined;
  if (metric.id === 'population') {
    const capacity = Number(metric.detail?.replace(/[^0-9.-]/g, ''));
    return capacity > 0 ? Math.min(100, (current / capacity) * 100) : 0;
  }
  return Math.max(0, Math.min(100, current));
}

function CrestIcon({ crest }: { crest: OperatorProfile['crest'] }) {
  if (crest === 'aid') return <Cross size={17} aria-hidden="true" />;
  if (crest === 'arc') return <Waves size={17} aria-hidden="true" />;
  return <Hexagon size={17} aria-hidden="true" />;
}

export function CityHeader({
  cycleLabel,
  connected,
  metrics,
  profile,
  homeTileId,
  economy,
  characterLabel,
  profileOpen,
  onToggleProfile,
  themePreference,
  onThemePreferenceChange,
}: CityHeaderProps) {
  return (
    <header className="ah-city-header">
      <div className="ah-city-brand">
        <BrandLockup subtitle={`Living Night City · ${cycleLabel}`} />
      </div>

      <dl className="ah-city-metrics" aria-label="Live city status">
        {metrics.map(metric => {
          const progress = metricProgress(metric);
          return (
            <div className={`is-${metric.tone ?? 'neutral'}`} key={metric.id}>
              <dt>{metric.label}</dt>
              <dd>
                {metric.value}
                {metric.detail ? <small>{metric.detail}</small> : null}
              </dd>
              {progress === undefined ? null : (
                <span
                  className="ah-city-metric-bar"
                  role="progressbar"
                  aria-label={metric.progressLabel ?? metric.label}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress)}
                >
                  <i style={{ width: `${progress}%` }} />
                </span>
              )}
            </div>
          );
        })}
      </dl>

      <div className="ah-city-tools">
        <ThemeToggle
          compact
          preference={themePreference}
          onPreferenceChange={onThemePreferenceChange}
        />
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
            <CrestIcon crest={profile.crest} />
          </span>
          <span className="ah-profile-copy">
            <strong>{profile.callsign}</strong>
            <small>
              {characterLabel ?? titleRole(profile.role)} · S{String(homeTileId).padStart(2, '0')}
            </small>
            {economy ? (
              <span className="ah-profile-economy">
                <b aria-label={`${economy.credits.toLocaleString()} City Credits`}>
                  {economy.credits.toLocaleString()} CR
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
      </div>
    </header>
  );
}
