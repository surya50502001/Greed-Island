export type PropKind = 'tree' | 'stone';

export type TreeVariant = 'oak' | 'ancient_elder' | 'alpine_pine' | 'colossal_redwood';
export type StoneVariant = 'mossy_boulder' | 'angular_crag' | 'flat_slab' | 'colossal_monolith';
export type PropVariant = TreeVariant | StoneVariant;

export const TREE_NEAR_CELL_SIZE = 14;
export const STONE_NEAR_CELL_SIZE = 18;

export interface DestructiblePropRecord {
  id: string;
  kind: PropKind;
  variant: PropVariant;
  maxHp: number;
  hp: number;
  damageRatio: number;
  destroyed: boolean;
  wobble: number;
  wobblePhase: number;
  fallProgress: number; // 0 = standing, 0..1 = toppling after HP reaches 0
  hitDirX: number;
  hitDirZ: number;
  x: number;
  y: number;
  z: number;
  scale: number;
}

export interface PropHitBurstEvent {
  kind: PropKind;
  variant: PropVariant;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  scale: number;
  destroyed: boolean;
  heavy: boolean;
}

const propStates = new Map<string, DestructiblePropRecord>();
const activeAnimations = new Set<string>();
const pendingHitBursts: PropHitBurstEvent[] = [];

let propDamageRevision = 0;

export function getPropDamageRevision(): number {
  return propDamageRevision;
}

export function makeTreePropId(cx: number, cz: number, seedSalt = 1): string {
  return `T:${cx}:${cz}:${seedSalt}`;
}

export function makeStonePropId(cx: number, cz: number, seedSalt = 7): string {
  return `S:${cx}:${cz}:${seedSalt}`;
}

export function computeTreeMaxHp(variant: TreeVariant, scale: number): number {
  const variantMult =
    variant === 'colossal_redwood'
      ? 1.45
      : variant === 'ancient_elder'
      ? 1.3
      : variant === 'alpine_pine'
      ? 0.95
      : 1.05;
  return Math.max(45, Math.round(92 * Math.pow(Math.max(0.45, scale), 1.32) * variantMult));
}

export function computeStoneMaxHp(variant: StoneVariant, scale: number): number {
  const variantMult =
    variant === 'colossal_monolith'
      ? 1.55
      : variant === 'angular_crag'
      ? 1.25
      : variant === 'flat_slab'
      ? 1.1
      : 1.0;
  return Math.max(70, Math.round(145 * Math.pow(Math.max(0.5, scale), 1.34) * variantMult));
}

export function getTreeVariantDimensions(variant: TreeVariant): {
  baseColliderRadius: number;
  baseHeight: number;
  isPineLike: boolean;
} {
  switch (variant) {
    case 'ancient_elder':
      return { baseColliderRadius: 0.72, baseHeight: 11.2, isPineLike: false };
    case 'alpine_pine':
      return { baseColliderRadius: 0.42, baseHeight: 11.8, isPineLike: true };
    case 'colossal_redwood':
      return { baseColliderRadius: 0.86, baseHeight: 13.5, isPineLike: true };
    case 'oak':
    default:
      return { baseColliderRadius: 0.48, baseHeight: 9.0, isPineLike: false };
  }
}

export function getStoneVariantDimensions(variant: StoneVariant): {
  baseColliderRadius: number;
  baseHeight: number;
} {
  switch (variant) {
    case 'colossal_monolith':
      return { baseColliderRadius: 1.85, baseHeight: 4.6 };
    case 'angular_crag':
      return { baseColliderRadius: 1.42, baseHeight: 2.9 };
    case 'flat_slab':
      return { baseColliderRadius: 1.72, baseHeight: 1.15 };
    case 'mossy_boulder':
    default:
      return { baseColliderRadius: 1.34, baseHeight: 2.05 };
  }
}

export function getPropState(id: string): DestructiblePropRecord | undefined {
  return propStates.get(id);
}

export function isPropDestroyed(id: string): boolean {
  const st = propStates.get(id);
  return st ? st.destroyed : false;
}

/**
 * Applies silent physical damage to a specific tree or stone without displaying any UI/HP bar.
 * Returns whether damage applied and whether the prop broke apart on this strike.
 */
