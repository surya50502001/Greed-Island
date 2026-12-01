import React, { useMemo, useRef, useState } from 'react';
import { BiomeId, WORLD_METERS_TO_LORE_MILES } from '../../domain/world/island';
import {
  computeCardinalDirection,
  computeDistanceMeters,
  yawToMapRotationDeg,
} from '../../domain/world/mapProjection';
import { Vec3 } from '../../domain/math/vec3';
import { RaidEvent } from '../../domain/raids/types';
import { RemotePlayerSnapshot } from '../../network/SignalRClient';
import { getAllTravelLandmarks, TravelLandmark } from '../../systems/travelSpellSystem';
import { getPhotorealTopographicDataUrl } from '../../utils/terrainMapTexture';
import { getPhotorealGroundHeight } from '../../world/photorealWorld';

interface IslandMapModalProps {
  isOpen: boolean;
  raids: RaidEvent[];
  playerPos: Vec3;
  playerYaw?: number;
  remotePlayers?: RemotePlayerSnapshot[];
  nowSec: number;
  selectedRaidId: string | null;
  trackedRaidId: string | null;
  travelMode?: 'accompany' | 'return' | null;
  travelLandmarks?: TravelLandmark[];
  onSelectTravelDestination?: (landmark: TravelLandmark, cardId: 'accompany' | 'return') => void;
  onCancelTravelMode?: () => void;
  onSelectRaid: (raidId: string | null) => void;
  onTrackRaid: (raidId: string | null) => void;
  onSpawnPrototypeRaid: () => void;
  onClose: () => void;
}

const BIOME_COLOR: Record<BiomeId, string> = {
  meadow: '#eab338',
  ruins: '#c084fc',
  volcanic: '#fb923c',
  forest: '#4ade80',
  coastal: '#38bdf8',
};

const MAP_SIZE = 340;
const PHOTOREAL_MAP_SPAN = 3200;

function projectToMap(
  worldX: number,
  worldZ: number,
  zoom: number,
  centerX: number,
  centerZ: number
): { x: number; y: number } {
  const half = MAP_SIZE / 2;
  const scale = (MAP_SIZE / PHOTOREAL_MAP_SPAN) * zoom;
  return {
    x: half + (worldX - centerX) * scale,
    y: half + (worldZ - centerZ) * scale,
  };
}

function raidStatusAccent(status: RaidEvent['status']): { color: string; label: string } {
  switch (status) {
    case 'InProgress':
      return { color: '#dc2626', label: 'ACTIVE' };
    case 'Gathering':
      return { color: '#d97706', label: 'GATHERING' };
    case 'Upcoming':
      return { color: '#ca8a04', label: 'UPCOMING' };
    case 'Completed':
      return { color: '#16a34a', label: 'COMPLETED' };
    default:
      return { color: '#64748b', label: status.toUpperCase() };
  }
}

