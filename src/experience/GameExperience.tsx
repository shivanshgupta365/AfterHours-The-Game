import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import type { HexTileView } from '../components/types';
import { StreetScene, TacticalScene } from './Scenes';
import {
  type CityViewMode,
  type GameExperienceProps,
  type StreetInputState,
  type StreetSpawnState,
} from './types';
import './experience.css';

export type {
  CityViewMode,
  GameExperienceProps,
  OperatorProfile,
  SceneBuilding,
  SceneOperator,
} from './types';

interface BoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface BoundaryState {
  failed: boolean;
}

class WebGLBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('AfterHours 3D experience failed safely.', error, info.componentStack);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function supportsWebGL() {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: true }),
    );
  } catch {
    return false;
  }
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}

function WebGLContextGuard({ onLost }: { onLost: () => void }) {
  const canvas = useThree(state => state.gl.domElement);
  useEffect(() => {
    const handleLoss = (event: Event) => {
      event.preventDefault();
      onLost();
    };
    canvas.addEventListener('webglcontextlost', handleLoss, false);
    return () => canvas.removeEventListener('webglcontextlost', handleLoss, false);
  }, [canvas, onLost]);
  return null;
}

function isInteractiveTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(
    target.closest('button, a, input, select, textarea, [contenteditable="true"]'),
  );
}

function safeLabel(tile: HexTileView | undefined, fallback: string) {
  return tile?.label.trim() || fallback;
}

type MovementKey = 'forward' | 'back' | 'left' | 'right';

function movementKey(key: string): MovementKey | undefined {
  switch (key.toLowerCase()) {
    case 'w':
    case 'arrowup':
      return 'forward';
    case 's':
    case 'arrowdown':
      return 'back';
    case 'a':
    case 'arrowleft':
      return 'left';
    case 'd':
    case 'arrowright':
      return 'right';
    default:
      return undefined;
  }
}

function MovementButton({
  label,
  direction,
  inputRef,
}: {
  label: string;
  direction: MovementKey;
  inputRef: React.MutableRefObject<StreetInputState>;
}) {
  const setPressed = (pressed: boolean) => {
    inputRef.current[direction] = pressed;
  };
  const nudge = () => {
    const field = direction === 'forward'
      ? 'nudgeForward'
      : direction === 'back'
        ? 'nudgeBack'
        : direction === 'left'
          ? 'nudgeLeft'
          : 'nudgeRight';
    inputRef.current[field] = 0.16;
  };
  return (
    <button
      type="button"
      className={`ahx-move ahx-move--${direction}`}
      aria-label={`Move ${direction}`}
      onPointerDown={event => {
        event.currentTarget.setPointerCapture(event.pointerId);
        setPressed(true);
      }}
      onPointerUp={event => {
        setPressed(false);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }}
      onPointerCancel={() => setPressed(false)}
      onLostPointerCapture={() => setPressed(false)}
      onClick={nudge}
    >
      <span aria-hidden="true">{label}</span>
    </button>
  );
}

