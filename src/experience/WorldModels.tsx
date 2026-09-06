import {
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { HexTileView } from '../components/types';
import type { OperatorProfile, SceneBuilding, SceneOperator } from './types';
import {
  RESOURCE_COLORS,
  districtMatches,
  hexPosition,
} from './worldMath';

const IVORY = '#eef0e7';
const DARK_METAL = '#10161a';
const CONCRETE = '#23292b';
const REVEALED_BUILDING_IDS = new Set<string>();

interface BuildingSilhouetteProps {
  building: SceneBuilding;
  compact?: boolean;
  reveal?: boolean;
  reducedMotion?: boolean;
  offline?: boolean;
}

function healthColor(building: SceneBuilding) {
  const ratio = building.maxHealth > 0 ? building.health / building.maxHealth : 0;
  if (ratio < 0.35) return '#ff5c75';
  if (ratio < 0.7) return '#ffad57';
  return building.isMine ? '#e6ff57' : '#63d9d6';
}

function WindowRow({
  count,
  y,
  z,
  width = 0.18,
  spacing = 0.32,
  color = '#ffd6a1',
  powered = true,
}: {
  count: number;
  y: number;
  z: number;
  width?: number;
  spacing?: number;
  color?: string;
  powered?: boolean;
}) {
  return (
    <group>
      {Array.from({ length: count }, (_, index) => (
        <mesh key={index} position={[(index - (count - 1) / 2) * spacing, y, z]}>
          <boxGeometry args={[width, 0.13, 0.035]} />
          <meshStandardMaterial
            color={powered ? color : '#24282a'}
            emissive={powered ? '#ff9747' : '#080a0b'}
            emissiveIntensity={powered ? 3.4 : 0.02}
            roughness={powered ? 0.3 : 0.74}
          />
        </mesh>
      ))}
    </group>
  );
}

function Shelter({ color, powered }: { color: string; powered: boolean }) {
  return (
    <group>
      <mesh castShadow receiveShadow position={[0, 0.46, 0.26]}>
        <boxGeometry args={[1.7, 0.7, 0.8]} />
        <meshStandardMaterial color="#2c3032" roughness={0.78} metalness={0.1} />
      </mesh>
      <mesh castShadow position={[-0.24, 1.16, -0.2]}>
        <boxGeometry args={[1.12, 0.68, 0.72]} />
        <meshStandardMaterial color="#263237" roughness={0.92} />
      </mesh>
      <mesh castShadow position={[0.47, 1.08, -0.15]}>
        <boxGeometry args={[0.62, 0.5, 0.64]} />
        <meshStandardMaterial color="#747c79" roughness={0.42} metalness={0.61} />
      </mesh>
      <WindowRow count={4} y={0.52} z={0.68} powered={powered} />
      <WindowRow count={3} y={1.18} z={0.17} color={color} powered={powered} />
      <mesh castShadow position={[0.56, 0.37, 0.69]}>
        <boxGeometry args={[0.3, 0.48, 0.035]} />
        <meshStandardMaterial color="#12191d" roughness={0.72} metalness={0.34} />
      </mesh>
      <mesh castShadow position={[0.56, 0.7, 0.77]}>
        <boxGeometry args={[0.54, 0.055, 0.26]} />
        <meshStandardMaterial color={powered ? color : '#303537'} emissive={color} emissiveIntensity={powered ? 0.72 : 0.02} metalness={0.5} roughness={0.36} />
      </mesh>
      {[-0.09, 0.09].map((offset, index) => (
        <mesh key={offset} position={[0.56, 0.1 + index * 0.07, 0.79 + index * 0.1]}>
          <boxGeometry args={[0.48, 0.06, 0.18]} />
          <meshStandardMaterial color="#3a4243" roughness={0.82} />
        </mesh>
      ))}
      <mesh castShadow position={[0.64, 1.82, -0.12]}>
        <cylinderGeometry args={[0.025, 0.035, 1.12, 6]} />
        <meshStandardMaterial color="#536166" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh position={[0.64, 2.39, -0.12]} rotation={[0, 0.36, 0]}>
        <boxGeometry args={[0.34, 0.04, 0.15]} />
        <meshStandardMaterial color="#747c79" metalness={0.7} roughness={0.32} />
      </mesh>
    </group>
  );
}

function Farm({ color, powered }: { color: string; powered: boolean }) {
  return (
    <group>
      <mesh receiveShadow position={[0, 0.16, 0]}>
        <boxGeometry args={[2, 0.22, 1.45]} />
        <meshStandardMaterial color={CONCRETE} roughness={0.9} />
      </mesh>
      {[-0.5, 0.5].map(x => (
        <group key={x} position={[x, 0.55, 0]}>
          <mesh castShadow rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.42, 0.42, 0.78, 10, 1, false, 0, Math.PI]} />
            <meshPhysicalMaterial
              color="#6ba9a2"
              emissive={color}
              emissiveIntensity={powered ? 0.18 : 0.01}
              transparent
              opacity={0.72}
              roughness={0.2}
            />
          </mesh>
          <mesh position={[0, -0.18, 0]}>
            <boxGeometry args={[0.8, 0.08, 0.82]} />
            <meshStandardMaterial color="#26352d" />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.31, 0.75]}>
        <boxGeometry args={[1.55, 0.05, 0.05]} />
        <meshStandardMaterial color={powered ? color : '#303638'} emissive={color} emissiveIntensity={powered ? 2 : 0.02} />
      </mesh>
      <mesh position={[0, 0.26, -0.71]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.055, 0.055, 1.62, 8]} />
        <meshStandardMaterial color="#526e6b" metalness={0.66} roughness={0.32} />
      </mesh>
    </group>
  );
}

function Reactor({ color, powered }: { color: string; powered: boolean }) {
  return (
    <group>
      <mesh receiveShadow position={[0, 0.18, 0]}>
        <boxGeometry args={[1.8, 0.3, 1.45]} />
        <meshStandardMaterial color={CONCRETE} roughness={0.78} />
      </mesh>
      {[
        [-0.52, 1.28, 0.12],
        [0, 1.68, -0.25],
        [0.5, 1.42, 0.2],
      ].map(([x, height, z]) => (
        <group key={`${x}-${height}`} position={[x, 0.32, z]}>
          <mesh castShadow position={[0, height / 2, 0]}>
            <cylinderGeometry args={[0.2, 0.3, height, 10]} />
            <meshStandardMaterial color={DARK_METAL} metalness={0.66} roughness={0.38} />
          </mesh>
          <mesh position={[0, height, 0]}>
            <cylinderGeometry args={[0.24, 0.24, 0.08, 10]} />
            <meshStandardMaterial color={powered ? color : '#313638'} emissive={color} emissiveIntensity={powered ? 2.8 : 0.02} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.78, 0.24]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.63, 0.045, 8, 28]} />
        <meshStandardMaterial color={powered ? color : '#313638'} emissive={color} emissiveIntensity={powered ? 2 : 0.02} />
      </mesh>
    </group>
  );
}

