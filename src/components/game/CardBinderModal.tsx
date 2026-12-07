import { useEffect, useState } from 'react';
import {
  CARD_FUSION_RECIPES,
  GREED_CARDS_CATALOG,
  GREED_CARD_MAP,
  GreedCardId,
  RANK_COLORS,
} from '../../game/cardsCatalog';
import { DerivedHunterStats, GreedIslandSaveState } from '../../game/gameStore';

interface CardBinderModalProps {
  isOpen: boolean;
  initialTab?: 'binder' | 'fusion';
  save: GreedIslandSaveState;
  stats: DerivedHunterStats;
  onEquipCard: (cardId: GreedCardId, slotIdx: 0 | 1 | 2 | 3) => void;
  onFuseCards: (recipeId: string) => { success: boolean; message: string };
  onClose: () => void;
}

export function CardBinderModal({
  isOpen,
  initialTab = 'binder',
  save,
  stats,
  onEquipCard,
  onFuseCards,
  onClose,
}: CardBinderModalProps) {
  const [tab, setTab] = useState<'binder' | 'fusion'>(initialTab);
  const [selectedSlot, setSelectedSlot] = useState<0 | 1 | 2 | 3>(0);
  const [fusionMsg, setFusionMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(4, 8, 16, 0.82)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 50,
        fontFamily: "'Inter', system-ui, sans-serif",
        color: '#f8fafc',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(940px, 94vw)',
          maxHeight: '88vh',
          background: 'linear-gradient(160deg, #0f172a, #090e1a)',
          border: '1px solid rgba(251, 191, 36, 0.38)',
          borderRadius: 18,
          padding: 22,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          boxShadow: '0 24px 64px rgba(0,0,0,0.7)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#fbbf24', letterSpacing: 1.5 }}>
              GREED ISLAND · RESTRICTED SLOT BINDER
            </div>
            <div style={{ fontSize: 22, fontWeight: 900 }}>
              📖 Collected {stats.discoveredCount} / {stats.totalCards} Cards
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => setTab('binder')}
              style={tabBtnStyle(tab === 'binder')}
            >
              20-Card Binder
            </button>
            <button
              onClick={() => setTab('fusion')}
              style={tabBtnStyle(tab === 'fusion')}
            >
              🔥 Card Fusion & Stats
            </button>
            <button
              onClick={onClose}
              style={{
                background: 'rgba(148,163,184,0.16)',
                border: '1px solid rgba(148,163,184,0.3)',
                color: '#e2e8f0',
                borderRadius: 10,
                padding: '7px 14px',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              ✕ [Esc]
            </button>
          </div>
        </div>

        {/* Active 4-Slot Combat Deck Selector Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 14px',
            background: 'rgba(30, 41, 59, 0.55)',
            borderRadius: 12,
            border: '1px solid rgba(148, 163, 184, 0.2)',
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 800, color: '#94a3b8', marginRight: 6 }}>
            ACTIVE DECK (Click a slot, then click an Active Card below):
          </span>
          {([0, 1, 2, 3] as const).map((idx) => {
            const cid = save.activeDeck[idx];
            const def = cid ? GREED_CARD_MAP.get(cid) : null;
            const isSel = selectedSlot === idx;
            return (
              <button
                key={idx}
                onClick={() => setSelectedSlot(idx)}
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: isSel ? 'rgba(56, 189, 248, 0.22)' : 'rgba(15, 23, 42, 0.85)',
                  border: isSel
                    ? '2px solid #38bdf8'
                    : `1px solid ${def ? def.accentColor : 'rgba(148,163,184,0.25)'}`,
                  color: '#f8fafc',
                  fontWeight: 800,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                [{idx + 1}] {def ? `${def.icon} ${def.name}` : 'Empty Slot'}
              </button>
            );
          })}
        </div>

        {/* Content Body */}
        <div style={{ overflowY: 'auto', flex: 1, paddingRight: 4 }}>
          {tab === 'binder' ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                gap: 10,
              }}
            >
              {GREED_CARDS_CATALOG.map((card) => {
                const owned = save.binder[card.id];
                const equippedIdx = save.activeDeck.indexOf(card.id);
                const rankColor = RANK_COLORS[card.rank];

                return (
                  <div
                    key={card.id}
                    onClick={() => {
                      if (owned && card.equipable) {
                        onEquipCard(card.id, selectedSlot);
                      }
                    }}
                    style={{
                      background: owned
                        ? 'linear-gradient(150deg, rgba(30,41,59,0.9), rgba(15,23,42,0.95))'
                        : 'rgba(15, 23, 42, 0.45)',
                      border: owned
                        ? `1.5px solid ${rankColor}`
                        : '1px dashed rgba(148, 163, 184, 0.28)',
                      borderRadius: 12,
                      padding: 12,
                      cursor: owned && card.equipable ? 'pointer' : 'default',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                      opacity: owned ? 1 : 0.72,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 10.5,
                        fontWeight: 900,
                        color: owned ? rankColor : '#64748b',
                      }}
                    >
                      <span>#{String(card.slotNumber).padStart(3, '0')} · {card.rank}-RANK</span>
                      <span>
                        {owned
                          ? `Lv.${owned.level}${equippedIdx >= 0 ? ` · SLOT ${equippedIdx + 1}` : ''}`
                          : 'LOCKED'}
                      </span>
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 900 }}>
                      {owned ? `${card.icon} ${card.name}` : '❓ Undiscovered Card'}
                    </div>
                    <div style={{ fontSize: 11.5, color: '#cbd5e1', lineHeight: 1.35 }}>
                      {owned ? card.shortEffect : `Clue: ${card.whereToFind}`}
                    </div>
                    {owned && card.synergyHint && (
                      <div style={{ fontSize: 10.5, color: '#fde047', fontWeight: 700 }}>
                        ✦ {card.synergyHint}
                      </div>
                    )}
                    {owned && card.equipable && (
                      <div style={{ fontSize: 10.5, color: '#38bdf8', fontWeight: 800, marginTop: 'auto' }}>
                        Cost: {card.nenCost} Nen · Click to Equip → Slot [{selectedSlot + 1}]
                      </div>
                    )}
                    {owned && !card.equipable && (
                      <div style={{ fontSize: 10.5, color: '#34d399', fontWeight: 800, marginTop: 'auto' }}>
                        ✓ Passive Binder Bonus Active
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              {/* Left: Card Fusion Recipes */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 14, fontWeight: 900, color: '#fbbf24' }}>
                  🔥 Campfire Card Fusion
                </div>
                {fusionMsg && (
                  <div
                    style={{
                      padding: '8px 12px',
                      borderRadius: 10,
                      background: 'rgba(16, 185, 129, 0.2)',
                      border: '1px solid #34d399',
                      fontSize: 12,
                      fontWeight: 700,
                      color: '#a7f3d0',
                    }}
                  >
                    {fusionMsg}
                  </div>
                )}
                {CARD_FUSION_RECIPES.map((rec) => {
                  const a = GREED_CARD_MAP.get(rec.inputA)!;
                  const b = GREED_CARD_MAP.get(rec.inputB)!;
                  const r = GREED_CARD_MAP.get(rec.result)!;
                  const canFuse = Boolean(save.binder[rec.inputA] && save.binder[rec.inputB]);
                  return (
                    <div
                      key={rec.id}
                      style={{
                        background: 'rgba(30,41,59,0.75)',
                        border: `1px solid ${canFuse ? RANK_COLORS[r.rank] : 'rgba(148,163,184,0.25)'}`,
                        borderRadius: 12,
                        padding: 12,
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 900 }}>
                        {a.icon} {a.name} + {b.icon} {b.name} → {r.icon} {r.name} ({r.rank})
                      </div>
                      <div style={{ fontSize: 11.5, color: '#cbd5e1', margin: '4px 0 8px' }}>
                        {rec.description}
                      </div>
                      <button
                        disabled={!canFuse}
                        onClick={() => {
                          const res = onFuseCards(rec.id);
                          setFusionMsg(res.message);
                        }}
                        style={{
                          background: canFuse
                            ? 'linear-gradient(135deg, #f59e0b, #ef4444)'
                            : 'rgba(71, 85, 105, 0.5)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 8,
                          padding: '6px 14px',
                          fontWeight: 800,
                          fontSize: 12,
                          cursor: canFuse ? 'pointer' : 'not-allowed',
                        }}
                      >
                        {canFuse ? '✦ Fuse Card' : 'Discover Both Inputs First'}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Right: Cumulative Hunter Stats & Island Milestones */}
              <div
                style={{
                  background: 'rgba(30, 41, 59, 0.6)',
                  borderRadius: 12,
                  padding: 16,
                  border: '1px solid rgba(148,163,184,0.2)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 14, fontWeight: 900, color: '#5eead4' }}>
                  ✦ Hunter Mastery Stats (From Binder)
                </div>
                <StatRow label="Max HP" value={`${stats.maxHp}`} />
                <StatRow label="Attack Power" value={`${Math.round(stats.attackMult * 100)}%`} />
                <StatRow label="Nen Gain Rate" value={`${Math.round(stats.nenGainMult * 100)}%`} />
                <StatRow label="Crit Chance" value={`${Math.round(stats.critChance * 100)}%`} />
                <StatRow label="Stagger Break Power" value={`${Math.round(stats.staggerMult * 100)}%`} />
                <StatRow label="Move Speed" value={`${Math.round(stats.moveSpeedMult * 100)}%`} />
                <hr style={{ borderColor: 'rgba(148,163,184,0.2)', width: '100%' }} />
                <StatRow label="Spirit Wisps Rescued (Camp Buff)" value={`${stats.wispsRescued} / 5`} />
                <StatRow label="Unsealed Free Pocket Cards" value={`${save.unsealedPocketCards.length}`} />
                <StatRow label="Temple Braziers Awakened" value={`${save.litBraziers.filter(Boolean).length} / 3`} />
                <StatRow label="Perfect Parries" value={`${save.perfectParries}`} />
                <StatRow label="Perfect Dodges" value={`${save.perfectDodges}`} />
                <StatRow label="Spiritheart Boss Defeats" value={`${save.bossDefeatedCount}`} />
                <StatRow
                  label="Sky-Ring Glide Best"
                  value={
                    save.glideTrialBestSec !== null
                      ? `${save.glideTrialBestSec}s (${(save.trialMedals.glide ?? 'bronze').toUpperCase()})`
                      : 'Not Cleared'
                  }
                />
                <StatRow
                  label="Combat Wave Trial Best"
                  value={
                    save.combatTrialBestSec !== null
                      ? `${save.combatTrialBestSec}s (${(save.trialMedals.combat_wave ?? 'bronze').toUpperCase()})`
                      : 'Not Cleared'
                  }
                />
                <StatRow
                  label="No-Hit Guardian Duel Best"
                  value={
                    save.duelTrialBestSec !== null
                      ? `${save.duelTrialBestSec}s (${(save.trialMedals.no_hit_duel ?? 'bronze').toUpperCase()})`
                      : 'Not Cleared'
                  }
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function tabBtnStyle(active: boolean) {
  return {
    background: active ? 'rgba(251, 191, 36, 0.22)' : 'rgba(30, 41, 59, 0.7)',
    border: active ? '1.5px solid #fbbf24' : '1px solid rgba(148,163,184,0.28)',
    color: active ? '#fde68a' : '#cbd5e1',
    borderRadius: 10,
    padding: '7px 14px',
    fontWeight: 800,
    fontSize: 12,
    cursor: 'pointer',
  };
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
      <span style={{ color: '#94a3b8' }}>{label}</span>
      <span style={{ fontWeight: 800, color: '#f8fafc' }}>{value}</span>
    </div>
  );
}
