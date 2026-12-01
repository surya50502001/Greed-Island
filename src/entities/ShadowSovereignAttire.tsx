/**
 * ShadowSovereignAttire.tsx
 * Real skeleton-bound Shadow Sovereign `.glb` clothing loader & 9-phase
 * materialization controller.
 *
 * Replaces all old procedural tube/plane shells: loads `/models/shadow_sovereign_outfit.glb`
 * when present, binds its SkinnedMeshes directly onto the active character's live skeleton
 * via `ShadowOutfitBinder.ts`, drives per-garment cutout reveal masks (Phases 1–9 + revert),
 * and runs secondary cloak dynamics.
 */

import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PartRevealMap } from '../systems/AtomicCinematic';
import type { CharacterBoneSockets } from './ModularCharacter';
import {
  applyPartRevealsToOutfit,
  BoundShadowOutfit,
  bindOutfitToCharacterSkeleton,
  updateCloakSecondaryMotion,
} from './ShadowOutfitBinder';

export const SHADOW_OUTFIT_MODEL_URL = '/models/shadow_sovereign_outfit.glb';

export interface ShadowSovereignAttireProps {
  characterRoot: THREE.Object3D;
  sockets: CharacterBoneSockets;
  isVrmModel?: boolean;
  active: boolean;
  partRevealsRef: React.MutableRefObject<PartRevealMap>;
  horizSpeedRef: React.MutableRefObject<number>;
  hasExternalOutfitRef: React.MutableRefObject<boolean>;
}

let cachedOutfitPromise: Promise<THREE.Group | null> | null = null;
let cachedOutfitScene: THREE.Group | null = null;

function loadSharedOutfitScene(): Promise<THREE.Group | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve(null);
  }
  if (cachedOutfitScene) {
    return Promise.resolve(cachedOutfitScene);
  }
  if (!cachedOutfitPromise) {
    cachedOutfitPromise = fetch(SHADOW_OUTFIT_MODEL_URL)
      .then(async (res) => {
        if (!res.ok) return null;
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        // Reject Vite SPA index.html fallback when the binary .glb has not been placed yet
        if (ct.includes('text/html') || ct.includes('text/plain')) return null;
        const buffer = await res.arrayBuffer();
        if (buffer.byteLength < 12) return null;
        const magic = new Uint32Array(buffer, 0, 1)[0];
        if (magic !== 0x46546c67) return null; // 'glTF' binary magic
        const loader = new GLTFLoader();
        return await new Promise<THREE.Group | null>((resolve) => {
          loader.parse(
            buffer,
            '',
            (gltf) => {
              cachedOutfitScene = gltf.scene;
              resolve(gltf.scene);
            },
            () => resolve(null)
          );
        });
      })
      .catch(() => {
        cachedOutfitPromise = null;
        return null;
      });
  }
  return cachedOutfitPromise;
}

export function ShadowSovereignAttire({
  characterRoot,
  sockets,
  isVrmModel = false,
  active,
  partRevealsRef,
  horizSpeedRef,
  hasExternalOutfitRef,
}: ShadowSovereignAttireProps) {
  const boundOutfitRef = useRef<BoundShadowOutfit | null>(null);
  const lastYawRef = useRef(0);

  useEffect(() => {
    let cancelled = false;

    const attachOutfit = (outfitScene: THREE.Group) => {
      if (cancelled) return;
      boundOutfitRef.current?.dispose();
      const bound = bindOutfitToCharacterSkeleton(
        outfitScene,
        characterRoot,
        sockets,
        isVrmModel
      );
      boundOutfitRef.current = bound;
      hasExternalOutfitRef.current = bound.parts.length > 0;
    };

    if (cachedOutfitScene) {
      attachOutfit(cachedOutfitScene);
      return () => {
        cancelled = true;
        boundOutfitRef.current?.dispose();
        boundOutfitRef.current = null;
        hasExternalOutfitRef.current = false;
      };
    }

    void loadSharedOutfitScene().then((outfitScene) => {
      if (cancelled) return;
      if (!outfitScene) {
        hasExternalOutfitRef.current = false;
        return;
      }
      attachOutfit(outfitScene);
    });

    return () => {
      cancelled = true;
      boundOutfitRef.current?.dispose();
      boundOutfitRef.current = null;
      hasExternalOutfitRef.current = false;
    };
  }, [characterRoot, sockets, isVrmModel, hasExternalOutfitRef]);

  useFrame(({ clock }, delta) => {
    const bound = boundOutfitRef.current;
    if (!bound) return;

    bound.group.visible = active;
    if (!active) return;

    applyPartRevealsToOutfit(bound, partRevealsRef.current);

    const dt = Math.max(0.001, Math.min(delta, 0.05));
    const currentYaw = characterRoot.parent?.rotation.y ?? characterRoot.rotation.y;
    const yawRate = (currentYaw - lastYawRef.current) / dt;
    lastYawRef.current = currentYaw;
    updateCloakSecondaryMotion(bound, clock.getElapsedTime(), horizSpeedRef.current, yawRate);
  });

  return null;
}
