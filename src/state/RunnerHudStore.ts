export interface RaceResultEntry {
  readonly id: string;
  readonly name: string;
  readonly place: number;
  readonly finished: boolean;
  readonly finishTime: number;
  readonly isLocal: boolean;
}

export interface HudSnapshot {
  readonly loading: boolean;
  readonly countdown: number;
  readonly speedKmh: number;
  readonly gear: number;
  readonly boost: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly shield: number;
  readonly maxShield: number;
  readonly overshield: number;
  readonly heat: number;
  readonly overheated: boolean;
  readonly credits: number;
  readonly runCoins: number;
  readonly place: number;
  readonly total: number;
  readonly lap: number;
  readonly laps: number;
  readonly raceTime: number;
  readonly gadgetCdFrac: number;
  readonly weaponName: string;
  readonly gadgetName: string;
  readonly thrusterName: string;
  readonly armorName: string;
  readonly heroId: string;
  readonly trackName: string;
  readonly armoryOpen: boolean;
  readonly raceOver: boolean;
  readonly results: readonly RaceResultEntry[];
  readonly killFeed: readonly string[];
}

const INITIAL_HUD: HudSnapshot = {
  loading: true,
  countdown: 3,
  speedKmh: 0,
  gear: 0,
  boost: 100,
  hp: 100,
  maxHp: 100,
  shield: 25,
  maxShield: 25,
  overshield: 0,
  heat: 0,
  overheated: false,
  credits: 400,
  runCoins: 0,
  place: 1,
  total: 6,
  lap: 1,
  laps: 3,
  raceTime: 0,
  gadgetCdFrac: 0,
  weaponName: 'VX-9 Pulse Carbine',
  gadgetName: 'EMP Snap Mine',
  thrusterName: 'MK-1 Stock Jets',
  armorName: 'Composite Weave',
  heroId: 'rivet',
  trackName: 'MAIN CIRCUIT',
  armoryOpen: false,
  raceOver: false,
  results: [],
  killFeed: [],
};

export class RunnerHudStore {
  private snapshot: HudSnapshot = INITIAL_HUD;
  private readonly listeners = new Set<() => void>();

  getSnapshot = (): HudSnapshot => {
    return this.snapshot;
  };

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  publish(next: HudSnapshot): void {
    const prev = this.snapshot;
    if (
      prev.loading === next.loading &&
      prev.countdown === next.countdown &&
      prev.speedKmh === next.speedKmh &&
      prev.gear === next.gear &&
      prev.boost === next.boost &&
      prev.hp === next.hp &&
      prev.maxHp === next.maxHp &&
      prev.shield === next.shield &&
      prev.maxShield === next.maxShield &&
      prev.overshield === next.overshield &&
      prev.heat === next.heat &&
      prev.overheated === next.overheated &&
      prev.credits === next.credits &&
      prev.runCoins === next.runCoins &&
      prev.place === next.place &&
      prev.total === next.total &&
      prev.lap === next.lap &&
      prev.laps === next.laps &&
      prev.raceTime === next.raceTime &&
      prev.gadgetCdFrac === next.gadgetCdFrac &&
      prev.weaponName === next.weaponName &&
      prev.gadgetName === next.gadgetName &&
      prev.thrusterName === next.thrusterName &&
      prev.armorName === next.armorName &&
      prev.heroId === next.heroId &&
      prev.trackName === next.trackName &&
      prev.armoryOpen === next.armoryOpen &&
      prev.raceOver === next.raceOver &&
      prev.results.length === next.results.length &&
      prev.killFeed.length === next.killFeed.length &&
      (prev.killFeed.length === 0 || prev.killFeed[0] === next.killFeed[0])
    ) {
      return;
    }
    this.snapshot = next;
    this.listeners.forEach((fn) => fn());
  }
}

export const runnerHudStore = new RunnerHudStore();