function Medbay({ color, powered }: { color: string; powered: boolean }) {
  return (
    <group>
      <mesh castShadow receiveShadow position={[0, 0.56, 0]}>
        <boxGeometry args={[1.9, 0.82, 0.72]} />
        <meshStandardMaterial color={IVORY} roughness={0.6} />
      </mesh>
      <mesh castShadow receiveShadow position={[0, 0.56, 0]}>
        <boxGeometry args={[0.72, 0.82, 1.9]} />
        <meshStandardMaterial color={IVORY} roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.04, 0]}>
        <boxGeometry args={[0.48, 0.1, 0.16]} />
        <meshStandardMaterial color={powered ? color : '#6c7371'} emissive={color} emissiveIntensity={powered ? 2.2 : 0.02} />
      </mesh>
      <WindowRow count={4} y={0.5} z={0.38} powered={powered} />
      <mesh position={[0, 1.04, 0]}>
        <boxGeometry args={[0.16, 0.1, 0.48]} />
        <meshStandardMaterial color={powered ? color : '#6c7371'} emissive={color} emissiveIntensity={powered ? 2.2 : 0.02} />
      </mesh>
      <mesh castShadow position={[-0.62, 1.24, -0.24]}>
        <cylinderGeometry args={[0.18, 0.22, 0.34, 10]} />
        <meshStandardMaterial color="#526064" roughness={0.44} metalness={0.58} />
      </mesh>
      <mesh position={[-0.62, 1.43, -0.24]}>
        <cylinderGeometry args={[0.21, 0.21, 0.045, 10]} />
        <meshStandardMaterial color={powered ? color : '#343a3b'} emissive={color} emissiveIntensity={powered ? 1.25 : 0.02} />
      </mesh>
    </group>
  );
}

function Defense({ color, powered }: { color: string; powered: boolean }) {
  return (
    <group>
      <mesh castShadow receiveShadow position={[0, 0.43, 0]}>
        <boxGeometry args={[2.05, 0.66, 1.25]} />
        <meshStandardMaterial color="#242b31" metalness={0.45} roughness={0.6} />
      </mesh>
      <mesh castShadow position={[-0.42, 1.02, 0]}>
        <cylinderGeometry args={[0.4, 0.52, 0.62, 8]} />
        <meshStandardMaterial color="#697474" metalness={0.72} roughness={0.34} />
      </mesh>
      <mesh position={[0.45, 1.12, 0]} rotation={[0, 0, -0.55]}>
        <sphereGeometry args={[0.4, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={powered ? color : '#343a3b'} emissive={color} emissiveIntensity={powered ? 0.9 : 0.02} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.56, 0.64]}>
        <boxGeometry args={[1.7, 0.07, 0.04]} />
        <meshStandardMaterial color={powered ? color : '#343a3b'} emissive={color} emissiveIntensity={powered ? 2.5 : 0.02} />
      </mesh>
    </group>
  );
}

function CivicCore({ color, powered }: { color: string; powered: boolean }) {
  return (
    <group>
      <mesh castShadow receiveShadow position={[0, 0.42, 0]}>
        <cylinderGeometry args={[1.25, 1.52, 0.7, 6]} />
        <meshStandardMaterial color="#2c3032" metalness={0.28} roughness={0.64} />
      </mesh>
      <mesh castShadow position={[0, 1.13, 0]}>
        <cylinderGeometry args={[0.9, 1.08, 0.75, 6]} />
        <meshStandardMaterial color="#687474" metalness={0.7} roughness={0.34} />
      </mesh>
      <mesh castShadow position={[0, 2.08, 0]}>
        <cylinderGeometry args={[0.48, 0.7, 1.2, 6]} />
        <meshStandardMaterial color={DARK_METAL} metalness={0.72} roughness={0.35} />
      </mesh>
      <mesh position={[0, 1.34, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.61, 0.07, 8, 30]} />
        <meshStandardMaterial color={powered ? color : '#343a3b'} emissive={color} emissiveIntensity={powered ? 2.5 : 0.02} />
      </mesh>
      <group position={[0, 3.02, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.36, 0.36, 0.56, 12]} />
          <meshStandardMaterial color={IVORY} roughness={0.52} />
        </mesh>
        <mesh position={[-0.16, 0, 0.29]}>
          <boxGeometry args={[0.09, 0.09, 0.02]} />
          <meshStandardMaterial color={powered ? color : '#343a3b'} emissive={color} emissiveIntensity={powered ? 3.4 : 0.02} />
        </mesh>
        <mesh position={[0.16, 0, 0.29]}>
          <boxGeometry args={[0.09, 0.09, 0.02]} />
          <meshStandardMaterial color={powered ? color : '#343a3b'} emissive={color} emissiveIntensity={powered ? 3.4 : 0.02} />
        </mesh>
      </group>
      <mesh position={[0, 3.82, 0]}>
        <cylinderGeometry args={[0.035, 0.045, 1.15, 7]} />
        <meshStandardMaterial color="#747c79" metalness={0.64} roughness={0.36} />
      </mesh>
      <mesh position={[0, 4.42, 0]}>
        <boxGeometry args={[0.21, 0.21, 0.21]} />
        <meshStandardMaterial color={powered ? color : '#343a3b'} emissive={color} emissiveIntensity={powered ? 4 : 0.02} />
      </mesh>
    </group>
  );
}

