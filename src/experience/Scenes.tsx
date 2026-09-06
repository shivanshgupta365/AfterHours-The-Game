import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import type { HexTileView } from '../components/types';
import type {
  OperatorProfile,
  SceneBuilding,
  SceneOperator,
  StreetInputState,
  StreetSpawnState,
} from './types';
import {
  CityBackdrop,
  CityWorld,
  PulseEffect,
  RainField,
  SteamField,
} from './WorldModels';
import {
  dampAngle,
  districtMatches,
  hexPosition,
  tileById,
} from './worldMath';

interface SharedSceneProps {
  tiles: readonly HexTileView[];
  buildings: readonly SceneBuilding[];
  operators: readonly SceneOperator[];
  homeTileId: number;
  selectedTileId?: string;
  profile: OperatorProfile;
  blackoutDistrict?: string;
  pulseSequence: string;
  lastPulseTotal?: number;
  onSelectTile: (id: string) => void;
  reducedMotion: boolean;
  mobile: boolean;
}

function BlackoutEmergency({
  tiles,
  blackoutDistrict,
  reducedMotion,
}: {
  tiles: readonly HexTileView[];
  blackoutDistrict?: string;
  reducedMotion: boolean;
}) {
  const beacon = useRef<THREE.Group>(null);
  const emergencyLight = useRef<THREE.PointLight>(null);
  const route = useMemo(() => {
    const targetTile = tiles.find(candidate => districtMatches(candidate.district, blackoutDistrict));
    if (!targetTile) return null;
    const target = hexPosition(targetTile);
    const hubTile = tiles.find(tile => tile.resource === 'civic') ?? tiles[0];
    const origin = hubTile ? hexPosition(hubTile) : new THREE.Vector3();
    if (origin.distanceToSquared(target) < 0.1) origin.add(new THREE.Vector3(-3.4, 0, 2.2));
    const delta = target.clone().sub(origin);
    return {
      target,
      midpoint: origin.clone().add(target).multiplyScalar(0.5),
      length: Math.sqrt(delta.x * delta.x + delta.z * delta.z),
      angle: -Math.atan2(delta.z, delta.x),
    };
  }, [blackoutDistrict, tiles]);

  useFrame(state => {
    if (!route || reducedMotion) return;
    const pulse = 0.88 + Math.sin(state.clock.elapsedTime * 4.2) * 0.12;
    if (beacon.current) {
      beacon.current.rotation.y = state.clock.elapsedTime * 0.5;
      beacon.current.scale.set(pulse, 1, pulse);
    }
    if (emergencyLight.current) emergencyLight.current.intensity = 10 + pulse * 3;
  });

  if (!route) return null;
  return (
    <group>
      <group position={[route.midpoint.x, 0.88, route.midpoint.z]} rotation={[0, route.angle, 0]}>
        <mesh>
          <boxGeometry args={[route.length, 0.045, 0.13]} />
          <meshBasicMaterial color="#ff405e" transparent opacity={0.72} depthWrite={false} />
        </mesh>
        <mesh position={[0, 0.07, 0]}>
          <boxGeometry args={[route.length, 0.025, 0.035]} />
          <meshBasicMaterial color="#fff0e9" transparent opacity={0.8} depthWrite={false} />
        </mesh>
      </group>
      <group ref={beacon} position={[route.target.x, 0.72, route.target.z]}>
        <pointLight ref={emergencyLight} position={[0, 2.5, 0]} color="#ff405e" intensity={12} distance={6.5} decay={2} />
        <mesh position={[0, 1.45, 0]}>
          <cylinderGeometry args={[0.08, 0.19, 2.9, 8]} />
          <meshBasicMaterial color="#ff405e" transparent opacity={0.68} depthWrite={false} />
        </mesh>
        <mesh position={[0, 3.02, 0]}>
          <octahedronGeometry args={[0.34, 0]} />
          <meshBasicMaterial color="#ff405e" />
        </mesh>
        <mesh position={[0, 0.16, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.02, 2.18, 6]} />
          <meshBasicMaterial color="#ff405e" transparent opacity={0.88} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      </group>
    </group>
  );
}

