import React from 'react';

export interface AbilityLogoDefinition {
  /** Exact card ID from MASTER_CARD_CATALOG, HEROIC_TRUMP_CARDS, or CARD_DEFINITIONS. */
  id: string;
  /** Short symbolic description of the geometric emblem. */
  symbolName: string;
  /** Pure vector SVG geometry inside a 64x64 viewBox (live area 8..56). */
  renderGeometry: () => React.ReactNode;
}

/**
 * Centralized card-ID-to-logo registry.
 *
 * Design rules:
 * - Uniform 64x64 viewBox with balanced negative space (live area 8..56).
 * - Consistent stroke weight (2.5) with round caps/joins for clean scaling down to 20px.
 * - Pure geometric/symbolic silhouettes tailored to each card's actual ability.
 * - Uses `currentColor` and subtle opacity tiers only — no gradients, glows, blurs, or emojis.
 */
export const ABILITY_LOGO_REGISTRY: Readonly<Record<string, AbilityLogoDefinition>> = {
  // ─── VANGUARD (5) ──────────────────────────────────────────────────────────

  ignis_bolt: {
    id: 'ignis_bolt',
    symbolName: 'Piercing Flame Spear',
    renderGeometry: () => (
      <g>
        {/* Spearhead lance pointing upper-right */}
        <path
          d="M52 12 L34 22 L42 30 Z"
          fill="currentColor"
          fillOpacity="0.2"
        />
        <path d="M52 12 L16 48" />
        {/* Flame fins sweeping back along shaft */}
        <path d="M40 24 C32 16, 22 18, 16 26 C22 26, 27 28, 31 33" />
        <path d="M40 24 C48 32, 46 42, 38 48 C38 42, 36 37, 31 33" />
        {/* Tail fletching notch */}
        <path d="M13 43 L16 48 L21 51" opacity="0.7" />
      </g>
    ),
  },

  crimson_cleave: {
    id: 'crimson_cleave',
    symbolName: 'Sweeping Crescent Blade',
    renderGeometry: () => (
      <g>
        {/* Outer sweeping crescent slash */}
        <path
          d="M14 48 C18 22, 36 12, 52 16 C40 24, 30 35, 24 50 Z"
          fill="currentColor"
          fillOpacity="0.18"
        />
        {/* Secondary parallel speed arc */}
        <path d="M12 36 C16 18, 30 10, 44 11" opacity="0.55" />
        {/* Hilt crossguard anchoring the sweep */}
        <path d="M16 44 L26 52" />
        <path d="M14 52 L22 46" />
      </g>
    ),
  },

  titan_surge: {
    id: 'titan_surge',
    symbolName: 'Armored Impact Charge',
    renderGeometry: () => (
      <g>
        {/* Heavy forward ramming chevron */}
        <path
          d="M32 14 L52 32 L32 50 L39 32 Z"
          fill="currentColor"
          fillOpacity="0.2"
        />
        {/* Trailing momentum chevrons */}
        <path d="M21 18 L35 32 L21 46" />
        <path d="M12 23 L21 32 L12 41" opacity="0.6" />
        {/* Horizontal shockline */}
        <line x1="12" y1="32" x2="35" y2="32" opacity="0.5" />
      </g>
    ),
  },

  searing_brand: {
    id: 'searing_brand',
    symbolName: 'Ignited Rune Seal',
    renderGeometry: () => (
      <g>
        {/* Outer diamond rune brand */}
        <polygon
          points="32,10 52,32 32,54 12,32"
          fill="currentColor"
          fillOpacity="0.12"
        />
        {/* Inner stylized flame core */}
        <path
          d="M32 19 C38 26, 40 33, 36 40 C35 42, 33.5 43.5, 32 44 C27 42, 24 36, 26 29 C27 31, 28.5 32, 30 32 C29 27, 30 22, 32 19 Z"
          fill="currentColor"
          fillOpacity="0.26"
        />
        {/* Cardinal brand notches */}
        <line x1="10" y1="32" x2="16" y2="32" />
        <line x1="48" y1="32" x2="54" y2="32" />
      </g>
    ),
  },

  blaze_nova: {
    id: 'blaze_nova',
    symbolName: 'Radial Solar Burst',
    renderGeometry: () => (
      <g>
        {/* Central core */}
        <circle cx="32" cy="32" r="8" fill="currentColor" fillOpacity="0.22" />
        {/* Broken shockwave ring */}
        <path d="M18 24 A16 16 0 0 1 46 24" opacity="0.55" />
        <path d="M46 40 A16 16 0 0 1 18 40" opacity="0.55" />
        {/* 8 radiating solar flare spikes */}
        <line x1="32" y1="10" x2="32" y2="19" />
        <line x1="32" y1="45" x2="32" y2="54" />
        <line x1="10" y1="32" x2="19" y2="32" />
        <line x1="45" y1="32" x2="54" y2="32" />
        <line x1="16.5" y1="16.5" x2="22.5" y2="22.5" />
        <line x1="41.5" y1="41.5" x2="47.5" y2="47.5" />
        <line x1="47.5" y1="16.5" x2="41.5" y2="22.5" />
        <line x1="22.5" y1="41.5" x2="16.5" y2="47.5" />
      </g>
    ),
  },

  flame_spiral: {
    id: 'flame_spiral',
    symbolName: 'Rising Flame Vortex Helix',
    renderGeometry: () => (
      <g>
        {/* Outer blazing flame vortex spiral */}
        <path
          d="M32 52 C48 50, 52 30, 42 20 C34 12, 20 14, 16 25 C13 35, 22 44, 32 42 C39 40, 42 32, 37 26 C33 21, 26 24, 27 31"
          fill="none"
        />
        {/* Ascending inner flame tongue */}
        <path
          d="M32 10 C39 18, 43 24, 39 33 C36 39, 28 39, 25 33 C22 25, 26 18, 32 10 Z"
          fill="currentColor"
          fillOpacity="0.22"
        />
        {/* Rising spiral ember trails */}
        <circle cx="15" cy="18" r="2.2" fill="currentColor" fillOpacity="0.65" />
        <circle cx="49" cy="15" r="2.2" fill="currentColor" fillOpacity="0.65" />
        <circle cx="32" cy="31" r="2.6" fill="currentColor" fillOpacity="0.85" />
      </g>
    ),
  },

  // ─── STRIDER (5) ───────────────────────────────────────────────────────────

  astral_passage: {
    id: 'astral_passage',
    symbolName: 'Celestial Warp Gate',
    renderGeometry: () => (
      <g>
        {/* Twin portal ellipses */}
        <ellipse cx="18" cy="38" rx="6" ry="12" fill="currentColor" fillOpacity="0.14" />
        <ellipse cx="46" cy="24" rx="6" ry="12" fill="currentColor" fillOpacity="0.14" />
        {/* Connecting astral arc */}
        <path d="M18 26 C24 12, 38 10, 46 12" />
        <path d="M18 50 C30 50, 40 44, 46 36" opacity="0.6" />
        {/* Mid-arc transit star */}
        <path d="M32 23 L34 29 L40 31 L34 33 L32 39 L30 33 L24 31 L30 29 Z" fill="currentColor" fillOpacity="0.28" />
      </g>
    ),
  },

  gale_flight: {
    id: 'gale_flight',
    symbolName: 'Twin Swept Wings',
    renderGeometry: () => (
      <g>
        {/* Left wing */}
        <path
          d="M32 38 C24 34, 14 26, 10 14 C18 16, 25 22, 32 30"
          fill="currentColor"
          fillOpacity="0.18"
        />
        <path d="M29 36 C22 36, 15 33, 12 26" opacity="0.65" />
        {/* Right wing */}
        <path
          d="M32 38 C40 34, 50 26, 54 14 C46 16, 39 22, 32 30"
          fill="currentColor"
          fillOpacity="0.18"
        />
        <path d="M35 36 C42 36, 49 33, 52 26" opacity="0.65" />
        {/* Ascending center plume */}
        <path d="M32 22 L32 50" />
        <path d="M27 45 L32 50 L37 45" opacity="0.7" />
      </g>
    ),
  },

  phantom_cloak: {
    id: 'phantom_cloak',
    symbolName: 'Hooded Shadow Cowl',
    renderGeometry: () => (
      <g>
        {/* Pointed phantom hood */}
        <path
          d="M32 11 C21 15, 15 26, 14 48 L24 44 L32 52 L40 44 L50 48 C49 26, 43 15, 32 11 Z"
          fill="currentColor"
          fillOpacity="0.16"
        />
        {/* Inner shadow cowl opening */}
        <path d="M24 28 C25 21, 39 21, 40 28 C39 36, 35 40, 32 41 C29 40, 25 36, 24 28 Z" />
        {/* Subtle stealth eye-slits */}
        <line x1="27" y1="30" x2="30" y2="31" />
        <line x1="37" y1="30" x2="34" y2="31" />
      </g>
    ),
  },

  windstep: {
    id: 'windstep',
    symbolName: 'Slipstream Gale Curlicues',
    renderGeometry: () => (
      <g>
        {/* Upper wind stream with spiral curl */}
        <path d="M10 22 L38 22 C44 22, 46 14, 40 13 C36 12, 34 15, 35 18" />
        {/* Primary central slipstream */}
        <path d="M12 32 L50 32" />
        <path d="M44 26 L51 32 L44 38" />
        {/* Lower counter-gust with curl */}
        <path d="M14 42 L34 42 C40 42, 42 50, 36 51 C32 52, 30 49, 31 46" opacity="0.7" />
      </g>
    ),
  },

  hook_tether: {
    id: 'hook_tether',
    symbolName: 'Barbed Grapple Anchor',
    renderGeometry: () => (
      <g>
        {/* Grapple claw head upper-right */}
        <path d="M36 14 L50 14 L50 28" />
        <path d="M50 14 L32 32" />
        {/* Flared side barbs */}
        <path d="M43 14 L35 22 L38 26" opacity="0.8" />
        <path d="M50 21 L42 29 L38 26" opacity="0.8" />
        {/* Diagonal chain links to lower-left anchor ring */}
        <line x1="32" y1="32" x2="21" y2="43" strokeDasharray="4 4" />
        <circle cx="17" cy="47" r="5" fill="currentColor" fillOpacity="0.18" />
      </g>
    ),
  },

  // ─── BASTION (5) ───────────────────────────────────────────────────────────

  aegis_barrier: {
    id: 'aegis_barrier',
    symbolName: 'Faceted Hexagonal Barrier',
    renderGeometry: () => (
      <g>
        {/* Outer crystalline hexagon */}
        <polygon
          points="32,10 50,20 50,44 32,54 14,44 14,20"
          fill="currentColor"
          fillOpacity="0.15"
        />
        {/* Inner nested hex */}
        <polygon points="32,19 42,25 42,39 32,45 22,39 22,25" opacity="0.7" />
        {/* Facet ribs */}
        <line x1="32" y1="10" x2="32" y2="19" opacity="0.55" />
        <line x1="14" y1="44" x2="22" y2="39" opacity="0.55" />
        <line x1="50" y1="44" x2="42" y2="39" opacity="0.55" />
      </g>
    ),
  },

  veil_sanctuary: {
    id: 'veil_sanctuary',
    symbolName: 'Arched Sanctuary Dome',
    renderGeometry: () => (
      <g>
        {/* Protective hemispherical dome */}
        <path
          d="M12 46 A20 20 0 0 1 52 46 Z"
          fill="currentColor"
          fillOpacity="0.14"
        />
        {/* Outer halo arch */}
        <path d="M16 26 A20 20 0 0 1 48 26" opacity="0.45" />
        {/* Sanctuary pillar & beacon cross inside dome */}
        <line x1="32" y1="31" x2="32" y2="43" />
        <line x1="26" y1="37" x2="38" y2="37" />
        {/* Ground foundation line */}
        <line x1="10" y1="49" x2="54" y2="49" opacity="0.75" />
      </g>
    ),
  },

  iron_resolve: {
    id: 'iron_resolve',
    symbolName: 'Armored Fortress Crest',
    renderGeometry: () => (
      <g>
        {/* Heavy heater shield outline */}
        <path
          d="M15 14 L49 14 L49 30 C49 42, 41 49, 32 54 C23 49, 15 42, 15 30 Z"
          fill="currentColor"
          fillOpacity="0.16"
        />
        {/* Central iron spine & braced chevron */}
        <line x1="32" y1="14" x2="32" y2="54" opacity="0.65" />
        <path d="M21 26 L32 35 L43 26" />
        <line x1="15" y1="21" x2="49" y2="21" opacity="0.5" />
      </g>
    ),
  },

  mend_pulse: {
    id: 'mend_pulse',
    symbolName: 'Restorative Pulse Cross',
    renderGeometry: () => (
      <g>
        {/* Outer pulse ring */}
        <circle cx="32" cy="32" r="21" opacity="0.45" />
        {/* Clean balanced medical/vital cross */}
        <path
          d="M27 18 H37 V27 H46 V37 H37 V46 H27 V37 H18 V27 H27 Z"
          fill="currentColor"
          fillOpacity="0.2"
        />
      </g>
    ),
  },

  stone_bulwark: {
    id: 'stone_bulwark',
    symbolName: 'Monolith Wall & Ricochet',
    renderGeometry: () => (
      <g>
        {/* Heavy stepped stone monolith slab */}
        <polygon
          points="14,50 18,16 28,12 34,18 32,50"
          fill="currentColor"
          fillOpacity="0.2"
        />
        <line x1="16" y1="34" x2="32" y2="31" opacity="0.55" />
        {/* Deflected projectile ricochet arrow */}
        <path d="M52 20 L38 30 L50 42" />
        <path d="M44 43 L51 43 L50 36" />
      </g>
    ),
  },

  // ─── TRICKSTER (5) ─────────────────────────────────────────────────────────

  spell_nullifier: {
    id: 'spell_nullifier',
    symbolName: 'Severed Arcane Ring',
    renderGeometry: () => (
      <g>
        {/* Broken spell circle (two separated arcs) */}
        <path d="M22 14 A20 20 0 0 1 50 42" opacity="0.7" />
        <path d="M42 50 A20 20 0 0 1 14 22" opacity="0.7" />
        {/* Inner fractured rune triangle */}
        <path d="M32 20 L41 37 L23 37 Z" fill="currentColor" fillOpacity="0.14" opacity="0.75" />
        {/* Bold diagonal cancellation slash */}
        <line x1="13" y1="13" x2="51" y2="51" strokeWidth="3" />
      </g>
    ),
  },

  binder_insight: {
    id: 'binder_insight',
    symbolName: 'All-Seeing Prism Eye',
    renderGeometry: () => (
      <g>
        {/* Almond eye contour */}
        <path
          d="M10 32 C17 20, 24 16, 32 16 C40 16, 47 20, 54 32 C47 44, 40 48, 32 48 C24 48, 17 44, 10 32 Z"
          fill="currentColor"
          fillOpacity="0.12"
        />
        {/* Iris ring + diamond pupil */}
        <circle cx="32" cy="32" r="9" />
        <polygon points="32,26 36,32 32,38 28,32" fill="currentColor" />
        {/* Sightline ticks */}
        <line x1="32" y1="10" x2="32" y2="14" opacity="0.6" />
        <line x1="32" y1="50" x2="32" y2="54" opacity="0.6" />
      </g>
    ),
  },

  mirage_decoy: {
    id: 'mirage_decoy',
    symbolName: 'Split Twin Silhouette',
    renderGeometry: () => (
      <g>
        {/* Solid primary figure (left) */}
        <circle cx="24" cy="20" r="6" fill="currentColor" fillOpacity="0.22" />
        <path
          d="M13 48 C13 37, 17 32, 24 32 C31 32, 35 37, 35 48 Z"
          fill="currentColor"
          fillOpacity="0.22"
        />
        {/* Echoing mirage twin (right, dashed outline) */}
        <circle cx="40" cy="20" r="6" strokeDasharray="3.5 3" opacity="0.7" />
        <path
          d="M36 32 C44 32, 50 37, 50 48 L38 48"
          strokeDasharray="4 3"
          opacity="0.7"
        />
      </g>
    ),
  },

  gravity_snare: {
    id: 'gravity_snare',
    symbolName: 'Converging Singularity Vortex',
    renderGeometry: () => (
      <g>
        {/* Dense central singularity */}
        <circle cx="32" cy="32" r="6" fill="currentColor" fillOpacity="0.32" />
        {/* 3 spiral arms pulling inward */}
        <path d="M32 11 C45 11, 52 21, 46 31 C42 36, 38 35, 37 32" />
        <path d="M51 43 C44 53, 30 54, 24 44 C21 39, 25 35, 28 35" />
        <path d="M13 43 C9 30, 15 18, 26 18 C31 18, 33 23, 32 26" />
      </g>
    ),
  },

  arcane_siphon: {
    id: 'arcane_siphon',
    symbolName: 'Dual-Vessel Drain Conduit',
    renderGeometry: () => (
      <g>
        {/* Source diamond (right, drained) */}
        <polygon points="48,22 54,32 48,42 42,32" opacity="0.6" />
        {/* Receiver vessel (left, filled) */}
        <polygon
          points="16,20 24,32 16,44 8,32"
          fill="currentColor"
          fillOpacity="0.24"
        />
        {/* Siphon flow conduits curving right-to-left */}
        <path d="M42 28 C36 22, 30 22, 24 28" />
        <path d="M42 36 C36 42, 30 42, 24 36" />
        {/* Direction chevron */}
        <path d="M34 28 L29 32 L34 36" />
      </g>
    ),
  },

  // ─── HEROIC TRUMP CARD (1) ─────────────────────────────────────────────────

  i_am_atomic: {
    id: 'i_am_atomic',
    symbolName: 'Orbital Singularity Pillar',
    renderGeometry: () => (
      <g>
        {/* Vertical obliterating core beam */}
        <line x1="32" y1="8" x2="32" y2="56" strokeWidth="2.8" />
        {/* Tilted orbital ellipses */}
        <ellipse
          cx="32"
          cy="32"
          rx="22"
          ry="9"
          transform="rotate(-32 32 32)"
          opacity="0.8"
        />
        <ellipse
          cx="32"
          cy="32"
          rx="22"
          ry="9"
          transform="rotate(32 32 32)"
          opacity="0.8"
        />
        {/* Core singularity diamond */}
        <polygon
          points="32,24 40,32 32,40 24,32"
          fill="currentColor"
          fillOpacity="0.32"
        />
      </g>
    ),
  },

  igris_wrath: {
    id: 'igris_wrath',
    symbolName: 'Crimson Furnace Greatbow',
    renderGeometry: () => (
      <g>
        {/* Recurve warbow limbs */}
        <path d="M22 10 C12 18, 12 46, 22 54" strokeWidth="2.6" />
        {/* Bowstring drawn back */}
        <polyline points="22,10 12,32 22,54" opacity="0.7" />
        {/* Blazing furnace arrow shaft */}
        <line x1="12" y1="32" x2="52" y2="32" strokeWidth="2.6" />
        {/* Barbed molten spearhead */}
        <polygon
          points="56,32 43,25 46,32 43,39"
          fill="currentColor"
          fillOpacity="0.4"
        />
        {/* Flame crown aura around arrow */}
        <path d="M30 22 C36 16, 44 18, 48 24" opacity="0.75" />
        <path d="M30 42 C36 48, 44 46, 48 40" opacity="0.75" />
      </g>
    ),
  },

  // ─── CORE / TRANSPORT / CONJURATION CARDS (8) ──────────────────────────────

  weapon: {
    id: 'weapon',
    symbolName: 'Forged Upright Longsword',
    renderGeometry: () => (
      <g>
        {/* Tapered blade */}
        <polygon
          points="32,10 36,19 35,40 29,40 28,19"
          fill="currentColor"
          fillOpacity="0.2"
        />
        {/* Fuller groove */}
        <line x1="32" y1="16" x2="32" y2="38" opacity="0.65" />
        {/* Crossguard */}
        <path d="M20 40 L44 40" strokeWidth="3" />
        {/* Grip and pommel */}
        <line x1="32" y1="40" x2="32" y2="50" />
        <circle cx="32" cy="52.5" r="2.5" fill="currentColor" />
      </g>
    ),
  },

  accompany: {
    id: 'accompany',
    symbolName: 'Party Formation Ascent',
    renderGeometry: () => (
      <g>
        {/* Three parallel ascending travel arcs for companions */}
        <path d="M16 48 C18 32, 24 22, 32 14" opacity="0.7" />
        <path d="M32 52 L32 14" />
        <path d="M48 48 C46 32, 40 22, 32 14" opacity="0.7" />
        {/* Apex destination chevron */}
        <path d="M25 21 L32 13 L39 21" />
        {/* Three companion nodes at base */}
        <circle cx="16" cy="48" r="2.8" fill="currentColor" />
        <circle cx="32" cy="51" r="2.8" fill="currentColor" />
        <circle cx="48" cy="48" r="2.8" fill="currentColor" />
      </g>
    ),
  },

  magnetic_force: {
    id: 'magnetic_force',
    symbolName: 'Polarity Field Arcs',
    renderGeometry: () => (
      <g>
        {/* Horseshoe / U-magnet geometry */}
        <path
          d="M18 16 V34 C18 44, 24 50, 32 50 C40 50, 46 44, 46 34 V16"
          strokeWidth="2.8"
        />
        {/* Pole caps */}
        <line x1="14" y1="22" x2="22" y2="22" />
        <line x1="42" y1="22" x2="50" y2="22" />
        {/* Magnetic field lines bridging poles */}
        <path d="M24 15 C28 11, 36 11, 40 15" opacity="0.65" />
        <path d="M25 24 C29 20, 35 20, 39 24" opacity="0.5" />
        {/* Central lock target */}
        <circle cx="32" cy="34" r="3.5" fill="currentColor" fillOpacity="0.28" />
      </g>
    ),
  },

  return: {
    id: 'return',
    symbolName: 'Recall Beacon Spire',
    renderGeometry: () => (
      <g>
        {/* Circular recall loop */}
        <path d="M16 32 A16 16 0 1 1 32 48" />
        <path d="M11 26 L16 32 L22 27" />
        {/* Home waypoint spire inside */}
        <polygon
          points="32,20 39,34 32,42 25,34"
          fill="currentColor"
          fillOpacity="0.2"
        />
      </g>
    ),
  },

  drift: {
    id: 'drift',
    symbolName: 'Dimensional Compass Rose',
    renderGeometry: () => (
      <g>
        {/* Outer compass ring */}
        <circle cx="32" cy="32" r="19" opacity="0.5" />
        {/* Four-point compass star */}
        <polygon
          points="32,10 36,28 54,32 36,36 32,54 28,36 10,32 28,28"
          fill="currentColor"
          fillOpacity="0.18"
        />
        <circle cx="32" cy="32" r="3" fill="currentColor" />
      </g>
    ),
  },

  summon_weapon: {
    id: 'summon_weapon',
    symbolName: 'Crossed Arsenal Sigil',
    renderGeometry: () => (
      <g>
        {/* Crossed blades */}
        <line x1="16" y1="48" x2="48" y2="16" />
        <line x1="48" y1="48" x2="16" y2="16" />
        {/* Spear / blade tips */}
        <path d="M41 16 L48 16 L48 23" />
        <path d="M23 16 L16 16 L16 23" />
        {/* Hilts */}
        <line x1="15" y1="41" x2="23" y2="49" />
        <line x1="49" y1="41" x2="41" y2="49" />
        {/* Summoning diamond at center */}
        <polygon points="32,26 38,32 32,38 26,32" fill="currentColor" fillOpacity="0.26" />
      </g>
    ),
  },

  flight: {
    id: 'flight',
    symbolName: 'Soaring Feather Crest',
    renderGeometry: () => (
      <g>
        {/* Diagonal wind feather */}
        <path
          d="M48 14 C36 14, 24 22, 18 38 L24 44 C40 38, 48 26, 48 14 Z"
          fill="currentColor"
          fillOpacity="0.18"
        />
        {/* Quill shaft */}
        <path d="M13 51 L44 18" />
        {/* Wind uplift lines */}
        <path d="M14 26 C18 20, 24 16, 30 14" opacity="0.55" />
        <path d="M36 48 C42 44, 46 38, 48 32" opacity="0.55" />
      </g>
    ),
  },

  invisibility: {
    id: 'invisibility',
    symbolName: 'Veiled Eclipsed Eye',
    renderGeometry: () => (
      <g>
        {/* Dashed vanishing eye contour */}
        <path
          d="M11 32 C18 21, 25 18, 32 18 C39 18, 46 21, 53 32 C46 43, 39 46, 32 46 C25 46, 18 43, 11 32 Z"
          strokeDasharray="4 3"
          opacity="0.75"
        />
        {/* Eclipsed crescent pupil */}
        <path
          d="M35 24 A8 8 0 1 0 35 40 A6 6 0 1 1 35 24 Z"
          fill="currentColor"
          fillOpacity="0.25"
        />
        {/* Veil slash */}
        <line x1="16" y1="48" x2="48" y2="16" opacity="0.85" />
      </g>
    ),
  },
};

