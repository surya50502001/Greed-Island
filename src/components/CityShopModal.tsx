import React, { useState } from 'react';
import {
  CITY_SHOP_CATALOG,
  type PersistedPlayerState,
  type ShopItemDefinition,
} from '../core/playerPersistenceStore';

interface CityShopModalProps {
  isOpen: boolean;
  onClose: () => void;
  persistence: PersistedPlayerState;
  isInsideSafeDome: boolean;
  onBuyItem: (itemId: string) => { success: boolean; message: string };
  onEquipArmor: (armorId: string | null) => void;
  onMaterializeItem: (itemId: string) => { success: boolean; message: string };
}

export const CityShopModal: React.FC<CityShopModalProps> = ({
  isOpen,
  onClose,
  persistence,
  isInsideSafeDome,
  onBuyItem,
  onEquipArmor,
  onMaterializeItem,
}) => {
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);

  if (!isOpen) return null;

  const sealedEntries = Object.entries(persistence.sealedCards).filter(([, count]) => count > 0);

  const handleBuy = (item: ShopItemDefinition) => {
    const res = onBuyItem(item.id);
    setFeedback({ text: res.message, ok: res.success });
  };

  const handleMaterialize = (itemId: string) => {
    const res = onMaterializeItem(itemId);
    setFeedback({ text: res.message, ok: res.success });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md">
      <div className="relative w-full max-w-3xl overflow-hidden rounded-2xl border border-amber-400/40 bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-400/20 bg-slate-950/60 px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-widest text-amber-300">
                Antokiba Haven Quartermaster
              </span>
              {isInsideSafeDome && (
                <span className="rounded border border-cyan-400/40 bg-cyan-500/15 px-2 py-0.5 text-[11px] font-semibold text-cyan-200">
                  Anti-Magic Dome Active
                </span>
              )}
            </div>
            <h2 className="mt-1 text-xl font-bold tracking-wide text-white">
              Sanctuary Gear &amp; Potion Armory
            </h2>
          </div>

          <div className="flex items-center gap-4">
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-2 text-right">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-amber-300/80">
                Jenny Purse
              </div>
              <div className="text-lg font-extrabold text-amber-300">
                {persistence.jenny.toLocaleString()} J
              </div>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-sm font-semibold text-slate-300 transition hover:border-slate-500 hover:text-white"
            >
              [Esc] Close
            </button>
          </div>
        </div>

        {/* Rule Notice Banner */}
        <div className="border-b border-cyan-500/20 bg-cyan-950/35 px-6 py-2.5 text-xs text-cyan-100">
          Purchases are sealed in <span className="font-bold text-amber-300">Card Material</span>{' '}
          form inside Antokiba Haven. Walk out, fly out past the boundary, or cast{' '}
          <span className="font-bold text-sky-300">Accompany</span> outside the dome to materialize
          (<span className="font-bold text-emerald-300">Gain!</span>) your gear and potions.
        </div>

        {feedback && (
          <div
            className={`mx-6 mt-4 rounded-lg border px-4 py-2 text-sm font-medium ${
              feedback.ok
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                : 'border-rose-400/40 bg-rose-500/15 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Catalog Grid */}
        <div className="grid max-h-[60vh] grid-cols-1 gap-4 overflow-y-auto p-6 md:grid-cols-2">
          {CITY_SHOP_CATALOG.map((item) => {
            const ownedArmor = item.category === 'armor' && persistence.ownedArmors.includes(item.id);
            const equipped = item.category === 'armor' && persistence.equippedArmorId === item.id;
            const sealedCount = persistence.sealedCards[item.id] ?? 0;
            const potionCount = item.category === 'potion' ? persistence.potions[item.id] ?? 0 : 0;
            const canAfford = persistence.jenny >= item.priceJenny;

            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-slate-700/80 bg-slate-800/50 p-4 transition hover:border-amber-400/40"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                        {item.cardNumber} · {item.category}
                      </span>
                      <h3 className="text-base font-bold text-white">{item.name}</h3>
                    </div>
                    <span className="rounded-md bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-300">
                      {item.priceJenny} J
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">{item.description}</p>

                  <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                    {item.hpBonus ? (
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">
                        +{item.hpBonus} Max HP
                      </span>
                    ) : null}
                    {item.defenseBonus ? (
                      <span className="rounded bg-sky-500/15 px-2 py-0.5 font-semibold text-sky-300">
                        +{item.defenseBonus} DEF
                      </span>
                    ) : null}
                    {item.healAmount ? (
                      <span className="rounded bg-rose-500/15 px-2 py-0.5 font-semibold text-rose-300">
                        Restores +{item.healAmount} HP
                      </span>
                    ) : null}
                    {sealedCount > 0 && (
                      <span className="rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-200">
                        Sealed Card x{sealedCount}
                      </span>
                    )}
                    {potionCount > 0 && (
                      <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-200">
                        Ready x{potionCount}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  {ownedArmor ? (
                    <button
                      onClick={() => onEquipArmor(equipped ? null : item.id)}
                      className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${
                        equipped
                          ? 'border border-emerald-400/60 bg-emerald-500/25 text-emerald-200'
                          : 'bg-sky-600 text-white hover:bg-sky-500'
                      }`}
                    >
                      {equipped ? 'Equipped (Click to Unequip)' : 'Equip Armor'}
                    </button>
                  ) : (
                    <button
                      disabled={
                        !canAfford ||
                        (item.category === 'armor' && (ownedArmor || sealedCount > 0))
                      }
                      onClick={() => handleBuy(item)}
                      className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${
                        item.category === 'armor' && sealedCount > 0
                          ? 'cursor-not-allowed border border-amber-400/30 bg-amber-500/15 text-amber-200'
                          : canAfford
                            ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                            : 'cursor-not-allowed bg-slate-700 text-slate-400'
                      }`}
                    >
                      {item.category === 'armor' && sealedCount > 0
                        ? 'Sealed in Card Book'
                        : canAfford
                          ? 'Buy Card Material'
                          : 'Insufficient Jenny'}
                    </button>
                  )}

                  {sealedCount > 0 && (
                    <button
                      onClick={() => handleMaterialize(item.id)}
                      title={
                        isInsideSafeDome
                          ? 'Blocked inside Anti-Magic Dome'
                          : 'Gain! Materialize Card'
                      }
                      className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                        isInsideSafeDome
                          ? 'border border-cyan-500/30 bg-slate-800 text-cyan-300/70'
                          : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      }`}
                    >
                      {isInsideSafeDome ? 'Sealed (Exit Dome)' : 'Gain!'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Sealed Card Summary Footer */}
        {sealedEntries.length > 0 && (
          <div className="flex items-center justify-between border-t border-slate-800 bg-slate-950/75 px-6 py-3 text-xs text-slate-300">
            <span>
              Sealed Card Materials in Deck:{' '}
              <strong className="text-amber-300">
                {sealedEntries.reduce((sum, [, count]) => sum + count, 0)}
              </strong>
            </span>
            <span className="text-cyan-300">
              {isInsideSafeDome
                ? 'Exit the Cyan Dome to materialize!'
                : 'Ready to Gain! from HUD or above'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