function TacticalCamera({ reducedMotion, mobile }: { reducedMotion: boolean; mobile: boolean }) {
  const camera = useThree(state => state.camera);
  const size = useThree(state => state.size);
  const orbitTarget = useMemo<[number, number, number]>(
    () => (mobile ? [0, 1.05, 0] : [0, -1.2, 0]),
    [mobile],
  );
  useEffect(() => {
    camera.position.set(mobile ? 14.6 : 11.9, mobile ? 18.6 : 13.1, mobile ? 20.2 : 15.35);
    camera.lookAt(...orbitTarget);
    if (camera instanceof THREE.PerspectiveCamera) {
      if (mobile) camera.clearViewOffset();
      else camera.setViewOffset(size.width, size.height, 0, 24, size.width, size.height);
    }
    camera.updateProjectionMatrix();
    return () => {
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.clearViewOffset();
        camera.updateProjectionMatrix();
      }
    };
  }, [camera, mobile, orbitTarget, size.height, size.width]);
  return (
    <OrbitControls
      makeDefault
      target={orbitTarget}
      enableDamping={!reducedMotion}
      dampingFactor={0.075}
      autoRotate={!reducedMotion}
      autoRotateSpeed={0.24}
      minDistance={10.5}
      maxDistance={34}
      minPolarAngle={0.45}
      maxPolarAngle={1.28}
      enablePan={false}
    />
  );
}

export function TacticalScene(props: SharedSceneProps) {
  return (
    <>
      <color attach="background" args={['#06080a']} />
      <fogExp2 attach="fog" args={['#06080a', 0.027]} />
      <hemisphereLight args={['#58728b', '#100f0c', 1.1]} />
      <ambientLight color="#a8bfbd" intensity={0.2} />
      <directionalLight
        castShadow={!props.mobile}
        position={[-12, 22, -10]}
        intensity={3.15}
        color="#cbe2e7"
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
      />
      <directionalLight position={[14, 9, 13]} intensity={1.25} color="#ff826e" />
      <pointLight position={[0, 7, 0]} intensity={9} distance={20} color="#63d9d6" decay={2} />
      <TacticalCamera reducedMotion={props.reducedMotion} mobile={props.mobile} />
      <CityBackdrop tactical reducedMotion={props.reducedMotion} />
      <group rotation={[0, -0.06, 0]}>
        <CityWorld
          tiles={props.tiles}
          buildings={props.buildings}
          operators={props.operators}
          homeTileId={props.homeTileId}
          selectedTileId={props.selectedTileId}
          blackoutDistrict={props.blackoutDistrict}
          tactical
          profile={props.profile}
          onSelectTile={props.onSelectTile}
          shadows={!props.mobile}
          reducedMotion={props.reducedMotion}
        />
        <BlackoutEmergency
          tiles={props.tiles}
          blackoutDistrict={props.blackoutDistrict}
          reducedMotion={props.reducedMotion}
        />
        <SteamField tiles={props.tiles} reducedMotion={props.reducedMotion} />
        <PulseEffect
          tiles={props.tiles}
          pulseSequence={props.pulseSequence}
          lastPulseTotal={props.lastPulseTotal}
          reducedMotion={props.reducedMotion}
        />
      </group>
      <RainField reducedMotion={props.reducedMotion} mobile={props.mobile} />
      <mesh receiveShadow position={[0, -0.38, 0]}>
        <cylinderGeometry args={[16.8, 17.4, 0.55, 6]} />
        <meshStandardMaterial color="#080d10" roughness={0.9} metalness={0.26} />
      </mesh>
    </>
  );
}

interface StreetSceneProps extends SharedSceneProps {
  streetFocusId: string;
  inputRef: MutableRefObject<StreetInputState>;
  spawn: StreetSpawnState;
}

