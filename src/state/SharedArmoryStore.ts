import { CYBORG_HEROES } from '../core/cyborgRoster';
import {
  DEFAULT_LOADOUT_IDS,
  GEAR_CATALOG,
  GearSlot,
  ResolvedLoadout,
  getGearById,
  resolveLoadoutFromIds,
} from './gearCatalog';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface ArmoryStateSnapshot {
  readonly credits: number;
  readonly owned: readonly string[];
  readonly loadout: Readonly<Record<GearSlot, string>>;
  readonly activeHeroId: string;
  readonly version: number;
}

export type PurchaseResult =
  | { ok: true }
  | { ok: false; reason: 'owned' | 'funds' | 'unknown' };

const STORAGE_KEY = 'overclock-run.armory.v1';
const INITIAL_CREDITS = 400;

function getDefaultOwned(): string[] {
  return GEAR_CATALOG.filter((item) => item.price === 0).map((item) => item.id);
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return null;
}

function isValidHeroId(id: unknown): id is string {
  return typeof id === 'string' && CYBORG_HEROES.some((h) => h.id === id);
}

/**
 * Central inventory & loadout store shared across every cyborg hero.
 * Purchased gear is owned account-wide; switching heroes preserves the equipped loadout.
 */
export class SharedArmoryStore {
  private readonly storage: StorageLike | null;
  private state: ArmoryStateSnapshot;
  private readonly listeners = new Set<() => void>();

  constructor(storage: StorageLike | null = getDefaultStorage()) {
    this.storage = storage;
    this.state = this.loadInitialState();
  }

  private createDefaultState(version = 1): ArmoryStateSnapshot {
    return {
      credits: INITIAL_CREDITS,
      owned: getDefaultOwned(),
      loadout: { ...DEFAULT_LOADOUT_IDS },
      activeHeroId: 'rivet',
      version,
    };
  }

  private loadInitialState(): ArmoryStateSnapshot {
    if (!this.storage) return this.createDefaultState();
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return this.createDefaultState();
      const parsed = JSON.parse(raw) as Partial<ArmoryStateSnapshot>;
      const defaults = getDefaultOwned();
      const ownedSet = new Set<string>(defaults);
      if (Array.isArray(parsed.owned)) {
        for (const id of parsed.owned) {
          if (typeof id === 'string' && getGearById(id)) {
            ownedSet.add(id);
          }
        }
      }
      const loadout: Record<GearSlot, string> = { ...DEFAULT_LOADOUT_IDS };
      if (parsed.loadout && typeof parsed.loadout === 'object') {
        const slots: GearSlot[] = ['weapon', 'thruster', 'gadget', 'armor'];
        for (const slot of slots) {
          const candidate = parsed.loadout[slot];
          if (typeof candidate === 'string' && ownedSet.has(candidate)) {
            const item = getGearById(candidate);
            if (item && item.slot === slot) {
              loadout[slot] = candidate;
            }
          }
        }
      }
      const credits =
        typeof parsed.credits === 'number' && Number.isFinite(parsed.credits) && parsed.credits >= 0
          ? Math.floor(parsed.credits)
          : INITIAL_CREDITS;
      const activeHeroId = isValidHeroId(parsed.activeHeroId) ? parsed.activeHeroId : 'rivet';
      return {
        credits,
        owned: Array.from(ownedSet),
        loadout,
        activeHeroId,
        version: 1,
      };
    } catch {
      return this.createDefaultState();
    }
  }

  private persistAndNotify(): void {
    if (this.storage) {
      try {
        this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      } catch {
        // Ignore quota / security errors
      }
    }
    this.listeners.forEach((fn) => fn());
  }

  getState = (): ArmoryStateSnapshot => {
    return this.state;
  };

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  isOwned(itemId: string): boolean {
    return this.state.owned.includes(itemId);
  }

  purchase(itemId: string): PurchaseResult {
    const item = getGearById(itemId);
    if (!item) return { ok: false, reason: 'unknown' };
    if (this.state.owned.includes(itemId)) return { ok: false, reason: 'owned' };
    if (this.state.credits < item.price) return { ok: false, reason: 'funds' };

    this.state = {
      ...this.state,
      credits: this.state.credits - item.price,
      owned: [...this.state.owned, itemId],
      version: this.state.version + 1,
    };
    this.persistAndNotify();
    return { ok: true };
  }

  equip(itemId: string): boolean {
    const item = getGearById(itemId);
    if (!item) return false;
    if (!this.state.owned.includes(itemId)) return false;
    if (this.state.loadout[item.slot] === itemId) return true;

    this.state = {
      ...this.state,
      loadout: {
        ...this.state.loadout,
        [item.slot]: itemId,
      },
      version: this.state.version + 1,
    };
    this.persistAndNotify();
    return true;
  }

  selectHero(heroId: string): boolean {
    if (!isValidHeroId(heroId)) return false;
    if (this.state.activeHeroId === heroId) return true;
    // Shared inventory invariant: owned & loadout stay identical across hero swaps
    this.state = {
      ...this.state,
      activeHeroId: heroId,
      version: this.state.version + 1,
    };
    this.persistAndNotify();
    return true;
  }

  addCredits(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const delta = Math.floor(amount);
    if (delta <= 0) return;
    this.state = {
      ...this.state,
      credits: this.state.credits + delta,
      version: this.state.version + 1,
    };
    this.persistAndNotify();
  }

  resolveLoadout(): ResolvedLoadout {
    return resolveLoadoutFromIds(this.state.loadout);
  }

  reset(): void {
    this.state = this.createDefaultState(this.state.version + 1);
    this.persistAndNotify();
  }
}

export const sharedArmory = new SharedArmoryStore();