export function applyDamageToWorldProp(params: {
  id: string;
  kind: PropKind;
  variant: PropVariant;
  x: number;
  y: number;
  z: number;
  scale: number;
  damage: number;
  impactDirX?: number;
  impactDirZ?: number;
  hitPointY?: number;
  heavy?: boolean;
}): { damaged: boolean; destroyedNow: boolean } {
  const dmg = Math.max(0, params.damage);
  if (dmg <= 0) return { damaged: false, destroyedNow: false };

  let rec = propStates.get(params.id);
  if (rec?.destroyed) {
    return { damaged: false, destroyedNow: false };
  }

  const maxHp =
    params.kind === 'tree'
      ? computeTreeMaxHp(params.variant as TreeVariant, params.scale)
      : computeStoneMaxHp(params.variant as StoneVariant, params.scale);

  let dx = params.impactDirX ?? 0;
  let dz = params.impactDirZ ?? 1;
  const dLen = Math.hypot(dx, dz);
  if (dLen > 1e-4) {
    dx /= dLen;
    dz /= dLen;
  } else {
    dx = 0;
    dz = 1;
  }

  if (!rec) {
    rec = {
      id: params.id,
      kind: params.kind,
      variant: params.variant,
      maxHp,
      hp: maxHp,
      damageRatio: 0,
      destroyed: false,
      wobble: 0,
      wobblePhase: 0,
      fallProgress: 0,
      hitDirX: dx,
      hitDirZ: dz,
      x: params.x,
      y: params.y,
      z: params.z,
      scale: params.scale,
    };
    propStates.set(params.id, rec);
  }

  rec.hp = Math.max(0, rec.hp - dmg);
  rec.damageRatio = Math.min(1, 1 - rec.hp / rec.maxHp);
  rec.hitDirX = dx;
  rec.hitDirZ = dz;
  rec.wobble = Math.min(1, rec.wobble + Math.min(0.85, 0.35 + (dmg / rec.maxHp) * 1.4));
  rec.wobblePhase = 0;

  const destroyedNow = rec.hp <= 0;
  if (destroyedNow) {
    rec.destroyed = true;
    rec.fallProgress = params.kind === 'tree' ? 0.02 : 1.0;
  }

  activeAnimations.add(rec.id);
  propDamageRevision++;

  if (pendingHitBursts.length < 96) {
    pendingHitBursts.push({
      kind: params.kind,
      variant: params.variant,
      x: params.x,
      y: params.hitPointY ?? params.y + Math.min(2.2, params.scale * 0.8),
      z: params.z,
      dirX: dx,
      dirZ: dz,
      scale: params.scale,
      destroyed: destroyedNow,
      heavy: Boolean(params.heavy) || destroyedNow || dmg >= rec.maxHp * 0.35,
    });
  }

  return { damaged: true, destroyedNow };
}

/**
 * Advances impact wobble decay and falling-tree collapse animations.
 * Call once per frame before streaming matrix updates.
 */
export function tickDestructibleProps(dt: number): void {
  if (activeAnimations.size === 0 || dt <= 0) return;

  let anyDirty = false;
  for (const id of activeAnimations) {
    const rec = propStates.get(id);
    if (!rec) {
      activeAnimations.delete(id);
      continue;
    }

    let stillAnimating = false;

    if (rec.wobble > 0.002) {
      rec.wobble = Math.max(0, rec.wobble - dt * 2.45);
      rec.wobblePhase += dt * 26.0;
      anyDirty = true;
      stillAnimating = true;
    } else {
      rec.wobble = 0;
    }

    if (rec.destroyed && rec.kind === 'tree' && rec.fallProgress < 1.0) {
      rec.fallProgress = Math.min(1.0, rec.fallProgress + dt * 1.75);
      anyDirty = true;
      stillAnimating = stillAnimating || rec.fallProgress < 1.0;
    }

    if (!stillAnimating) {
      activeAnimations.delete(id);
    }
  }

  if (anyDirty) {
    propDamageRevision++;
  }
}

export function drainPropHitBursts(out: PropHitBurstEvent[]): number {
  out.length = 0;
  if (pendingHitBursts.length === 0) return 0;
  for (let i = 0; i < pendingHitBursts.length; i++) {
    out.push(pendingHitBursts[i]);
  }
  pendingHitBursts.length = 0;
  return out.length;
}

export function resetDestructibleProps(): void {
  propStates.clear();
  activeAnimations.clear();
  pendingHitBursts.length = 0;
  propDamageRevision++;
}