function StreetOperatorRig({
  tiles,
  profile,
  streetFocusId,
  inputRef,
  spawn,
  reducedMotion,
}: Pick<
  StreetSceneProps,
  | 'tiles'
  | 'profile'
  | 'streetFocusId'
  | 'inputRef'
  | 'spawn'
  | 'reducedMotion'
>) {
  const operator = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Mesh>(null);
  const leftLeg = useRef<THREE.Group>(null);
  const rightLeg = useRef<THREE.Group>(null);
  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);
  const camera = useThree(state => state.camera);
  const yaw = useRef(0.82);
  const initialDistrict = useRef(streetFocusId);
  const districtCenter = useRef(new THREE.Vector3());
  const forward = useMemo(() => new THREE.Vector3(), []);
  const right = useMemo(() => new THREE.Vector3(), []);
  const movement = useMemo(() => new THREE.Vector3(), []);
  const velocity = useMemo(() => new THREE.Vector3(), []);
  const desiredCamera = useMemo(() => new THREE.Vector3(), []);
  const lookTarget = useMemo(() => new THREE.Vector3(), []);
  const suitColor = useMemo(
    () => new THREE.Color(profile.suitColor).lerp(new THREE.Color('#172024'), 0.46),
    [profile.suitColor],
  );

  useEffect(() => {
    const tile = tileById(tiles, spawn.tileId) ?? tileById(tiles, initialDistrict.current) ?? tiles[0];
    if (!tile || !operator.current) return;
    const position = hexPosition(tile);
    yaw.current = 0.82;
    districtCenter.current.copy(position);
    operator.current.position.set(position.x + 0.58, 0.14, position.z + 0.54);
    camera.position.set(position.x + 8.8, 6.7, position.z + 5.8);
  }, [camera, spawn.nonce, spawn.tileId, tiles]);

  useFrame((state, delta) => {
    const actor = operator.current;
    if (!actor) return;
    const input = inputRef.current;
    yaw.current -= input.lookDeltaX * 0.0045;
    input.lookDeltaX = 0;

    forward.set(-Math.sin(yaw.current), 0, -Math.cos(yaw.current));
    right.set(Math.cos(yaw.current), 0, -Math.sin(yaw.current));
    movement.set(0, 0, 0);
    if (input.forward || input.nudgeForward > 0) movement.add(forward);
    if (input.back || input.nudgeBack > 0) movement.sub(forward);
    if (input.right || input.nudgeRight > 0) movement.add(right);
    if (input.left || input.nudgeLeft > 0) movement.sub(right);
    input.nudgeForward = Math.max(0, input.nudgeForward - delta);
    input.nudgeBack = Math.max(0, input.nudgeBack - delta);
    input.nudgeLeft = Math.max(0, input.nudgeLeft - delta);
    input.nudgeRight = Math.max(0, input.nudgeRight - delta);

    const hasInput = movement.lengthSq() > 0;
    if (hasInput) movement.normalize().multiplyScalar(5.6);
    const velocityFactor = 1 - Math.exp(-delta * (hasInput ? 13 : 8));
    velocity.lerp(movement, velocityFactor);
    const moving = velocity.lengthSq() > 0.02;
    if (moving) {
      const nextX = actor.position.x + velocity.x * delta;
      const nextZ = actor.position.z + velocity.z * delta;
      const offsetX = nextX - districtCenter.current.x;
      const offsetZ = nextZ - districtCenter.current.z;
      // The street layer is locally focused on one district and never mutates
      // any authoritative player location.
      if (Math.sqrt(offsetX * offsetX + offsetZ * offsetZ) < 1.78) {
        actor.position.x = nextX;
        actor.position.z = nextZ;
      } else {
        velocity.multiplyScalar(0.3);
      }
      const targetRotation = Math.atan2(-velocity.x, -velocity.z);
      actor.rotation.y = dampAngle(actor.rotation.y, targetRotation, Math.min(1, delta * 11));
    }

    if (!reducedMotion) {
      const stride = moving ? Math.sin(state.clock.elapsedTime * 12) * 0.5 : 0;
      if (leftLeg.current) leftLeg.current.rotation.x = stride;
      if (rightLeg.current) rightLeg.current.rotation.x = -stride;
      if (leftArm.current) leftArm.current.rotation.x = -stride * 0.62;
      if (rightArm.current) rightArm.current.rotation.x = stride * 0.62;
      if (torso.current) torso.current.position.y = 1.44 + (moving ? Math.abs(stride) * 0.055 : Math.sin(state.clock.elapsedTime * 2) * 0.018);
    }

    desiredCamera
      .copy(actor.position)
      .addScaledVector(forward, -10.2)
      .addScaledVector(right, 1.8);
    desiredCamera.y += 6.5;
    const cameraFactor = reducedMotion ? 1 : 1 - Math.exp(-delta * 5.8);
    camera.position.lerp(desiredCamera, cameraFactor);
    lookTarget
      .copy(actor.position)
      .addScaledVector(forward, 1.6)
      .addScaledVector(right, 2.15);
    lookTarget.y = 1.72;
    camera.lookAt(lookTarget);
  });

  return (
    <group ref={operator} scale={0.58}>
      <mesh ref={torso} castShadow position={[0, 1.44, 0]}>
        <boxGeometry args={[0.68, 0.95, 0.42]} />
        <meshStandardMaterial color={suitColor} roughness={0.68} metalness={0.18} />
      </mesh>
      <mesh castShadow position={[0, 2.16, 0]}>
        <sphereGeometry args={[0.3, 12, 9]} />
        <meshStandardMaterial color="#9ca6a1" roughness={0.68} />
      </mesh>
      <mesh position={[0, 2.18, -0.23]}>
        <boxGeometry args={[0.34, 0.17, 0.035]} />
        <meshStandardMaterial color="#63d9d6" emissive="#63d9d6" emissiveIntensity={0.82} />
      </mesh>
      <mesh castShadow position={[0, 1.5, 0.32]}>
        <boxGeometry args={[0.5, 0.64, 0.28]} />
        <meshStandardMaterial color="#1b252b" roughness={0.66} />
      </mesh>
      <mesh position={[0, 1.56, 0.47]} rotation={[0, 0, Math.PI / 4]}>
        <boxGeometry args={[0.2, 0.2, 0.04]} />
        <meshStandardMaterial color={suitColor} emissive={profile.suitColor} emissiveIntensity={0.54} />
      </mesh>
      <group ref={leftLeg} position={[-0.2, 0.96, 0]}>
        <mesh castShadow position={[0, -0.46, 0]}>
          <boxGeometry args={[0.22, 0.86, 0.24]} />
          <meshStandardMaterial color="#1b252b" />
        </mesh>
      </group>
      <group ref={rightLeg} position={[0.2, 0.96, 0]}>
        <mesh castShadow position={[0, -0.46, 0]}>
          <boxGeometry args={[0.22, 0.86, 0.24]} />
          <meshStandardMaterial color="#1b252b" />
        </mesh>
      </group>
      <group ref={leftArm} position={[-0.46, 1.68, 0]}>
        <mesh castShadow position={[0, -0.37, 0]}>
          <boxGeometry args={[0.2, 0.72, 0.22]} />
          <meshStandardMaterial color={suitColor} />
        </mesh>
      </group>
      <group ref={rightArm} position={[0.46, 1.68, 0]}>
        <mesh castShadow position={[0, -0.37, 0]}>
          <boxGeometry args={[0.2, 0.72, 0.22]} />
          <meshStandardMaterial color={suitColor} />
        </mesh>
      </group>
      <pointLight position={[0, 1.5, -0.4]} color={profile.suitColor} intensity={0.72} distance={2.6} />
    </group>
  );
}

