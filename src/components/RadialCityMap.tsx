import { useEffect, useMemo, useRef, useState, type TouchEvent as ReactTouchEvent } from 'react';
import type { HexTileView, OperatorProfile } from './types';

export interface RadialMapBuilding {
  id: string;
  tileId: number;
  kind: string;
  health: number;
  maxHealth: number;
  isMine: boolean;
}

export interface RadialMapOperator {
  id: string;
  isSelf?: boolean;
  name: string;
  tileId: number;
  online: boolean;
  color?: string;
  crest?: string;
}

export interface RadialCityMapProps {
  tiles: readonly HexTileView[];
  buildings: readonly RadialMapBuilding[];
  operators: readonly RadialMapOperator[];
  homeTileId: number;
  selectedTileId?: string;
  viewMode: 'tactical' | 'street';
  profile: OperatorProfile;
  blackoutDistrict?: string;
  pulseSequence?: string;
  lastPulseTotal?: number;
  onSelectTile: (tileId: string) => void;
  onViewModeChange: (mode: 'tactical' | 'street') => void;
}

type Point = { x: number; y: number };
type TouchGesture = {
  distance?: number;
  x?: number;
  y?: number;
  panning?: boolean;
};

const POSITIONS: Record<number, Point> = {
  1: { x: 600, y: 110 },
  2: { x: 805, y: 138 },
  3: { x: 955, y: 210 },
  4: { x: 395, y: 138 },
  5: { x: 600, y: 210 },
  6: { x: 760, y: 260 },
  7: { x: 1010, y: 310 },
  8: { x: 245, y: 210 },
  9: { x: 440, y: 260 },
  10: { x: 600, y: 310 },
  11: { x: 760, y: 360 },
  12: { x: 955, y: 410 },
  13: { x: 190, y: 310 },
  14: { x: 440, y: 360 },
  15: { x: 600, y: 410 },
  16: { x: 805, y: 482 },
  17: { x: 245, y: 410 },
  18: { x: 395, y: 482 },
  19: { x: 600, y: 510 },
};

const RESOURCE_CODES: Record<HexTileView['resource'], string> = {
  materials: 'MAT',
  water: 'WTR',
  tech: 'TEC',
  energy: 'ENG',
  supply: 'SUP',
  civic: 'CORE',
};

function hexPoints(x: number, y: number, rx = 92, ry = 43) {
  return `${x - rx},${y} ${x - rx / 2},${y - ry} ${x + rx / 2},${y - ry} ${x + rx},${y} ${x + rx / 2},${y + ry} ${x - rx / 2},${y + ry}`;
}

function leftSidePoints(x: number, y: number, depth = 13) {
  return `${x - 92},${y} ${x - 46},${y + 43} ${x - 46},${y + 43 + depth} ${x - 92},${y + depth}`;
}

function frontSidePoints(x: number, y: number, depth = 13) {
  return `${x - 46},${y + 43} ${x + 46},${y + 43} ${x + 46},${y + 43 + depth} ${x - 46},${y + 43 + depth}`;
}

function IsoBox({
  x,
  y,
  width,
  depth,
  height,
  windows = 2,
}: {
  x: number;
  y: number;
  width: number;
  depth: number;
  height: number;
  windows?: number;
}) {
  const left = x - width / 2;
  const right = x + width / 2;
  const roof = y - height;
  const half = depth / 2;
  return (
    <g className="ah-radial-building">
      <ellipse className="ah-radial-building-shadow" cx={x + 12} cy={y + 14} rx={width * 0.58} ry={depth * 0.45} />
      <polygon className="ah-radial-wall-a" points={`${left},${roof} ${x},${roof + half} ${x},${y + half} ${left},${y}`} />
      <polygon className="ah-radial-wall-b" points={`${x},${roof + half} ${right},${roof} ${right},${y} ${x},${y + half}`} />
      <polygon className="ah-radial-roof" points={`${left},${roof} ${x},${roof - half} ${right},${roof} ${x},${roof + half}`} />
      {Array.from({ length: windows }, (_, index) => (
        <rect className="ah-radial-window" x={left + 10 + index * 15} y={y - height / 2 - 2} width="7" height="9" key={index} />
      ))}
    </g>
  );
}