export function BuildingSilhouette({
  building,
  compact = false,
  reveal = false,
  reducedMotion = false,
  offline = false,
}: BuildingSilhouetteProps) {
  const moduleRoot = useRef<THREE.Group>(null);
  const foundationGrid = useRef<THREE.Mesh>(null);
  const gridMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const sparks = useRef<THREE.Group>(null);
  const revealActive = useRef(reveal && !REVEALED_BUILDING_IDS.has(building.id));
  const revealStarted = useRef(-1);
  const color = healthColor(building);
  const kind = building.kind.trim().toLowerCase();
  const healthRatio = building.maxHealth > 0 ? building.health / building.maxHealth : 0;
  const scale = compact ? 0.92 : 1;
  let model = <Shelter color={color} powered={!offline} />;
  if (kind.includes('farm')) model = <Farm color={color} powered={!offline} />;
  else if (kind.includes('reactor')) model = <Reactor color={color} powered={!offline} />;
  else if (kind.includes('med')) model = <Medbay color={color} powered={!offline} />;
  else if (kind.includes('defen')) model = <Defense color={color} powered={!offline} />;
  else if (kind.includes('core') || kind.includes('civic')) model = <CivicCore color={color} powered={!offline} />;

  useEffect(() => {
    if (reveal) REVEALED_BUILDING_IDS.add(building.id);
  }, [building.id, reveal]);

  useFrame(state => {
    const root = moduleRoot.current;
    if (!root || !revealActive.current) return;
    if (reducedMotion) {
      root.position.y = 0;
      root.scale.set(1, 1, 1);
      if (foundationGrid.current) foundationGrid.current.visible = false;
      if (sparks.current) sparks.current.visible = false;
      revealActive.current = false;
      return;
    }
    if (revealStarted.current < 0) revealStarted.current = state.clock.elapsedTime;
    const elapsed = state.clock.elapsedTime - revealStarted.current;
    const progress = THREE.MathUtils.clamp(elapsed / 1.55, 0, 1);
    const rise = THREE.MathUtils.smoothstep(progress, 0.16, 0.7);
    root.scale.set(1, Math.max(0.035, rise), 1);
    root.position.y = -0.38 * (1 - rise);

    if (foundationGrid.current) foundationGrid.current.visible = progress < 0.82;
    if (gridMaterial.current) gridMaterial.current.opacity = Math.max(0, 0.9 - progress);
    if (sparks.current) {
      sparks.current.visible = progress > 0.48 && progress < 0.94;
      sparks.current.children.forEach((spark, index) => {
        const sparkPhase = (progress * 3.2 + index * 0.17) % 1;
        spark.position.y = 0.2 + sparkPhase * 1.55;
        spark.scale.setScalar(0.45 + (1 - sparkPhase) * 0.85);
        const material = (spark as THREE.Mesh).material;
        if (material instanceof THREE.MeshBasicMaterial) material.opacity = 1 - sparkPhase;
      });
    }
    if (progress >= 1) {
      revealActive.current = false;
      if (foundationGrid.current) foundationGrid.current.visible = false;
      if (sparks.current) sparks.current.visible = false;
    }
  });

  const startsHidden = revealActive.current && !reducedMotion;
  return (
    <group scale={scale}>
      <mesh ref={foundationGrid} position={[0, 0.08, 0]} visible={startsHidden}>
        <boxGeometry args={[2.18, 0.12, 1.72, 2, 1, 2]} />
        <meshBasicMaterial
          ref={gridMaterial}
          color={color}
          wireframe
          transparent
          opacity={0.9}
          depthWrite={false}
        />
      </mesh>
      <group ref={moduleRoot} position={[0, startsHidden ? -0.38 : 0, 0]} scale={[1, startsHidden ? 0.035 : 1, 1]}>
        {model}
        {healthRatio < 0.95 ? (
          <group position={[-0.52, 0.42, 0.78]} rotation={[0, 0, -0.08]}>
            <mesh>
              <boxGeometry args={[0.46, 0.3, 0.035]} />
              <meshStandardMaterial color="#15191a" roughness={0.95} />
            </mesh>
            <mesh position={[0, 0, 0.022]}>
              <boxGeometry args={[0.29, 0.025, 0.018]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={offline ? 0.02 : 0.74} />
            </mesh>
          </group>
        ) : null}
      </group>
      <group ref={sparks} visible={false}>
        {[
          [-0.9, 0, -0.62],
          [-0.42, 0, 0.7],
          [0.08, 0, -0.75],
          [0.52, 0, 0.68],
          [0.94, 0, -0.24],
        ].map(([x, y, z], index) => (
          <mesh key={index} position={[x, y, z]}>
            <octahedronGeometry args={[0.07, 0]} />
            <meshBasicMaterial color={index % 2 ? '#fff3c4' : color} transparent opacity={1} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function PublicWindowBand({
  count,
  y,
  z,
  blackout,
  spacing = 0.3,
}: {
  count: number;
  y: number;
  z: number;
  blackout: boolean;
  spacing?: number;
}) {
  const glow = blackout ? '#25282a' : '#ffd6a1';
  return (
    <group>
      {Array.from({ length: count }, (_, index) => (
        <mesh key={index} position={[(index - (count - 1) / 2) * spacing, y, z]}>
          <boxGeometry args={[0.17, 0.12, 0.025]} />
          <meshStandardMaterial
            color={glow}
            emissive={blackout ? '#090b0d' : '#ff8a35'}
            emissiveIntensity={blackout ? 0.02 : 2.7}
            roughness={0.34}
          />
        </mesh>
      ))}
    </group>
  );
}

function PublicWorksite({
  color,
  blackout,
  reducedMotion,
}: {
  color: string;
  blackout: boolean;
  reducedMotion: boolean;
}) {
  const crane = useRef<THREE.Group>(null);
  useFrame((state, delta) => {
    if (!crane.current || reducedMotion) return;
    crane.current.rotation.y += delta * 0.075;
    const lamp = crane.current.getObjectByName('work-light');
    if (lamp instanceof THREE.Mesh && lamp.material instanceof THREE.MeshStandardMaterial) {
      lamp.material.emissiveIntensity = blackout ? 0.04 : 1.8 + Math.sin(state.clock.elapsedTime * 2.6) * 0.55;
    }
  });
  return (
    <group>
      <mesh castShadow position={[-0.24, 0.42, 0.08]}>
        <boxGeometry args={[1.48, 0.72, 1.08]} />
        <meshStandardMaterial color="#20272a" roughness={0.82} metalness={0.14} />
      </mesh>
      <mesh position={[-0.24, 0.83, 0.08]}>
        <boxGeometry args={[1.6, 1.62, 1.18, 3, 4, 3]} />
        <meshBasicMaterial color={color} wireframe transparent opacity={blackout ? 0.08 : 0.24} depthWrite={false} />
      </mesh>
      <group ref={crane} position={[0.62, 0, -0.46]}>
        <mesh castShadow position={[0, 1.12, 0]}>
          <boxGeometry args={[0.08, 2.24, 0.08]} />
          <meshStandardMaterial color="#697274" metalness={0.72} roughness={0.38} />
        </mesh>
        <mesh castShadow position={[-0.5, 2.18, 0]}>
          <boxGeometry args={[1.08, 0.07, 0.07]} />
          <meshStandardMaterial color="#697274" metalness={0.72} roughness={0.38} />
        </mesh>
        <mesh position={[-0.98, 1.76, 0]}>
          <boxGeometry args={[0.025, 0.78, 0.025]} />
          <meshStandardMaterial color="#545d5f" metalness={0.7} roughness={0.4} />
        </mesh>
        <mesh name="work-light" position={[-0.98, 1.36, 0]}>
          <boxGeometry args={[0.12, 0.11, 0.12]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={blackout ? 0.04 : 2.2} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Neutral municipal fabric makes every district read as an inhabited city even
 * before players build. It is deliberately shorter, darker and less saturated
 * than authoritative player structures, which remain the hero silhouette.
 */
function MunicipalFabric({
  tile,
  tactical,
  hasHero,
  blackout,
  reducedMotion,
}: {
  tile: HexTileView;
  tactical: boolean;
  hasHero: boolean;
  blackout: boolean;
  reducedMotion: boolean;
}) {
  const id = Number(tile.id) || 0;
  const variant = id % 5;
  const color = RESOURCE_COLORS[tile.resource];
  const scale = tactical ? (hasHero ? 0.43 : 0.72) : (hasHero ? 0.62 : 0.9);
  const offset: [number, number, number] = hasHero ? [0.92, 0, -0.72] : [0, 0, 0];
  const accentIntensity = blackout ? 0.03 : 0.82;
  const shell = '#171d20';
  const shellTwo = '#252c2f';

  let model = (
    <group>
      <mesh castShadow receiveShadow position={[-0.15, 0.56, 0.15]}>
        <boxGeometry args={[1.75, 0.94, 0.9]} />
        <meshStandardMaterial color={shell} roughness={0.83} metalness={0.15} />
      </mesh>
      <mesh castShadow position={[0.28, 1.34, -0.12]}>
        <boxGeometry args={[1.02, 0.68, 0.7]} />
        <meshStandardMaterial color={shellTwo} roughness={0.76} metalness={0.22} />
      </mesh>
      <PublicWindowBand count={4} y={0.58} z={0.61} blackout={blackout} />
      <PublicWindowBand count={3} y={1.35} z={0.245} blackout={blackout} spacing={0.27} />
      <mesh castShadow position={[-0.56, 1.28, -0.1]}>
        <cylinderGeometry args={[0.22, 0.25, 0.46, 10]} />
        <meshStandardMaterial color="#4e595a" metalness={0.65} roughness={0.38} />
      </mesh>
    </group>
  );

  if (variant === 1) {
    model = (
      <group>
        <mesh castShadow receiveShadow position={[0, 0.22, 0]}>
          <boxGeometry args={[1.85, 0.32, 1.36]} />
          <meshStandardMaterial color={shellTwo} roughness={0.84} metalness={0.16} />
        </mesh>
        {[
          [-0.53, 1.05, 0.12],
          [0.02, 1.48, -0.18],
          [0.54, 1.22, 0.2],
        ].map(([x, height, z]) => (
          <group key={`${x}-${height}`} position={[x, 0.32, z]}>
            <mesh castShadow position={[0, height / 2, 0]}>
              <cylinderGeometry args={[0.18, 0.27, height, 10]} />
              <meshStandardMaterial color={DARK_METAL} metalness={0.66} roughness={0.38} />
            </mesh>
            <mesh position={[0, height, 0]}>
              <cylinderGeometry args={[0.22, 0.22, 0.07, 10]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={accentIntensity} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 0.55, 0.36]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.6, 0.04, 8, 28]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={accentIntensity * 0.7} />
        </mesh>
      </group>
    );
  } else if (variant === 2) {
    model = (
      <group>
        <mesh castShadow position={[-0.48, 0.82, 0.08]}>
          <boxGeometry args={[0.8, 1.45, 0.84]} />
          <meshStandardMaterial color={shell} roughness={0.78} metalness={0.2} />
        </mesh>
        <mesh castShadow position={[0.48, 0.67, -0.08]}>
          <boxGeometry args={[0.74, 1.16, 0.74]} />
          <meshStandardMaterial color={shellTwo} roughness={0.8} metalness={0.17} />
        </mesh>
        <PublicWindowBand count={2} y={0.58} z={0.515} blackout={blackout} spacing={0.28} />
        <group position={[-0.48, 0, 0]}>
          <PublicWindowBand count={2} y={1.03} z={0.515} blackout={blackout} spacing={0.28} />
        </group>
        <mesh position={[0.48, 1.34, -0.08]}>
          <boxGeometry args={[0.32, 0.05, 0.32]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={accentIntensity} />
        </mesh>
      </group>
    );
  } else if (variant === 3) {
    model = <PublicWorksite color={color} blackout={blackout} reducedMotion={reducedMotion} />;
  } else if (variant === 4) {
    model = (
      <group>
        <mesh castShadow receiveShadow position={[0, 0.43, 0.1]}>
          <boxGeometry args={[1.92, 0.72, 1.18]} />
          <meshStandardMaterial color={shell} roughness={0.88} metalness={0.12} />
        </mesh>
        <mesh castShadow position={[0, 0.86, 0.1]} rotation={[0, 0, Math.PI / 4]}>
          <boxGeometry args={[1.28, 0.12, 1.28]} />
          <meshStandardMaterial color="#343d40" roughness={0.7} metalness={0.28} />
        </mesh>
        <PublicWindowBand count={5} y={0.48} z={0.705} blackout={blackout} spacing={0.29} />
        {[-0.62, 0.62].map((x, index) => (
          <mesh key={x} castShadow position={[x, 0.23, -0.7 + index * 0.1]}>
            <boxGeometry args={[0.38, 0.35, 0.42]} />
            <meshStandardMaterial color={index ? '#65433a' : '#42545b'} roughness={0.9} />
          </mesh>
        ))}
      </group>
    );
  }

  return (
    <group position={offset} scale={scale} rotation={[0, ((id * 47) % 6) * Math.PI / 3, 0]}>
      {model}
      <mesh position={[0, 0.13, 0.77]}>
        <boxGeometry args={[1.36, 0.035, 0.055]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={accentIntensity} />
      </mesh>
    </group>
  );
}

export function CityBackdrop({ tactical }: { tactical: boolean; reducedMotion: boolean }) {
  const towerCount = tactical ? 16 : 12;
  const towers = useMemo(() => Array.from({ length: towerCount }, (_, index) => {
    const angle = index / towerCount * Math.PI * 2;
    const distance = 21.5 + ((index * 17) % 8) * 0.7;
    return {
      key: index,
      x: Math.cos(angle) * distance,
      z: Math.sin(angle) * distance,
      angle,
      width: 0.62 + ((index * 7) % 5) * 0.2,
      height: 1.6 + ((index * 11) % 9) * 0.48,
    };
  }), [towerCount]);

  return (
    <group>
      <mesh receiveShadow position={[0, -0.13, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[52, 64]} />
        <meshPhysicalMaterial color="#070a0c" roughness={0.24} metalness={0.58} clearcoat={0.5} clearcoatRoughness={0.3} />
      </mesh>
      <group>
        {towers.map(tower => (
          <group key={tower.key} position={[tower.x, tower.height / 2 - 0.12, tower.z]} rotation={[0, -tower.angle + 0.2, 0]}>
            <mesh>
              <boxGeometry args={[tower.width, tower.height, tower.width * 0.82]} />
              <meshStandardMaterial color="#0d1216" roughness={0.78} metalness={0.34} />
            </mesh>
            {tower.key % 3 === 0 ? (
              <mesh position={[0, tower.height * 0.16, tower.width * 0.42]}>
                <boxGeometry args={[tower.width * 0.42, 0.055, 0.02]} />
                <meshStandardMaterial color="#ffad57" emissive="#ff7b35" emissiveIntensity={1.2} />
              </mesh>
            ) : null}
            {tower.key % 4 === 0 ? (
              <group position={[tower.width * 0.18, tower.height / 2 + 0.24, 0]}>
                <mesh>
                  <cylinderGeometry args={[0.025, 0.035, 0.5, 6]} />
                  <meshStandardMaterial color="#4f5b5e" metalness={0.66} roughness={0.38} />
                </mesh>
                <mesh position={[0, 0.28, 0]}>
                  <octahedronGeometry args={[0.055, 0]} />
                  <meshBasicMaterial color="#ffad57" />
                </mesh>
              </group>
            ) : null}
          </group>
        ))}
      </group>
    </group>
  );
}

interface RoadSegmentProps {
  start: THREE.Vector3;
  end: THREE.Vector3;
  tactical: boolean;
}

function RoadSegment({ start, end, tactical }: RoadSegmentProps) {
  const data = useMemo(() => {
    const delta = end.clone().sub(start);
    return {
      length: Math.sqrt(delta.x * delta.x + delta.z * delta.z),
      angle: -Math.atan2(delta.z, delta.x),
      midpoint: start.clone().add(end).multiplyScalar(0.5),
    };
  }, [end, start]);

  return (
    <group position={[data.midpoint.x, tactical ? 0.47 : 0.12, data.midpoint.z]} rotation={[0, data.angle, 0]}>
      <mesh receiveShadow>
        <boxGeometry args={[data.length, 0.06, tactical ? 0.3 : 0.42]} />
        <meshStandardMaterial color="#0b1115" roughness={0.88} metalness={0.18} />
      </mesh>
      <mesh position={[0, 0.082, tactical ? 0.13 : 0.19]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.023, 0.023, data.length, 6]} />
        <meshStandardMaterial color="#273f43" emissive="#31575a" emissiveIntensity={0.34} metalness={0.74} roughness={0.3} />
      </mesh>
    </group>
  );
}

function RoadNetwork({ tiles, tactical }: { tiles: readonly HexTileView[]; tactical: boolean }) {
  const roads = useMemo(() => {
    const byCoordinate = new Map(tiles.map(tile => [`${tile.q},${tile.r}`, tile]));
    const result: Array<{ key: string; start: THREE.Vector3; end: THREE.Vector3 }> = [];
    const directions = [[1, 0], [0, 1], [1, -1]] as const;
    for (const tile of tiles) {
      for (const [dq, dr] of directions) {
        const neighbor = byCoordinate.get(`${tile.q + dq},${tile.r + dr}`);
        if (!neighbor) continue;
        result.push({
          key: `${tile.id}-${neighbor.id}`,
          start: hexPosition(tile),
          end: hexPosition(neighbor),
        });
      }
    }
    return result;
  }, [tiles]);

  return roads.map(({ key, start, end }) => (
    <RoadSegment key={key} start={start} end={end} tactical={tactical} />
  ));
}

function StreetProps({
  tile,
  tactical,
  active,
  blackout,
}: {
  tile: HexTileView;
  tactical: boolean;
  active: boolean;
  blackout: boolean;
}) {
  const color = RESOURCE_COLORS[tile.resource];
  const compact = tactical;
  const lampY = compact ? 1.26 : 1.28;
  return (
    <group>
      <mesh castShadow position={[1.38, compact ? 0.76 : 0.68, -0.72]}>
        <cylinderGeometry args={[0.035, 0.05, compact ? 0.95 : 1.12, 6]} />
        <meshStandardMaterial color="#536166" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh castShadow position={[1.22, lampY, -0.72]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.028, 0.028, 0.32, 6]} />
        <meshStandardMaterial color="#536166" metalness={0.72} roughness={0.32} />
      </mesh>
      <mesh position={[1.06, lampY - 0.045, -0.72]}>
        <boxGeometry args={[0.24, 0.1, 0.17]} />
        <meshStandardMaterial color="#2c3639" emissive={color} emissiveIntensity={blackout ? 0.02 : 2.15} metalness={0.54} roughness={0.4} />
      </mesh>
      {active && !tactical && !blackout ? (
        <pointLight position={[1.03, lampY - 0.2, -0.72]} color="#ffd6a1" intensity={3.2} distance={4.4} decay={2} />
      ) : null}
    </group>
  );
}

/** Decorative public-service hardware. It identifies a district's civic use,
 * but never represents owned inventory, production, or another gameplay row. */
function DistrictFurnishing({
  tile,
  tactical,
  blackout,
  hasHero,
  active,
}: {
  tile: HexTileView;
  tactical: boolean;
  blackout: boolean;
  hasHero: boolean;
  active: boolean;
}) {
  const id = Number(tile.id) || 0;
  const color = RESOURCE_COLORS[tile.resource];
  const glow = blackout ? 0.02 : active ? 2.2 : 0.74;
  const anchors: Array<[number, number, number]> = [
    [-1.18, 0, 0.9],
    [1.08, 0, 0.93],
    [-1.18, 0, -0.68],
    [1.12, 0, -0.62],
  ];
  const anchor = anchors[id % anchors.length];
  const scale = tactical ? (hasHero ? 0.46 : 0.56) : (hasHero ? 0.68 : 0.82);
  const rotation = ((id * 2) % 6) * Math.PI / 3;

  let fixture = (
    <group>
      {[-0.34, 0.34].map(x => (
        <mesh key={x} castShadow position={[x, 0.38, 0]}>
          <boxGeometry args={[0.1, 0.76, 0.12]} />
          <meshStandardMaterial color="#4d5658" metalness={0.68} roughness={0.4} />
        </mesh>
      ))}
      <mesh castShadow position={[0, 0.75, 0]}>
        <boxGeometry args={[0.82, 0.1, 0.14]} />
        <meshStandardMaterial color="#4d5658" metalness={0.68} roughness={0.4} />
      </mesh>
      <mesh castShadow position={[0, 0.28, 0.08]} rotation={[0, 0, -0.16]}>
        <boxGeometry args={[0.66, 0.12, 0.28]} />
        <meshStandardMaterial color="#67423b" roughness={0.76} metalness={0.28} />
      </mesh>
      <mesh position={[0, 0.79, 0.08]}>
        <boxGeometry args={[0.48, 0.025, 0.03]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} />
      </mesh>
    </group>
  );

  if (tile.resource === 'water') {
    fixture = (
      <group>
        <mesh receiveShadow position={[0, 0.08, 0]}>
          <boxGeometry args={[0.9, 0.16, 0.58]} />
          <meshStandardMaterial color="#273438" roughness={0.72} metalness={0.44} />
        </mesh>
        {[-0.25, 0.25].map(x => (
          <mesh key={x} castShadow position={[x, 0.36, 0]}>
            <cylinderGeometry args={[0.15, 0.18, 0.54, 10]} />
            <meshStandardMaterial color="#3c5559" roughness={0.42} metalness={0.68} />
          </mesh>
        ))}
        <mesh position={[0, 0.48, 0.13]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.065, 0.065, 0.76, 8]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow * 0.56} metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0.25, 0.54, 0.15]}>
          <torusGeometry args={[0.12, 0.022, 6, 16]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} />
        </mesh>
      </group>
    );
  } else if (tile.resource === 'tech') {
    fixture = (
      <group>
        <mesh castShadow position={[0, 0.24, 0]}>
          <cylinderGeometry args={[0.24, 0.32, 0.48, 6]} />
          <meshStandardMaterial color="#242a31" metalness={0.5} roughness={0.5} />
        </mesh>
        <mesh castShadow position={[0, 0.75, 0]}>
          <cylinderGeometry args={[0.035, 0.05, 0.76, 8]} />
          <meshStandardMaterial color="#687074" metalness={0.72} roughness={0.32} />
        </mesh>
        {[-1, 1].map(side => (
          <mesh key={side} position={[side * 0.22, 0.8, 0]} rotation={[0, side * 0.34, side * -0.2]}>
            <boxGeometry args={[0.31, 0.2, 0.035]} />
            <meshStandardMaterial color="#42375b" emissive={color} emissiveIntensity={glow * 0.62} metalness={0.38} roughness={0.34} />
          </mesh>
        ))}
        <mesh position={[0, 1.16, 0]} rotation={[0, 0, Math.PI / 4]}>
          <boxGeometry args={[0.13, 0.13, 0.13]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} />
        </mesh>
      </group>
    );
  } else if (tile.resource === 'energy') {
    fixture = (
      <group>
        {[-0.24, 0.24].map(x => (
          <group key={x} position={[x, 0, 0]}>
            <mesh castShadow position={[0, 0.28, 0]}>
              <boxGeometry args={[0.34, 0.5, 0.42]} />
              <meshStandardMaterial color="#282d29" roughness={0.58} metalness={0.5} />
            </mesh>
            <mesh position={[0, 0.64, 0]}>
              <cylinderGeometry args={[0.07, 0.09, 0.24, 8]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow * 0.64} metalness={0.42} roughness={0.38} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 0.8, 0]}>
          <boxGeometry args={[0.72, 0.055, 0.08]} />
          <meshStandardMaterial color="#667069" emissive={color} emissiveIntensity={glow * 0.36} metalness={0.72} roughness={0.3} />
        </mesh>
      </group>
    );
  } else if (tile.resource === 'supply') {
    fixture = (
      <group>
        {[-0.34, 0.34].map(x => (
          <mesh key={x} castShadow position={[x, 0.33, 0]}>
            <boxGeometry args={[0.08, 0.66, 0.08]} />
            <meshStandardMaterial color="#4d5855" metalness={0.58} roughness={0.42} />
          </mesh>
        ))}
        <mesh castShadow position={[0, 0.7, 0]}>
          <boxGeometry args={[0.92, 0.1, 0.58]} />
          <meshStandardMaterial color="#304238" emissive={color} emissiveIntensity={glow * 0.28} roughness={0.6} metalness={0.28} />
        </mesh>
        <mesh castShadow position={[0, 0.19, 0.13]}>
          <boxGeometry args={[0.65, 0.12, 0.25]} />
          <meshStandardMaterial color="#50483d" roughness={0.88} />
        </mesh>
        <mesh position={[0, 0.63, 0.305]}>
          <boxGeometry args={[0.48, 0.045, 0.025]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} />
        </mesh>
      </group>
    );
  } else if (tile.resource === 'civic') {
    fixture = (
      <group>
        {[-0.32, 0.32].map(x => (
          <mesh key={x} castShadow position={[x, 0.42, 0]}>
            <cylinderGeometry args={[0.075, 0.1, 0.84, 8]} />
            <meshStandardMaterial color="#5d6869" roughness={0.38} metalness={0.66} />
          </mesh>
        ))}
        <mesh castShadow position={[0, 0.8, 0]}>
          <boxGeometry args={[0.78, 0.12, 0.13]} />
          <meshStandardMaterial color="#667172" roughness={0.42} metalness={0.62} />
        </mesh>
        <mesh position={[0, 0.79, 0.075]}>
          <boxGeometry args={[0.45, 0.035, 0.025]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} />
        </mesh>
      </group>
    );
  }

  return (
    <group position={anchor} rotation={[0, rotation, 0]} scale={scale}>
      {fixture}
    </group>
  );
}

function DistrictSurfaceDetail({
  tile,
  tactical,
  blackout,
}: {
  tile: HexTileView;
  tactical: boolean;
  blackout: boolean;
}) {
  const id = Number(tile.id) || 0;
  const color = RESOURCE_COLORS[tile.resource];
  const surfaceY = tactical ? 0.565 : 0.145;
  const angle = (id % 6) * Math.PI / 3;
  return (
    <group position={[0, surfaceY, 0]} rotation={[0, angle, 0]}>
      <mesh position={[-0.92, 0, 0.72]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.15, 0.62, 1]} renderOrder={2}>
        <circleGeometry args={[0.44, 16]} />
        <meshPhysicalMaterial
          color="#789299"
          transparent
          opacity={blackout ? 0.045 : 0.11}
          roughness={0.1}
          metalness={0.32}
          clearcoat={0.92}
          clearcoatRoughness={0.08}
          depthWrite={false}
        />
      </mesh>
      {id % 2 === 0 ? [0, 1].map(index => (
        <mesh key={index} position={[0.78 + index * 0.25, 0.006, 1.18 - index * 0.08]} rotation={[-Math.PI / 2, 0, -0.38]} renderOrder={2}>
          <planeGeometry args={[0.3, 0.055]} />
          <meshBasicMaterial color={color} transparent opacity={blackout ? 0.06 : 0.28} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )) : null}
    </group>
  );
}

function BeaconBadge({
  label,
  color,
  position,
  scale = [1.15, 0.56, 1],
}: {
  label: string;
  color: string;
  position: [number, number, number];
  scale?: [number, number, number];
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 96;
    const context = canvas.getContext('2d');
    if (context) {
      context.fillStyle = 'rgba(4, 9, 12, 0.9)';
      context.strokeStyle = color;
      context.lineWidth = 6;
      context.beginPath();
      context.roundRect(5, 5, 182, 86, 18);
      context.fill();
      context.stroke();
      context.fillStyle = '#f4f5ec';
      context.font = '800 50px ui-monospace, monospace';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(label.slice(0, 4).toUpperCase(), 96, 50);
    }
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    result.minFilter = THREE.LinearFilter;
    return result;
  }, [color, label]);

  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <sprite position={position} scale={scale} renderOrder={8}>
      <spriteMaterial map={texture} transparent depthTest={false} depthWrite={false} />
    </sprite>
  );
}

function SelectedMarker({ tileId, tactical }: { tileId: string; tactical: boolean }) {
  return (
    <group>
      <mesh position={[0, tactical ? 0.69 : 0.24, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={5}>
        <ringGeometry args={[1.99, 2.11, 6]} />
        <meshBasicMaterial color="#e6ff57" transparent opacity={0.92} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      {tactical ? (
        <BeaconBadge label={tileId} color="#e6ff57" position={[1.45, 1.05, -0.92]} scale={[0.72, 0.35, 1]} />
      ) : null}
    </group>
  );
}

function HomeBeacon({ profile, tactical }: { profile: OperatorProfile; tactical: boolean }) {
  return (
    <group position={[-1.42, tactical ? 0.78 : 0.58, -0.92]}>
      <mesh position={[0, 0.72, 0]}>
        <cylinderGeometry args={[0.055, 0.1, 1.44, 8]} />
        <meshStandardMaterial
          color={profile.suitColor}
          emissive={profile.suitColor}
          emissiveIntensity={2.1}
        />
      </mesh>
      <mesh position={[0, 1.52, 0]} rotation={[0, 0, Math.PI / 4]}>
        <boxGeometry args={[0.26, 0.26, 0.26]} />
        <meshBasicMaterial color={profile.suitColor} />
      </mesh>
      <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.32, 0.4, 6]} />
        <meshBasicMaterial color={profile.suitColor} transparent opacity={0.92} depthWrite={false} />
      </mesh>
      <pointLight position={[0, 1.1, 0]} color={profile.suitColor} intensity={2.4} distance={3.8} />
      {tactical ? (
        <BeaconBadge
          label={profile.crest}
          color={profile.suitColor}
          position={[0, 1.94, 0]}
          scale={[1.02, 0.5, 1]}
        />
      ) : null}
    </group>
  );
}

interface CityWorldProps {
  tiles: readonly HexTileView[];
  buildings: readonly SceneBuilding[];
  operators: readonly SceneOperator[];
  homeTileId: number;
  selectedTileId?: string;
  blackoutDistrict?: string;
  tactical: boolean;
  profile: OperatorProfile;
  onSelectTile: (id: string) => void;
  shadows: boolean;
  reducedMotion: boolean;
}

export function CityWorld({
  tiles,
  buildings,
  operators,
  homeTileId,
  selectedTileId,
  blackoutDistrict,
  tactical,
  profile,
  onSelectTile,
  shadows,
  reducedMotion,
}: CityWorldProps) {
  const buildingMap = useMemo(() => {
    const result = new Map<number, SceneBuilding[]>();
    for (const building of buildings) {
      const list = result.get(building.tileId) ?? [];
      list.push(building);
      result.set(building.tileId, list);
    }
    return result;
  }, [buildings]);

  const operatorMap = useMemo(() => {
    const result = new Map<number, SceneOperator[]>();
    for (const operator of operators) {
      if (!operator.online || operator.isSelf) continue;
      const list = result.get(operator.tileId) ?? [];
      list.push(operator);
      result.set(operator.tileId, list);
    }
    return result;
  }, [operators]);
  useEffect(() => () => {
    document.body.style.cursor = '';
  }, []);

  return (
    <group>
      {tactical ? <RoadNetwork tiles={tiles} tactical /> : null}
      {tiles.map(tile => {
        const position = hexPosition(tile);
        const selected = tile.id === selectedTileId;
        const streetNeighbor = !tactical && !selected;
        const blackoutTarget = districtMatches(tile.district, blackoutDistrict);
        const unavailable = blackoutTarget || Boolean(tile.isDisabled);
        const color = RESOURCE_COLORS[tile.resource];
        const tileBuildings = buildingMap.get(Number(tile.id)) ?? [];
        const tileOperators = operatorMap.get(Number(tile.id)) ?? [];
        const isHome = Number(tile.id) === homeTileId;
        const viewBuilding = tile.building && !/(vacant|open works|permit|empty|none)/i.test(tile.building)
          ? tile.building
          : undefined;
        const hasHero = tileBuildings.length > 0 || tile.resource === 'civic' || Boolean(viewBuilding);
        const altitude = tactical ? (Number(tile.id) % 3) * 0.075 : 0;
        return (
          <group
            key={tile.id}
            position={[position.x, altitude, position.z]}
            onClick={tactical ? (event: ThreeEvent<MouseEvent>) => {
              event.stopPropagation();
              onSelectTile(tile.id);
            } : undefined}
            onPointerOver={tactical ? () => { document.body.style.cursor = 'pointer'; } : undefined}
            onPointerOut={tactical ? () => { document.body.style.cursor = ''; } : undefined}
          >
            <mesh castShadow={shadows} receiveShadow position={[0, tactical ? 0.25 : 0.04, 0]}>
              <cylinderGeometry args={[2.18, 2.26, tactical ? 0.5 : 0.08, 6]} />
              <meshStandardMaterial
                color={blackoutTarget ? '#241a1e' : unavailable ? '#111719' : tactical ? '#171d20' : '#1b2529'}
                emissive={blackoutTarget ? '#ff405e' : color}
                emissiveIntensity={blackoutTarget ? 0.14 : unavailable ? 0.015 : selected ? 0.22 : streetNeighbor ? 0.012 : 0.045}
                roughness={0.82}
                metalness={0.18}
              />
            </mesh>
            <mesh position={[0, tactical ? 0.52 : 0.1, 0]}>
              <cylinderGeometry args={[2.05, 2.05, 0.035, 6]} />
              <meshPhysicalMaterial
                color={blackoutTarget ? '#25191c' : unavailable ? '#111719' : selected ? '#263236' : '#192326'}
                emissive={blackoutTarget ? '#ff405e' : color}
                emissiveIntensity={blackoutTarget ? 0.26 : unavailable ? 0.01 : selected ? 0.2 : streetNeighbor ? 0.008 : 0.04}
                roughness={0.24}
                metalness={0.32}
                clearcoat={0.88}
                clearcoatRoughness={0.12}
              />
            </mesh>
            <mesh position={[0, tactical ? 0.55 : 0.13, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 6]} renderOrder={3}>
              <ringGeometry args={[1.94, 2.075, 6]} />
              <meshBasicMaterial
                color={blackoutTarget ? '#ff405e' : color}
                transparent
                opacity={blackoutTarget ? 0.68 : selected ? 0.78 : streetNeighbor ? 0.16 : 0.42}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
            <DistrictSurfaceDetail tile={tile} tactical={tactical} blackout={unavailable} />
            {selected ? <SelectedMarker tileId={tile.id} tactical={tactical} /> : null}
            <group position={[0, tactical ? 0.72 : 0.18, 0]}>
              <MunicipalFabric
                tile={tile}
                tactical={tactical}
                hasHero={hasHero}
                blackout={unavailable}
                reducedMotion={reducedMotion}
              />
              {tileBuildings.length ? tileBuildings.slice(0, 2).map((building, index) => (
                <group
                  key={building.id}
                  position={tileBuildings.length > 1 ? [index === 0 ? -0.65 : 0.65, 0, index === 0 ? -0.2 : 0.2] : [0, 0, 0]}
                  scale={tileBuildings.length > 1 ? 0.72 : 1}
                  rotation={[0, ((Number(tile.id) * 47 + index * 83) % 6) * Math.PI / 3, 0]}
                >
                  <BuildingSilhouette
                    building={building}
                    compact={tactical}
                    reveal
                    reducedMotion={reducedMotion}
                    offline={unavailable}
                  />
                </group>
              )) : tile.resource === 'civic' ? (
                <BuildingSilhouette
                  compact={tactical}
                  reducedMotion={reducedMotion}
                  offline={unavailable}
                  building={{
                    id: 'civic-core',
                    tileId: Number(tile.id),
                    kind: 'civic',
                    health: 100,
                    maxHealth: 100,
                    isMine: false,
                  }}
                />
              ) : viewBuilding ? (
                <BuildingSilhouette
                  compact={tactical}
                  reducedMotion={reducedMotion}
                  offline={unavailable}
                  building={{
                    id: `view-${tile.id}`,
                    tileId: Number(tile.id),
                    kind: viewBuilding,
                    health: tile.buildingHealth ?? 100,
                    maxHealth: 100,
                    isMine: false,
                  }}
                />
              ) : null}
              {!tactical && selected ? (
                <DistrictFurnishing
                  tile={tile}
                  tactical={tactical}
                  blackout={unavailable}
                  hasHero={hasHero}
                  active={selected}
                />
              ) : null}
              {selected || (tactical && (Number(tile.id) % 2 === 0 || tile.resource === 'civic')) ? (
                <StreetProps tile={tile} tactical={tactical} active={selected} blackout={unavailable} />
              ) : null}
              {isHome ? <HomeBeacon profile={profile} tactical={tactical} /> : null}
              {tileOperators.slice(0, 3).map((operator, index) => (
                <OperatorBeacon
                  key={operator.id}
                  operator={operator}
                  index={index}
                  tactical={tactical}
                  blackout={unavailable}
                />
              ))}
            </group>
          </group>
        );
      })}
    </group>
  );
}

function OperatorBeacon({
  operator,
  index,
  tactical,
  blackout,
}: {
  operator: SceneOperator;
  index: number;
  tactical: boolean;
  blackout: boolean;
}) {
  const color = operator.color ?? '#63d9d6';
  return (
    <group position={[-1.25 + index * 0.45, tactical ? 1.1 : 0.9, -1.05]}>
      <mesh castShadow>
        <cylinderGeometry args={[0.11, 0.16, tactical ? 0.72 : 1.05, 8]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={blackout ? 0.86 : 0.78} />
      </mesh>
      <mesh position={[0, tactical ? 0.48 : 0.66, 0]}>
        <sphereGeometry args={[tactical ? 0.14 : 0.18, 10, 8]} />
        <meshStandardMaterial color={IVORY} />
      </mesh>
      <mesh position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.24, 0.025, 6, 24]} />
        <meshBasicMaterial color={color} transparent opacity={0.94} />
      </mesh>
    </group>
  );
}

export function RainField({ reducedMotion, mobile }: { reducedMotion: boolean; mobile: boolean }) {
  const geometry = useMemo(() => {
    const count = mobile ? 95 : 250;
    const values = new Float32Array(count * 6);
    let seed = 177;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let index = 0; index < count; index += 1) {
      const x = (random() - 0.5) * 38;
      const y = random() * 20 + 1;
      const z = (random() - 0.5) * 34;
      const length = 0.25 + random() * 0.42;
      values.set([x, y, z, x - 0.11, y - length, z + 0.035], index * 6);
    }
    const result = new THREE.BufferGeometry();
    result.setAttribute('position', new THREE.BufferAttribute(values, 3));
    return result;
  }, [mobile]);

  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame((_, delta) => {
    if (reducedMotion) return;
    const attribute = geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let index = 0; index < attribute.count; index += 2) {
      const length = Math.max(0.24, attribute.getY(index) - attribute.getY(index + 1));
      let y = attribute.getY(index) - delta * 10.5;
      let x = attribute.getX(index) - delta * 0.8;
      if (y < 0.2) y = 21;
      if (x < -19) x = 19;
      attribute.setXYZ(index, x, y, attribute.getZ(index));
      attribute.setXYZ(index + 1, x - 0.11, y - length, attribute.getZ(index + 1));
    }
    attribute.needsUpdate = true;
  });

  return (
    <lineSegments geometry={geometry} frustumCulled={false}>
      <lineBasicMaterial color="#a9cbd1" transparent opacity={0.24} depthWrite={false} />
    </lineSegments>
  );
}

export function SteamField({ tiles, reducedMotion }: { tiles: readonly HexTileView[]; reducedMotion: boolean }) {
  const group = useRef<THREE.Group>(null);
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    if (context) {
      const gradient = context.createRadialGradient(64, 64, 5, 64, 64, 62);
      gradient.addColorStop(0, 'rgba(225, 239, 239, 0.72)');
      gradient.addColorStop(0.34, 'rgba(201, 222, 224, 0.32)');
      gradient.addColorStop(1, 'rgba(173, 203, 207, 0)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 128, 128);
    }
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    result.minFilter = THREE.LinearFilter;
    return result;
  }, []);
  const sources = useMemo(
    () => tiles.filter(tile => ['water', 'energy'].includes(tile.resource)).slice(0, 7),
    [tiles],
  );
  useFrame(state => {
    if (reducedMotion || !group.current) return;
    group.current.children.forEach((child, index) => {
      const phase = (state.clock.elapsedTime * 0.12 + index * 0.19) % 1;
      child.position.y = 1.8 + phase * 2.35;
      child.position.x = Number(child.userData.baseX) + Math.sin(state.clock.elapsedTime * 0.48 + index) * 0.18;
      child.scale.setScalar(0.65 + phase * 1.15);
      const material = (child as THREE.Sprite).material;
      if (material instanceof THREE.SpriteMaterial) material.opacity = Math.sin(phase * Math.PI) * 0.15;
    });
  });
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <group ref={group}>
      {sources.map((tile, index) => {
        const position = hexPosition(tile);
        return (
          <sprite
            key={tile.id}
            position={[position.x + (index % 2 ? 0.5 : -0.5), 1.8, position.z + 0.2]}
            scale={[0.8, 0.8, 0.8]}
            userData={{ baseX: position.x + (index % 2 ? 0.5 : -0.5) }}
          >
            <spriteMaterial map={texture} color="#dcebea" transparent opacity={0.08} depthWrite={false} />
          </sprite>
        );
      })}
    </group>
  );
}

export function PulseEffect({
  tiles,
  pulseSequence,
  lastPulseTotal,
  reducedMotion,
}: {
  tiles: readonly HexTileView[];
  pulseSequence: string;
  lastPulseTotal?: number;
  reducedMotion: boolean;
}) {
  const ring = useRef<THREE.Mesh>(null);
  const targetGroup = useRef<THREE.Group>(null);
  const previousSequence = useRef(pulseSequence);
  const progress = useRef(1);
  useEffect(() => {
    if (previousSequence.current !== pulseSequence) {
      previousSequence.current = pulseSequence;
      progress.current = 0;
    }
  }, [pulseSequence]);
  useFrame((_, delta) => {
    progress.current = Math.min(1, progress.current + delta / (reducedMotion ? 0.01 : 2.1));
    const value = progress.current;
    if (ring.current) {
      ring.current.visible = value < 1;
      ring.current.scale.setScalar(0.5 + value * 7.8);
      const material = ring.current.material;
      if (material instanceof THREE.MeshBasicMaterial) material.opacity = (1 - value) * 0.72;
    }
    if (targetGroup.current) {
      targetGroup.current.visible = value < 1;
      targetGroup.current.children.forEach((child, index) => {
        child.position.y = 1.4 + Math.sin(value * Math.PI * 4 + index) * 0.24;
        const material = (child as THREE.Mesh).material;
        if (material instanceof THREE.MeshBasicMaterial) material.opacity = (1 - value) * 0.78;
      });
    }
  });
  const targets = lastPulseTotal
    ? tiles.filter(tile => tile.pulseNumber === lastPulseTotal)
    : [];
  return (
    <group>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.82, 0]} visible={false}>
        <ringGeometry args={[0.92, 1.02, 64]} />
        <meshBasicMaterial color="#e6ff57" transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <group ref={targetGroup} visible={false}>
        {targets.map(tile => {
          const position = hexPosition(tile);
          return (
            <mesh key={tile.id} position={[position.x, 1.4, position.z]}>
              <octahedronGeometry args={[0.22, 0]} />
              <meshBasicMaterial color={RESOURCE_COLORS[tile.resource]} transparent opacity={0} />
            </mesh>
          );
        })}
      </group>
    </group>
  );
}
