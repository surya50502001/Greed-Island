import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { LANDMARKS } from '../domain/world/island';
import {
  computeCardinalDirection,
  computeDistanceMeters,
  WORLD_MAP_SPAN,
  worldToMapPoint,
  yawToMapRotationDeg,
} from '../domain/world/mapProjection';
import { RaidEvent } from '../domain/raids/types';
import { RemotePlayerSnapshot } from '../network/SignalRClient';
import { getIslandTopographicDataUrl } from '../utils/terrainMapTexture';
import { SAFE_CITY_CENTER, SAFE_CITY_DOME_RADIUS } from '../world/safeCity';

interface MiniMapProps {
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  playerYawRef: React.MutableRefObject<number>;
  remoteSnapshotsRef: React.MutableRefObject<Record<string, RemotePlayerSnapshot>>;
  raids: RaidEvent[];
  trackedRaidId: string | null;
  isCompact?: boolean;
  hidden?: boolean;
  onOpenFullMap: () => void;
}

interface MiniMapSample {
  x: number;
  z: number;
  yaw: number;
  remotes: Array<{ playerId: string; x: number; z: number }>;
}

const MINI_ZOOM = 1.65;

export const MiniMap: React.FC<MiniMapProps> = ({
  playerPosRef,
  playerYawRef,
  remoteSnapshotsRef,
  raids,
  trackedRaidId,
  isCompact = false,
  hidden = false,
  onOpenFullMap,
}) => {
  const [sample, setSample] = useState<MiniMapSample>(() => ({
    x: playerPosRef.current.x,
    z: playerPosRef.current.z,
    yaw: playerYawRef.current,
    remotes: [],
  }));

  useEffect(() => {
    if (hidden) return;
    let rafId = 0;
    let lastUpdate = 0;
    let lastX = playerPosRef.current.x;
    let lastZ = playerPosRef.current.z;
    let lastYaw = playerYawRef.current;
    let lastRemoteCount = 0;

    const tick = (now: number) => {
      if (now - lastUpdate >= 100) {
        lastUpdate = now;
        const nx = playerPosRef.current.x;
        const nz = playerPosRef.current.z;
        const nyaw = playerYawRef.current;
        const remotes: Array<{ playerId: string; x: number; z: number }> = [];
        for (const snap of Object.values(remoteSnapshotsRef.current)) {
          if (snap.isAlive && !snap.isInvisible) {
            remotes.push({ playerId: snap.playerId, x: snap.x, z: snap.z });
          }
        }
        const moved =
          Math.abs(nx - lastX) > 0.25 ||
          Math.abs(nz - lastZ) > 0.25 ||
          Math.abs(nyaw - lastYaw) > 0.025 ||
          remotes.length > 0 ||
          lastRemoteCount > 0;
        if (moved) {
          lastX = nx;
          lastZ = nz;
          lastYaw = nyaw;
          lastRemoteCount = remotes.length;
          setSample({
            x: nx,
            z: nz,
            yaw: nyaw,
            remotes,
          });
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [hidden, playerPosRef, playerYawRef, remoteSnapshotsRef]);

  const topoMapUrl = useMemo(() => getIslandTopographicDataUrl(384), []);

  if (hidden) return null;

  const size = isCompact ? 66 : 134;
  const half = size / 2;
  const activeRaids = raids.filter(
    (r) => r.status === 'Upcoming' || r.status === 'Gathering' || r.status === 'InProgress'
  );
  const focusRaid =
    activeRaids.find((r) => r.raidId === trackedRaidId) ??
    activeRaids.find((r) => r.status === 'InProgress') ??
    activeRaids[0] ??
    null;

  const mapTopLeft = worldToMapPoint(
    -WORLD_MAP_SPAN / 2,
    -WORLD_MAP_SPAN / 2,
    size,
    MINI_ZOOM,
    sample.x,
    sample.z
  );
  const mapSpanPx = size * MINI_ZOOM;
  const playerRotDeg = yawToMapRotationDeg(sample.yaw);
  const safeCityPt = worldToMapPoint(
    SAFE_CITY_CENTER.x,
    SAFE_CITY_CENTER.z,
    size,
    MINI_ZOOM,
    sample.x,
    sample.z
  );
  const safeCityRadiusPx = (SAFE_CITY_DOME_RADIUS / WORLD_MAP_SPAN) * mapSpanPx;

  const focusDist = focusRaid
    ? computeDistanceMeters(sample.x, sample.z, focusRaid.location.x, focusRaid.location.z)
    : null;
  const focusDir = focusRaid
    ? computeCardinalDirection(sample.x, sample.z, focusRaid.location.x, focusRaid.location.z)
    : null;

  return (
    <div
      style={{
        position: 'fixed',
        top: isCompact
          ? 'calc(8px + env(safe-area-inset-top, 0px))'
          : 'calc(12px + env(safe-area-inset-top, 0px))',
        left: isCompact
          ? 'calc(8px + env(safe-area-inset-left, 0px))'
          : 'calc(12px + env(safe-area-inset-left, 0px))',
        zIndex: 23,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: isCompact ? '3px' : '5px',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: '50%',
          background: 'rgba(10, 14, 22, 0.9)',
          border: '2px solid rgba(212, 175, 55, 0.55)',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.55), inset 0 0 0 1px rgba(255,255,255,0.08)',
          backdropFilter: 'blur(8px)',
          overflow: 'hidden',
          pointerEvents: 'auto',
        }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          onClick={onOpenFullMap}
          style={{ display: 'block', cursor: 'pointer' }}
        >
          <defs>
            <radialGradient id="minimap-fov-grad" cx="50%" cy="100%" r="100%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="minimap-vignette" cx="50%" cy="50%" r="50%">
              <stop offset="72%" stopColor="rgba(6,12,24,0)" />
              <stop offset="100%" stopColor="rgba(6,12,24,0.65)" />
            </radialGradient>
          </defs>

          {/* Deep Ocean Base */}
          <rect width={size} height={size} fill="#06162a" />

          {/* Topographic Heightmap Texture */}
          {topoMapUrl && (
            <image
              href={topoMapUrl}
              x={mapTopLeft.x}
              y={mapTopLeft.y}
              width={mapSpanPx}
              height={mapSpanPx}
              preserveAspectRatio="none"
            />
          )}

          {/* Subtle Radar Range Rings */}
          <circle
            cx={half}
            cy={half}
            r={size * 0.28}
            fill="none"
            stroke="rgba(148, 163, 184, 0.16)"
            strokeWidth={0.8}
            strokeDasharray="2 3"
          />
          <circle
            cx={half}
            cy={half}
            r={size * 0.44}
            fill="none"
            stroke="rgba(212, 175, 55, 0.22)"
            strokeWidth={0.8}
          />

          {/* Safe Sanctuary City Dome Zone */}
          <g>
            <circle
              cx={safeCityPt.x}
              cy={safeCityPt.y}
              r={Math.max(4, safeCityRadiusPx)}
              fill="rgba(56, 189, 248, 0.14)"
              stroke="#38bdf8"
              strokeWidth={1.2}
              strokeDasharray="3 2"
            />
            <circle
              cx={safeCityPt.x}
              cy={safeCityPt.y}
              r={Math.max(3, safeCityRadiusPx * 0.81)}
              fill="rgba(213, 207, 196, 0.14)"
              stroke="rgba(203, 213, 225, 0.55)"
              strokeWidth={0.9}
            />
            <line
              x1={safeCityPt.x - safeCityRadiusPx * 0.81}
              y1={safeCityPt.y}
              x2={safeCityPt.x + safeCityRadiusPx * 0.81}
              y2={safeCityPt.y}
              stroke="rgba(226, 232, 240, 0.45)"
              strokeWidth={0.7}
            />
            <line
              x1={safeCityPt.x}
              y1={safeCityPt.y - safeCityRadiusPx * 0.81}
              x2={safeCityPt.x}
              y2={safeCityPt.y + safeCityRadiusPx * 0.81}
              stroke="rgba(226, 232, 240, 0.45)"
              strokeWidth={0.7}
            />
            <circle cx={safeCityPt.x} cy={safeCityPt.y} r={2.6} fill="#fbbf24" stroke="#082f49" strokeWidth={0.8} />
          </g>

          {/* Landmarks & Combat Arenas */}
          {LANDMARKS.map((lm) => {
            const pt = worldToMapPoint(lm.x, lm.z, size, MINI_ZOOM, sample.x, sample.z);
            const isArena = lm.kind === 'arena';
            return (
              <g key={lm.name}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isArena ? 3.8 : 3.2}
                  fill={isArena ? '#f59e0b' : '#38bdf8'}
                  fillOpacity={0.28}
                />
                {isArena ? (
                  <polygon
                    points={`${pt.x},${pt.y - 2.6} ${pt.x + 2.6},${pt.y} ${pt.x},${pt.y + 2.6} ${pt.x - 2.6},${pt.y}`}
                    fill="#fbbf24"
                  />
                ) : (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={1.9}
                    fill="#e2e8f0"
                  />
                )}
              </g>
            );
          })}

          {/* Tracked / Focus Raid Waypoint Line */}
          {focusRaid &&
            (() => {
              const rp = worldToMapPoint(
                focusRaid.location.x,
                focusRaid.location.z,
                size,
                MINI_ZOOM,
                sample.x,
                sample.z
              );
              return (
                <line
                  x1={half}
                  y1={half}
                  x2={rp.x}
                  y2={rp.y}
                  stroke="#d97706"
                  strokeOpacity={0.65}
                  strokeWidth={1.25}
                  strokeDasharray="3 3"
                />
              );
            })()}

          {/* Remote Multiplayer Players */}
          {sample.remotes.map((rp) => {
            const pt = worldToMapPoint(rp.x, rp.z, size, MINI_ZOOM, sample.x, sample.z);
            return (
              <circle
                key={rp.playerId}
                cx={pt.x}
                cy={pt.y}
                r={3}
                fill="#f87171"
                stroke="#0f172a"
                strokeWidth={1}
              />
            );
          })}

          {/* Raid Markers (clamped to rim if off-screen so direction stays visible) */}
          {activeRaids.map((raid) => {
            const pt = worldToMapPoint(
              raid.location.x,
              raid.location.z,
              size,
              MINI_ZOOM,
              sample.x,
              sample.z
            );
            const margin = 9;
            const cx = Math.max(margin, Math.min(size - margin, pt.x));
            const cy = Math.max(margin, Math.min(size - margin, pt.y));
            const isInProgress = raid.status === 'InProgress';
            return (
              <g key={raid.raidId}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={isInProgress ? 5.5 : 4.5}
                  fill={isInProgress ? '#dc2626' : '#d97706'}
                  stroke="#fef3c7"
                  strokeWidth={1.2}
                />
              </g>
            );
          })}

          {/* Center Player FOV Cone & Directional Arrow */}
          <g transform={`translate(${half}, ${half}) rotate(${playerRotDeg})`}>
            <path d="M 0,0 L -18,-36 A 40,40 0 0,1 18,-36 Z" fill="url(#minimap-fov-grad)" />
            <polygon
              points="0,-7.5 5.2,5 0,2.2 -5.2,5"
              fill="#f8fafc"
              stroke="#0f172a"
              strokeWidth={1.2}
              strokeLinejoin="round"
            />
          </g>
          <rect width={size} height={size} fill="url(#minimap-vignette)" pointerEvents="none" />
        </svg>

        {/* Compass Rim Labels */}
        <span
          style={{
            position: 'absolute',
            top: '2px',
            left: '50%',
            transform: 'translateX(-50%)',
            fontSize: '9px',
            fontWeight: 800,
            color: '#e2c275',
            pointerEvents: 'none',
            letterSpacing: '0.06em',
          }}
        >
          N
        </span>
        <span
          style={{
            position: 'absolute',
            bottom: '2px',
            left: '50%',
            transform: 'translateX(-50%)',
            fontSize: '8px',
            fontWeight: 700,
            color: '#94a3b8',
            pointerEvents: 'none',
          }}
        >
          S
        </span>
        <span
          style={{
            position: 'absolute',
            left: '4px',
            top: '50%',
            transform: 'translateY(-50%)',
            fontSize: '8px',
            fontWeight: 700,
            color: '#94a3b8',
            pointerEvents: 'none',
          }}
        >
          W
        </span>
        <span
          style={{
            position: 'absolute',
            right: '4px',
            top: '50%',
            transform: 'translateY(-50%)',
            fontSize: '8px',
            fontWeight: 700,
            color: '#94a3b8',
            pointerEvents: 'none',
          }}
        >
          E
        </span>

        {/* Expand Full Map Button */}
        <button
          type="button"
          aria-label="Expand Full Map"
          title="Expand Map [M]"
          onClick={onOpenFullMap}
          style={{
            position: 'absolute',
            right: isCompact ? '4px' : '10px',
            bottom: isCompact ? '4px' : '10px',
            width: isCompact ? '18px' : '22px',
            height: isCompact ? '18px' : '22px',
            borderRadius: '50%',
            border: '1px solid rgba(212, 175, 55, 0.45)',
            background: 'rgba(11, 14, 21, 0.92)',
            color: '#f3e8c8',
            fontSize: isCompact ? '9.5px' : '11px',
            fontWeight: 700,
            lineHeight: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          ⤢
        </button>
      </div>

      {/* Compact Active Raid Navigation Pill */}
      {focusRaid && focusDist !== null && focusDir && (
        <button
          type="button"
          onClick={onOpenFullMap}
          style={{
            pointerEvents: 'auto',
            padding: isCompact ? '2px 6px' : '4px 9px',
            borderRadius: '6px',
            background: 'rgba(10, 14, 22, 0.72)',
            border: `1px solid ${
              focusRaid.status === 'InProgress'
                ? 'rgba(220, 38, 38, 0.55)'
                : 'rgba(217, 119, 6, 0.5)'
            }`,
            color: '#f8fafc',
            fontSize: isCompact ? '9px' : '10px',
            fontWeight: 700,
            letterSpacing: '0.02em',
            cursor: 'pointer',
            backdropFilter: 'blur(6px)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {focusRaid.bossName} · {focusDist}m {focusDir}
        </button>
      )}
    </div>
  );
};
