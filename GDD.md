# Greed Island — Master Game Design Document (`GDD.md`)

> Companion specification to [`GEMINI.md`](file:///e:/Greed%20Island/GEMINI.md) (Visual & Architecture Guardrails).

---

## 1. Architecture & Tech Stack

| Layer | Technology | Responsibility |
|---|---|---|
| **3D Client** | React 18, TypeScript, Three.js (`@react-three/fiber`, `@react-three/drei`) | Stylized open-world rendering, modular `.glb` character rigs, `UnrealBloomPass` post-processing, Grimoire & Quick-Cast UI, client-side prediction. |
| **Authoritative Game Server** | Colyseus (Node.js / TypeScript) | Real-time 50 CCU room synchronization, movement/combat validation, cooldown & charge enforcement, PvP Downed/Duel state machines, global Sky Riddle & Ascension Spire broadcasts. |
| **Persistence & Economy** | Supabase (PostgreSQL + Auth + RLS / RPC) | Player accounts, character appearance config, Binder & 4-Card Active Deck state, `card_supply_ledger`, atomic player-to-player trades, and Asynchronous Market Board escrow. |

---

## 2. Continuous Card Progression System

### 2.1 Active Deck & Binder
- **4-Card Active Deck:** Players equip up to 4 cards for rapid combat/exploration casting via the Grimoire Quick-Cast system (reserving `G` exclusively for opening/closing the Grimoire).
- **Binder:** Stores all unequipped owned cards, duplicate copies, and metadata (Card ID, level, charges, `is_soulbound` flag).
- **Level Fusion (Lv. 1 → Lv. 10):** Duplicate card copies can be fused into an owned card to upgrade it from **Level 1** up to **Level 10**, scaling damage, duration, radius, or utility potency.

### 2.2 Soul-Bound Attribute Cards (`is_soulbound = true`)
- Each player selects **3 Soul-Bound Attribute Cards** that define their core identity and shrine affinity.
- **Protection Rules:** Soul-bound cards **cannot** be dropped on death, stolen via *Rob & Spare*, lost on *Finish Off*, traded, listed on the Market Board, or wagered in the Duel Dome.

### 2.3 Global Supply Cap & Attribute-Locked Spawns
- **Global Supply Ledger (`card_supply_ledger`):** Every card in the world has a finite server-tracked supply cap (`max_supply`, `minted_count`, `active_circulation`). When a card reaches cap, new copies cannot spawn until existing copies are consumed or destroyed.
- **Attribute-Locked Card Shrines:** Wild card shrines scattered across Greed Island are bound to specific card attributes and can **only** be harvested by players who hold that card as one of their **3 Soul-Bound Attributes**.

### 2.4 Countable Spell Charges vs. Cooldowns
- **Charge-Based Cards (Ammo):** High-impact ranged projectiles (e.g., *Ignis Bolt*) and spatial warps (e.g., *Astral Passage*) consume **countable charges**. Fusing a duplicate copy grants **+5 charges** (in addition to fusion XP/level progression).
- **Cooldown-Based Cards:** Utility, defense, and information cards—such as *Veil Sanctuary*, *Aegis Barrier*, *Phantom Cloak*, *Binder Insight*, and *Spell Nullifier*—operate on **server-validated cooldown timers** rather than consumable charges.

### 2.5 20 Starter Cards (4 Archetypes)

| # | Card Name | Archetype | Type | Resource Model | Role |
|---|---|---|---|---|---|
| 1 | **Ignis Bolt** | Vanguard | Ranged Projectile | Countable Charges (+5/dupe) | High-velocity fire lance with burn burst |
| 2 | **Crimson Cleave** | Vanguard | Melee Arc | Cooldown | Wide forward blade shockwave |
| 3 | **Titan Surge** | Vanguard | Mobility / Strike | Cooldown | Gap-closing dash with knockback impact |
| 4 | **Searing Brand** | Vanguard | Debuff | Cooldown | Marks target to take bonus damage |
| 5 | **Blaze Nova** | Vanguard | AoE Burst | Countable Charges (+5/dupe) | Heavy radial eruption around caster |
| 6 | **Astral Passage** | Strider | Spatial Warp | Countable Charges (+5/dupe) | Instant teleportation to targeted point / town |
| 7 | **Gale Flight** | Strider | Aerial Mobility | Cooldown | Free 3D flight with speed boost |
| 8 | **Phantom Cloak** | Strider | Stealth | Cooldown | True invisibility to enemies and distant players |
| 9 | **Windstep** | Strider | Buff | Cooldown | Burst movement speed and sprint efficiency |
| 10 | **Hook Tether** | Strider | Utility / Pull | Countable Charges (+5/dupe) | Launches arcane tether to pull or grapple |
| 11 | **Aegis Barrier** | Bastion | Defense | Cooldown | Absorbs incoming physical & magic damage |
| 12 | **Veil Sanctuary** | Bastion | Zone Defense | Cooldown | Deploys protective dome blocking projectiles |
| 13 | **Iron Resolve** | Bastion | Self-Buff | Cooldown | Grants temporary CC immunity & armor |
| 14 | **Mend Pulse** | Bastion | Restoration | Cooldown | Restores HP over a short channel |
| 15 | **Stone Bulwark** | Bastion | Counter / Stagger | Cooldown | Reflects melee stagger back onto attackers |
| 16 | **Spell Nullifier** | Trickster | Counter-Spell | Cooldown | Cancels active enemy cast or strips a buff |
| 17 | **Binder Insight** | Trickster | Reconnaissance | Cooldown | Reveals target's active deck & unsecured loot |
| 18 | **Mirage Decoy** | Trickster | Illusion | Cooldown | Spawns a moving illusory clone to bait aggro |
| 19 | **Gravity Snare** | Trickster | Control | Countable Charges (+5/dupe) | Pulls targets inward and slows movement |
| 20 | **Arcane Siphon** | Trickster | Disrupt | Cooldown | Steals a small charge/cooldown tempo advantage |

---

## 3. Combat Styles & PvP Stakes

### 3.1 Four MLBB-Style Combat Styles
Players choose and level a Combat Style that scales base attributes:
- **`MAGE`:** High Magic Attack, moderate Magic Defense, lower Max HP; excels with *Ignis Bolt*, *Blaze Nova*, and staff/spell scaling.
- **`PHYSICAL`:** High Physical Attack, high attack speed & crit scaling; excels with melee sword combos and *Vanguard* strikes.
- **`TANK`:** Highest Max HP, strong Physical & Magic Defense; excels with *Aegis Barrier*, *Veil Sanctuary*, and frontline zone control.
- **`TACTICIAN`:** Balanced defenses, cooldown haste, and utility scaling; excels with *Binder Insight*, *Spell Nullifier*, *Astral Passage*, and squad disruption.

### 3.2 Open-World Downed State (1 HP)
When a player's HP is reduced to `1 HP` in open-world PvP, they enter a **10-second Downed State** (immobilized, unable to cast). The victorious attacker receives a 10-second prompt:
1. **Rob & Spare:**
   - Attacker steals **1–2 unsecured items/cards** from the victim's inventory.
   - Victim recovers at **20 HP** with brief post-revive protection.
   - Attacker incurs **no** Bandit Bounty.
2. **Finish Off:**
   - Attacker loots **all unsecured items/cards** from the victim (Soul-Bound cards remain untouched).
   - Victim enters the **30-Day Fallen Revival** timer (character locked / exiled until revival timer or special revival condition resolves).
   - Attacker is immediately marked with a **30-minute Bandit Bounty** (visible globally, rewarding bounty hunters who defeat them).
- *Timeout:* If the attacker makes no choice within 10 seconds, **Rob & Spare** resolves automatically.

### 3.3 Safe Zone Wager Duel Dome
- Located in designated Safe Zones where open-world PvP is disabled.
- Supports mutually agreed **1v1** and **squad** duels.
- Both sides lock **escrowed card wagers** into a Supabase-backed duel contract before the barrier drops.
- **Zero 30-day death penalty:** Losers forfeit only the escrowed wager and respawn immediately outside the dome.

---

## 4. Economy & Endgame

### 4.1 NPC Shopkeepers & Asynchronous Market Board
- **NPC Shopkeepers:** Accept specific **Card IDs and minimum Card Levels** (e.g., *Level 3+ Vanguard card*) in exchange for **durability-based survival gear** (cloaks, reinforced boots, talismans, rations).
- **Asynchronous Market Board:** Players post buy/sell orders and card-for-card swaps backed by atomic Supabase RPC transactions so trades complete safely even when one party is offline.

### 4.2 Endgame 1 — Ascension / Escape
1. **Deck Mastery:** Player meets the required card collection & level mastery threshold.
2. **Gatekeeper Tribute:** Player pays the required card tribute to the **Gatekeeper NPC** to receive the **unsecured *Ascension Key*** (cannot be soul-bound; droppable on death).
3. **Central Spire Holdout:** Player carries the *Ascension Key* to the **Central Spire**, triggering a **5-minute global server broadcast** revealing their location to the entire 50-CCU room.
4. **Victory:** Surviving the 5-minute holdout completes the Ascension Escape—recording the player in the **Hall of Fame** and granting **Prestige** rewards for future runs.

### 4.3 Endgame 2 — OASIS Sky Riddle
1. **Global Sky Broadcast:** Periodically, a luminous **OASIS Sky Riddle** manifests across the island skybox for all players in the room.
2. **Clue Shrine Chain:** Players decipher the riddle to locate hidden **Clue Shrines** in sequence, each requiring specific cards, levels, or survival items to unlock.
3. **Final Vault:** The player/squad who solves the full chain and presents the required keys at the **Final Vault** claims the room's mythic treasure cache and unique title.
