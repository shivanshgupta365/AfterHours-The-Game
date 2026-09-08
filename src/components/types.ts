export const TRADE_RESOURCE_KINDS = [
  'materials',
  'water',
  'tech',
  'energy',
  'supply',
] as const;

export type ResourceKind = (typeof TRADE_RESOURCE_KINDS)[number];
export type TileResourceKind = ResourceKind | 'civic';

export type Tone = 'neutral' | 'positive' | 'warning' | 'critical';

export interface ResourceAmount {
  kind: ResourceKind;
  label: string;
  amount: number;
  delta?: number;
  capacity?: number;
}

export interface HudMetric {
  id: string;
  label: string;
  value: string;
  detail?: string;
  tone?: Tone;
  /** Optional normalized value for the compact HUD bar. */
  progress?: number;
  progressLabel?: string;
}

export type WorldCondition = 'stable' | 'strained' | 'critical' | 'blackout';

export const OPERATOR_ROLES = [
  'gridkeeper',
  'builder',
  'quartermaster',
  'medic',
  'watch',
] as const;

export const OPERATOR_CRESTS = ['hex', 'aid', 'arc'] as const;

export type OperatorRole = (typeof OPERATOR_ROLES)[number];
export type OperatorCrest = (typeof OPERATOR_CRESTS)[number];

export interface OperatorProfile {
  callsign: string;
  role: OperatorRole;
  suitColor: string;
  crest: OperatorCrest;
}

export interface OperatorEconomyView {
  credits: number;
  legacy: number;
  reputation: number;
  heat: number;
  protectionLabel?: string;
}

export interface OperatorPresenceView extends OperatorEconomyView {
  id: string;
  displayName: string;
  role: string;
  online: boolean;
  isSelf?: boolean;
  lastSeenLabel: string;
  accessState?: 'active' | 'left' | 'kicked';
  accessDetail?: string;
}

export interface MarketPriceView {
  resource: ResourceKind;
  buyPrice: number;
  sellPrice: number;
  baseBuyPrice: number;
  baseSellPrice: number;
  scarcityActive: boolean;
}

export interface BlackoutRecoveryView {
  sequence: string;
  district: string;
  resource: ResourceKind;
  expiresLabel: string;
  energyRequired: number;
  techRequired: number;
  energyContributed: number;
  techContributed: number;
  contributorCount: number;
}

export interface HexTileView {
  id: string;
  q: number;
  r: number;
  district: string;
  label: string;
  pulseNumber: number;
  resource: TileResourceKind;
  building?: string;
  buildingHealth?: number;
  structureCount: number;
  structureCapacity: number;
  ownerLabel?: string;
  occupants?: number;
  isBuildable?: boolean;
  isDisabled?: boolean;
  alert?: string;
}

export type WorldEventKind =
  | 'build'
  | 'repair'
  | 'trade'
  | 'pulse'
  | 'blackout'
  | 'arrival'
  | 'system'
  | 'feed'
  | 'power'
  | 'defend'
  | 'sabotage';

export interface WorldEventView {
  id: string;
  kind: WorldEventKind;
  title: string;
  detail: string;
  timeLabel: string;
  district?: string;
}

export interface TileAction {
  id: string;
  label: string;
  description: string;
  cost?: ResourceAmount[];
  disabled?: boolean;
  disabledReason?: string;
  tone?: 'standard' | 'urgent';
}

export interface TradeLeg {
  resource: ResourceKind;
  amount: number;
}

export interface TradeOfferView {
  id: string;
  proposer: string;
  offering: TradeLeg;
  requesting: TradeLeg;
  expiresLabel: string;
  isMine?: boolean;
  canAccept?: boolean;
}

export interface TradeDraft {
  offering: TradeLeg;
  requesting: TradeLeg;
}

export interface ReturnRecapData {
  awayFor: string;
  headline: string;
  populationDelta: number;
  pulseCount: number;
  resourcesGained: ResourceAmount[];
  events: WorldEventView[];
}

export const RESOURCE_LABELS: Record<TileResourceKind, string> = {
  materials: 'Materials',
  water: 'Water',
  tech: 'Tech',
  energy: 'Energy',
  supply: 'Supply',
  civic: 'Civic core',
};

export const RESOURCE_CODES: Record<TileResourceKind, string> = {
  materials: 'MAT',
  water: 'WTR',
  tech: 'TEC',
  energy: 'ENG',
  supply: 'SUP',
  civic: 'CORE',
};

/** Axial coordinates for a radius-two board: exactly 19 cells. */
export const RADIUS_TWO_HEX_COORDINATES = [
  { q: 0, r: -2 },
  { q: 1, r: -2 },
  { q: 2, r: -2 },
  { q: -1, r: -1 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
  { q: 2, r: -1 },
  { q: -2, r: 0 },
  { q: -1, r: 0 },
  { q: 0, r: 0 },
  { q: 1, r: 0 },
  { q: 2, r: 0 },
  { q: -2, r: 1 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
  { q: 1, r: 1 },
  { q: -2, r: 2 },
  { q: -1, r: 2 },
  { q: 0, r: 2 },
] as const;