export const ABILITY_LOGO_IDS: readonly string[] = Object.keys(ABILITY_LOGO_REGISTRY);

export function hasAbilityLogo(cardId: string): boolean {
  return Object.prototype.hasOwnProperty.call(ABILITY_LOGO_REGISTRY, cardId);
}

export function getAbilityLogoDefinition(cardId: string): AbilityLogoDefinition | undefined {
  return ABILITY_LOGO_REGISTRY[cardId];
}

export interface AbilityLogoProps {
  cardId: string;
  size?: number | string;
  color?: string;
  strokeWidth?: number;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
}

/**
 * Shared vector SVG ability-logo component used across all Grimoire cards,
 * loadout thumbnails, HUD hotbar slots, and the selected-card inspector.
 */
export const AbilityLogo: React.FC<AbilityLogoProps> = ({
  cardId,
  size = 40,
  color = 'currentColor',
  strokeWidth = 2.5,
  className,
  style,
  title,
}) => {
  const entry = ABILITY_LOGO_REGISTRY[cardId];
  const isFallback = !entry;

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      aria-label={title}
      data-ability-logo={cardId}
      data-fallback={isFallback ? 'true' : 'false'}
      className={className}
      style={{
        display: 'block',
        flexShrink: 0,
        color,
        ...style,
      }}
    >
      {entry ? (
        entry.renderGeometry()
      ) : (
        /* Clean geometric fallback only for unknown runtime IDs */
        <g opacity="0.7">
          <polygon points="32,12 52,32 32,52 12,32" />
          <circle cx="32" cy="32" r="5" fill="currentColor" fillOpacity="0.2" />
        </g>
      )}
    </svg>
  );
};