function DistrictBuilding({ tile, point, kind }: { tile: HexTileView; point: Point; kind?: string }) {
  const { x, y } = point;
  const structure = kind?.toLowerCase();
  if (tile.resource === 'civic') {
    return (
      <g>
        <IsoBox x={x} y={y + 28} width={78} depth={42} height={92} windows={4} />
        <IsoBox x={x - 55} y={y + 34} width={34} depth={22} height={35} windows={1} />
        <IsoBox x={x + 55} y={y + 34} width={34} depth={22} height={35} windows={1} />
        <path className="ah-radial-structure-line" d={`M${x} ${y - 64}v-62m-15 20h30m-22-13l14 26m-14 0l14-26`} />
        <circle className="ah-radial-lamp" cx={x} cy={y - 130} r="5" />
      </g>
    );
  }
  if (structure === 'farm') {
    return <g className="ah-radial-landmark"><IsoBox x={x - 34} y={y + 28} width={38} depth={23} height={29} windows={1} /><IsoBox x={x + 4} y={y + 31} width={38} depth={23} height={35} windows={1} /><IsoBox x={x + 42} y={y + 34} width={34} depth={21} height={25} windows={1} /><path className="ah-radial-structure-line" d={`M${x - 55} ${y + 7}L${x + 55} ${y + 31}M${x - 43} ${y - 5}L${x + 48} ${y + 15}`} /></g>;
  }
  if (structure === 'reactor') {
    return <g className="ah-radial-landmark"><IsoBox x={x} y={y + 37} width={104} depth={48} height={35} windows={4} /><IsoBox x={x - 30} y={y + 19} width={39} depth={25} height={82} windows={2} /><IsoBox x={x + 30} y={y + 22} width={39} depth={25} height={94} windows={2} /><path className="ah-radial-structure-line" d={`M${x - 30} ${y - 72}v-28m60 18v-32M${x - 46} ${y - 7}h92`} /></g>;
  }
  if (structure === 'shelter') {
    return <g className="ah-radial-landmark"><IsoBox x={x} y={y + 31} width={92} depth={42} height={48} windows={4} /><path className="ah-radial-structure-line" d={`M${x - 54} ${y + 3}h108M${x} ${y - 38}v-32`} /></g>;
  }
  if (structure === 'medbay') {
    return <g className="ah-radial-landmark"><IsoBox x={x} y={y + 30} width={78} depth={38} height={58} windows={3} /><path className="ah-radial-cross" d={`M${x - 6} ${y - 62}h12v14h14v12H${x + 6}v14h-12v-14h-14v-12h14z`} /></g>;
  }
  if (structure === 'defense') {
    return <g className="ah-radial-landmark"><IsoBox x={x} y={y + 30} width={88} depth={42} height={45} windows={2} /><path className="ah-radial-structure-line" d={`M${x - 54} ${y + 6}L${x} ${y - 54}l54 60M${x} ${y - 54}v-36`} /></g>;
  }
  if (tile.resource === 'materials') {
    return <g><IsoBox x={x - 24} y={y + 25} width={55} depth={30} height={46} windows={2} /><IsoBox x={x + 40} y={y + 30} width={40} depth={26} height={31} windows={1} /><path className="ah-radial-structure-line" d={`M${x + 47} ${y}v-57l25 14v45`} /></g>;
  }
  if (tile.resource === 'supply') {
    return <g><IsoBox x={x} y={y + 29} width={84} depth={40} height={38} windows={4} /><path className="ah-radial-structure-line" d={`M${x - 50} ${y + 12}v-43m100 67v-43`} /></g>;
  }
  if (tile.resource === 'energy') {
    return <g><IsoBox x={x - 25} y={y + 30} width={44} depth={27} height={58} windows={2} /><IsoBox x={x + 31} y={y + 32} width={37} depth={24} height={73} windows={1} /><path className="ah-radial-structure-line" d={`M${x + 31} ${y - 51}v-31m-10 12h20`} /></g>;
  }
  if (tile.resource === 'water') {
    return <g><ellipse className="ah-radial-building-shadow" cx={x + 10} cy={y + 31} rx="70" ry="24" /><ellipse className="ah-radial-dark" cx={x - 29} cy={y + 12} rx="33" ry="17" /><ellipse className="ah-radial-roof" cx={x - 29} cy={y + 6} rx="33" ry="17" /><IsoBox x={x + 39} y={y + 28} width={42} depth={24} height={49} windows={1} /><path className="ah-radial-structure-line" d={`M${x - 61} ${y + 6}q32 26 64 0`} /></g>;
  }
  return <g><IsoBox x={x} y={y + 27} width={67} depth={35} height={52} windows={3} /><path className="ah-radial-structure-line" d={`M${x} ${y - 40}v-33m-17 16h34m-47 48l31-26 32 26`} /></g>;
}

