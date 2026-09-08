import { useEffect, useMemo, useRef, useState } from 'react';
import { CircleHelp, Handshake, Trophy, X } from 'lucide-react';
import { useReducer, useSpacetimeDB, useTable } from 'spacetimedb/react';
import { reducers, tables } from './module_bindings';
import type {
  BlackoutContribution,
  Building,
  Inventory,
  MarketPrice,
  OperatorProfile as OperatorProfileRow,
  Player,
  PlayerEconomy,
  RegionalBlackout,
  ReturnSummary as ReturnSummaryRow,
  Tile,
  TradeOffer,
} from './module_bindings/types';
import {
  BlackoutRecoveryPanel,
  CityMarketPanel,
  CityHeader,
  CommandDeck,
  DistrictSummary,
  ExitPanel,
  FirstShiftObjective,
  InventoryPanel,
  HintControl,
  JoinPanel,
  MobilePrimaryAction,
  OperatorLeaderboard,
  OperatorProfileDrawer,
  OperatorTutorial,
  OPERATOR_TUTORIAL_STEP_COUNT,
  RadialCityMap,
  ReturnRecap,
  RESOURCE_CODES,
  TileActionDrawer,
  TradePanel,
  TRADE_RESOURCE_KINDS,
  type HexTileView,
  type BlackoutRecoveryView,
  type MarketPriceView,
  type CharacterProfileOption,
  type OperatorEconomyView,
  type OperatorCrest,
  type OperatorLeaderboardEntry,
  type OperatorProfile,
  type OperatorRole,
  type ResourceAmount,
  type ResourceKind,
  type ReturnRecapData,
  type TileAction,
  type TileResourceKind,
  type TradeDraft,
  type TradeOfferView,
  type ThemePreference,
  type WorldCondition,
} from './components';
import type {
  CityViewMode,
  SceneBuilding,
  SceneOperator,
} from './experience';
import {
  persistentStorageAvailable,
  clearIntentionalExit,
  clearReentryRequest,
  readIntentionalExit,
  readReentryRequested,
  requestReentry,
  readTutorialProgress,
  sessionAtBoot,
  storeCallsign,
  storeIntentionalExit,
  storeTutorialCompleted,
  storeTutorialPending,
} from './session';
import './game-ui.css';
import './living-city-ui.css';

const PULSE_SECONDS = 12 * 60;
const WORLD_TICK_SECONDS = 10 * 60;
const DEFAULT_PROFILE: OperatorProfile = {
  callsign: 'NIGHTSHIFT',
  role: 'gridkeeper',
  suitColor: '#e6ff57',
  crest: 'hex',
};

const BUILDING_COSTS: Record<
  string,
  Partial<Record<ResourceKind, number>>
> = {
  shelter: { materials: 2, water: 1 },
  farm: { materials: 1, water: 2 },
  reactor: { materials: 2, water: 1, tech: 2 },
  medbay: { water: 1, tech: 1, supply: 1 },
  defense: { materials: 2, tech: 1, energy: 1 },
};

const BUILDING_DESCRIPTIONS: Record<string, string> = {
  shelter: 'Raise the city population cap.',
  farm: 'Generate food on every world tick.',
  reactor: 'Generate power on every world tick.',
  medbay: 'Reduce deaths during shortages.',
  defense: 'Protect stability during disasters.',
};

const DISTRICT_RESOURCE_NAMES: Record<TileResourceKind, string> = {
  materials: 'Materials Yard',
  water: 'Water Works',
  tech: 'Tech Relay',
  energy: 'Energy Grid',
  supply: 'Supply Depot',
  civic: 'Civic Core',
};

type UtilityPanel = 'actions' | 'inventory' | 'market' | 'leaderboard';
type NoticeState = {
  message: string;
  tone: 'success' | 'error' | 'info';
};

function sameIdentity(
  left: { isEqual(other: never): boolean } | undefined,
  right: unknown,
) {
  return Boolean(left && right && left.isEqual(right as never));
}

function titleCase(value: string) {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, letter => letter.toUpperCase());
}

function asResource(value: string): ResourceKind {
  return TRADE_RESOURCE_KINDS.includes(value as ResourceKind)
    ? (value as ResourceKind)
    : 'materials';
}

function asTileResource(value: string): TileResourceKind {
  return value === 'civic' ? 'civic' : asResource(value);
}

function asRole(value: string): OperatorRole {
  const campaignRoles: Record<string, OperatorRole> = {
    architect: 'builder',
    cultivator: 'quartermaster',
    engineer: 'watch',
    operator: 'gridkeeper',
    medic: 'medic',
  };
  if (value in campaignRoles) return campaignRoles[value];
  if (
    value === 'builder' ||
    value === 'quartermaster' ||
    value === 'medic' ||
    value === 'watch'
  ) {
    return value;
  }
  return 'gridkeeper';
}

function asCrest(value: string): OperatorCrest {
  return value === 'aid' || value === 'arc' ? value : 'hex';
}

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  return String(error);
}

