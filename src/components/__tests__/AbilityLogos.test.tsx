import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { HEROIC_TRUMP_CARDS, MASTER_CARD_CATALOG } from '../../core/cards';
import { CARD_DEFINITIONS } from '../../domain/cards/types';
import {
  ABILITY_LOGO_REGISTRY,
  AbilityLogo,
  hasAbilityLogo,
} from '../AbilityLogos';
import { ArcaneCardView } from '../ArcaneCardView';

describe('AbilityLogos registry coverage', () => {
  const allCatalogIds = [
    ...MASTER_CARD_CATALOG.map((c) => c.id),
    ...HEROIC_TRUMP_CARDS.map((c) => c.id),
    ...CARD_DEFINITIONS.map((c) => c.id),
  ];
  const uniqueCatalogIds = Array.from(new Set(allCatalogIds));

  it('provides a dedicated, non-fallback logo for every card in MASTER_CARD_CATALOG, HEROIC_TRUMP_CARDS, and CARD_DEFINITIONS', () => {
    const missing = uniqueCatalogIds.filter((id) => !hasAbilityLogo(id));
    expect(missing).toEqual([]);

    for (const id of uniqueCatalogIds) {
      expect(ABILITY_LOGO_REGISTRY[id]).toBeDefined();
      const svg = renderToStaticMarkup(<AbilityLogo cardId={id} size={40} />);
      expect(svg).toContain(`data-ability-logo="${id}"`);
      expect(svg).toContain('data-fallback="false"');
    }
  });

  it('gives every card distinct vector SVG geometry (no shared generic icon)', () => {
    const geometryToIds = new Map<string, string[]>();

    for (const id of uniqueCatalogIds) {
      const inner = renderToStaticMarkup(
        <svg>{ABILITY_LOGO_REGISTRY[id].renderGeometry()}</svg>
      );
      const list = geometryToIds.get(inner) ?? [];
      list.push(id);
      geometryToIds.set(inner, list);
    }

    const duplicates = Array.from(geometryToIds.values()).filter((ids) => ids.length > 1);
    expect(duplicates).toEqual([]);
  });

  it('renders ArcaneCardView in exact order: logo -> name -> rarity -> level/ownership', () => {
    const ownedHtml = renderToStaticMarkup(
      <ArcaneCardView
        cardId="i_am_atomic"
        name="I Am Atomic"
        category="Vanguard"
        rarity="Mythic"
        level={3}
        owned
        equippedSlot={0}
        isSelected
        isActive
      />
    );

    const logoIdx = ownedHtml.indexOf('data-ability-logo="i_am_atomic"');
    const nameIdx = ownedHtml.indexOf('I Am Atomic');
    const rarityIdx = ownedHtml.indexOf('Mythic');
    const statusIdx = ownedHtml.indexOf('Lv.3');

    expect(logoIdx).toBeGreaterThan(-1);
    expect(nameIdx).toBeGreaterThan(logoIdx);
    expect(rarityIdx).toBeGreaterThan(nameIdx);
    expect(statusIdx).toBeGreaterThan(rarityIdx);
    expect(ownedHtml).toContain('data-card-state="selected owned equipped active"');

    const lockedCooldownHtml = renderToStaticMarkup(
      <ArcaneCardView
        cardId="gale_flight"
        name="Gale Flight"
        category="Strider"
        rarity="Rare"
        owned={false}
        cooldownSeconds={9}
      />
    );
    expect(lockedCooldownHtml).toContain('Locked');
    expect(lockedCooldownHtml).toContain('9s');
    expect(lockedCooldownHtml).toContain('data-card-state="locked cooldown"');
  });
});

