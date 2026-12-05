import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import { InstancedGLB } from '../InstancedGLB';
import { getIslandForestBuckets } from '../../world/islandEnvironment';

interface IslandForestProps {
  reducedEffects?: boolean;
}

const FOREST_MODEL_URLS = [
  '/models/nature/CommonTree_1.glb',
  '/models/nature/CommonTree_2.glb',
  '/models/nature/BirchTree_1.glb',
  '/models/nature/PineTree_1.glb',
  '/models/nature/Willow_1.glb',
  '/models/nature/Bush_1.glb',
  '/models/nature/BushBerries_1.glb',
  '/models/nature/Plant_1.glb',
  '/models/nature/Flowers.glb',
  '/models/nature/Grass.glb',
  '/models/nature/WoodLog_Moss.glb',
  '/models/nature/TreeStump_Moss.glb',
  '/models/nature/Rock_Moss_1.glb',
  '/models/nature/Rock_Moss_3.glb',
] as const;

/**
 * IslandForest.tsx
 *
 * Renders the dense, naturally clustered, multi-layered Kena-inspired fantasy forest
 * using authored `.glb` assets with spatially chunked GPU instancing, coherent wind sway,
 * backlit foliage subsurface scattering, and distance-based LOD culling for ground flora.
 */
export function IslandForest({ reducedEffects = false }: IslandForestProps) {
  const buckets = useMemo(() => getIslandForestBuckets(), []);

  const clutterMaxDist = reducedEffects ? 85 : 145;
  const bushMaxDist = reducedEffects ? 120 : 195;

  return (
    <group name="island-forest">
      {/* Multi-species canopy trees (varied heights, natural grove clustering) */}
      <InstancedGLB
        url="/models/nature/CommonTree_1.glb"
        instances={buckets.commonTrees1}
        chunkSize={120}
        castShadow={!reducedEffects}
        receiveShadow
        stylizedNature
        windSway={{ amplitude: 0.028, speed: 1.15 }}
      />
      <InstancedGLB
        url="/models/nature/CommonTree_2.glb"
        instances={buckets.commonTrees2}
        chunkSize={120}
        castShadow={!reducedEffects}
        receiveShadow
        stylizedNature
        windSway={{ amplitude: 0.03, speed: 1.1 }}
      />
      <InstancedGLB
        url="/models/nature/BirchTree_1.glb"
        instances={buckets.birchTrees}
        chunkSize={120}
        castShadow={!reducedEffects}
        receiveShadow
        stylizedNature
        windSway={{ amplitude: 0.036, speed: 1.3 }}
      />
      <InstancedGLB
        url="/models/nature/PineTree_1.glb"
        instances={buckets.pineTrees}
        chunkSize={120}
        castShadow={!reducedEffects}
        receiveShadow
        stylizedNature
        windSway={{ amplitude: 0.022, speed: 1.0 }}
      />
      <InstancedGLB
        url="/models/nature/Willow_1.glb"
        instances={buckets.willowTrees}
        chunkSize={120}
        castShadow={!reducedEffects}
        receiveShadow
        stylizedNature
        windSway={{ amplitude: 0.042, speed: 1.25 }}
      />

      {/* Mid-story bushes & berry shrubs */}
      <InstancedGLB
        url="/models/nature/Bush_1.glb"
        instances={buckets.bushes}
        chunkSize={95}
        maxDistance={bushMaxDist}
        castShadow={false}
        receiveShadow
        stylizedNature
        windSway={{ amplitude: 0.052, speed: 1.45 }}
      />
      <InstancedGLB
        url="/models/nature/BushBerries_1.glb"
        instances={buckets.berryBushes}
        chunkSize={95}
        maxDistance={bushMaxDist}
        castShadow={false}
        receiveShadow
        stylizedNature
        windSway={{ amplitude: 0.052, speed: 1.45 }}
      />

      {/* Forest-floor ferns, flowers & wind-swept grass clumps (distance-culled LOD) */}
      <InstancedGLB
        url="/models/nature/Plant_1.glb"
        instances={buckets.ferns}
        chunkSize={80}
        maxDistance={clutterMaxDist}
        castShadow={false}
        receiveShadow
        stylizedNature
        windSway={{ amplitude: 0.085, speed: 1.85 }}
      />
      <InstancedGLB
        url="/models/nature/Flowers.glb"
        instances={buckets.flowers}
        chunkSize={80}
        maxDistance={clutterMaxDist}
        castShadow={false}
        receiveShadow={false}
        stylizedNature
        windSway={{ amplitude: 0.11, speed: 2.05 }}
      />
      <InstancedGLB
        url="/models/nature/Grass.glb"
        instances={buckets.grass}
        chunkSize={75}
        maxDistance={clutterMaxDist}
        castShadow={false}
        receiveShadow={false}
        stylizedNature
        windSway={{ amplitude: 0.15, speed: 2.25 }}
      />

      {/* Mossy fallen logs, ancient tree stumps & moss-covered boulders */}
      <InstancedGLB
        url="/models/nature/WoodLog_Moss.glb"
        instances={buckets.fallenLogs}
        chunkSize={110}
        maxDistance={bushMaxDist}
        castShadow={false}
        receiveShadow
        stylizedNature
      />
      <InstancedGLB
        url="/models/nature/TreeStump_Moss.glb"
        instances={buckets.mossyStumps}
        chunkSize={110}
        maxDistance={bushMaxDist}
        castShadow={false}
        receiveShadow
        stylizedNature
      />
      <InstancedGLB
        url="/models/nature/Rock_Moss_1.glb"
        instances={buckets.mossRocks1}
        chunkSize={115}
        castShadow={!reducedEffects}
        receiveShadow
        stylizedNature
      />
      <InstancedGLB
        url="/models/nature/Rock_Moss_3.glb"
        instances={buckets.mossRocks3}
        chunkSize={115}
        castShadow={!reducedEffects}
        receiveShadow
        stylizedNature
      />
    </group>
  );
}

FOREST_MODEL_URLS.forEach((url) => useGLTF.preload(url));