function relativeTime(date: Date, now: number) {
  const seconds = Math.max(0, Math.floor((now - date.getTime()) / 1_000));
  if (seconds < 5) return 'now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

function durationLabel(microseconds: bigint) {
  const totalMinutes = Number(microseconds / 60_000_000n);
  if (totalMinutes < 1) return '<1m';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function countdownLabel(seconds: number) {
  const safeSeconds = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return minutes
    ? `${minutes}m ${String(remainder).padStart(2, '0')}s`
    : `${remainder}s`;
}

function counted(value: bigint, singular: string, plural = `${singular}s`) {
  return `${value} ${value === 1n ? singular : plural}`;
}

function operatorSlug(callsign: string, identityHex?: string) {
  const base = callsign
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 22) || 'operator';
  return `${base}-${identityHex?.slice(-6).toLowerCase() ?? 'night'}`.slice(0, 32);
}

function inventoryResources(row: Inventory | undefined): ResourceAmount[] {
  return TRADE_RESOURCE_KINDS.map(kind => ({
    kind,
    label: titleCase(kind),
    amount: row?.[kind] ?? 0,
  }));
}

function costsToView(
  costs: Partial<Record<ResourceKind, number>>,
): ResourceAmount[] {
  return TRADE_RESOURCE_KINDS.flatMap(kind => {
    const amount = costs[kind] ?? 0;
    return amount > 0 ? [{ kind, label: titleCase(kind), amount }] : [];
  });
}

function canAfford(
  inventory: Inventory | undefined,
  costs: Partial<Record<ResourceKind, number>>,
) {
  return Boolean(
    inventory &&
      TRADE_RESOURCE_KINDS.every(
        resource => inventory[resource] >= (costs[resource] ?? 0),
      ),
  );
}

function findIdentityRow<T extends { identity: unknown }>(
  rows: readonly T[],
  identity: ReturnType<typeof useSpacetimeDB>['identity'],
) {
  return rows.find(row =>
    sameIdentity(
      row.identity as { isEqual(other: never): boolean } | undefined,
      identity,
    ),
  );
}

function findReturnSummary(
  summaries: readonly ReturnSummaryRow[],
  identity: ReturnType<typeof useSpacetimeDB>['identity'],
) {
  return summaries.find(row => sameIdentity(row.playerIdentity, identity));
}

function drawerTitle(panel: UtilityPanel) {
  const titles: Record<UtilityPanel, string> = {
    actions: 'District command',
    inventory: 'Operator reserves',
    market: 'City market + exchanges',
    leaderboard: 'Operator leaderboard',
  };
  return titles[panel];
}

function App({
  authenticated = false,
  onDeleteAccount,
  themePreference,
  onThemePreferenceChange,
  roomPreference = 0,
  onRoomPreferenceChange,
}: {
  authenticated?: boolean;
  onDeleteAccount?: () => Promise<void>;
  themePreference?: ThemePreference;
  onThemePreferenceChange?: (preference: ThemePreference) => void;
  roomPreference?: number;
  onRoomPreferenceChange?: (sessionId: number) => void;
}) {
  const connection = useSpacetimeDB();
  const { identity, isActive: connected } = connection;
  const [players, playersReady] = useTable(tables.mySessionPlayers);
  const [inventories, inventoriesReady] = useTable(tables.myInventory);
  const [worlds, worldReady] = useTable(tables.mySessionWorld);
  const [tiles, tilesReady] = useTable(tables.mySessionTiles);
  const [buildings] = useTable(tables.mySessionBuildings);
  const [tradeOffers] = useTable(tables.mySessionTradeOffers);
  const [returnSummaries] = useTable(tables.myReturnSummary);
  const [operatorProfiles, profilesReady] = useTable(
    tables.mySessionOperatorProfiles,
  );
  const [playerEconomies, economiesReady] = useTable(tables.myPlayerEconomy);
  const [marketPrices, marketReady] = useTable(tables.marketPrice);
  const [regionalBlackouts, blackoutReady] = useTable(
    tables.mySessionBlackout,
  );
  const [blackoutContributions, contributionsReady] = useTable(
    tables.mySessionBlackoutContributions,
  );
  const [playerAccessRows, playerAccessReady] = useTable(
    tables.myPlayerAccessStatus,
  );
  const [hintRows, hintsReady] = useTable(tables.myHintStatus);
  const [characterDefinitions, charactersReady] = useTable(
    tables.characterDefinition,
  );
  const [ownedCharacters, ownershipReady] = useTable(tables.myCharacters);
  const [activeCharacters, activeCharacterReady] = useTable(
    tables.myActiveCharacter,
  );
  const [publicProfileRows, publicProfileReady] = useTable(
    tables.myPublicOperatorProfile,
  );

  const joinWorld = useReducer(reducers.joinWorld);
  const acknowledgeReturnSummary = useReducer(
    reducers.acknowledgeReturnSummary,
  );
  const build = useReducer(reducers.build);
  const repair = useReducer(reducers.repair);
  const feed = useReducer(reducers.feed);
  const power = useReducer(reducers.power);
  const defend = useReducer(reducers.defend);
  const sabotage = useReducer(reducers.sabotage);
  const contributeToBlackout = useReducer(reducers.contributeToBlackout);
  const marketBuy = useReducer(reducers.marketBuy);
  const marketSell = useReducer(reducers.marketSell);
  const createTrade = useReducer(reducers.createTrade);
  const acceptTrade = useReducer(reducers.acceptTrade);
  const cancelTrade = useReducer(reducers.cancelTrade);
  const updateOperatorProfile = useReducer(reducers.updateOperatorProfile);
  const leaveWorld = useReducer(reducers.leaveWorld);
  const reenterWorld = useReducer(reducers.reenterWorld);
  const useHint = useReducer(reducers.useHint);
  const selectCharacter = useReducer(reducers.selectCharacter);
  const publishOperatorProfile = useReducer(reducers.publishOperatorProfile);
  const unpublishOperatorProfile = useReducer(reducers.unpublishOperatorProfile);

  const [callsign, setCallsign] = useState(() => sessionAtBoot.callsign);
  const [joining, setJoining] = useState(false);
  const [resumingSession, setResumingSession] = useState(
    () => sessionAtBoot.hadToken,
  );
  const [joinError, setJoinError] = useState<string>();
  const [notice, setNotice] = useState<NoticeState>();
  const [pendingActionId, setPendingActionId] = useState<string>();
  const [pendingOfferId, setPendingOfferId] = useState<string>();
  const [pendingMarketOperationId, setPendingMarketOperationId] =
    useState<string>();
  const [marketRejection, setMarketRejection] = useState<string>();
  const [blackoutRejection, setBlackoutRejection] = useState<string>();
  const [tradeRejection, setTradeRejection] = useState<string>();
  const [actionRejection, setActionRejection] = useState<string>();
  const [selectedTileId, setSelectedTileId] = useState<string>();
  const [now, setNow] = useState(() => Date.now());
  const [recapDismissedKey, setRecapDismissedKey] = useState<string>();
  const [tradeDraft, setTradeDraft] = useState<TradeDraft>({
    offering: { resource: 'materials', amount: 1 },
    requesting: { resource: 'tech', amount: 1 },
  });
  const [viewMode, setViewMode] = useState<CityViewMode>('tactical');
  const [activePanel, setActivePanel] = useState<UtilityPanel>();
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileDraft, setProfileDraft] =
    useState<OperatorProfile>(DEFAULT_PROFILE);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string>();
  const [profileSlugDraft, setProfileSlugDraft] = useState('');
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialStep, setTutorialStep] = useState(0);
  const [localExitReason, setLocalExitReason] =
    useState<'left' | 'kicked'>();
  const [localKickedUntil, setLocalKickedUntil] = useState<Date>();
  const [leavePending, setLeavePending] = useState(false);
  const [leaveError, setLeaveError] = useState<string>();
  const [reentryPending, setReentryPending] = useState(false);
  const [reentryError, setReentryError] = useState<string>();
  const [hintPending, setHintPending] = useState(false);
  const [selectedCharacterKey, setSelectedCharacterKey] = useState('');
  const autoRejoinedIdentity = useRef<string>();
  const tutorialHydratedIdentity = useRef<string>();
  const drawerPriorFocus = useRef<HTMLElement | null>(null);
  const drawerGesture = useRef<{ x: number; y: number }>();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const toggleCameraLayer = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.defaultPrevented ||
        event.key.toLowerCase() !== 'e' ||
        activePanel ||
        profileOpen ||
        tutorialOpen
      ) {
        return;
      }

      const target = event.target;
      if (
        target instanceof Element &&
        (target.closest('input, select, textarea, button, a, [contenteditable="true"]') ||
          target.closest('.ahx-experience'))
      ) {
        return;
      }

      event.preventDefault();
      setViewMode(mode => (mode === 'tactical' ? 'street' : 'tactical'));
    };

    window.addEventListener('keydown', toggleCameraLayer);
    return () => window.removeEventListener('keydown', toggleCameraLayer);
  }, [activePanel, profileOpen, tutorialOpen]);

  useEffect(() => {
    if (!activePanel) return;

    drawerPriorFocus.current = document.activeElement as HTMLElement | null;

    const closeOperationsPanel = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setActivePanel(undefined);
    };

    window.addEventListener('keydown', closeOperationsPanel);
    return () => {
      window.removeEventListener('keydown', closeOperationsPanel);
      drawerPriorFocus.current?.focus({ preventScroll: true });
    };
  }, [activePanel]);

  const currentPlayer = useMemo(
    () => findIdentityRow<Player>(players, identity),
    [identity, players],
  );
  const currentInventory = useMemo(
    () => findIdentityRow<Inventory>(inventories, identity),
    [identity, inventories],
  );
  const currentProfileRow = useMemo(
    () => findIdentityRow<OperatorProfileRow>(operatorProfiles, identity),
    [identity, operatorProfiles],
  );
  const currentEconomy = useMemo(
    () => findIdentityRow<PlayerEconomy>(playerEconomies, identity),
    [identity, playerEconomies],
  );
  const currentPlayerAccess = useMemo(
    () => findIdentityRow(playerAccessRows, identity),
    [identity, playerAccessRows],
  );
  const currentSummary = useMemo(
    () => findReturnSummary(returnSummaries, identity),
    [identity, returnSummaries],
  );
  const currentWorld = worlds[0];
  const currentBlackout = useMemo(
    () => regionalBlackouts.find((row: RegionalBlackout) => row.active),
    [regionalBlackouts],
  );
  const identityHex = identity?.toHexString();
  const tablesReady =
    playersReady &&
    inventoriesReady &&
    worldReady &&
    tilesReady &&
    profilesReady &&
    economiesReady &&
    marketReady &&
    blackoutReady &&
    contributionsReady &&
    playerAccessReady &&
    hintsReady &&
    charactersReady &&
    ownershipReady &&
    activeCharacterReady &&
    publicProfileReady;

  const hintStatus = hintRows[0];
  const activeCharacterKey = activeCharacters[0]?.characterKey ?? '';
  const activeCharacter = characterDefinitions.find(
    character => character.key === activeCharacterKey,
  );
  const characterOptions = useMemo<CharacterProfileOption[]>(() => {
    const owned = new Set(
      ownedCharacters
        .filter(character => !character.revokedAt)
        .map(character => character.characterKey),
    );
    return characterDefinitions
      .filter(character => character.enabled && owned.has(character.key))
      .map(character => ({
        key: character.key,
        label: character.displayName,
        role: titleCase(character.role),
        premium: character.premium,
        boon: `+${character.boonPercent}% ${titleCase(character.boonStat)}`,
        tradeoff: `${character.tradeoffPercent}% ${titleCase(character.tradeoffStat)}`,
      }));
  }, [characterDefinitions, ownedCharacters]);
  const publicProfileUrl = publicProfileRows[0]
    ? `${window.location.origin}/operator/${encodeURIComponent(publicProfileRows[0].slug)}`
    : undefined;
  const hintRefillLabel = hintStatus?.nextRefillAt
    ? `Next charge in ${countdownLabel(
        (hintStatus.nextRefillAt.toDate().getTime() - now) / 1_000,
      )}`
    : undefined;

  useEffect(() => {
    if (!identityHex || !currentPlayerAccess) return;
    const state = currentPlayerAccess.state;
    if (state !== 'left' && state !== 'kicked') {
      clearIntentionalExit(identityHex);
      setLocalExitReason(undefined);
      setLocalKickedUntil(undefined);
      setLeavePending(false);
      setLeaveError(undefined);
      return;
    }

    // An explicit Re-enter action survives the one reload needed to rebuild a
    // manually closed SpacetimeDB socket. Ordinary reloads remain exited.
    const reentryRequested = readReentryRequested(identityHex);
    const kickStillActive = Boolean(
      state === 'kicked' &&
      currentPlayerAccess.kickedUntil &&
      currentPlayerAccess.kickedUntil.toDate().getTime() > Date.now(),
    );
    if (reentryRequested && !kickStillActive) return;
    if (reentryRequested) clearReentryRequest(identityHex);

    storeIntentionalExit(identityHex);
    setLocalExitReason(state);
    setLocalKickedUntil(currentPlayerAccess.kickedUntil?.toDate());
    setActivePanel(undefined);
    setProfileOpen(false);
    setTutorialOpen(false);
    setResumingSession(false);

    const liveConnection = connection.getConnection();
    const disconnectTimer = window.setTimeout(
      () => liveConnection?.disconnect(),
      0,
    );
    return () => window.clearTimeout(disconnectTimer);
  }, [connection, currentPlayerAccess, identityHex]);

  useEffect(() => {
    if (
      !identityHex ||
      !currentPlayer ||
      tutorialHydratedIdentity.current === identityHex
    ) {
      return;
    }

    if (
      currentPlayerAccess?.state === 'left' ||
      currentPlayerAccess?.state === 'kicked'
    ) return;

    tutorialHydratedIdentity.current = identityHex;
    const progress = readTutorialProgress(identityHex);
    if (progress?.status === 'pending') {
      setTutorialStep(progress.step);
      setTutorialOpen(true);
    }
    // No marker is intentionally a no-op: established identities created
    // before the guide existed should never be forced into onboarding.
  }, [currentPlayer, currentPlayerAccess?.state, identityHex]);

  useEffect(() => {
    if (!connected) {
      autoRejoinedIdentity.current = undefined;
      if (currentPlayer || sessionAtBoot.hadToken) {
        setResumingSession(true);
      }
    }
  }, [connected, currentPlayer]);

  useEffect(() => {
    if (
      !connected ||
      !tablesReady ||
      !identityHex ||
      autoRejoinedIdentity.current === identityHex
    ) {
      return;
    }

    const accessState = currentPlayerAccess?.state;
    if (accessState === 'left' || accessState === 'kicked') {
      const wantsReentry = readReentryRequested(identityHex);
      const kickStillActive = Boolean(
        accessState === 'kicked' &&
        currentPlayerAccess?.kickedUntil &&
        currentPlayerAccess.kickedUntil.toDate().getTime() > Date.now(),
      );
      if (!wantsReentry || kickStillActive) {
        autoRejoinedIdentity.current = identityHex;
        setResumingSession(false);
        return;
      }

      autoRejoinedIdentity.current = identityHex;
      setResumingSession(true);
      setReentryPending(true);
      setReentryError(undefined);
      void reenterWorld()
        .then(() => {
          clearIntentionalExit(identityHex);
          clearReentryRequest(identityHex);
          setLocalExitReason(undefined);
          setLocalKickedUntil(undefined);
          setLeavePending(false);
          setReentryPending(false);
          setResumingSession(false);
        })
        .catch(error => {
          const message = errorMessage(error);
          clearReentryRequest(identityHex);
          setReentryError(message);
          setReentryPending(false);
          setResumingSession(false);
          window.setTimeout(() => connection.getConnection()?.disconnect(), 0);
        });
      return;
    }

    // A callsign is presentation data, not an identity credential. Only
    // auto-resume when this page booted with a persisted SpacetimeDB token or
    // the authenticated identity already has a Player row. Otherwise keep the
    // saved callsign prefilled and let the user explicitly create the new
    // anonymous player, avoiding duplicate roster entries after site-data
    // clearing or an origin/database change.
    if (!sessionAtBoot.hadToken && !currentPlayer) {
      autoRejoinedIdentity.current = identityHex;
      setResumingSession(false);
      return;
    }

    const resumeName =
      currentPlayer?.displayName.trim() || sessionAtBoot.callsign.trim();
    if (!resumeName) {
      autoRejoinedIdentity.current = identityHex;
      setResumingSession(false);
      return;
    }

    autoRejoinedIdentity.current = identityHex;
    setResumingSession(true);
    setJoining(true);
    setJoinError(undefined);
    void joinWorld({ displayName: resumeName })
      .then(() => {
        setCallsign(resumeName);
        storeCallsign(resumeName);
        clearIntentionalExit(identityHex);
        clearReentryRequest(identityHex);
        setLocalExitReason(undefined);
        setLocalKickedUntil(undefined);
        setReentryPending(false);
        setReentryError(undefined);
      })
      .catch(error => {
        const message = errorMessage(error);
        clearReentryRequest(identityHex);
        setJoinError(message);
        setReentryError(message);
        setNotice({ message, tone: 'error' });
        setResumingSession(false);
        setReentryPending(false);
      })
      .finally(() => setJoining(false));
  }, [
    connected,
    currentPlayer?.displayName,
    currentPlayerAccess,
    connection,
    identityHex,
    joinWorld,
    reenterWorld,
    tablesReady,
  ]);

  useEffect(() => {
    if (!currentPlayer) return;
    const initialTileId = currentPlayer.homeTileId.toString();
    setSelectedTileId(value => value ?? initialTileId);
  }, [currentPlayer]);

  const persistedProfile = useMemo<OperatorProfile>(() => {
    return {
      callsign:
        (currentPlayer?.displayName ?? callsign) || DEFAULT_PROFILE.callsign,
      role: asRole(currentProfileRow?.role ?? DEFAULT_PROFILE.role),
      suitColor: /^#[0-9a-f]{6}$/i.test(currentProfileRow?.suitColor ?? '')
        ? currentProfileRow!.suitColor
        : DEFAULT_PROFILE.suitColor,
      crest: asCrest(currentProfileRow?.crest ?? DEFAULT_PROFILE.crest),
    };
  }, [callsign, currentPlayer?.displayName, currentProfileRow]);

  useEffect(() => {
    if (!profileOpen) setProfileDraft(persistedProfile);
  }, [persistedProfile, profileOpen]);

  useEffect(() => {
    if (!profileOpen) setSelectedCharacterKey(activeCharacterKey);
  }, [activeCharacterKey, profileOpen]);

  useEffect(() => {
    if (!profileOpen) {
      setProfileSlugDraft(
        publicProfileRows[0]?.slug ?? operatorSlug(persistedProfile.callsign, identityHex),
      );
    }
  }, [identityHex, persistedProfile.callsign, profileOpen, publicProfileRows]);

  const visibleProfile = profileOpen ? profileDraft : persistedProfile;

  const visiblePlayers = useMemo(
    () =>
      [...players]
        .sort((left, right) => {
          const leftSelf = sameIdentity(left.identity, identity) ? 1 : 0;
          const rightSelf = sameIdentity(right.identity, identity) ? 1 : 0;
          if (leftSelf !== rightSelf) return rightSelf - leftSelf;
          if (left.online !== right.online) return Number(right.online) - Number(left.online);
          const leftSeen = left.lastSeenAt.microsSinceUnixEpoch;
          const rightSeen = right.lastSeenAt.microsSinceUnixEpoch;
          return leftSeen > rightSeen ? -1 : leftSeen < rightSeen ? 1 : 0;
        })
        .slice(0, 10),
    [identity, players],
  );

  const playerNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const row of players) {
      names.set(row.identity.toHexString(), row.displayName);
    }
    return names;
  }, [players]);

  const economyByIdentity = useMemo(() => {
    const map = new Map<string, PlayerEconomy>();
    for (const row of playerEconomies) {
      map.set(row.identity.toHexString(), row);
    }
    return map;
  }, [playerEconomies]);

  const profileByIdentity = useMemo(() => {
    const map = new Map<string, OperatorProfileRow>();
    for (const row of operatorProfiles) {
      map.set(row.identity.toHexString(), row);
    }
    return map;
  }, [operatorProfiles]);

  const leaderboardEntries = useMemo<OperatorLeaderboardEntry[]>(
    () =>
      players.flatMap(row => {
        const key = row.identity.toHexString();
        const economy = economyByIdentity.get(key);
        if (!economy) return [];
        const profile = profileByIdentity.get(key);
        const homeTile = tiles.find(tile => tile.id === row.homeTileId);
        return [{
          id: key,
          displayName: row.displayName,
          role: titleCase(profile?.role ?? 'gridkeeper'),
          online: row.online,
          isSelf: key === identityHex,
          lastSeenLabel: relativeTime(row.lastSeenAt.toDate(), now),
          credits: economy.credits,
          legacy: economy.legacy,
          reputation: economy.reputation,
          heat: economy.heat,
          homeLabel: homeTile ? titleCase(homeTile.district) : undefined,
          protectionLabel:
            economy.newPlayerProtectionUntil.toDate().getTime() > now
              ? `${Math.ceil((economy.newPlayerProtectionUntil.toDate().getTime() - now) / 1_000)}s protection`
              : undefined,
        }];
      }),
    [economyByIdentity, identityHex, now, players, profileByIdentity, tiles],
  );

  const buildingsByTile = useMemo(() => {
    const map = new Map<number, Building[]>();
    for (const structure of buildings) {
      const list = map.get(structure.tileId) ?? [];
      list.push(structure);
      map.set(structure.tileId, list);
    }
    return map;
  }, [buildings]);

  const occupantsByTile = useMemo(() => {
    const map = new Map<number, number>();
    for (const row of visiblePlayers) {
      map.set(row.homeTileId, (map.get(row.homeTileId) ?? 0) + 1);
    }
    return map;
  }, [visiblePlayers]);

  const tileViews = useMemo<HexTileView[]>(() => {
    return [...tiles]
      .sort((left, right) => left.id - right.id)
      .map((row: Tile) => {
        const tileBuildings = buildingsByTile.get(row.id) ?? [];
        const weakest = tileBuildings.reduce<Building | undefined>(
          (result, item) =>
            !result || item.health < result.health ? item : result,
          undefined,
        );
        const buildingLabel = tileBuildings.length
          ? `${titleCase(tileBuildings[0].kind)}${
              tileBuildings.length > 1 ? ` +${tileBuildings.length - 1}` : ''
            }`
          : undefined;
        return {
          id: row.id.toString(),
          q: row.q,
          r: row.r,
          district: titleCase(row.district),
          label:
            DISTRICT_RESOURCE_NAMES[asTileResource(row.resource)],
          pulseNumber: row.pulseNumber,
          resource: asTileResource(row.resource),
          building: buildingLabel,
          buildingHealth: weakest
            ? Math.round((weakest.health / weakest.maxHealth) * 100)
            : undefined,
          structureCount: row.structureCount,
          structureCapacity: row.resource === 'civic' ? row.structureCount : 2,
          occupants: occupantsByTile.get(row.id) ?? 0,
          isBuildable:
            row.online && row.resource !== 'civic' && row.structureCount < 2,
          isDisabled: !row.online,
          alert: !row.online
            ? currentBlackout && row.district === currentBlackout.district
              ? `${titleCase(row.district)} blackout · recovery ${currentBlackout.energyContributed}/${currentBlackout.energyRequired} ENG, ${currentBlackout.techContributed}/${currentBlackout.techRequired} TEC · ${titleCase(currentBlackout.resource)} scarcity active.`
              : `${titleCase(row.district)} district is disconnected from the grid.`
            : weakest && weakest.health / weakest.maxHealth < 0.6
              ? `${titleCase(weakest.kind)} integrity is below 60%.`
              : currentPlayer?.homeTileId === row.id
                ? 'Your home production sector.'
                : undefined,
        };
      });
  }, [
    buildingsByTile,
    currentBlackout,
    currentPlayer?.homeTileId,
    occupantsByTile,
    tiles,
  ]);

  const selectedTile = tileViews.find(tile => tile.id === selectedTileId);
  const hintText = useMemo(() => {
    const kind = hintStatus?.lastHintKey.split(':').at(-1);
    const district = selectedTile?.label;
    if (kind === 'objective') {
      return 'Start with the highlighted First Shift objective; it is the safest path to early city capacity.';
    }
    if (kind === 'resource') {
      return district
        ? `${district} is selected. Compare its resource badge with the action cost before committing.`
        : 'Select a lit district whose resource badge matches the action cost shown in District Command.';
    }
    if (kind === 'cooperate') {
      return 'Check the live operator roster before spending scarce reserves; a complementary role may already be covering this district.';
    }
    return undefined;
  }, [hintStatus?.lastHintKey, selectedTile?.label]);
  const selectedTileRow = tiles.find(row => row.id.toString() === selectedTileId);
  const selectedBuildings = selectedTileRow
    ? buildingsByTile.get(selectedTileRow.id) ?? []
    : [];
  const inventoryView = useMemo(
    () => inventoryResources(currentInventory),
    [currentInventory],
  );

  const operatorEconomy = useMemo<OperatorEconomyView | undefined>(() => {
    if (!currentEconomy) return undefined;
    const protectionEnds = currentEconomy.newPlayerProtectionUntil.toDate().getTime();
    return {
      credits: currentEconomy.credits,
      legacy: currentEconomy.legacy,
      reputation: currentEconomy.reputation,
      heat: currentEconomy.heat,
      protectionLabel:
        protectionEnds > now
          ? `${Math.ceil((protectionEnds - now) / 1_000)}s protected`
          : undefined,
    };
  }, [currentEconomy, now]);

  const marketPriceView = useMemo<MarketPriceView[]>(
    () =>
      [...marketPrices]
        .filter((row: MarketPrice) =>
          TRADE_RESOURCE_KINDS.includes(row.resource as ResourceKind),
        )
        .sort(
          (left, right) =>
            TRADE_RESOURCE_KINDS.indexOf(asResource(left.resource)) -
            TRADE_RESOURCE_KINDS.indexOf(asResource(right.resource)),
        )
        .map(row => ({
          resource: asResource(row.resource),
          baseBuyPrice: row.baseBuyPrice,
          baseSellPrice: row.baseSellPrice,
          buyPrice: row.buyPrice,
          sellPrice: row.sellPrice,
          scarcityActive: row.scarcityActive,
        })),
    [marketPrices],
  );

  const blackoutView = useMemo<BlackoutRecoveryView | undefined>(() => {
    if (!currentBlackout) return undefined;
    const seconds = Math.max(
      0,
      Math.ceil((currentBlackout.expiresAt.toDate().getTime() - now) / 1_000),
    );
    return {
      sequence: currentBlackout.sequence.toString(),
      district: titleCase(currentBlackout.district),
      resource: asResource(currentBlackout.resource),
      expiresLabel:
        seconds > 0
          ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} remaining`
          : 'Expiry awaiting server tick',
      energyRequired: currentBlackout.energyRequired,
      techRequired: currentBlackout.techRequired,
      energyContributed: currentBlackout.energyContributed,
      techContributed: currentBlackout.techContributed,
      contributorCount: currentBlackout.contributorCount,
    };
  }, [currentBlackout, now]);

  const myBlackoutContribution = useMemo(
    () =>
      blackoutContributions
        .filter(
          (row: BlackoutContribution) =>
            currentBlackout &&
            row.blackoutSequence === currentBlackout.sequence &&
            sameIdentity(row.playerIdentity, identity),
        )
        .reduce((total, row) => total + row.amount, 0),
    [blackoutContributions, currentBlackout, identity],
  );

  const tileActions = useMemo<TileAction[]>(() => {
    if (!selectedTile || !selectedTileRow || !currentPlayer) return [];
    const actions: TileAction[] = [];
    const moveDisabled = !currentPlayer.canAct;
    const moveReason = moveDisabled
      ? 'Move committed; refreshes on the next 10-minute world tick.'
      : undefined;

    if (
      selectedTileRow.resource !== 'civic' &&
      selectedTileRow.online &&
      selectedTileRow.structureCount < 2
    ) {
      const existingKinds = new Set(selectedBuildings.map(item => item.kind));
      for (const [kind, costs] of Object.entries(BUILDING_COSTS)) {
        if (existingKinds.has(kind)) continue;
        const affordable = canAfford(currentInventory, costs);
        actions.push({
          id: `build:${kind}`,
          label: `Build ${titleCase(kind)}`,
          description: BUILDING_DESCRIPTIONS[kind],
          cost: costsToView(costs),
          disabled: moveDisabled || !affordable,
          disabledReason:
            moveReason ?? (!affordable ? 'Insufficient reserves.' : undefined),
        });
      }
    }

    for (const damaged of selectedBuildings.filter(
      row => row.health < row.maxHealth,
    )) {
      const affordable = canAfford(currentInventory, { tech: 1 });
      actions.unshift({
        id: `repair:${damaged.id}`,
        label: `Repair ${titleCase(damaged.kind)}`,
        description: 'Restore 35 integrity and stabilize the sector.',
        cost: costsToView({ tech: 1 }),
        disabled: moveDisabled || !selectedTileRow.online || !affordable,
        disabledReason:
          moveReason ??
          (!selectedTileRow.online
            ? 'Resolve the blackout first.'
            : !affordable
              ? 'Requires one Tech.'
              : undefined),
        tone: 'urgent',
      });
    }

    if (selectedBuildings.length) {
      const affordable = canAfford(currentInventory, { materials: 1 });
      actions.push({
        id: 'defend',
        label: 'Reinforce district',
        description: 'Improve building integrity and city stability.',
        cost: costsToView({ materials: 1 }),
        disabled:
          moveDisabled ||
          !selectedTileRow.online ||
          !affordable,
        disabledReason:
          moveReason ??
          (!selectedTileRow.online
            ? 'Restore the district grid first.'
            : !affordable
              ? 'Requires one Material.'
              : undefined),
      });
    }

    const rivalStructure = selectedBuildings.some(
      row => !sameIdentity(row.ownerIdentity, identity),
    );
    if (
      rivalStructure &&
      selectedTileRow.resource !== 'civic' &&
      selectedTileRow.id !== currentPlayer.homeTileId
    ) {
      const affordable = canAfford(currentInventory, { tech: 1 });
      actions.push({
        id: 'sabotage',
        label: 'Disrupt rival asset',
        description: 'Damage a rival structure without destroying it.',
        cost: costsToView({ tech: 1 }),
        disabled:
          moveDisabled ||
          !selectedTileRow.online ||
          (currentWorld?.stability ?? 0) < 40 ||
          !affordable,
        disabledReason:
          moveReason ??
          (!affordable
            ? 'Requires one Tech.'
            : (currentWorld?.stability ?? 0) < 40
              ? 'Safety lock: city stability is too low.'
              : undefined),
        tone: 'urgent',
      });
    }

    if (selectedTileRow.resource === 'civic') {
      const canFeed = canAfford(currentInventory, { supply: 1 });
      const canPower = canAfford(currentInventory, { energy: 1 });
      actions.push(
        {
          id: 'feed',
          label: 'Feed the city',
          description: 'Convert Supply into food and stability.',
          cost: costsToView({ supply: 1 }),
          disabled: moveDisabled || !canFeed,
          disabledReason:
            moveReason ?? (!canFeed ? 'Requires one Supply.' : undefined),
        },
        {
          id: 'power',
          label: 'Charge the grid',
          description: 'Convert Energy into ten city power.',
          cost: costsToView({ energy: 1 }),
          disabled: moveDisabled || !canPower,
          disabledReason:
            moveReason ?? (!canPower ? 'Requires one Energy.' : undefined),
        },
      );
    }

    if (
      currentBlackout &&
      selectedTileRow.district === currentBlackout.district
    ) {
      const requirements = [
        {
          resource: 'energy' as const,
          remaining:
            currentBlackout.energyRequired - currentBlackout.energyContributed,
        },
        {
          resource: 'tech' as const,
          remaining: currentBlackout.techRequired - currentBlackout.techContributed,
        },
      ];
      for (const requirement of requirements.reverse()) {
        if (requirement.remaining <= 0) continue;
        const cost = { [requirement.resource]: 1 } as Partial<
          Record<ResourceKind, number>
        >;
        const affordable = canAfford(currentInventory, cost);
        actions.unshift({
          id: `contribute-blackout:${requirement.resource}`,
          label: `Contribute ${titleCase(requirement.resource)}`,
          description: `Add one ${titleCase(requirement.resource)} to shared blackout recovery.`,
          cost: costsToView(cost),
          disabled: moveDisabled || !affordable,
          disabledReason:
            moveReason ??
            (!affordable
              ? `Requires one ${titleCase(requirement.resource)}.`
              : undefined),
          tone: 'urgent',
        });
      }
    }

    return actions;
  }, [
    currentInventory,
    currentPlayer,
    currentBlackout,
    currentWorld?.stability,
    identity,
    selectedBuildings,
    selectedTile,
    selectedTileRow,
  ]);

  const primaryAction = useMemo(() => {
    if (
      selectedTileRow?.id === currentPlayer?.homeTileId &&
      !selectedBuildings.some(item => item.kind === 'shelter')
    ) {
      return tileActions.find(action => action.id === 'build:shelter');
    }
    return (
      tileActions.find(action => action.tone === 'urgent' && !action.disabled) ??
      tileActions.find(action => !action.disabled) ??
      tileActions[0]
    );
  }, [currentPlayer?.homeTileId, selectedBuildings, selectedTileRow?.id, tileActions]);

  const offers = useMemo<TradeOfferView[]>(() => {
    if (!identity) return [];
    return [...tradeOffers]
      .filter((offer: TradeOffer) => offer.status === 'active')
      .sort((left, right) => (left.id > right.id ? -1 : 1))
      .map(offer => {
        const ownerHex = offer.creatorIdentity.toHexString();
        const expiresMs = Number(offer.expiresAtMicros / 1_000n);
        const secondsLeft = Math.max(0, Math.ceil((expiresMs - now) / 1_000));
        const isMine = offer.creatorIdentity.isEqual(identity);
        const wanted = asResource(offer.wantResource);
        return {
          id: offer.id.toString(),
          proposer:
            playerNames.get(ownerHex) ?? `Operator ${ownerHex.slice(0, 5)}`,
          offering: {
            resource: asResource(offer.giveResource),
            amount: offer.giveAmount,
          },
          requesting: { resource: wanted, amount: offer.wantAmount },
          expiresLabel: `${secondsLeft}s remaining`,
          isMine,
          canAccept:
            !isMine &&
            secondsLeft > 0 &&
            Boolean(
              currentInventory && currentInventory[wanted] >= offer.wantAmount,
            ),
        };
      });
  }, [currentInventory, identity, now, playerNames, tradeOffers]);

  const recap = useMemo<ReturnRecapData | null>(() => {
    if (
      !currentSummary ||
      currentSummary.acknowledged ||
      currentSummary.awayMicros < 5_000_000n
    ) {
      return null;
    }
    const key = currentSummary.returnedAt.microsSinceUnixEpoch.toString();
    if (key === recapDismissedKey) return null;
    return {
      awayFor: durationLabel(currentSummary.awayMicros),
      headline: `${counted(currentSummary.tickDelta, 'world tick')}, ${counted(currentSummary.tradeDelta, 'trade')}, and ${counted(currentSummary.blackoutDelta, 'blackout')} changed the city.`,
      populationDelta:
        currentSummary.populationAfter - currentSummary.populationBefore,
      pulseCount: Number(currentSummary.pulseDelta),
      resourcesGained: [],
      events: [],
    };
  }, [currentSummary, recapDismissedKey]);

  const condition: WorldCondition = currentWorld?.blackoutActive
    ? 'blackout'
    : (currentWorld?.stability ?? 0) < 30 ||
        currentWorld?.food === 0 ||
        currentWorld?.power === 0
      ? 'critical'
      : (currentWorld?.stability ?? 0) < 60 ||
          (currentWorld?.food ?? 0) < 15 ||
          (currentWorld?.power ?? 0) < 15
        ? 'strained'
        : 'stable';

  const systemStatusLabel = currentWorld?.blackoutActive
    ? `${titleCase(currentWorld.blackoutDistrict)} blackout`
    : currentWorld?.food === 0 && currentWorld.power === 0
      ? 'food + grid depleted'
      : currentWorld?.food === 0
        ? 'food depleted'
        : currentWorld?.power === 0
          ? 'grid depleted'
          : (currentWorld?.stability ?? 0) < 30
            ? 'critical pressure'
            : (currentWorld?.food ?? 0) < 15 && (currentWorld?.power ?? 0) < 15
              ? 'food + grid low'
              : (currentWorld?.food ?? 0) < 15
                ? 'food reserves low'
                : (currentWorld?.power ?? 0) < 15
                  ? 'grid reserves low'
                  : (currentWorld?.stability ?? 0) < 60
                    ? 'stability strained'
                    : 'systems stable';

  const pulseSecondsRemaining = currentWorld
    ? Math.max(
        0,
        PULSE_SECONDS -
          (now - currentWorld.lastPulseAt.toDate().getTime()) / 1_000,
      )
    : PULSE_SECONDS;

  const sceneBuildings = useMemo<SceneBuilding[]>(
    () =>
      buildings.map(row => ({
        id: row.id.toString(),
        tileId: row.tileId,
        kind: row.kind,
        health: row.health,
        maxHealth: row.maxHealth,
        isMine: sameIdentity(row.ownerIdentity, identity),
      })),
    [buildings, identity],
  );

  const sceneOperators = useMemo<SceneOperator[]>(
    () =>
      visiblePlayers.map(row => {
        const key = row.identity.toHexString();
        const profile = profileByIdentity.get(key);
        return {
          id: key,
          isSelf: key === identityHex,
          name: row.displayName,
          tileId: row.homeTileId,
          online: row.online,
          color: profile?.suitColor,
          crest: profile?.crest,
        };
      }),
    [identityHex, profileByIdentity, visiblePlayers],
  );

  const homeHasShelter = Boolean(
    currentPlayer &&
      (buildingsByTile.get(currentPlayer.homeTileId) ?? []).some(
        item => item.kind === 'shelter',
      ),
  );

  const homeTileRow = currentPlayer
    ? tiles.find(row => row.id === currentPlayer.homeTileId)
    : undefined;
  const shelterCost = BUILDING_COSTS.shelter;
  const shelterReady = Boolean(
    currentPlayer?.canAct &&
      homeTileRow?.online &&
      (homeTileRow?.structureCount ?? 2) < 2 &&
      canAfford(currentInventory, shelterCost),
  );
  const shelterReadiness = shelterReady
    ? `Ready · ${costsToView(shelterCost)
        .map(item => `${item.amount} ${RESOURCE_CODES[item.kind]}`)
        .join(' + ')}`
    : !currentPlayer?.canAct
      ? `Move committed · refreshes within ${countdownLabel(WORLD_TICK_SECONDS)}`
      : !homeTileRow?.online
        ? 'Home grid offline · restore power first'
        : !canAfford(currentInventory, shelterCost)
          ? 'Insufficient reserves'
          : 'Home sector has no open permit';

  const objective = useMemo(() => {
    if (!homeHasShelter) {
      return {
        step: 1,
        title: 'Establish your home',
        detail:
          'Build a Shelter in your home sector. The new structure remains in the shared city and raises capacity by 25.',
        reward: shelterReadiness,
      };
    }
    if (currentBlackout && blackoutView) {
      const energyNeeded =
        currentBlackout.energyContributed < currentBlackout.energyRequired;
      const techNeeded =
        currentBlackout.techContributed < currentBlackout.techRequired;
      const blackoutAffordable =
        (energyNeeded && canAfford(currentInventory, { energy: 1 })) ||
        (techNeeded && canAfford(currentInventory, { tech: 1 }));
      return {
        step: 3,
        title: `Restore the ${titleCase(currentBlackout.district)} grid`,
        detail:
          `Shared recovery: ${currentBlackout.energyContributed}/${currentBlackout.energyRequired} ENG · ${currentBlackout.techContributed}/${currentBlackout.techRequired} TEC. Inspect the affected ward and contribute available reserves.`,
        reward:
          currentPlayer?.canAct && blackoutAffordable
            ? `${myBlackoutContribution ? `You contributed ${myBlackoutContribution} · ` : ''}${blackoutView.expiresLabel}`
            : !currentPlayer?.canAct
              ? `Move committed · refreshes within ${countdownLabel(WORLD_TICK_SECONDS)}`
              : 'Needs ENG or TEC reserve',
        urgent: true,
      };
    }
    return {
      step: 2,
      title: 'Prepare the next pulse',
      detail:
        'Every 12 minutes, a server-side 2d6 pulse awards resources to districts whose Pulse number matches the roll. Review reserves or post an exchange while the Civic Core counts down.',
      reward: `Next pulse in ${countdownLabel(pulseSecondsRemaining)}${
        currentWorld?.lastPulseTotal
          ? ` · last roll ${currentWorld.lastPulseTotal}`
          : ''
      }`,
    };
  }, [
    currentInventory,
    currentPlayer?.canAct,
    currentBlackout,
    blackoutView,
    homeHasShelter,
    myBlackoutContribution,
    pulseSecondsRemaining,
    shelterReadiness,
  ]);

  async function handleJoin() {
    if (!callsign.trim() || joining) return;
    const savedTutorial = identityHex
      ? readTutorialProgress(identityHex)
      : undefined;
    const shouldBeginTutorial = Boolean(
      identityHex &&
      !currentPlayer &&
      savedTutorial?.status !== 'completed',
    );
    setJoining(true);
    setJoinError(undefined);
    try {
      await joinWorld({ displayName: callsign.trim() });
      storeCallsign(callsign.trim());
      if (identityHex) {
        clearIntentionalExit(identityHex);
        clearReentryRequest(identityHex);
      }
      if (shouldBeginTutorial && identityHex) {
        const nextStep = savedTutorial?.status === 'pending'
          ? savedTutorial.step
          : 0;
        storeTutorialPending(identityHex, nextStep);
        setTutorialStep(nextStep);
        setTutorialOpen(true);
      }
      setResumingSession(false);
      setNotice({
        message: 'Identity linked. Welcome to the night shift.',
        tone: 'success',
      });
    } catch (error) {
      setJoinError(errorMessage(error));
    } finally {
      setJoining(false);
    }
  }

  function openOperatorGuide() {
    if (!identityHex) return;
    storeTutorialPending(identityHex, 0);
    setTutorialStep(0);
    setActivePanel(undefined);
    setProfileOpen(false);
    setTutorialOpen(true);
  }

  function changeTutorialStep(step: number) {
    const nextStep = Math.max(
      0,
      Math.min(OPERATOR_TUTORIAL_STEP_COUNT - 1, step),
    );
    setTutorialStep(nextStep);
    if (identityHex) storeTutorialPending(identityHex, nextStep);
  }

  function completeTutorial() {
    if (identityHex) storeTutorialCompleted(identityHex);
    setTutorialOpen(false);
  }

  async function handleAction(action: TileAction, tile: HexTileView) {
    setPendingActionId(action.id);
    setNotice(undefined);
    setActionRejection(undefined);
    if (action.id.startsWith('contribute-blackout:')) {
      setBlackoutRejection(undefined);
    }
    try {
      if (action.id.startsWith('build:')) {
        await build({
          tileId: Number(tile.id),
          buildingKind: action.id.slice(6),
        });
      } else if (action.id.startsWith('repair:')) {
        await repair({ buildingId: BigInt(action.id.slice(7)) });
      } else if (action.id === 'feed') {
        await feed({ amount: 1 });
      } else if (action.id === 'power') {
        await power({ amount: 1 });
      } else if (action.id === 'defend') {
        await defend({ tileId: Number(tile.id) });
      } else if (action.id === 'sabotage') {
        await sabotage({ tileId: Number(tile.id) });
      } else if (action.id.startsWith('contribute-blackout:')) {
        const resource = action.id.slice('contribute-blackout:'.length);
        if (resource !== 'energy' && resource !== 'tech') {
          throw new Error('Unsupported blackout contribution.');
        }
        await contributeToBlackout({ resource, amount: 1 });
      }
      setNotice({
        message: `${action.label} committed to the shared city.`,
        tone: 'success',
      });
      if (activePanel === 'actions') setActivePanel(undefined);
    } catch (error) {
      const message = errorMessage(error);
      if (action.id.startsWith('contribute-blackout:')) {
        setBlackoutRejection(message);
      }
      setActionRejection(message);
      setNotice({ message, tone: 'error' });
    } finally {
      setPendingActionId(undefined);
    }
  }

  async function handleBlackoutContribution(
    resource: 'energy' | 'tech',
    amount: number,
  ) {
    const actionId = `contribute-blackout:${resource}`;
    setPendingActionId(actionId);
    setBlackoutRejection(undefined);
    setActionRejection(undefined);
    setNotice(undefined);
    try {
      await contributeToBlackout({ resource, amount });
      setNotice({
        message: `${amount} ${RESOURCE_CODES[resource]} committed to shared blackout recovery.`,
        tone: 'success',
      });
    } catch (error) {
      const message = errorMessage(error);
      setBlackoutRejection(message);
      setActionRejection(message);
      setNotice({ message, tone: 'error' });
    } finally {
      setPendingActionId(undefined);
    }
  }

  async function handleCreateOffer() {
    setPendingOfferId('new');
    setNotice(undefined);
    setTradeRejection(undefined);
    try {
      await createTrade({
        giveResource: tradeDraft.offering.resource,
        giveAmount: tradeDraft.offering.amount,
        wantResource: tradeDraft.requesting.resource,
        wantAmount: tradeDraft.requesting.amount,
      });
      setNotice({
        message: 'Offer posted. Your offered resources are held in server escrow.',
        tone: 'success',
      });
    } catch (error) {
      const message = errorMessage(error);
      setTradeRejection(message);
      setNotice({ message, tone: 'error' });
    } finally {
      setPendingOfferId(undefined);
    }
  }

  async function handleOffer(
    offer: TradeOfferView,
    operation: 'accept' | 'cancel',
  ) {
    setPendingOfferId(offer.id);
    setNotice(undefined);
    setTradeRejection(undefined);
    try {
      if (operation === 'accept') {
        await acceptTrade({ tradeId: BigInt(offer.id) });
      } else {
        await cancelTrade({ tradeId: BigInt(offer.id) });
      }
      setNotice({
        message:
          operation === 'accept'
            ? 'Trade settled. Both operator inventories were updated.'
            : 'Offer cancelled and escrow returned.',
        tone: 'success',
      });
    } catch (error) {
      const message = errorMessage(error);
      setTradeRejection(message);
      setNotice({ message, tone: 'error' });
    } finally {
      setPendingOfferId(undefined);
    }
  }

  async function handleMarket(
    operation: 'buy' | 'sell',
    resource: ResourceKind,
    amount: number,
  ) {
    const operationId = `market-${operation}:${resource}`;
    setPendingMarketOperationId(operationId);
    setMarketRejection(undefined);
    setNotice(undefined);
    try {
      if (operation === 'buy') {
        await marketBuy({ resource, amount });
      } else {
        await marketSell({ resource, amount });
      }
      setNotice({
        message: `${titleCase(resource)} ${operation === 'buy' ? 'purchase' : 'sale'} settled by the City Market.`,
        tone: 'success',
      });
    } catch (error) {
      const message = errorMessage(error);
      setMarketRejection(message);
      setNotice({ message, tone: 'error' });
    } finally {
      setPendingMarketOperationId(undefined);
    }
  }

  async function closeRecap() {
    if (currentSummary) {
      setRecapDismissedKey(
        currentSummary.returnedAt.microsSinceUnixEpoch.toString(),
      );
    }
    try {
      await acknowledgeReturnSummary();
    } catch (error) {
      setNotice({ message: errorMessage(error), tone: 'error' });
    }
  }

  async function saveProfile() {
    setProfileSaving(true);
    setProfileError(undefined);
    try {
      if (
        selectedCharacterKey &&
        selectedCharacterKey !== activeCharacterKey
      ) {
        await selectCharacter({ characterKey: selectedCharacterKey });
      }
      await updateOperatorProfile({
        displayName: profileDraft.callsign.trim(),
        role: profileDraft.role,
        suitColor: profileDraft.suitColor,
        crest: profileDraft.crest,
      });
      if (authenticated) {
        await publishOperatorProfile({
          slug: profileSlugDraft || operatorSlug(profileDraft.callsign, identityHex),
        });
      }
      storeCallsign(profileDraft.callsign.trim());
      setCallsign(profileDraft.callsign.trim());
      setProfileOpen(false);
      setNotice({
        message: 'Operator signal synchronized across the shared city.',
        tone: 'success',
      });
    } catch (error) {
      setProfileError(errorMessage(error));
    } finally {
      setProfileSaving(false);
    }
  }

  async function unpublishProfile() {
    setProfileSaving(true);
    setProfileError(undefined);
    try {
      await unpublishOperatorProfile();
      setNotice({
        message: 'Public operator signal unpublished. Your private profile remains saved.',
        tone: 'success',
      });
    } catch (error) {
      setProfileError(errorMessage(error));
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleHint() {
    if (hintPending || !hintStatus?.charges) return;
    setHintPending(true);
    try {
      await useHint({ context: selectedTileId ? `district_${selectedTileId}` : 'city_overview' });
    } catch (error) {
      setNotice({ message: errorMessage(error), tone: 'error' });
    } finally {
      setHintPending(false);
    }
  }

  async function handleLeave() {
    if (leavePending || !identityHex) return;
    setLeavePending(true);
    setLeaveError(undefined);
    setReentryError(undefined);
    try {
      await leaveWorld();
      storeIntentionalExit(identityHex);
      clearReentryRequest(identityHex);
      setLocalExitReason('left');
      setLocalKickedUntil(undefined);
      setProfileOpen(false);
      setActivePanel(undefined);
      setTutorialOpen(false);
      setResumingSession(false);
      const liveConnection = connection.getConnection();
      window.setTimeout(() => liveConnection?.disconnect(), 0);
    } catch (error) {
      setLeaveError(errorMessage(error));
      setLeavePending(false);
    }
  }

  async function handleReenter() {
    if (!identityHex || reentryPending) return;
    setReentryPending(true);
    setReentryError(undefined);
    requestReentry(identityHex);

    if (!connected || !connection.getConnection()) {
      window.location.reload();
      return;
    }

    try {
      await reenterWorld();
      clearIntentionalExit(identityHex);
      clearReentryRequest(identityHex);
      setLocalExitReason(undefined);
      setLocalKickedUntil(undefined);
      setLeavePending(false);
      setReentryPending(false);
    } catch (error) {
      clearReentryRequest(identityHex);
      setReentryError(errorMessage(error));
      setReentryPending(false);
      window.setTimeout(() => connection.getConnection()?.disconnect(), 0);
    }
  }

  const authoritativeExitReason =
    currentPlayerAccess?.state === 'left' ||
    currentPlayerAccess?.state === 'kicked'
      ? currentPlayerAccess.state
      : undefined;
  const exitReason =
    localExitReason ??
    authoritativeExitReason ??
    (identityHex && readIntentionalExit(identityHex) ? 'left' : undefined);
  const exitKickedUntil =
    localKickedUntil ?? currentPlayerAccess?.kickedUntil?.toDate();

  if (exitReason) {
    return (
      <ExitPanel
        reason={exitReason}
        displayName={currentPlayer?.displayName ?? callsign}
        connected={connected}
        returning={reentryPending}
        kickedUntil={exitKickedUntil}
        now={now}
        error={reentryError}
        onReenter={() => void handleReenter()}
      />
    );
  }

  if (
    !currentPlayer?.online ||
    !currentWorld ||
    !currentEconomy ||
    !tablesReady
  ) {
    return (
      <div className="afterhours-app">
        <JoinPanel
          callsign={callsign}
          onCallsignChange={setCallsign}
          onJoin={() => void handleJoin()}
          isConnected={connected && tablesReady}
          isJoining={joining || (connected && !tablesReady)}
          error={joinError ?? connection.connectionError?.message}
          returningIdentity={identityHex?.slice(0, 10)}
          isResuming={
            resumingSession && !joinError && !connection.connectionError
          }
          isIdentityRecovery={sessionAtBoot.hadToken || Boolean(currentPlayer)}
          persistentStorageAvailable={persistentStorageAvailable}
        />
      </div>
    );
  }

  return (
    <div className="afterhours-app is-living-city">
      <main className="ah-living-shell">
        <CityHeader
          cycleLabel={`Shift ${currentWorld.ageTicks.toString().padStart(4, '0')}`}
          connected={connected}
          metrics={[
            {
              id: 'age',
              label: 'Age',
              value: currentWorld.ageTicks.toString().padStart(4, '0'),
            },
            {
              id: 'population',
              label: 'Residents',
              value: currentWorld.population.toLocaleString(),
              detail: `/ ${currentWorld.populationCap}`,
              tone: currentWorld.population > 0 ? 'positive' : 'critical',
            },
            {
              id: 'food',
              label: 'Food',
              value: currentWorld.food.toLocaleString(),
              tone: currentWorld.food < 15 ? 'critical' : 'neutral',
            },
            {
              id: 'power',
              label: 'Grid',
              value: currentWorld.power.toLocaleString(),
              tone: currentWorld.power < 15 ? 'critical' : 'neutral',
            },
            {
              id: 'stability',
              label: 'Stability',
              value: `${currentWorld.stability}%`,
              tone:
                currentWorld.stability < 30
                  ? 'critical'
                  : currentWorld.stability < 60
                    ? 'warning'
                    : 'positive',
            },
          ]}
          profile={visibleProfile}
          homeTileId={currentPlayer.homeTileId}
          economy={operatorEconomy}
          characterLabel={activeCharacter?.displayName}
          profileOpen={profileOpen}
          onToggleProfile={() => setProfileOpen(value => !value)}
          themePreference={themePreference}
          onThemePreferenceChange={onThemePreferenceChange}
        />

        <OperatorProfileDrawer
          open={profileOpen}
          profile={profileDraft}
          homeTileId={currentPlayer.homeTileId}
          economy={operatorEconomy}
          saving={profileSaving}
          leaving={leavePending}
          error={profileError}
          leaveError={leaveError}
          activeCharacterKey={selectedCharacterKey || activeCharacterKey}
          characterOptions={characterOptions}
          profileUrl={publicProfileUrl}
          profileSlug={profileSlugDraft}
          roomPreference={roomPreference}
          onChange={setProfileDraft}
          onCharacterChange={setSelectedCharacterKey}
          onProfileSlugChange={setProfileSlugDraft}
          onRoomPreferenceChange={onRoomPreferenceChange}
          onUnpublishProfile={authenticated && publicProfileUrl ? unpublishProfile : undefined}
          onSave={() => void saveProfile()}
          onLeave={() => void handleLeave()}
          onDeleteAccount={authenticated ? onDeleteAccount : undefined}
          onCancel={() => {
            setProfileDraft(persistedProfile);
            setProfileSlugDraft(
              publicProfileRows[0]?.slug ?? operatorSlug(persistedProfile.callsign, identityHex),
            );
            setProfileError(undefined);
            setProfileOpen(false);
          }}
        />

        {notice ? (
          <div
            className={`ah-notice ah-living-notice is-${notice.tone}`}
            role={notice.tone === 'error' ? 'alert' : 'status'}
          >
            <span>{notice.message}</span>
            <button
              type="button"
              onClick={() => setNotice(undefined)}
              aria-label="Dismiss status message"
            >
              <X size={15} />
            </button>
          </div>
        ) : null}

        <section
          className={`ah-experience-frame is-${viewMode}`}
          aria-label="Living Night City"
        >
          <RadialCityMap
            tiles={tileViews}
            buildings={sceneBuildings}
            operators={sceneOperators}
            homeTileId={currentPlayer.homeTileId}
            selectedTileId={selectedTileId}
            viewMode={viewMode}
            profile={visibleProfile}
            blackoutDistrict={
              currentWorld.blackoutActive
                ? titleCase(currentWorld.blackoutDistrict)
                : undefined
            }
            pulseSequence={currentWorld.pulseCount.toString()}
            lastPulseTotal={currentWorld.lastPulseTotal || undefined}
            onSelectTile={setSelectedTileId}
            onViewModeChange={setViewMode}
          />

          <div className={`ah-stage-status is-${condition}`} aria-live="polite">
            <span className="ah-stage-condition">
              <i />
              {tileViews.filter(tile => !tile.isDisabled).length}/{tileViews.length}{' '}
              districts · {systemStatusLabel}
            </span>
            <span className="ah-stage-detail">
              Pulse in {countdownLabel(pulseSecondsRemaining)}
            </span>
            <span className="ah-stage-detail">
              {visiblePlayers.filter(row => row.online).length} online
            </span>
          </div>

          <FirstShiftObjective {...objective} />

          <MobilePrimaryAction
            tile={selectedTile}
            action={primaryAction}
            pendingActionId={pendingActionId}
            onAction={(action, tile) => void handleAction(action, tile)}
          />

          <DistrictSummary
            tiles={tileViews}
            tile={selectedTile}
            homeTileId={currentPlayer.homeTileId}
            viewMode={viewMode}
            onSelectTile={setSelectedTileId}
            onToggleView={() =>
              setViewMode(mode => (mode === 'tactical' ? 'street' : 'tactical'))
            }
            onOpenActions={() => setActivePanel('actions')}
          />

          <p className="ah-camera-help" aria-hidden="true">
            {viewMode === 'tactical'
              ? '⌘/Ctrl +/− zoom · Click district · E inspect'
              : '⌘/Ctrl +/− zoom · Click district · E tactical view'}
          </p>
        </section>

        <CommandDeck
          tile={selectedTile}
          action={primaryAction}
          inventory={inventoryView}
          actionCount={tileActions.filter(action => !action.disabled).length}
          canAct={currentPlayer.canAct}
          pendingActionId={pendingActionId}
          onAction={(action, tile) => void handleAction(action, tile)}
          onOpenActions={() => setActivePanel('actions')}
          onOpenInventory={() => setActivePanel('inventory')}
        />

        <footer className="ah-city-eventbar">
          <p className="ah-city-event">
            <strong className={`ah-city-event-state is-${condition}`}>
              {condition}
            </strong>
            <span>
              Tick {currentWorld.tickCount.toString()} · Pulse{' '}
              {currentWorld.pulseCount.toString()} ·{' '}
              {currentWorld.blackoutActive
                ? `${titleCase(currentWorld.blackoutDistrict)} blackout active`
                : `${tileViews.length} districts online`}
            </span>
          </p>

          <nav className="ah-secondary-operations" aria-label="City operations">
            <HintControl
              remaining={hintStatus?.charges ?? 0}
              nextRefillLabel={hintRefillLabel}
              hint={hintText}
              disabled={hintPending}
              onUse={() => void handleHint()}
            />
            <button
              className="ah-guide-button ah-footer-operation-tab"
              type="button"
              onClick={openOperatorGuide}
            >
              <CircleHelp size={13} /> Guide
            </button>
            <button
              className="ah-footer-operation-tab"
              type="button"
              onClick={() => setActivePanel('market')}
            >
              <Handshake size={13} /> Market <b>{marketPriceView.length}</b>
            </button>
            <button
              className="ah-footer-operation-tab"
              type="button"
              onClick={() => setActivePanel('leaderboard')}
            >
              <Trophy size={13} /> Leaderboard{' '}
              <b>{Math.min(leaderboardEntries.length, 10)}</b>
            </button>
          </nav>
        </footer>
      </main>

      {activePanel ? (
        <div className="ah-drawer-layer">
          <button
            className="ah-drawer-scrim"
            type="button"
            aria-label="Close city operations panel"
            onClick={() => setActivePanel(undefined)}
          />
          <aside
            className="ah-game-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="city-operations-drawer-title"
            onPointerDown={event => {
              if (event.pointerType === 'touch') {
                drawerGesture.current = { x: event.clientX, y: event.clientY };
              }
            }}
            onPointerUp={event => {
              const start = drawerGesture.current;
              drawerGesture.current = undefined;
              if (
                event.pointerType === 'touch' &&
                start &&
                event.clientX - start.x > 80 &&
                Math.abs(event.clientY - start.y) < 64
              ) {
                setActivePanel(undefined);
              }
            }}
          >
            <header>
              <div>
                <p>City operations</p>
                <h2 id="city-operations-drawer-title">{drawerTitle(activePanel)}</h2>
              </div>
              <button
                type="button"
                autoFocus
                onClick={() => setActivePanel(undefined)}
                aria-label={`Close ${drawerTitle(activePanel)}`}
              >
                <X size={18} />
              </button>
            </header>
            <div className="ah-game-drawer-content">
              {activePanel === 'actions' ? (
                <>
                  {blackoutView &&
                  currentBlackout &&
                  selectedTileRow?.district === currentBlackout.district ? (
                    <BlackoutRecoveryPanel
                      blackout={blackoutView}
                      inventory={inventoryView}
                      canAct={currentPlayer.canAct}
                      pendingResource={
                        pendingActionId === 'contribute-blackout:energy'
                          ? 'energy'
                          : pendingActionId === 'contribute-blackout:tech'
                            ? 'tech'
                            : undefined
                      }
                      rejection={blackoutRejection}
                      onContribute={(resource, amount) =>
                        void handleBlackoutContribution(resource, amount)
                      }
                    />
                  ) : null}
                  <TileActionDrawer
                    tile={selectedTile}
                    actions={tileActions}
                    pendingActionId={pendingActionId}
                    rejection={actionRejection}
                    onAction={(action, tile) => void handleAction(action, tile)}
                  />
                </>
              ) : null}
              {activePanel === 'inventory' ? (
                <InventoryPanel resources={inventoryView} />
              ) : null}
              {activePanel === 'market' ? (
                <div className="ah-market-stack">
                  <CityMarketPanel
                    prices={marketPriceView}
                    inventory={inventoryView}
                    credits={currentEconomy?.credits ?? 0}
                    pendingOperationId={
                      pendingMarketOperationId ??
                      (pendingOfferId ? 'operator-exchange' : undefined)
                    }
                    rejection={marketRejection}
                    onBuy={(resource, amount) =>
                      void handleMarket('buy', resource, amount)
                    }
                    onSell={(resource, amount) =>
                      void handleMarket('sell', resource, amount)
                    }
                  />
                  <TradePanel
                    offers={offers}
                    inventory={inventoryView}
                    draft={tradeDraft}
                    onDraftChange={setTradeDraft}
                    onCreateOffer={() => void handleCreateOffer()}
                    onAcceptOffer={offer => void handleOffer(offer, 'accept')}
                    onCancelOffer={offer => void handleOffer(offer, 'cancel')}
                    pendingOfferId={pendingOfferId}
                    rejection={tradeRejection}
                    disabled={
                      !connected ||
                      Boolean(pendingOfferId) ||
                      Boolean(pendingMarketOperationId)
                    }
                  />
                </div>
              ) : null}
              {activePanel === 'leaderboard' ? (
                <OperatorLeaderboard operators={leaderboardEntries} />
              ) : null}
            </div>
          </aside>
        </div>
      ) : null}

      <ReturnRecap recap={recap} onClose={() => void closeRecap()} />
      <OperatorTutorial
        open={tutorialOpen}
        step={tutorialStep}
        onStepChange={changeTutorialStep}
        onSkip={completeTutorial}
        onStart={completeTutorial}
      />
    </div>
  );
}

export default App;
