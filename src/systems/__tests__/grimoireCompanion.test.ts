import { describe, expect, it } from 'vitest';
// @ts-expect-error Node built-in used strictly inside Vitest runtime
import * as fs from 'node:fs';
// @ts-expect-error Node built-in used strictly inside Vitest runtime
import * as path from 'node:path';
import * as THREE from 'three';
import {
  createInitialGrimoireState,
  exitGrimoireInspection,
  GRIMOIRE_FLICK_SNAP_TIME,
  GRIMOIRE_SUMMON_DURATION,
  sampleFingerFlickAnimation,
  stepGrimoireCompanionState,
  toggleGrimoireInspection,
  toggleGrimoireSummon,
} from '../grimoireCompanion';
import { computeFingerFlickPoses } from '../../gameplay/character/HumanAnimationClips';

const getCwd = (): string =>
  (globalThis as unknown as { process: { cwd(): string } }).process.cwd();

function parseGlbSkeleton(glbPath: string): THREE.Group {
  const raw = fs.readFileSync(glbPath) as Uint8Array;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const chunkLen = view.getUint32(12, true);
  const jsonText = new TextDecoder('utf-8').decode(raw.subarray(20, 20 + chunkLen));
  const json = JSON.parse(jsonText);

  const jointSet = new Set<number>();
  for (const skin of json.skins ?? []) {
    for (const j of skin.joints ?? []) jointSet.add(j);
  }

  const objects: THREE.Object3D[] = (json.nodes ?? []).map(
    (
      n: {
        name?: string;
        translation?: number[];
        rotation?: number[];
        scale?: number[];
        children?: number[];
      },
      idx: number
    ) => {
      const obj = jointSet.has(idx) ? new THREE.Bone() : new THREE.Object3D();
      obj.name = THREE.PropertyBinding.sanitizeNodeName(n.name ?? `node_${idx}`);
      if (n.translation) obj.position.fromArray(n.translation);
      if (n.rotation) obj.quaternion.fromArray(n.rotation);
      if (n.scale) obj.scale.fromArray(n.scale);
      return obj;
    }
  );

  (json.nodes ?? []).forEach((n: { children?: number[] }, idx: number) => {
    for (const childIdx of n.children ?? []) {
      objects[idx].add(objects[childIdx]);
    }
  });

  const scene = new THREE.Group();
  const rootNodes: number[] = json.scenes?.[json.scene ?? 0]?.nodes ?? [];
  for (const r of rootNodes) {
    scene.add(objects[r]);
  }
  return scene;
}

describe('Living Grimoire state machine & finger-flick articulation', () => {
  it('transitions cleanly through hidden -> summoning -> floating -> inspecting -> floating -> dismissing -> hidden', () => {
    let state = createInitialGrimoireState();
    expect(state.mode).toBe('hidden');

    // Press G (empty-handed -> right-hand flick)
    state = toggleGrimoireSummon(state, false);
    expect(state.mode).toBe('summoning');
    expect(state.flickHand).toBe('R');

    // Step across FLICK_SNAP_TIME (0.28s): fires snap cue exactly once
    let snapCount = 0;
    for (let i = 0; i < 20; i++) {
      const res = stepGrimoireCompanionState(state, 0.05);
      state = res.state;
      if (res.justSnapped) snapCount++;
    }
    expect(snapCount).toBe(1);
    expect(state.mode).toBe('floating');

    // Interact with floating book (B / click) -> inspecting
    state = toggleGrimoireInspection(state);
    expect(state.mode).toBe('inspecting');

    // Esc returns to floating companion without dismissing
    state = exitGrimoireInspection(state);
    expect(state.mode).toBe('floating');

    // Press G while floating -> dismissing -> hidden across frame ticks
    state = toggleGrimoireSummon(state, true);
    expect(state.mode).toBe('dismissing');

    for (let i = 0; i < 12; i++) {
      state = stepGrimoireCompanionState(state, 0.05).state;
    }
    expect(state.mode).toBe('hidden');
  });

  it('evaluates smooth primed-pinch to sharp finger-flick extension curves without discontinuities', () => {
    const start = sampleFingerFlickAnimation(0);
    expect(start.armBlend).toBe(0);

    // Primed pinch at 0.24s (just before snap at 0.28s)
    const primed = sampleFingerFlickAnimation(0.24);
    expect(primed.armBlend).toBeGreaterThan(0.95);
    expect(primed.thumbPinch).toBeCloseTo(1, 3);
    expect(primed.middleCurl).toBeGreaterThan(0.75);
    expect(primed.indexCurl).toBeGreaterThan(0.6);

    // Snapped open right after GRIMOIRE_FLICK_SNAP_TIME (at 0.38s)
    expect(GRIMOIRE_FLICK_SNAP_TIME).toBeLessThan(0.38);
    const snapped = sampleFingerFlickAnimation(0.38);
    expect(snapped.armBlend).toBeGreaterThan(0.95);
    expect(snapped.thumbPinch).toBe(0);
    expect(snapped.indexCurl).toBeLessThan(0);
    expect(snapped.middleCurl).toBeLessThan(0);
    expect(snapped.ringCurl).toBeGreaterThan(0.75);
    expect(snapped.littleCurl).toBeGreaterThan(0.8);

    // Smoothly returns to 0 weight at end of summon
    const done = sampleFingerFlickAnimation(GRIMOIRE_SUMMON_DURATION);
    expect(done.armBlend).toBe(0);
  });

  it('solves valid anatomical 2-bone IK finger-flick poses on hunter.glb for both hands', () => {
    const hunterPath = path.resolve(getCwd(), 'public/models/hunter.glb');
    const scene = parseGlbSkeleton(hunterPath);
    const poses = computeFingerFlickPoses(scene);

    expect(poses).not.toBeNull();
    expect(poses!.R).not.toBeNull();
    expect(poses!.L).not.toBeNull();

    expect(poses!.R!.primed.upperQuat.length()).toBeCloseTo(1, 4);
    expect(poses!.R!.flicked.handQuat.length()).toBeCloseTo(1, 4);
    expect(poses!.R!.primed.upperQuat.angleTo(poses!.R!.flicked.upperQuat)).toBeGreaterThan(0.12);
    expect(poses!.R!.primed.handQuat.angleTo(poses!.R!.flicked.handQuat)).toBeGreaterThan(0.25);
  });
});
