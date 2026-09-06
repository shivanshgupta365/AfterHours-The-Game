import type { ReactNode } from 'react';
import type { HexTileView } from '../components/types';

export type CityViewMode = 'tactical' | 'street';

export interface OperatorProfile {
  callsign: string;
  role: string;
  suitColor: string;
  crest: string;
}

export interface SceneBuilding {
  id: string;
  tileId: number;
  kind: string;
  health: number;
  maxHealth: number;
  isMine: boolean;
}

export interface SceneOperator {
  id: string;
  name: string;
  tileId: number;
  online: boolean;
  isSelf?: boolean;
  color?: string;
  crest?: string;
}

export interface GameExperienceProps {
  tiles: readonly HexTileView[];
  buildings: readonly SceneBuilding[];
  operators: readonly SceneOperator[];
  homeTileId: number;
  selectedTileId?: string;
  viewMode: CityViewMode;
  profile: OperatorProfile;
  blackoutDistrict?: string;
  pulseSequence: string;
  lastPulseTotal?: number;
  onSelectTile: (id: string) => void;
  onViewModeChange: (mode: CityViewMode) => void;
  fallback: ReactNode;
}

export interface StreetInputState {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  lookDeltaX: number;
  nudgeForward: number;
  nudgeBack: number;
  nudgeLeft: number;
  nudgeRight: number;
}

export interface StreetSpawnState {
  tileId: string;
  nonce: number;
}