export function GameExperience({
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
  fallback,
}: GameExperienceProps) {
  const rootRef = useRef<HTMLElement>(null);
  const inputRef = useRef<StreetInputState>({
    forward: false,
    back: false,
    left: false,
    right: false,
    lookDeltaX: 0,
    nudgeForward: 0,
    nudgeBack: 0,
    nudgeLeft: 0,
    nudgeRight: 0,
  });
  const pointerLook = useRef({ active: false, pointerId: -1, x: 0 });
  const [webGLAvailable] = useState(supportsWebGL);
  const [contextLost, setContextLost] = useState(false);
  const [streetFocusId, setStreetFocusId] = useState(selectedTileId ?? tiles[0]?.id ?? '');
  const [streetSpawn, setStreetSpawn] = useState<StreetSpawnState>({
    tileId: selectedTileId ?? tiles[0]?.id ?? '',
    nonce: 0,
  });
  const [interactionMessage, setInteractionMessage] = useState('Experience ready');
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const mobile = useMediaQuery('(max-width: 620px), (pointer: coarse)');

  const selectedTile = useMemo(
    () => tiles.find(tile => tile.id === selectedTileId),
    [selectedTileId, tiles],
  );
  const streetTile = useMemo(
    () => tiles.find(tile => tile.id === streetFocusId),
    [streetFocusId, tiles],
  );

  useEffect(() => {
    if (tiles.some(tile => tile.id === streetFocusId)) return;
    const nextId = selectedTileId ?? tiles[0]?.id ?? '';
    setStreetFocusId(nextId);
    setStreetSpawn(previous => ({ tileId: nextId, nonce: previous.nonce + 1 }));
  }, [selectedTileId, streetFocusId, tiles]);
  useEffect(() => {
    // The outer district inspector can enter Street mode directly. Keep this
    // presentation-only focus aligned without persisting player location.
    if (viewMode !== 'street' || !selectedTileId || selectedTileId === streetFocusId) return;
    setStreetFocusId(selectedTileId);
    setStreetSpawn(previous => ({ tileId: selectedTileId, nonce: previous.nonce + 1 }));
  }, [selectedTileId, streetFocusId, viewMode]);
  useEffect(() => {
    const resetInput = () => {
      inputRef.current.forward = false;
      inputRef.current.back = false;
      inputRef.current.left = false;
      inputRef.current.right = false;
      pointerLook.current.active = false;
    };
    window.addEventListener('blur', resetInput);
    return () => window.removeEventListener('blur', resetInput);
  }, []);

  useEffect(() => {
    if (viewMode === 'street') return;
    inputRef.current.forward = false;
    inputRef.current.back = false;
    inputRef.current.left = false;
    inputRef.current.right = false;
    pointerLook.current.active = false;
  }, [viewMode]);

  const enterStreet = useCallback((tileId: string) => {
    setStreetFocusId(tileId);
    setStreetSpawn(previous => ({ tileId, nonce: previous.nonce + 1 }));
    onSelectTile(tileId);
    onViewModeChange('street');
    setInteractionMessage(`Street deployment active in ${safeLabel(tiles.find(tile => tile.id === tileId), 'district')}`);
  }, [onSelectTile, onViewModeChange, tiles]);

  const switchView = useCallback((nextMode: CityViewMode) => {
    if (nextMode === viewMode) return;
    if (nextMode === 'street') {
      // Street focus is local presentation state, never a persisted player location.
      enterStreet(selectedTile?.id ?? streetTile?.id ?? tiles[0]?.id ?? '');
    } else {
      onViewModeChange('tactical');
      setInteractionMessage('Tactical command view active');
    }
  }, [enterStreet, onViewModeChange, selectedTile?.id, streetTile?.id, tiles, viewMode]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (isInteractiveTarget(event.target)) return;
    const move = movementKey(event.key);
    if (move && viewMode === 'street') {
      event.preventDefault();
      inputRef.current[move] = true;
      return;
    }
    if (event.repeat) return;
    if (event.key.toLowerCase() === 'e') {
      event.preventDefault();
      switchView(viewMode === 'tactical' ? 'street' : 'tactical');
    }
  };

  const handleKeyUp = (event: ReactKeyboardEvent<HTMLElement>) => {
    const move = movementKey(event.key);
    if (move) inputRef.current[move] = false;
  };

  const handleViewportPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!(event.target instanceof HTMLCanvasElement)) return;
    rootRef.current?.focus({ preventScroll: true });
    if (viewMode !== 'street') return;
    pointerLook.current = { active: true, pointerId: event.pointerId, x: event.clientX };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleViewportPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const look = pointerLook.current;
    if (!look.active || look.pointerId !== event.pointerId) return;
    inputRef.current.lookDeltaX += event.clientX - look.x;
    look.x = event.clientX;
  };

  const stopViewportLook = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerLook.current.pointerId !== event.pointerId) return;
    pointerLook.current.active = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  if (!webGLAvailable || contextLost) {
    return (
      <section className="ahx-experience ahx-experience--fallback" aria-label="AfterHours city experience fallback">
        <div className="ahx-fallback-shell">
          <p className="ahx-eyebrow">AFTERHOURS / SAFE MODE</p>
          <div className="ahx-fallback-content">{fallback}</div>
        </div>
      </section>
    );
  }

  const districtLabel = safeLabel(viewMode === 'street' ? streetTile : selectedTile, 'Select a district');
  return (
    <section
      ref={rootRef}
      className={`ahx-experience ahx-experience--${viewMode}`}
      aria-label="AfterHours living night city 3D experience"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          inputRef.current.forward = false;
          inputRef.current.back = false;
          inputRef.current.left = false;
          inputRef.current.right = false;
        }
      }}
    >
      <div
        className="ahx-viewport"
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={stopViewportLook}
        onPointerCancel={stopViewportLook}
      >
        <WebGLBoundary fallback={<div className="ahx-canvas-fallback">{fallback}</div>}>
          <Canvas
            className="ahx-canvas"
            aria-label={viewMode === 'tactical' ? 'Interactive tactical city map' : 'Interactive third-person street view'}
            dpr={mobile ? 1 : [1, 1.5]}
            shadows={!mobile}
            camera={{ fov: viewMode === 'street' ? 58 : 40, near: 0.1, far: 160, position: [15, 18, 18.5] }}
            gl={{ antialias: !mobile, alpha: false, powerPreference: 'high-performance', stencil: false }}
          >
            <WebGLContextGuard onLost={() => setContextLost(true)} />
            {viewMode === 'tactical' ? (
              <TacticalScene
                tiles={tiles}
                buildings={buildings}
                operators={operators}
                homeTileId={homeTileId}
                selectedTileId={selectedTileId}
                profile={profile}
                blackoutDistrict={blackoutDistrict}
                pulseSequence={pulseSequence}
                lastPulseTotal={lastPulseTotal}
                onSelectTile={onSelectTile}
                reducedMotion={reducedMotion}
                mobile={mobile}
              />
            ) : (
              <StreetScene
                tiles={tiles}
                buildings={buildings}
                operators={operators}
                homeTileId={homeTileId}
                selectedTileId={selectedTileId}
                streetFocusId={streetFocusId}
                profile={profile}
                blackoutDistrict={blackoutDistrict}
                pulseSequence={pulseSequence}
                lastPulseTotal={lastPulseTotal}
                onSelectTile={onSelectTile}
                inputRef={inputRef}
                spawn={streetSpawn}
                reducedMotion={reducedMotion}
                mobile={mobile}
              />
            )}
          </Canvas>
        </WebGLBoundary>

        <div className="ahx-overlay" aria-hidden="true">
          <div className="ahx-scanline" />
          <div className="ahx-vignette" />
        </div>

        {viewMode === 'street' ? (
          <div className="ahx-street-hud">
            <p><span>ON FOOT</span> {districtLabel}</p>
            <strong>Drag the city to look · move with WASD</strong>
          </div>
        ) : null}

        {viewMode === 'street' ? (
          <div className="ahx-movement-pad" role="group" aria-label="Street movement controls">
            <MovementButton label="W" direction="forward" inputRef={inputRef} />
            <MovementButton label="A" direction="left" inputRef={inputRef} />
            <MovementButton label="S" direction="back" inputRef={inputRef} />
            <MovementButton label="D" direction="right" inputRef={inputRef} />
          </div>
        ) : null}

        <p className="ahx-sr-status" role="status" aria-live="polite">{interactionMessage}</p>
      </div>

    </section>
  );
}

export default GameExperience;
