import * as THREE from 'three';
import type { HexTileView, TileResourceKind } from '../components/types';

export const HEX_RADIUS = 2.55;

export const RESOURCE_COLORS: Record<TileResourceKind, string> = {
  materials: '#ff826e',
  water: '#63d9d6',
  tech: '#c5a5ff',
  energy: '#e6ff57',
  supply: '#91df88',
  civic: '#eeefe2',
};

export function hexPosition(tile: Pick<HexTileView, 'q' | 'r'>) {
  return new THREE.Vector3(
    Math.sqrt(3) * HEX_RADIUS * (tile.q + tile.r / 2),
    0,
    1.5 * HEX_RADIUS * tile.r,
  );
}

export function tileById(
  tiles: readonly HexTileView[],
  id: string | undefined,
) {
  return tiles.find(tile => tile.id === id);
}

export function nearestTile(
  tiles: readonly HexTileView[],
  position: THREE.Vector3,
) {
  let result = tiles[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const tile of tiles) {
    const tilePosition = hexPosition(tile);
    const dx = tilePosition.x - position.x;
    const dz = tilePosition.z - position.z;
    const distance = dx * dx + dz * dz;
    if (distance < bestDistance) {
      bestDistance = distance;
      result = tile;
    }
  }
  return result;
}

export function districtMatches(
  tileDistrict: string,
  blackoutDistrict: string | undefined,
) {
  return Boolean(
    blackoutDistrict &&
      tileDistrict.trim().toLowerCase() === blackoutDistrict.trim().toLowerCase(),
  );
}

export function dampAngle(current: number, target: number, factor: number) {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * factor;
}

export function quadraticPoint(
  start: THREE.Vector3,
  control: THREE.Vector3,
  end: THREE.Vector3,
  t: number,
  target: THREE.Vector3,
) {
  const inverse = 1 - t;
  target.set(
    inverse * inverse * start.x + 2 * inverse * t * control.x + t * t * end.x,
    inverse * inverse * start.y + 2 * inverse * t * control.y + t * t * end.y,
    inverse * inverse * start.z + 2 * inverse * t * control.z + t * t * end.z,
  );
  return target;
}
