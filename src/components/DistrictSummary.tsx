import { Boxes, Building2, MapPin, ShieldAlert } from 'lucide-react';
import {
  RESOURCE_CODES,
  type HexTileView,
} from './types';

export interface DistrictSummaryProps {
  tiles: readonly HexTileView[];
  tile?: HexTileView;
  homeTileId: number;
  viewMode: 'tactical' | 'street';
  onSelectTile: (tileId: string) => void;
  onToggleView: () => void;
  onOpenActions: () => void;
}

export function DistrictSummary({
  tiles,
  tile,
  homeTileId,
  viewMode,
  onSelectTile,
  onToggleView,
  onOpenActions,
}: DistrictSummaryProps) {
  if (!tile) return null;
  const isHome = Number(tile.id) === homeTileId;
  const viewLabel =
    viewMode === 'street' ? 'Tactical city' : 'Street view';
  const integrity = tile.building ? Math.max(0, Math.min(100, tile.buildingHealth ?? 100)) : 0;
  const capacity = tile.structureCapacity > 0
    ? Math.max(0, Math.min(100, (tile.structureCount / tile.structureCapacity) * 100))
    : 0;

  return (
    <aside className="ah-district-summary" aria-label="Selected district">
      <div className="ah-district-heading">
        <span className={`ah-district-number is-${tile.resource}`}>
          {String(tile.id).padStart(2, '0')}
        </span>
        <div>
          <h2>{tile.label}</h2>
          <p>
            {tile.district} ward ·{' '}
            {isHome ? 'your home district' : `${RESOURCE_CODES[tile.resource]} district`}
          </p>
        </div>
        <span className={`ah-district-state${tile.isDisabled ? ' is-offline' : ''}`}>
          <i /> {tile.isDisabled ? 'Offline' : 'Live'}
        </span>
      </div>

      <label htmlFor="district-selector">Selected district</label>
      <select
        id="district-selector"
        value={tile.id}
        onChange={event => onSelectTile(event.target.value)}
      >
        {tiles.map(item => (
          <option key={item.id} value={item.id}>
            {String(item.id).padStart(2, '0')} · {item.label} ·{' '}
            {item.isDisabled ? 'offline' : item.building ?? 'open site'}
          </option>
        ))}
      </select>

      <dl>
        <div>
          <dt>
            <Building2 size={11} /> Structure
          </dt>
          <dd>
            {tile.building ??
              (tile.resource === 'civic' ? 'Protected' : 'Vacant permit')}
          </dd>
        </div>
        <div>
          <dt>
            <ShieldAlert size={11} /> Integrity
          </dt>
          <dd>
            {tile.building ? `${tile.buildingHealth ?? 100}%` : '—'}
          </dd>
          <span className="ah-district-meter" role="progressbar" aria-label="Structure integrity" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(integrity)}><i style={{ width: `${integrity}%` }} /></span>
        </div>
        <div>
          <dt>
            <MapPin size={11} /> Pulse
          </dt>
          <dd>{tile.pulseNumber ? String(tile.pulseNumber).padStart(2, '0') : 'CORE'}</dd>
        </div>
        <div>
          <dt>
            <Boxes size={11} /> Capacity
          </dt>
          <dd>
            {tile.resource === 'civic'
              ? 'Protected core'
              : `${tile.structureCount} / ${tile.structureCapacity} assets`}
          </dd>
          <span className="ah-district-meter" role="progressbar" aria-label="District asset capacity" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(capacity)}><i style={{ width: `${capacity}%` }} /></span>
        </div>
      </dl>

      {tile.alert ? <p className="ah-district-alert">{tile.alert}</p> : null}

      <div className="ah-district-actions">
        <button type="button" onClick={onOpenActions}>
          District actions
        </button>
        <button className="is-primary" type="button" onClick={onToggleView}>
          <kbd>E</kbd> {viewLabel}
        </button>
      </div>
      <small>Camera layer only · your civic move stays available</small>
    </aside>
  );
}
