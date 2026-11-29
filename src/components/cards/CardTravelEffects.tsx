import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  getTravelPhase,
  SpellTravelEvent,
  WeaponSummonEvent,
} from '../../domain/cards/spellTravel';
import { LightRayCharacter } from './LightRayCharacter';

interface CardTravelEffectsProps {
  activeTravels: SpellTravelEvent[];
  activeWeaponSummons: WeaponSummonEvent[];
  playerPositions: Record<string, { x: number; y: number; z: number }>;
}

function getRingColor(cardId: SpellTravelEvent['cardId']): string {
  if (cardId === 'magnetic_force') return '#38bdf8';
  if (cardId === 'drift') return '#c084fc';
  return '#fbbf24';
}

const SHAFT_ANGLES = [0, 1, 2, 3, 4, 5];

function TravelEventVisual({ event }: { event: SpellTravelEvent }) {
  const launchCircleRef = useRef<THREE.Group>(null);
  const arrivalCircleRef = useRef<THREE.Group>(null);
  const shockwaveRef = useRef<THREE.Mesh>(null);
  const beamGroupRef = useRef<THREE.Group>(null);
  const color = useMemo(() => getRingColor(event.cardId), [event.cardId]);

  useFrame(({ clock }) => {
    const startMs = event.localStartPerfMs ?? performance.now();
    const elapsed = performance.now() - startMs;
    const phase = getTravelPhase(event, elapsed);
    const t = clock.getElapsedTime();

    if (launchCircleRef.current) {
      const showLaunch =
        phase === 'Preparing' || phase === 'Launching' || phase === 'Transforming';
      launchCircleRef.current.visible = showLaunch;
      launchCircleRef.current.rotation.y = t * 2.2;
      const s = showLaunch ? 1 + Math.sin(t * 9) * 0.08 : 1;
      launchCircleRef.current.scale.setScalar(s);
    }

    if (arrivalCircleRef.current) {
      const showArrival = phase === 'Descending' || phase === 'Arriving';
      arrivalCircleRef.current.visible = showArrival;
      arrivalCircleRef.current.rotation.y = -t * 2.6;
    }

    if (shockwaveRef.current) {
      const showShock = phase === 'Arriving';
      shockwaveRef.current.visible = showShock;
      if (showShock) {
        const descTotal = 320;
        const p = Math.max(0, Math.min(1, (elapsed - (event.totalDurationMs - descTotal)) / descTotal));
        const radiusScale = 1 + p * 7.5;
        shockwaveRef.current.scale.setScalar(radiusScale);
        const mat = shockwaveRef.current.material as THREE.MeshBasicMaterial;
        mat.opacity = (1 - p) * 0.92;
      }
    }

    if (beamGroupRef.current) {
      const isLaunch = phase === 'Launching' || phase === 'Transforming';
      const isArrive = phase === 'Arriving';
      beamGroupRef.current.visible = isLaunch || isArrive;
      const baseX = isArrive ? event.destinationX : event.originX;
      const baseY = isArrive ? event.destinationY : event.originY;
      const baseZ = isArrive ? event.destinationZ : event.originZ;
      beamGroupRef.current.position.set(baseX, baseY, baseZ);
      beamGroupRef.current.rotation.y = t * 1.4;
    }
  });

  const groupScale = event.participantPlayerIds.length > 1 ? 1.55 : 1.0;

  return (
    <group>
      {/* Departure Magical Rune Circles (matches reference artwork golden rings + rising shafts) */}
      <group
        ref={launchCircleRef}
        position={[event.originX, event.originY + 0.1, event.originZ]}
        scale={groupScale}
      >
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.65, 1.98, 48]} />
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={2.8}
            toneMapped={false}
            side={THREE.DoubleSide}
            transparent
            opacity={0.94}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.2, 0]}>
          <ringGeometry args={[1.15, 1.28, 6]} />
          <meshStandardMaterial
            color="#fef9c3"
            emissive="#fde047"
            emissiveIntensity={2.6}
            toneMapped={false}
            side={THREE.DoubleSide}
            transparent
            opacity={0.86}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Arrival Magical Circle */}
      <group
        ref={arrivalCircleRef}
        visible={false}
        position={[event.destinationX, event.destinationY + 0.1, event.destinationZ]}
        scale={groupScale}
      >
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.55, 2.08, 48]} />
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={2.8}
            toneMapped={false}
            side={THREE.DoubleSide}
            transparent
            opacity={0.92}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Expanding Landing Ground Shockwave Ring */}
      <mesh
        ref={shockwaveRef}
        visible={false}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[event.destinationX, event.destinationY + 0.14, event.destinationZ]}
      >
        <ringGeometry args={[0.8, 1.25, 48]} />
        <meshBasicMaterial
          color={color}
          toneMapped={false}
          side={THREE.DoubleSide}
          transparent
          opacity={0.9}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Sky-Piercing HDR Vertical Beam & 6 Rising Light Shafts */}
      <group ref={beamGroupRef} visible={false}>
        <mesh position={[0, 18, 0]}>
          <planeGeometry args={[1.6, 36]} />
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={2.8}
            toneMapped={false}
            transparent
            opacity={0.48}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[0, 18, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[1.6, 36]} />
          <meshStandardMaterial
            color="#fef9c3"
            emissive={color}
            emissiveIntensity={2.8}
            toneMapped={false}
            transparent
            opacity={0.42}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        {SHAFT_ANGLES.map((idx) => {
          const a = (idx / SHAFT_ANGLES.length) * Math.PI * 2;
          return (
            <mesh
              key={idx}
              position={[Math.cos(a) * 1.45, 5.5, Math.sin(a) * 1.45]}
              rotation={[0, -a, 0]}
            >
              <planeGeometry args={[0.16, 11]} />
              <meshBasicMaterial
                color="#fef9c3"
                toneMapped={false}
                transparent
                opacity={0.82}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          );
        })}
      </group>

      {/* Individual HDR Comet Streaks for every travelling participant */}
      {event.participantPlayerIds.map((pid, idx) => (
        <LightRayCharacter
          key={`${event.eventId}-${pid}`}
          event={event}
          participantIndex={idx}
          totalParticipants={event.participantPlayerIds.length}
        />
      ))}
    </group>
  );
}