export function StreetScene(props: StreetSceneProps) {
  const localTiles = useMemo(() => {
    const focus = tileById(props.tiles, props.streetFocusId);
    if (!focus) return props.tiles.slice(0, 7);
    return props.tiles.filter(tile => {
      const q = tile.q - focus.q;
      const r = tile.r - focus.r;
      return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= 1;
    });
  }, [props.streetFocusId, props.tiles]);

  return (
    <>
      <color attach="background" args={['#03070d']} />
      <fogExp2 attach="fog" args={['#03070d', 0.043]} />
      <hemisphereLight args={['#536d85', '#080906', 0.9]} />
      <ambientLight color="#9fb8b7" intensity={0.58} />
      <directionalLight
        castShadow={!props.mobile}
        position={[-8, 18, -10]}
        intensity={2.55}
        color="#bfd7df"
        shadow-mapSize-width={props.mobile ? 256 : 1024}
        shadow-mapSize-height={props.mobile ? 256 : 1024}
      />
      <directionalLight position={[9, 7, 8]} intensity={0.8} color="#ff826e" />
      <pointLight position={[0, 5, 0]} intensity={7} distance={18} color="#63d9d6" decay={2} />
      <BlackoutEmergency
        tiles={localTiles}
        blackoutDistrict={props.blackoutDistrict}
        reducedMotion={props.reducedMotion}
      />
      <CityWorld
        tiles={localTiles}
        buildings={props.buildings}
        operators={props.operators}
        homeTileId={props.homeTileId}
        selectedTileId={props.streetFocusId}
        blackoutDistrict={props.blackoutDistrict}
        tactical={false}
        profile={props.profile}
        onSelectTile={props.onSelectTile}
        shadows={!props.mobile}
        reducedMotion={props.reducedMotion}
      />
      <StreetOperatorRig
        tiles={localTiles}
        profile={props.profile}
        streetFocusId={props.streetFocusId}
        inputRef={props.inputRef}
        spawn={props.spawn}
        reducedMotion={props.reducedMotion}
      />
      <SteamField tiles={localTiles} reducedMotion={props.reducedMotion} />
      <PulseEffect
        tiles={localTiles}
        pulseSequence={props.pulseSequence}
        lastPulseTotal={props.lastPulseTotal}
        reducedMotion={props.reducedMotion}
      />
      <RainField reducedMotion={props.reducedMotion} mobile={props.mobile} />
      <mesh receiveShadow position={[0, -0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[24, 64]} />
        <meshStandardMaterial color="#05090d" roughness={0.94} metalness={0.1} />
      </mesh>
    </>
  );
}
