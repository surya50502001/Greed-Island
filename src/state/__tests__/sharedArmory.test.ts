import { describe, expect, it } from 'vitest';
import { SharedArmoryStore, StorageLike } from '../SharedArmoryStore';

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe('SharedArmoryStore', () => {
  it('purchases and equips gear shared across every cyborg hero without re-buying', () => {
    const storage = new MemoryStorage();
    const store = new SharedArmoryStore(storage);

    expect(store.getState().credits).toBe(400);
    expect(store.getState().activeHeroId).toBe('rivet');

    // Earn credits and buy scatter-breaker (450 CR)
    store.addCredits(200);
    expect(store.getState().credits).toBe(600);

    const buyRes = store.purchase('scatter-breaker');
    expect(buyRes.ok).toBe(true);
    expect(store.getState().credits).toBe(150);
    expect(store.isOwned('scatter-breaker')).toBe(true);

    expect(store.equip('scatter-breaker')).toBe(true);
    expect(store.getState().loadout.weapon).toBe('scatter-breaker');

    // Switch hero to Sable: loadout & ownership must remain shared
    expect(store.selectHero('sable')).toBe(true);
    expect(store.getState().activeHeroId).toBe('sable');
    expect(store.getState().loadout.weapon).toBe('scatter-breaker');
    expect(store.isOwned('scatter-breaker')).toBe(true);

    // Re-purchasing owned gear returns owned and does not deduct credits
    const dupRes = store.purchase('scatter-breaker');
    expect(dupRes).toEqual({ ok: false, reason: 'owned' });
    expect(store.getState().credits).toBe(150);

    // Insufficient funds check
    const failRes = store.purchase('rail-lance');
    expect(failRes).toEqual({ ok: false, reason: 'funds' });

    // Persistence round trip
    const reloaded = new SharedArmoryStore(storage);
    expect(reloaded.getState().activeHeroId).toBe('sable');
    expect(reloaded.getState().loadout.weapon).toBe('scatter-breaker');
    expect(reloaded.getState().credits).toBe(150);
    expect(reloaded.isOwned('scatter-breaker')).toBe(true);
  });
});

