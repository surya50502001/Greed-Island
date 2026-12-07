import React, { useState, useSyncExternalStore } from 'react';
import { getHeroById } from '../../core/cyborgRoster';
import { GearItem, GearSlot, getGearBySlot } from '../../state/gearCatalog';
import { sharedArmory } from '../../state/SharedArmoryStore';
import { HeroSwitcher } from './HeroSwitcher';

interface ArmoryPanelProps {
  onClose: () => void;
}

const SLOTS: Array<{ id: GearSlot; label: string }> = [
  { id: 'weapon', label: 'WEAPONS' },
  { id: 'thruster', label: 'THRUSTERS' },
  { id: 'gadget', label: 'GADGETS' },
  { id: 'armor', label: 'ARMOR' },
];

function formatStatBadges(item: GearItem): string[] {
  if (item.slot === 'weapon') {
    const badges = [
      `DMG ${item.damage}${item.pellets > 1 ? `x${item.pellets}` : ''}`,
      `RATE ${item.fireRate}/S`,
      `VEL ${item.projSpeed}`,
    ];
    if (item.pierce) badges.push('PIERCE');
    return badges;
  }
  if (item.slot === 'thruster') {
    return [
      `ACCEL +${item.boostAccel}`,
      `TOP +${item.boostBonus}`,
      `REGEN ${item.regenPerSec}/S`,
    ];
  }
  if (item.slot === 'gadget') {
    return [`CD ${item.cooldown}S`];
  }
  const badges = [`SHIELD ${item.maxShield}`];
  if (item.damageReduction > 0) badges.push(`DR ${Math.round(item.damageReduction * 100)}%`);
  if (item.dodgeCdMul < 1) badges.push(`DODGE -${Math.round((1 - item.dodgeCdMul) * 100)}% CD`);
  return badges;
}

export const ArmoryPanel: React.FC<ArmoryPanelProps> = ({ onClose }) => {
  const armory = useSyncExternalStore(sharedArmory.subscribe, sharedArmory.getState);
  const [activeSlot, setActiveSlot] = useState<GearSlot>('weapon');

  const items = getGearBySlot(activeSlot);
  const activeHero = getHeroById(armory.activeHeroId);

  return (
    <div className="runner-modal-backdrop runner-ui-interactive">
      <div className="runner-panel runner-armory-modal">
        <div className="runner-modal-header">
          <div>
            <div className="runner-modal-title">SHARED ARMORY</div>
            <div className="runner-modal-subtitle">
              GEAR WORKS ON EVERY HERO — ACTIVE PILOT: {activeHero.callsign} ({activeHero.name})
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="runner-credit-val runner-mono">{armory.credits} CR</div>
            <button type="button" className="runner-btn" onClick={onClose}>
              CLOSE [ESC]
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div className="runner-tabs-row">
            {SLOTS.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`runner-tab-btn${activeSlot === s.id ? ' active' : ''}`}
                onClick={() => setActiveSlot(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <HeroSwitcher
            activeHeroId={armory.activeHeroId}
            onSelectHero={(id) => sharedArmory.selectHero(id)}
          />
        </div>

        <div className="runner-items-list">
          {items.map((item) => {
            const owned = armory.owned.includes(item.id);
            const equipped = armory.loadout[item.slot] === item.id;
            const canAfford = armory.credits >= item.price;
            const stats = formatStatBadges(item);

            return (
              <div
                key={item.id}
                className={`runner-item-card${equipped ? ' equipped' : ''}`}
              >
                <div>
                  <div className="runner-item-top">
                    <span className="runner-item-name">{item.name}</span>
                    <span className="runner-mono" style={{ color: owned ? '#9be22d' : '#ffc93a', fontWeight: 700 }}>
                      {owned ? 'OWNED' : `${item.price} CR`}
                    </span>
                  </div>
                  <p className="runner-item-desc">{item.summary}</p>
                </div>

                <div className="runner-stat-pills">
                  {stats.map((badge) => (
                    <span key={badge} className="runner-stat-pill runner-mono">
                      {badge}
                    </span>
                  ))}
                </div>

                <div className="runner-item-footer">
                  <span className="runner-label">SHARED SLOT: {item.slot}</span>
                  {equipped ? (
                    <button type="button" className="runner-btn runner-btn-primary" disabled>
                      EQUIPPED
                    </button>
                  ) : owned ? (
                    <button
                      type="button"
                      className="runner-btn runner-btn-primary"
                      onClick={() => sharedArmory.equip(item.id)}
                    >
                      EQUIP
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="runner-btn runner-btn-accent"
                      disabled={!canAfford}
                      onClick={() => {
                        const res = sharedArmory.purchase(item.id);
                        if (res.ok) sharedArmory.equip(item.id);
                      }}
                    >
                      {canAfford ? `BUY ${item.price} CR` : 'NEED CREDITS'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