function WeaponSummonVisual({
  event,
  pos,
}: {
  event: WeaponSummonEvent;
  pos: { x: number; y: number; z: number };
}) {
  const groupRef = useRef<THREE.Group>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const startMs = event.localStartPerfMs ?? performance.now();
    const elapsed = performance.now() - startMs;
    const progress = Math.max(0, Math.min(1, elapsed / event.durationMs));
    const t = clock.getElapsedTime();

    if (groupRef.current) {
      groupRef.current.visible = elapsed < event.durationMs;
      groupRef.current.position.set(pos.x, pos.y + 1.35, pos.z);
    }
    if (ring1Ref.current) {
      ring1Ref.current.rotation.z = t * 4.5;
      ring1Ref.current.scale.setScalar(1.2 - progress * 0.55);
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.x = t * 3.8;
      ring2Ref.current.rotation.y = t * 2.9;
      ring2Ref.current.scale.setScalar(0.6 + Math.sin(progress * Math.PI) * 0.6);
    }
  });

  return (
    <group ref={groupRef}>
      <mesh ref={ring1Ref} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.56, 0.66, 36]} />
        <meshBasicMaterial
          color="#fbbf24"
          toneMapped={false}
          transparent
          opacity={0.92}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh ref={ring2Ref}>
        <ringGeometry args={[0.4, 0.48, 32]} />
        <meshBasicMaterial
          color="#38bdf8"
          toneMapped={false}
          transparent
          opacity={0.88}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

export function CardTravelEffects({
  activeTravels,
  activeWeaponSummons,
  playerPositions,
}: CardTravelEffectsProps) {
  return (
    <>
      {activeTravels.map((ev) => (
        <TravelEventVisual key={ev.eventId} event={ev} />
      ))}
      {activeWeaponSummons.map((ws) => {
        const pos = playerPositions[ws.playerId];
        if (!pos) return null;
        return <WeaponSummonVisual key={ws.eventId} event={ws} pos={pos} />;
      })}
    </>
  );
}
