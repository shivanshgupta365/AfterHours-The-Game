import type { KeyboardEvent } from 'react';
import { RESOURCE_CODES, RESOURCE_LABELS, type HexTileView } from './types';

export interface HexBoardProps {
  tiles: HexTileView[];
  selectedTileId?: string;
  blackoutDistrict?: string;
  onSelectTile?: (tile: HexTileView) => void;
  ariaLabel?: string;
}

const HEX_SIZE = 56;
const HEX_RADIUS = 51;
const HEX_POINTS = Array.from({ length: 6 }, (_, index) => {
  const angle = ((index * 60 - 30) * Math.PI) / 180;
  return `${Math.cos(angle) * HEX_RADIUS},${Math.sin(angle) * HEX_RADIUS}`;
}).join(' ');

function tileTransform(q: number, r: number) {
  const x = Math.sqrt(3) * HEX_SIZE * (q + r / 2);
  const y = 1.5 * HEX_SIZE * r;
  return `translate(${x} ${y})`;
}

function healthLabel(health?: number) {
  if (health === undefined) return '';
  if (health <= 0) return 'offline';
  if (health < 35) return 'critical';
  if (health < 70) return 'damaged';
  return 'operational';
}

export function HexBoard({
  tiles,
  selectedTileId,
  blackoutDistrict,
  onSelectTile,
  ariaLabel = 'Shared city district map',
}: HexBoardProps) {
  const activateTile = (tile: HexTileView) => {
    if (onSelectTile) onSelectTile(tile);
  };

  const handleKeyDown = (event: KeyboardEvent<SVGGElement>, tile: HexTileView) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      activateTile(tile);
    }
  };

  return (
    <figure className="ah-board-panel" aria-labelledby="city-map-caption">
      <div className="ah-board-topline">
        <div>
          <p className="ah-kicker">Live municipal grid</p>
          <h2>District network</h2>
        </div>
        <div className="ah-board-coordinate" aria-label={`${tiles.length} districts loaded`}>
          <span>{String(tiles.length).padStart(2, '0')}</span> / 19 sectors
        </div>
      </div>

      <div className="ah-board-stage">
        <div className="ah-map-crosshair" aria-hidden="true" />
        <svg
          className="ah-hex-map"
          viewBox="-250 -225 500 450"
          role="img"
          aria-label={ariaLabel}
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <filter id="hex-glow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <pattern id="hex-grid-lines" width="12" height="12" patternUnits="userSpaceOnUse">
              <path d="M 12 0 L 0 0 0 12" fill="none" stroke="currentColor" strokeWidth="0.4" />
            </pattern>
          </defs>

          {tiles.map(tile => {
            const selected = tile.id === selectedTileId;
            const blackout = tile.isDisabled || tile.district === blackoutDistrict;
            const tileClasses = [
              'ah-hex-tile',
              `is-${tile.resource}`,
              selected ? 'is-selected' : '',
              blackout ? 'is-blackout' : '',
              tile.alert ? 'has-alert' : '',
              tile.isBuildable ? 'is-buildable' : '',
            ]
              .filter(Boolean)
              .join(' ');
            const buildingState = healthLabel(tile.buildingHealth);
            const actionLabel = [
              tile.label,
              tile.district,
              `${RESOURCE_LABELS[tile.resource]} district`,
              `pulse ${tile.pulseNumber}`,
              tile.building ? `${tile.building}, ${buildingState}` : 'vacant site',
              blackout ? 'blackout active' : '',
            ]
              .filter(Boolean)
              .join(', ');

            return (
              <g
                key={tile.id}
                className={tileClasses}
                transform={tileTransform(tile.q, tile.r)}
                role={onSelectTile ? 'button' : undefined}
                tabIndex={onSelectTile ? 0 : undefined}
                aria-label={actionLabel}
                aria-pressed={onSelectTile ? selected : undefined}
                onClick={() => activateTile(tile)}
                onKeyDown={event => handleKeyDown(event, tile)}
              >
                <polygon className="ah-hex-aura" points={HEX_POINTS} />
                <polygon className="ah-hex-face" points={HEX_POINTS} />
                <polygon className="ah-hex-grid" points={HEX_POINTS} fill="url(#hex-grid-lines)" />
                <path className="ah-hex-corner" d="M -31 -31 L 0 -49 L 31 -31" />
                <text className="ah-hex-resource" y="-23" textAnchor="middle">
                  {RESOURCE_CODES[tile.resource]}
                </text>
                <text className="ah-hex-number" y="7" textAnchor="middle">
                  {tile.pulseNumber}
                </text>
                <text className="ah-hex-label" y="25" textAnchor="middle">
                  {tile.label.toUpperCase().slice(0, 13)}
                </text>
                <text className="ah-hex-building" y="40" textAnchor="middle">
                  {blackout ? 'GRID OFFLINE' : tile.building ? tile.building.toUpperCase().slice(0, 15) : 'OPEN SITE'}
                </text>
                {tile.buildingHealth !== undefined ? (
                  <rect
                    className="ah-hex-health"
                    x="-28"
                    y="45"
                    width={Math.max(0, Math.min(56, (tile.buildingHealth / 100) * 56))}
                    height="2"
                  />
                ) : null}
                {tile.alert ? (
                  <g className="ah-hex-alert" transform="translate(36 -31)">
                    <circle r="10" />
                    <text y="4" textAnchor="middle">!</text>
                  </g>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>

      <figcaption id="city-map-caption" className="ah-map-legend">
        <span><i className="is-materials" /> Materials</span>
        <span><i className="is-water" /> Water</span>
        <span><i className="is-tech" /> Tech</span>
        <span><i className="is-energy" /> Energy</span>
        <span><i className="is-supply" /> Supply</span>
        <small>Select a sector for civic actions</small>
      </figcaption>
    </figure>
  );
}
