import React from 'react';
import { CYBORG_HEROES } from '../../core/cyborgRoster';

interface HeroSwitcherProps {
  activeHeroId: string;
  onSelectHero: (heroId: string) => void;
}

export const HeroSwitcher: React.FC<HeroSwitcherProps> = ({
  activeHeroId,
  onSelectHero,
}) => {
  return (
    <div className="runner-hero-strip runner-ui-interactive" aria-label="Cyborg Hero Switcher">
      {CYBORG_HEROES.map((hero, idx) => {
        const active = hero.id === activeHeroId;
        return (
          <button
            key={hero.id}
            type="button"
            className={`runner-hero-tile${active ? ' active' : ''}`}
            onClick={() => onSelectHero(hero.id)}
            title={`${hero.name} — ${hero.passive}`}
          >
            <div className="runner-swatch">
              <div
                className="runner-swatch-half"
                style={{ backgroundColor: hero.palette.armor }}
              />
              <div
                className="runner-swatch-half"
                style={{ backgroundColor: hero.palette.suit }}
              />
            </div>
            <div className="runner-hero-meta">
              <span className="runner-hero-key runner-mono">[{idx + 1}]</span>
              <span className="runner-hero-callsign">{hero.callsign}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
};

