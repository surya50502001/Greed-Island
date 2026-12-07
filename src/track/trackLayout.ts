export const LANE_SPACING = 2.6;
export const LANE_INDICES = [-1, 0, 1] as const;
export const DECK_WIDTH = 8.8;
export const SAMPLE_STEP = 1;
export const GROUND_Y = -8;

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export const MAIN_LOOP_CONTROL_POINTS: readonly Vec3Tuple[] = [
  { x: 0, y: 2, z: 0 },
  { x: 140, y: 6, z: -30 },
  { x: 260, y: 16, z: 0 },
  { x: 330, y: 24, z: 100 },
  { x: 320, y: 18, z: 220 },
  { x: 240, y: 8, z: 300 },
  { x: 120, y: 4, z: 280 },
  { x: 40, y: 10, z: 200 },
  { x: -60, y: 18, z: 240 },
  { x: -170, y: 12, z: 300 },
  { x: -260, y: 4, z: 220 },
  { x: -250, y: 0, z: 90 },
  { x: -150, y: 6, z: 20 },
];

export type TrackBranchKind = 'main' | 'elevated' | 'trench' | 'parallel';

export interface OffsetKey {
  f: number;
  v: number;
}

export interface BranchDefinition {
  id: number;
  name: string;
  kind: Exclude<TrackBranchKind, 'main'>;
  sStartFrac: number;
  sEndFrac: number;
  offXKeys: readonly OffsetKey[];
  offYKeys: readonly OffsetKey[];
}

export const TRACK_BRANCH_DEFS: readonly BranchDefinition[] = [
  {
    id: 1,
    name: 'SKYWAY OVERPASS',
    kind: 'elevated',
    sStartFrac: 0.1,
    sEndFrac: 0.3,
    offXKeys: [
      { f: 0, v: DECK_WIDTH },
      { f: 0.15, v: DECK_WIDTH },
      { f: 0.35, v: 18 },
      { f: 0.65, v: 18 },
      { f: 0.85, v: DECK_WIDTH },
      { f: 1, v: DECK_WIDTH },
    ],
    offYKeys: [
      { f: 0, v: 0 },
      { f: 0.15, v: 0 },
      { f: 0.35, v: 8 },
      { f: 0.65, v: 8 },
      { f: 0.85, v: 0 },
      { f: 1, v: 0 },
    ],
  },
  {
    id: 2,
    name: 'TRENCH CUT',
    kind: 'trench',
    sStartFrac: 0.42,
    sEndFrac: 0.6,
    offXKeys: [
      { f: 0, v: DECK_WIDTH },
      { f: 0.15, v: DECK_WIDTH },
      { f: 0.4, v: 20 },
      { f: 0.6, v: 20 },
      { f: 0.85, v: DECK_WIDTH },
      { f: 1, v: DECK_WIDTH },
    ],
    offYKeys: [
      { f: 0, v: 0 },
      { f: 0.15, v: 0 },
      { f: 0.4, v: -4 },
      { f: 0.6, v: -4 },
      { f: 0.85, v: 0 },
      { f: 1, v: 0 },
    ],
  },
  {
    id: 3,
    name: 'SIDELINE DECK',
    kind: 'parallel',
    sStartFrac: 0.7,
    sEndFrac: 0.9,
    offXKeys: [
      { f: 0, v: DECK_WIDTH },
      { f: 1, v: DECK_WIDTH },
    ],
    offYKeys: [
      { f: 0, v: 0 },
      { f: 0.2, v: 0 },
      { f: 0.3, v: 2.2 },
      { f: 0.7, v: 2.2 },
      { f: 0.8, v: 0 },
      { f: 1, v: 0 },
    ],
  },
];

export function evalTrackKeys(keys: readonly OffsetKey[], f: number): number {
  if (f <= keys[0].f) return keys[0].v;
  const last = keys.length - 1;
  if (f >= keys[last].f) return keys[last].v;
  for (let i = 0; i < last; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (f >= a.f && f <= b.f) {
      const span = b.f - a.f;
      if (span <= 1e-6) return b.v;
      const t = (f - a.f) / span;
      const smooth = t * t * (3 - 2 * t);
      return a.v + (b.v - a.v) * smooth;
    }
  }
  return keys[last].v;
}

