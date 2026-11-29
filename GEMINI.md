# Greed Island — Visual & Architecture Guardrails

## 1. Zero-Primitive 3D Asset Rule
- **NEVER** use raw Three.js geometric primitives (`BoxGeometry`, `SphereGeometry`, `CylinderGeometry`, `ConeGeometry`, `TorusGeometry`) as final meshes for **characters, staffs, weapons, rocks, trees, or world props**.
- Always load authored `.glb` assets from `public/models/` using `useGLTF` (and `InstancedGLB` / `InstancedMesh` for repeated nature props or floating spell debris).
- Lightweight shader planes/rings (`RingGeometry` / `PlaneGeometry` for custom GLSL slash arcs, ground sigils, or terrain heightmaps) and `THREE.Points` (for particle vortices) are permitted strictly for VFX and terrain surfaces.

## 2. Modular Directory Structure
Keep new gameplay, visual, and VFX systems cleanly separated:
- `src/core/` — Configuration types, persistent player customization state (`characterConfig.ts`), and asset manifests.
- `src/entities/` — Rigged character composition, bone-socket attachments (`ModularCharacter.tsx`), and entity visuals.
- `src/systems/` — Post-processing pipeline (`CinematicPostProcessing.tsx` with `EffectComposer` + `UnrealBloomPass`), atmosphere/lighting, and core systems.
- `src/vfx/` — Particle systems (`THREE.Points`), instanced `.glb` debris (`GatherSpellVFX.tsx`), and shader effects.
- `src/gameplay/` & `src/components/` — Existing combat, locomotion, HUD, Grimoire, and world components.

## 3. Character & Material Standards
- Base characters use a rigged `.glb` skeleton (`SkeletonUtils.clone` when instanced/previewed).
- Swappable equipment/cosmetics (hair/hats, outfits, boots, staffs) attach cleanly to skeleton bone sockets (`Head`, `Spine2`/`Chest`, `RightHand`/`Hand.R`, `LeftFoot`/`RightFoot`).
- Dynamic color customization tints cloned `MeshStandardMaterial` instances without mutating shared cached GLTF materials.

## 4. Git Workflow
- Always commit verified changes and push to `origin/main` at the end of every completed task (unless explicitly told not to).