export function RadialCityMap({
  tiles,
  buildings,
  operators,
  homeTileId,
  selectedTileId,
  viewMode,
  profile,
  blackoutDistrict,
  pulseSequence,
  lastPulseTotal,
  onSelectTile,
  onViewModeChange,
}: RadialCityMapProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const touchGesture = useRef<TouchGesture>({});
  const selectedNumber = Number(selectedTileId);
  const selectedPoint = POSITIONS[selectedNumber] ?? POSITIONS[homeTileId] ?? { x: 600, y: 310 };
  const focus = viewMode === 'street' ? selectedPoint : { x: 600, y: 310 };
  const buildingByTile = useMemo(() => {
    const map = new Map<number, RadialMapBuilding>();
    for (const building of buildings) {
      const current = map.get(building.tileId);
      if (!current || building.health < current.health) map.set(building.tileId, building);
    }
    return map;
  }, [buildings]);
  const operatorsByTile = useMemo(() => {
    const map = new Map<number, RadialMapOperator[]>();
    for (const operator of operators.slice(0, 10)) {
      if (!operator.online) continue;
      map.set(operator.tileId, [...(map.get(operator.tileId) ?? []), operator]);
    }
    return map;
  }, [operators]);

  useEffect(() => {
    setPan({ x: 0, y: 0 });
    if (viewMode === 'street') setZoom(value => Math.max(1.42, value));
    else setZoom(value => Math.min(1.15, value));
  }, [viewMode, selectedTileId]);

  const zoomIn = () => setZoom(value => Math.min(2.15, value + 0.15));
  const zoomOut = () => setZoom(value => Math.max(0.72, value - 0.15));
  const resetView = () => {
    setPan({ x: 0, y: 0 });
    setZoom(viewMode === 'street' ? 1.45 : 1);
  };
  const transform = `translate(600 310) scale(${zoom}) translate(${-focus.x + pan.x} ${-focus.y + pan.y})`;
  const roadPath = 'M600 110L600 210L600 310L600 410L600 510M955 210L760 260L600 310L440 360L245 410M1010 310L760 360L600 310L440 260L190 310M955 410L600 310L395 138M805 482L600 310L245 210M805 138L600 310L395 482';

  function touchDistance(event: ReactTouchEvent<HTMLElement>) {
    const first = event.touches[0];
    const second = event.touches[1];
    return Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
  }

  function handleTouchStart(event: ReactTouchEvent<HTMLElement>) {
    if (event.touches.length === 2) {
      touchGesture.current = { distance: touchDistance(event) };
      return;
    }
    const touch = event.touches[0];
    touchGesture.current = { x: touch?.clientX, y: touch?.clientY, panning: false };
  }

  function handleTouchMove(event: ReactTouchEvent<HTMLElement>) {
    if (event.touches.length === 2) {
      const distance = touchDistance(event);
      const previous = touchGesture.current.distance;
      if (previous) {
        event.preventDefault();
        setZoom(value => Math.max(0.72, Math.min(2.15, value * (distance / previous))));
      }
      touchGesture.current = { distance };
      return;
    }
    const touch = event.touches[0];
    const previousX = touchGesture.current.x;
    const previousY = touchGesture.current.y;
    if (!touch || previousX === undefined || previousY === undefined) return;
    const dx = touch.clientX - previousX;
    const dy = touch.clientY - previousY;
    const horizontalIntent = touchGesture.current.panning || Math.abs(dx) > Math.abs(dy) * 1.35;
    if (horizontalIntent && Math.abs(dx) + Math.abs(dy) > 2) {
      event.preventDefault();
      touchGesture.current.panning = true;
      setPan(value => ({
        x: Math.max(-190 / zoom, Math.min(190 / zoom, value.x + dx / zoom)),
        y: Math.max(-110 / zoom, Math.min(110 / zoom, value.y + dy / zoom)),
      }));
    }
    touchGesture.current.x = touch.clientX;
    touchGesture.current.y = touch.clientY;
  }

  return (
    <section
      className={`ah-radial-map is-${viewMode}`}
      aria-label="Radial Boroughs shared city map"
      aria-describedby="radial-map-keyboard-help"
      aria-keyshortcuts="Meta++ Control++ Meta+- Control+-"
      tabIndex={0}
      onDoubleClick={resetView}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={() => { touchGesture.current = {}; }}
      onPointerDown={event => {
        if (!(event.target as Element).closest('button')) {
          event.currentTarget.focus({ preventScroll: true });
        }
      }}
      onKeyDown={event => {
        const target = event.target as HTMLElement;
        if (target.matches('input, textarea, select, [contenteditable="true"]')) return;

        const zoomInKey = event.key === '+' || event.key === '=' || event.key === 'Add';
        const zoomOutKey = event.key === '-' || event.key === '_' || event.key === 'Subtract';
        if (!zoomInKey && !zoomOutKey) return;

        const usesMapShortcut = event.metaKey || event.ctrlKey;
        const mapItselfIsFocused = event.target === event.currentTarget;
        if (!usesMapShortcut && !mapItselfIsFocused) return;

        event.preventDefault();
        if (zoomInKey) zoomIn();
        else zoomOut();
      }}
    >
      <svg
        viewBox="0 0 1200 620"
        role="img"
        aria-labelledby="radial-map-title radial-map-description"
      >
        <title id="radial-map-title">Radial Boroughs 2.5D municipal city</title>
        <desc id="radial-map-description">Nineteen connected districts. Choose a district, use the map zoom controls, or press E for the close inspection layer.</desc>
        <defs>
          <radialGradient id="ah-radial-water" cx="50%" cy="44%" r="72%"><stop offset="0" stopColor="#10191b" /><stop offset="1" stopColor="#05090b" /></radialGradient>
          <filter id="ah-radial-shadow"><feDropShadow dx="0" dy="13" stdDeviation="13" floodOpacity=".62" /></filter>
        </defs>
        <rect width="1200" height="620" fill="url(#ah-radial-water)" />
        <g transform={transform} className="ah-radial-world">
          <path className="ah-radial-city-shadow" d="M600 28C885 28 1138 148 1160 310C1138 478 890 592 600 592C310 592 62 478 40 310C62 148 315 28 600 28Z" transform="translate(0 14)" />
          <path className="ah-radial-city-bed" d="M600 28C885 28 1138 148 1160 310C1138 478 890 592 600 592C310 592 62 478 40 310C62 148 315 28 600 28Z" />
          <ellipse className="ah-radial-park-ring" cx="600" cy="310" rx="302" ry="166" />
          <ellipse className="ah-radial-canal" cx="600" cy="310" rx="276" ry="150" />
          <g aria-hidden="true">
            <ellipse className="ah-radial-road-edge" cx="600" cy="310" rx="410" ry="200" />
            <ellipse className="ah-radial-road" cx="600" cy="310" rx="410" ry="200" />
            <ellipse className="ah-radial-road-mark" cx="600" cy="310" rx="410" ry="200" />
            <ellipse className="ah-radial-road-edge" cx="600" cy="310" rx="185" ry="100" />
            <ellipse className="ah-radial-road" cx="600" cy="310" rx="185" ry="100" />
            <path className="ah-radial-road-edge" d={roadPath} />
            <path className="ah-radial-road" d={roadPath} />
          </g>
          {tiles.map(tile => {
            const id = Number(tile.id);
            const point = POSITIONS[id];
            if (!point) return null;
            const building = buildingByTile.get(id);
            const selected = id === selectedNumber;
            const home = id === homeTileId;
            const blackout = tile.isDisabled || (blackoutDistrict && tile.district.toLowerCase() === blackoutDistrict.toLowerCase());
            const nearby = Math.hypot(point.x - selectedPoint.x, point.y - selectedPoint.y) < 235;
            const operatorRows = operatorsByTile.get(id) ?? [];
            return (
              <g
                className={`ah-radial-zone is-${tile.resource}${selected ? ' is-selected' : ''}${home ? ' is-home' : ''}${blackout ? ' is-blackout' : ''}${viewMode === 'street' && !selected && !nearby ? ' is-dimmed' : ''}`}
                key={tile.id}
              >
                <title>{`Sector ${String(id).padStart(2, '0')}, ${tile.label}, ${tile.district} ward${building ? `, ${building.kind} at ${Math.round((building.health / building.maxHealth) * 100)} percent integrity` : ''}`}</title>
                <polygon className="ah-radial-hex-side-a" points={leftSidePoints(point.x, point.y)} />
                <polygon className="ah-radial-hex-side-b" points={frontSidePoints(point.x, point.y)} />
                <polygon className="ah-radial-hex-top" points={hexPoints(point.x, point.y)} />
                <DistrictBuilding tile={tile} point={point} kind={building?.kind} />
                {building ? <g className="ah-radial-owner"><path d={`M${point.x + 64} ${point.y + 17}v-56`} /><path d={`M${point.x + 64} ${point.y - 39}l31 10-31 13z`} /><text x={point.x + 69} y={point.y - 47}>{building.kind.toUpperCase()}</text></g> : null}
                {home ? <g className="ah-radial-home" style={{ '--operator-color': profile.suitColor } as React.CSSProperties}><path d={`M${point.x - 2} ${point.y - 86}v-44`} /><polygon points={`${point.x - 2},${point.y - 142} ${point.x + 9},${point.y - 136} ${point.x + 9},${point.y - 124} ${point.x - 2},${point.y - 118} ${point.x - 13},${point.y - 124} ${point.x - 13},${point.y - 136}`} /></g> : null}
                {operatorRows.slice(0, 3).map((operator, index) => <g className={`ah-radial-operator${operator.isSelf ? ' is-self' : ''}`} transform={`translate(${point.x - 63 + index * 17} ${point.y + 19})`} style={{ '--operator-color': operator.color ?? '#60d8d3' } as React.CSSProperties} key={operator.id}><circle cy="-8" r="4" /><path d="M-5-2h10l3 16-8 5-8-5z" /></g>)}
                <text className="ah-radial-sector" x={point.x - 72} y={point.y + 30}>{String(id).padStart(2, '0')}</text>
                <text className="ah-radial-label" x={point.x} y={point.y + 38}>{RESOURCE_CODES[tile.resource]} · {tile.district.slice(0, 1).toUpperCase()}</text>
                {viewMode === 'street' && (selected || nearby) ? <g className="ah-radial-poi"><path d={`M${point.x - 57} ${point.y - 13}l-30-20M${point.x + 58} ${point.y + 8}l32 22`} /><circle cx={point.x - 57} cy={point.y - 13} r="4" /><circle cx={point.x + 58} cy={point.y + 8} r="4" /></g> : null}
                <foreignObject x={point.x - 82} y={point.y - 44} width="164" height="92">
                  <button
                    type="button"
                    className="ah-radial-hit"
                    aria-label={`Select Sector ${String(id).padStart(2, '0')}: ${tile.label}`}
                    aria-pressed={selected}
                    onPointerDown={event => event.stopPropagation()}
                    onClick={() => onSelectTile(tile.id)}
                    onKeyDown={event => {
                      if (event.key.toLowerCase() === 'e') {
                        event.preventDefault();
                        onViewModeChange(
                          viewMode === 'street' ? 'tactical' : 'street',
                        );
                      }
                    }}
                  />
                </foreignObject>
              </g>
            );
          })}
          <path className="ah-radial-utility" d="M600 110L600 510M395 138L600 310L805 482M955 210L760 260L600 310L440 360L245 410" />
          {lastPulseTotal ? <path className="ah-radial-pulse" key={pulseSequence} d="M600 310L600 210L600 110M600 310L600 410L600 510" /> : null}
        </g>
        <g className="ah-radial-rain" aria-hidden="true">
          {Array.from({ length: 28 }, (_, index) => {
            const x = (index * 83) % 1210;
            const y = (index * 67) % 610 - 80;
            const length = 24 + (index % 4) * 7;
            return <line x1={x} y1={y} x2={x - 8} y2={y + length} key={index} style={{ animationDelay: `${-(index % 9) * 0.13}s` }} />;
          })}
        </g>
      </svg>
      <div className="ah-radial-controls" aria-label="Map controls">
        <button type="button" aria-label="Zoom out, Command or Control minus" aria-keyshortcuts="Meta+- Control+-" onClick={zoomOut}>−</button>
        <button type="button" aria-label="Zoom in, Command or Control plus" aria-keyshortcuts="Meta++ Control++" onClick={zoomIn}>+</button>
        <button type="button" aria-label="Fit city in view" onClick={resetView}>Fit</button>
        <button type="button" aria-pressed={viewMode === 'street'} onClick={() => onViewModeChange(viewMode === 'street' ? 'tactical' : 'street')}>{viewMode === 'street' ? 'Map' : 'Inspect'} · E</button>
      </div>
      <p className="ah-radial-mode-note" id="radial-map-keyboard-help">
        {viewMode === 'street'
          ? `Inspection · ${Math.round(zoom * 100)}% · pinch or +/− · E map`
          : `Shared city · ${Math.round(zoom * 100)}% · drag sideways · pinch or +/−`}
      </p>
    </section>
  );
}
