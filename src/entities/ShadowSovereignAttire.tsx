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
  onExternalOutfitLoaded?: (loaded: boolean) => void;
}

let cachedAvailability: Promise<boolean> | null = null;
let cachedOutfitScene: THREE.Group | null = null;

function checkOutfitAssetAvailable(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve(false);
  }
  if (!cachedAvailability) {
    cachedAvailability = fetch(SHADOW_OUTFIT_MODEL_URL, { method: 'HEAD' })
      .then((res) => {
        if (!res.ok) return false;
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        // Reject Vite SPA index.html fallback when the binary .glb has not been placed yet
        if (ct.includes('text/html') || ct.includes('text/plain')) return false;
        return true;
      })
      .catch(() => false);
  }
  return cachedAvailability;
}

export function ShadowSovereignAttire({
  characterRoot,
  sockets,
  isVrmModel = false,
  active,
  partRevealsRef,
  horizSpeedRef,
  onExternalOutfitLoaded,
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
      onExternalOutfitLoaded?.(bound.parts.length > 0);
    };

    if (cachedOutfitScene) {
      attachOutfit(cachedOutfitScene);
      return () => {
        cancelled = true;
        boundOutfitRef.current?.dispose();
        boundOutfitRef.current = null;
        onExternalOutfitLoaded?.(false);
      };
    }

    void checkOutfitAssetAvailable().then((available) => {
      if (cancelled) return;
      if (!available) {
        onExternalOutfitLoaded?.(false);
        return;
      }

      const loader = new GLTFLoader();
      loader.load(
        SHADOW_OUTFIT_MODEL_URL,
        (gltf) => {
          if (cancelled) return;
          cachedOutfitScene = gltf.scene;
          attachOutfit(gltf.scene);
        },
        undefined,
        () => {
          if (!cancelled) onExternalOutfitLoaded?.(false);
        }
      );
    });

    return () => {
      cancelled = true;
      boundOutfitRef.current?.dispose();
      boundOutfitRef.current = null;
      onExternalOutfitLoaded?.(false);
    };
  }, [characterRoot, sockets, isVrmModel, onExternalOutfitLoaded]);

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