export const IslandMapModal: React.FC<IslandMapModalProps> = ({
  isOpen,
  raids,
  playerPos,
  playerYaw = 0,
  remotePlayers = [],
  nowSec,
  selectedRaidId,
  trackedRaidId,
  travelMode = null,
  travelLandmarks,
  onSelectTravelDestination,
  onCancelTravelMode,
  onSelectRaid,
  onTrackRaid,
  onSpawnPrototypeRaid,
  onClose,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);
  const [customPin, setCustomPin] = useState<TravelLandmark | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; z: number }>({ x: 0, z: 0 });
  const [cursorCoords, setCursorCoords] = useState<{ x: number; z: number } | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
    totalMove: number;
  } | null>(null);
  const topoMapUrl = useMemo(() => getPhotorealTopographicDataUrl(768, PHOTOREAL_MAP_SPAN), []);
  const landmarks = useMemo(
    () => travelLandmarks ?? getAllTravelLandmarks(),
    [travelLandmarks]
  );

  if (!isOpen) return null;

  const activeLandmark =
    (selectedLandmarkId === '__custom__' && customPin)
      ? customPin
      : landmarks.find((l) => l.id === selectedLandmarkId) ??
        customPin ??
        landmarks[1] ??
        landmarks[0] ??
        null;

  const visibleRaids = raids.filter(
    (r) =>
      r.status === 'Upcoming' ||
      r.status === 'Gathering' ||
      r.status === 'InProgress'
  );

  const selectedRaid =
    visibleRaids.find((r) => r.raidId === selectedRaidId) ??
    visibleRaids[0] ??
    null;

  const visibleRemotes = remotePlayers.filter((rp) => rp.isAlive && !rp.isInvisible);
  const mapTopLeft = projectToMap(
    -PHOTOREAL_MAP_SPAN / 2,
    -PHOTOREAL_MAP_SPAN / 2,
    zoom,
    pan.x,
    pan.z
  );
  const mapSpanPx = MAP_SIZE * zoom;
  const playerPt = projectToMap(playerPos.x, playerPos.z, zoom, pan.x, pan.z);
  const playerRotDeg = yawToMapRotationDeg(playerYaw);

  const handlePanStart = (e: React.PointerEvent<SVGSVGElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    dragRef.current = {
      pointerId: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
      totalMove: 0,
    };
  };

  const handlePanMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * MAP_SIZE;
    const py = ((e.clientY - rect.top) / Math.max(1, rect.height)) * MAP_SIZE;
    const scale = (MAP_SIZE / PHOTOREAL_MAP_SPAN) * zoom;
    const worldX = Math.round(pan.x + (px - MAP_SIZE / 2) / scale);
    const worldZ = Math.round(pan.z + (py - MAP_SIZE / 2) / scale);
    setCursorCoords({ x: worldX, z: worldZ });

    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.totalMove += Math.abs(dx) + Math.abs(dy);
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    const worldPerPx = PHOTOREAL_MAP_SPAN / (MAP_SIZE * zoom);
    setPan((prev) => ({
      x: Math.max(-50000, Math.min(50000, prev.x - dx * worldPerPx)),
      z: Math.max(-50000, Math.min(50000, prev.z - dy * worldPerPx)),
    }));
  };

  const handlePanEnd = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      const wasClick = dragRef.current.totalMove < 6;
      dragRef.current = null;
      if (wasClick) {
        // Drop a custom Accompany / Return travel waypoint anywhere on the 1,000 km continent map!
        const rect = e.currentTarget.getBoundingClientRect();
        const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * MAP_SIZE;
        const py = ((e.clientY - rect.top) / Math.max(1, rect.height)) * MAP_SIZE;
        const scale = (MAP_SIZE / PHOTOREAL_MAP_SPAN) * zoom;
        const wx = Math.round(pan.x + (px - MAP_SIZE / 2) / scale);
        const wz = Math.round(pan.z + (py - MAP_SIZE / 2) / scale);
        const wy = getPhotorealGroundHeight(wx, wz) + 0.12;
        const pin: TravelLandmark = {
          id: '__custom__',
          name: `Custom Pin (${wx}, ${wz})`,
          kind: 'landmark',
          biome: wy > 80 ? 'volcanic' : 'forest',
          subtitle: `Elevation ${Math.round(wy)}m · Direct Accompany / Return Destination`,
          x: wx,
          y: wy,
          z: wz,
          radius: 30,
        };
        setCustomPin(pin);
        setSelectedLandmarkId('__custom__');
      }
    }
  };

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 45,
        background: 'rgba(5, 8, 14, 0.8)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '14px',
        pointerEvents: 'auto',
      }}
    >
      <div
        style={{
          width: 'min(760px, 96vw)',
          maxHeight: '92vh',
          overflowY: 'auto',
          borderRadius: '14px',
          background: 'rgba(13, 17, 26, 0.98)',
          border: '1px solid rgba(212, 175, 55, 0.32)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.72)',
          padding: '16px',
          color: '#f1f5f9',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
            borderBottom: '1px solid rgba(148, 163, 184, 0.16)',
            paddingBottom: '10px',
          }}
        >
          <div>
            <div style={{ fontSize: '16px', fontWeight: 800, letterSpacing: '0.04em', color: travelMode ? '#f7c948' : '#f3e8c8' }}>
              {travelMode
                ? `✦ ${travelMode.toUpperCase()} — SELECT SKY-TRAVEL LANDMARK`
                : 'GREED ISLAND · MULTI-BIOME WORLD MAP'}
            </div>
            <div style={{ fontSize: '11px', color: travelMode ? '#fde68a' : '#94a3b8' }}>
              {travelMode
                ? 'Click any landmark pin to launch vertically into the sky across the island'
                : 'Drag to pan · Click any landmark pin for Return / Accompany sky-travel · Tap raids to inspect'}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            {travelMode && onCancelTravelMode && (
              <button
                type="button"
                onClick={onCancelTravelMode}
                style={{
                  padding: '6px 11px',
                  borderRadius: '7px',
                  border: '1px solid rgba(148, 163, 184, 0.4)',
                  background: '#1a1b23',
                  color: '#cbd5e1',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Cancel Cast
              </button>
            )}
            <button
              type="button"
              onClick={onSpawnPrototypeRaid}
              style={{
                padding: '6px 11px',
                borderRadius: '7px',
                border: '1px solid rgba(217, 119, 6, 0.5)',
                background: 'rgba(120, 53, 15, 0.35)',
                color: '#fde68a',
                fontSize: '11px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              + Spawn Raid
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '7px 14px',
                minHeight: '36px',
                borderRadius: '7px',
                border: '1px solid rgba(226, 232, 240, 0.24)',
                background: 'rgba(30, 41, 59, 0.9)',
                color: '#f8fafc',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ✕ Close [M]
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
          {/* Interactive World Map Canvas */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flexShrink: 0 }}>
            <div style={{ position: 'relative', width: `${MAP_SIZE}px`, maxWidth: '100%' }}>
              <svg
                width={MAP_SIZE}
                height={MAP_SIZE}
                viewBox={`0 0 ${MAP_SIZE} ${MAP_SIZE}`}
                onPointerDown={handlePanStart}
                onPointerMove={handlePanMove}
                onPointerUp={handlePanEnd}
                onPointerCancel={handlePanEnd}
                onPointerLeave={() => setCursorCoords(null)}
                onWheel={(e) => {
                  e.preventDefault();
                  setZoom((z) => Math.max(1, Math.min(2.6, Number((z + (e.deltaY < 0 ? 0.25 : -0.25)).toFixed(2)))));
                }}
                style={{
                  width: '100%',
                  height: 'auto',
                  borderRadius: '14px',
                  background: '#06162a',
                  border: '1px solid rgba(56, 189, 248, 0.28)',
                  boxShadow: 'inset 0 0 24px rgba(0, 0, 0, 0.5)',
                  touchAction: 'none',
                  cursor: 'grab',
                  display: 'block',
                }}
              >
                <defs>
                  <radialGradient id="worldmap-fov-grad" cx="50%" cy="100%" r="100%">
                    <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.38" />
                    <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
                  </radialGradient>
                </defs>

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

                {/* Subtle Tactical Grid Overlay */}
                {[0.25, 0.5, 0.75].map((f) => (
                  <g key={f} opacity={0.14} pointerEvents="none">
                    <line x1={MAP_SIZE * f} y1={0} x2={MAP_SIZE * f} y2={MAP_SIZE} stroke="#94a3b8" strokeWidth={0.8} />
                    <line x1={0} y1={MAP_SIZE * f} x2={MAP_SIZE} y2={MAP_SIZE * f} stroke="#94a3b8" strokeWidth={0.8} />
                  </g>
                ))}

                {/* Tracked Raid Route */}
                {trackedRaidId &&
                  (() => {
                    const tr = visibleRaids.find((r) => r.raidId === trackedRaidId);
                    if (!tr) return null;
                    const rp = projectToMap(tr.location.x, tr.location.z, zoom, pan.x, pan.z);
                    return (
                      <line
                        x1={playerPt.x}
                        y1={playerPt.y}
                        x2={rp.x}
                        y2={rp.y}
                        stroke="#d97706"
                        strokeWidth={2}
                        strokeDasharray="5 4"
                      />
                    );
                  })()}

                {/* Fast-Travel Trajectory Arc Preview */}
                {activeLandmark &&
                  (() => {
                    const dst = projectToMap(
                      activeLandmark.x,
                      activeLandmark.z,
                      zoom,
                      pan.x,
                      pan.z
                    );
                    const mx = (playerPt.x + dst.x) * 0.5;
                    const my = (playerPt.y + dst.y) * 0.5 - Math.hypot(dst.x - playerPt.x, dst.y - playerPt.y) * 0.22;
                    return (
                      <path
                        d={`M ${playerPt.x} ${playerPt.y} Q ${mx} ${my} ${dst.x} ${dst.y}`}
                        fill="none"
                        stroke={travelMode ? '#f7c948' : '#38bdf8'}
                        strokeWidth={travelMode ? 2.2 : 1.5}
                        strokeDasharray="5 4"
                        opacity={0.85}
                      />
                    );
                  })()}

                {/* Interactive Multi-Biome Fast-Travel Landmarks & Arenas */}
                {landmarks.map((lm) => {
                  const pt = projectToMap(lm.x, lm.z, zoom, pan.x, pan.z);
                  const isSel = activeLandmark?.id === lm.id;
                  const isArena = lm.kind === 'arena';
                  const pinCol = isArena ? '#f97316' : (BIOME_COLOR[lm.biome] ?? '#eab338');
                  return (
                    <g
                      key={lm.id}
                      style={{ cursor: 'pointer' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedLandmarkId(lm.id);
                        if (travelMode && onSelectTravelDestination) {
                          onSelectTravelDestination(lm, travelMode);
                        }
                      }}
                    >
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isSel ? 11.5 : isArena ? 8.5 : 7.5}
                        fill={pinCol}
                        fillOpacity={isSel ? 0.3 : 0.16}
                        stroke={pinCol}
                        strokeWidth={isSel ? 2 : isArena ? 1.5 : 1.1}
                      />
                      <polygon
                        points={`${pt.x},${pt.y - (isArena ? 5.5 : 4.5)} ${pt.x + (isArena ? 5.5 : 4.5)},${pt.y} ${pt.x},${pt.y + (isArena ? 5.5 : 4.5)} ${pt.x - (isArena ? 5.5 : 4.5)},${pt.y}`}
                        fill={pinCol}
                        stroke="#0f172a"
                        strokeWidth={1}
                      />
                      <text
                        x={pt.x}
                        y={pt.y - 10}
                        textAnchor="middle"
                        fontSize={9.5}
                        fontWeight="700"
                        fill={isSel ? '#fef08a' : isArena ? '#fed7aa' : '#f1f5f9'}
                      >
                        {isArena ? `⚔ ${lm.name}` : lm.name}
                      </text>
                    </g>
                  );
                })}

                {/* Custom Click-to-Fly Accompany / Return Pin */}
                {customPin && (() => {
                  const cpt = projectToMap(customPin.x, customPin.z, zoom, pan.x, pan.z);
                  return (
                    <g
                      style={{ cursor: 'pointer' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedLandmarkId('__custom__');
                        if (travelMode && onSelectTravelDestination) {
                          onSelectTravelDestination(customPin, travelMode);
                        }
                      }}
                    >
                      <circle cx={cpt.x} cy={cpt.y} r={10} fill="#38bdf8" fillOpacity={0.25} stroke="#38bdf8" strokeWidth={1.8} />
                      <circle cx={cpt.x} cy={cpt.y} r={3.8} fill="#e0f2fe" stroke="#0f172a" strokeWidth={1.2} />
                      <text x={cpt.x} y={cpt.y - 12} textAnchor="middle" fontSize={8.5} fontWeight="bold" fill="#7dd3fc">
                        Custom Pin
                      </text>
                    </g>
                  );
                })()}

                {/* Remote Players (actual live multiplayer snapshots) */}
                {visibleRemotes.map((rp) => {
                  const pt = projectToMap(rp.x, rp.z, zoom, pan.x, pan.z);
                  return (
                    <g key={rp.playerId}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={4.2}
                        fill="#ef4444"
                        stroke="#0f172a"
                        strokeWidth={1.3}
                      />
                      <text
                        x={pt.x}
                        y={pt.y + 11}
                        textAnchor="middle"
                        fontSize={8.5}
                        fill="#fca5a5"
                      >
                        {rp.characterName}
                      </text>
                    </g>
                  );
                })}

                {/* Raid Markers */}
                {visibleRaids.map((raid) => {
                  const pt = projectToMap(
                    raid.location.x,
                    raid.location.z,
                    zoom,
                    pan.x,
                    pan.z
                  );
                  const { color } = raidStatusAccent(raid.status);
                  const isSelected = selectedRaid?.raidId === raid.raidId;
                  const isHovered = hoveredId === raid.raidId;
                  return (
                    <g
                      key={raid.raidId}
                      style={{ cursor: 'pointer' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectRaid(raid.raidId);
                      }}
                      onMouseEnter={() => setHoveredId(raid.raidId)}
                      onMouseLeave={() => setHoveredId(null)}
                    >
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isSelected ? 13 : 10}
                        fill={color}
                        fillOpacity={0.2}
                        stroke={color}
                        strokeWidth={isSelected || isHovered ? 2 : 1.3}
                      />
                      <circle cx={pt.x} cy={pt.y} r={4.5} fill={color} stroke="#fef3c7" strokeWidth={1} />
                      <text
                        x={pt.x}
                        y={pt.y + 17}
                        textAnchor="middle"
                        fontSize={9}
                        fontWeight="bold"
                        fill="#fef3c7"
                      >
                        {raid.bossName} (T{raid.tier})
                      </text>
                    </g>
                  );
                })}

                {/* Local Player FOV Cone & Directional Arrow */}
                <g transform={`translate(${playerPt.x}, ${playerPt.y}) rotate(${playerRotDeg})`}>
                  <path d="M 0,0 L -22,-44 A 48,48 0 0,1 22,-44 Z" fill="url(#worldmap-fov-grad)" />
                  <polygon
                    points="0,-8 6,6 0,3 -6,6"
                    fill="#f8fafc"
                    stroke="#0f172a"
                    strokeWidth={1.4}
                    strokeLinejoin="round"
                  />
                </g>
              </svg>

              {/* Coordinate Readout */}
              {cursorCoords && (
                <div
                  style={{
                    position: 'absolute',
                    left: '10px',
                    bottom: '10px',
                    padding: '3px 8px',
                    borderRadius: '999px',
                    background: 'rgba(8, 13, 24, 0.8)',
                    border: '1px solid rgba(148, 163, 184, 0.25)',
                    fontSize: '10px',
                    fontWeight: 700,
                    color: '#7dd3fc',
                    fontVariantNumeric: 'tabular-nums',
                    pointerEvents: 'none',
                  }}
                >
                  X {cursorCoords.x} · Z {cursorCoords.z}
                </div>
              )}

              {/* Compass N & 100 mi Continent Scale Badge */}
              <div
                style={{
                  position: 'absolute',
                  top: '8px',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  fontSize: '10px',
                  fontWeight: 800,
                  color: '#e2c275',
                  pointerEvents: 'none',
                }}
              >
                N
              </div>
              <div
                style={{
                  position: 'absolute',
                  right: '10px',
                  bottom: '10px',
                  padding: '3px 8px',
                  borderRadius: '999px',
                  background: 'rgba(8, 13, 24, 0.82)',
                  border: '1px solid rgba(212, 175, 55, 0.35)',
                  fontSize: '10px',
                  fontWeight: 700,
                  color: '#fde68a',
                  pointerEvents: 'none',
                }}
              >
                Scale · 1,000 km Continent (Click Anywhere to Pin)
              </div>
            </div>

            {/* Zoom & Pan Controls */}
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
              {[1, 1.5, 2.2].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoom(z)}
                  style={{
                    padding: '4px 9px',
                    borderRadius: '6px',
                    border: `1px solid ${
                      Math.abs(zoom - z) < 0.15
                        ? 'rgba(212, 175, 55, 0.7)'
                        : 'rgba(148, 163, 184, 0.25)'
                    }`,
                    background:
                      Math.abs(zoom - z) < 0.15
                        ? 'rgba(212, 175, 55, 0.18)'
                        : 'rgba(30, 41, 59, 0.75)',
                    color: '#e2e8f0',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {z}×
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setPan({ x: playerPos.x, z: playerPos.z });
                  setZoom(1.65);
                }}
                style={{
                  padding: '4px 9px',
                  borderRadius: '6px',
                  border: '1px solid rgba(148, 163, 184, 0.25)',
                  background: 'rgba(30, 41, 59, 0.75)',
                  color: '#cbd5e1',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Center on You
              </button>
              <button
                type="button"
                onClick={() => {
                  setPan({ x: 0, z: 0 });
                  setZoom(1);
                }}
                style={{
                  padding: '4px 9px',
                  borderRadius: '6px',
                  border: '1px solid rgba(148, 163, 184, 0.25)',
                  background: 'rgba(30, 41, 59, 0.75)',
                  color: '#cbd5e1',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Reset
              </button>
            </div>
          </div>

          {/* Right Column: Fast-Travel Selector + Selected Raid + Legend */}
          <div
            style={{
              flex: '1 1 250px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            {/* Fast-Travel Landmark Card */}
            {activeLandmark && onSelectTravelDestination && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: '#121319',
                  border: `1.5px solid ${travelMode ? '#eab338' : 'rgba(150, 124, 75, 0.45)'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 800, color: '#f5efe2' }}>
                      {activeLandmark.name}
                    </div>
                    <div style={{ fontSize: '11px', color: BIOME_COLOR[activeLandmark.biome] }}>
                      {activeLandmark.subtitle}
                    </div>
                  </div>
                  {(() => {
                    const distM = computeDistanceMeters(playerPos.x, playerPos.z, activeLandmark.x, activeLandmark.z);
                    const distMi = (distM * WORLD_METERS_TO_LORE_MILES).toFixed(1);
                    return (
                      <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#cbd5e1', textAlign: 'right' }}>
                        {distM}m ({distMi} mi){' '}
                        {computeCardinalDirection(playerPos.x, playerPos.z, activeLandmark.x, activeLandmark.z)}
                      </span>
                    );
                  })()}
                </div>

                {/* Quick landmark chips */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                  {landmarks.map((lm) => {
                    const active = lm.id === activeLandmark.id;
                    return (
                      <button
                        key={lm.id}
                        type="button"
                        onClick={() => setSelectedLandmarkId(lm.id)}
                        style={{
                          padding: '3px 7px',
                          borderRadius: '999px',
                          border: `1px solid ${active ? '#eab338' : 'rgba(150, 124, 75, 0.3)'}`,
                          background: active ? '#eab338' : '#1a1b23',
                          color: active ? '#141210' : '#cbd5e1',
                          fontSize: '9.5px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {lm.name}
                      </button>
                    );
                  })}
                </div>

                {travelMode ? (
                  <button
                    type="button"
                    onClick={() => onSelectTravelDestination(activeLandmark, travelMode)}
                    style={{
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid #f7c948',
                      background: '#eab338',
                      color: '#141210',
                      fontSize: '12px',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    ✦ Launch {travelMode === 'accompany' ? 'Accompany' : 'Return'} to {activeLandmark.name}
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => onSelectTravelDestination(activeLandmark, 'return')}
                      style={{
                        flex: 1,
                        padding: '6px 8px',
                        borderRadius: '6px',
                        border: '1px solid #f7c948',
                        background: '#eab338',
                        color: '#141210',
                        fontSize: '11px',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      ✦ Return
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectTravelDestination(activeLandmark, 'accompany')}
                      style={{
                        flex: 1,
                        padding: '6px 8px',
                        borderRadius: '6px',
                        border: '1px solid #967c4b',
                        background: '#1a1b23',
                        color: '#f5efe2',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      ✦ Accompany
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Raid Details Card */}
            <div
              style={{
                padding: '14px',
                borderRadius: '10px',
                background: 'rgba(20, 26, 38, 0.9)',
                border: '1px solid rgba(148, 163, 184, 0.2)',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              {selectedRaid ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                    <div>
                      <div style={{ fontSize: '15px', fontWeight: 800, color: '#f3e8c8' }}>
                        {selectedRaid.bossName} — {selectedRaid.bossTitle}
                      </div>
                      <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px' }}>
                        Tier {selectedRaid.tier} · {selectedRaid.difficulty}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 800,
                        padding: '3px 8px',
                        borderRadius: '6px',
                        background: 'rgba(15, 23, 42, 0.9)',
                        border: `1px solid ${raidStatusAccent(selectedRaid.status).color}`,
                        color: '#f8fafc',
                      }}
                    >
                      {raidStatusAccent(selectedRaid.status).label}
                    </span>
                  </div>

                  <div style={{ fontSize: '12px', color: '#cbd5e1', display: 'grid', gap: '5px' }}>
                    <div>
                      <strong>Location:</strong> {selectedRaid.locationLabel} (
                      {Math.round(selectedRaid.location.x)}, {Math.round(selectedRaid.location.z)})
                    </div>
                    <div>
                      <strong>Distance:</strong>{' '}
                      {computeDistanceMeters(
                        playerPos.x,
                        playerPos.z,
                        selectedRaid.location.x,
                        selectedRaid.location.z
                      )}
                      m{' '}
                      {computeCardinalDirection(
                        playerPos.x,
                        playerPos.z,
                        selectedRaid.location.x,
                        selectedRaid.location.z
                      )}
                    </div>
                    <div>
                      <strong>Timer:</strong>{' '}
                      {selectedRaid.status === 'InProgress'
                        ? `${Math.max(0, Math.ceil(selectedRaid.endTime - nowSec))}s remaining`
                        : `${Math.max(0, Math.ceil(selectedRaid.startTime - nowSec))}s until start`}
                    </div>
                    <div>
                      <strong>Participants:</strong> {selectedRaid.participants.length} /{' '}
                      {selectedRaid.maxParticipants} (Rec: {selectedRaid.recommendedPartySize})
                    </div>
                    <div>
                      <strong>Rewards:</strong> Boss Card Drops & Upgrade Duplicates
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onTrackRaid(
                        trackedRaidId === selectedRaid.raidId ? null : selectedRaid.raidId
                      )
                    }
                    style={{
                      marginTop: '4px',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: '1px solid rgba(212, 175, 55, 0.55)',
                      background:
                        trackedRaidId === selectedRaid.raidId
                          ? 'rgba(51, 65, 85, 0.85)'
                          : 'rgba(146, 64, 14, 0.65)',
                      color: '#fef3c7',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {trackedRaidId === selectedRaid.raidId
                      ? 'Clear Waypoint'
                      : 'Set Navigation Waypoint'}
                  </button>
                </>
              ) : (
                <div style={{ fontSize: '12px', color: '#94a3b8', lineHeight: 1.5 }}>
                  No active or upcoming raids on the island right now. Use{' '}
                  <strong>+ Spawn Raid</strong> above to trigger a raid event.
                </div>
              )}
            </div>

            {/* Map Legend */}
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: 'rgba(20, 26, 38, 0.72)',
                border: '1px solid rgba(148, 163, 184, 0.16)',
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '8px',
                fontSize: '11px',
                color: '#cbd5e1',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#f8fafc', display: 'inline-block' }} />
                You (Heading)
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#ef4444', display: 'inline-block' }} />
                Other Players ({visibleRemotes.length})
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#cbd5e1', display: 'inline-block' }} />
                Landmarks
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#d97706', display: 'inline-block' }} />
                Raid / Boss
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
