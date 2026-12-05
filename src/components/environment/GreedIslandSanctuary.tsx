import { Suspense } from 'react';
import { IslandForest } from './IslandForest';
import { AncientTempleRuins } from './AncientTempleRuins';
import { WaterfallAndRiver } from './WaterfallAndRiver';
import { IslandAtmosphereFX } from './IslandAtmosphereFX';

interface GreedIslandSanctuaryProps {
  reducedEffects?: boolean;
}

/**
 * GreedIslandSanctuary.tsx
 *
 * Milestone 1 Environment Orchestrator:
 * Composes the dense multi-species fantasy forest, Ancient Overgrown Temple Ruins,
 * Spiritheart Sanctum Spire Landmark, Emerald Cascade Waterfall & Plunge Pool,
 * and volumetric sunlight / spirit-mote atmosphere into one clean reusable module.
 */
export function GreedIslandSanctuary({
  reducedEffects = false,
}: GreedIslandSanctuaryProps) {
  return (
    <group name="greed-island-sanctuary">
      <Suspense fallback={null}>
        <IslandForest reducedEffects={reducedEffects} />
      </Suspense>
      <Suspense fallback={null}>
        <AncientTempleRuins reducedEffects={reducedEffects} />
      </Suspense>
      <WaterfallAndRiver reducedEffects={reducedEffects} />
      <IslandAtmosphereFX reducedEffects={reducedEffects} />
    </group>
  );
}

