import React, { useState } from 'react';
import {
  CITY_SHOP_CATALOG,
  type PersistedPlayerState,
  type ShopItemDefinition,
} from '../core/playerPersistenceStore';
import {
  SAFE_CITY_DOME_RADIUS,
  getSafeCityBuildings,
  type InteractiveBuildingSpec,
} from '../world/safeCity';

interface CityBuildingModalProps {
  building: InteractiveBuildingSpec | null;
  onClose: () => void;
  persistence: PersistedPlayerState;
  playerHp: number;
  maxHp: number;
  isInsideSafeDome: boolean;
  onBuyItem: (itemId: string) => { success: boolean; message: string };
  onEquipArmor: (armorId: string | null) => void;
  onMaterializeItem: (itemId: string) => { success: boolean; message: string };
  onPerformBuildingAction: (building: InteractiveBuildingSpec) => {
    success: boolean;
    message: string;
  };
  onOpenGrimoire: () => void;
  onQuickAccompany: () => void;
}

export const CityBuildingModal: React.FC<CityBuildingModalProps> = ({
  building,
  onClose,
  persistence,
  playerHp,
  maxHp,
  isInsideSafeDome,
  onBuyItem,
  onEquipArmor,
  onMaterializeItem,
  onPerformBuildingAction,
  onOpenGrimoire,
  onQuickAccompany,
}) => {
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);

  if (!building) return null;

  const isShop =
    building.kind === 'armory_shop' ||
    building.kind === 'potion_shop' ||
    building.kind === 'market_stall';
  const isClaimed = Boolean(persistence.claimedBuildings[building.id]);
  const totalBuildings = getSafeCityBuildings().length;
  const discoveredCount = persistence.discoveredBuildings.length;
  const sealedEntries = Object.entries(persistence.sealedCards).filter(([, c]) => c > 0);

  // Order catalog so Armory prioritizes armor and Apothecary prioritizes potions
  const sortedCatalog = [...CITY_SHOP_CATALOG].sort((a, b) => {
    if (building.kind === 'potion_shop') {
      if (a.category === 'potion' && b.category !== 'potion') return -1;
      if (a.category !== 'potion' && b.category === 'potion') return 1;
    } else if (building.kind === 'armory_shop') {
      if (a.category === 'armor' && b.category !== 'armor') return -1;
      if (a.category !== 'armor' && b.category === 'armor') return 1;
    }
    return 0;
  });

  const handleBuy = (item: ShopItemDefinition) => {
    const res = onBuyItem(item.id);
    setFeedback({ text: res.message, ok: res.success });
  };

  const handleMaterialize = (itemId: string) => {
    const res = onMaterializeItem(itemId);
    setFeedback({ text: res.message, ok: res.success });
  };

  const handlePrimaryAction = () => {
    const res = onPerformBuildingAction(building);
    setFeedback({ text: res.message, ok: res.success });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md">
      <div className="relative w-full max-w-3xl overflow-hidden rounded-2xl border border-amber-400/45 bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-400/20 bg-slate-950/65 px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-widest text-amber-300">
                {building.district}
              </span>
              {isInsideSafeDome && (
                <span className="rounded border border-cyan-400/40 bg-cyan-500/15 px-2 py-0.5 text-[11px] font-semibold text-cyan-200">
                  Anti-Magic Dome Active
                </span>
              )}
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                Explored {discoveredCount}/{totalBuildings}
              </span>
            </div>
            <h2 className="mt-1 text-xl font-bold tracking-wide text-white">{building.name}</h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-1.5 text-right">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-amber-300/80">
                Jenny Purse
              </div>
              <div className="text-base font-extrabold text-amber-300">
                {persistence.jenny.toLocaleString()} J
              </div>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-sm font-semibold text-slate-300 transition hover:border-slate-500 hover:text-white"
            >
              [Esc] Leave
            </button>
          </div>
        </div>

        {/* Resident NPC Dialogue Panel */}
        <div className="border-b border-slate-800 bg-slate-900/80 px-6 py-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-amber-300">{building.residentName}</span>
                <span className="text-xs text-slate-400">· {building.residentTitle}</span>
              </div>
              <p className="text-sm leading-relaxed text-slate-100">“{building.greeting}”</p>
              <p className="text-xs font-medium text-cyan-300">Tip: {building.loreTip}</p>
            </div>
          </div>

          {/* Building Interactive Action Row */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {(building.kind === 'card_vault' && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGrimoire();
                }}
                className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-400"
              >
                Open Grimoire Card Book
              </button>
            )) || (
              <button
                type="button"
                disabled={
                  isClaimed &&
                  Boolean(building.rewardJenny || building.grantPotionCardId) &&
                  !building.healAmount
                }
                onClick={handlePrimaryAction}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                  isClaimed &&
                  Boolean(building.rewardJenny || building.grantPotionCardId) &&
                  !building.healAmount
                    ? 'cursor-not-allowed border border-slate-700 bg-slate-800 text-slate-400'
                    : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                }`}
              >
                {isClaimed && Boolean(building.rewardJenny || building.grantPotionCardId)
                  ? 'Already Claimed (Visited)'
                  : building.actionLabel}
              </button>
            )}

            {building.kind === 'citadel' && isInsideSafeDome && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onQuickAccompany();
                }}
                className="rounded-lg border border-sky-400/60 bg-sky-500/20 px-4 py-2 text-xs font-bold text-sky-200 transition hover:bg-sky-500/30"
              >
                Cast Accompany Outside Dome
              </button>
            )}

            <span className="ml-auto text-xs text-slate-400">
              HP: <strong className="text-emerald-300">{playerHp}</strong> / {maxHp}
            </span>
          </div>
        </div>

        {feedback && (
          <div
            className={`mx-6 mt-3 rounded-lg border px-4 py-2 text-sm font-medium ${
              feedback.ok
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                : 'border-rose-400/40 bg-rose-500/15 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Body Content: Shop Catalog OR District Facility Summary */}
        {isShop ? (
          <>
            <div className="border-b border-cyan-500/20 bg-cyan-950/35 px-6 py-2 text-xs text-cyan-100">
              Purchases enter your Binder as <strong className="text-amber-300">Card Material</strong>{' '}
              inside Antokiba. Walk out through a Gatehouse ({SAFE_CITY_DOME_RADIUS}m dome), fly
              past the barrier, or cast <strong className="text-sky-300">Accompany</strong> to{' '}
              <strong className="text-emerald-300">Gain!</strong>
            </div>
            <div className="grid max-h-[48vh] grid-cols-1 gap-3.5 overflow-y-auto p-6 md:grid-cols-2">
              {sortedCatalog.map((item) => {
                const ownedArmor =
                  item.category === 'armor' && persistence.ownedArmors.includes(item.id);
                const equipped =
                  item.category === 'armor' && persistence.equippedArmorId === item.id;
                const sealedCount = persistence.sealedCards[item.id] ?? 0;
                const potionCount =
                  item.category === 'potion' ? persistence.potions[item.id] ?? 0 : 0;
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
                          <h3 className="text-sm font-bold text-white">{item.name}</h3>
                        </div>
                        <span className="rounded-md bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                          {item.priceJenny} J
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                        {item.description}
                      </p>

                      <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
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
                            Sealed x{sealedCount}
                          </span>
                        )}
                        {potionCount > 0 && (
                          <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-200">
                            Ready x{potionCount}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      {ownedArmor ? (
                        <button
                          onClick={() => onEquipArmor(equipped ? null : item.id)}
                          className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            equipped
                              ? 'border border-emerald-400/60 bg-emerald-500/25 text-emerald-200'
                              : 'bg-sky-600 text-white hover:bg-sky-500'
                          }`}
                        >
                          {equipped ? 'Equipped (Unequip)' : 'Equip Armor'}
                        </button>
                      ) : (
                        <button
                          disabled={!canAfford || (item.category === 'armor' && sealedCount > 0)}
                          onClick={() => handleBuy(item)}
                          className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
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
                          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            isInsideSafeDome
                              ? 'border border-cyan-500/30 bg-slate-800 text-cyan-300/75'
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
          </>
        ) : (
          <div className="space-y-4 p-6">
            {/* Owned Armor Switcher if player has materialized armors */}
            {persistence.ownedArmors.length > 0 && (
              <div className="rounded-xl border border-slate-700/80 bg-slate-800/40 p-4">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Equipped Armor Gear
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {persistence.ownedArmors.map((armorId) => {
                    const def = CITY_SHOP_CATALOG.find((i) => i.id === armorId);
                    const equipped = persistence.equippedArmorId === armorId;
                    return (
                      <button
                        key={armorId}
                        onClick={() => onEquipArmor(equipped ? null : armorId)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                          equipped
                            ? 'border border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border border-slate-600 bg-slate-800 text-slate-200 hover:border-sky-400'
                        }`}
                      >
                        {def?.name ?? armorId} {equipped ? '(Equipped)' : '(Click to Equip)'}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Sealed Cards Inspector */}
            <div className="rounded-xl border border-slate-700/80 bg-slate-800/40 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Card Material Vault ({sealedEntries.reduce((s, [, n]) => s + n, 0)} Sealed)
                </span>
                <span className="text-xs text-cyan-300">
                  {isInsideSafeDome ? 'Materialization Sealed Inside Dome' : 'Unlocked Outside Dome'}
                </span>
              </div>
              {sealedEntries.length === 0 ? (
                <p className="mt-2 text-xs text-slate-400">
                  No sealed Card Materials stored yet. Visit the Quartermaster Armory or Alchemist
                  Apothecary in Town Square!
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {sealedEntries.map(([id, cnt]) => {
                    const def = CITY_SHOP_CATALOG.find((i) => i.id === id);
                    return (
                      <button
                        key={id}
                        onClick={() => handleMaterialize(id)}
                        className="rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
                      >
                        {def?.name ?? id} ×{cnt} · {isInsideSafeDome ? 'Sealed' : 'Gain!'}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
