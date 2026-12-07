export interface RunnerNetSnapshot {
  id: number;
  tick: number;
  heroId: string;
  trackId: number;
  s: number;
  laneX: number;
  height: number;
  speed: number;
  hp: number;
  shield: number;
  flags: number;
}

export interface RunnerNetTransport {
  sendLocal(snap: RunnerNetSnapshot): void;
  onRemote(cb: (snap: RunnerNetSnapshot) => void): () => void;
}

export function createEmptyNetSnapshot(): RunnerNetSnapshot {
  return {
    id: 0,
    tick: 0,
    heroId: 'rivet',
    trackId: 0,
    s: 0,
    laneX: 0,
    height: 0,
    speed: 0,
    hp: 100,
    shield: 25,
    flags: 0,
  };
}

/**
 * In-memory transport hook ready to bridge into SignalR / WebRTC / WebSockets.
 */
export class LoopbackTransport implements RunnerNetTransport {
  private readonly listeners = new Set<(snap: RunnerNetSnapshot) => void>();
  lastSent: RunnerNetSnapshot | null = null;

  sendLocal(snap: RunnerNetSnapshot): void {
    this.lastSent = { ...snap };
  }

  emitRemote(snap: RunnerNetSnapshot): void {
    this.listeners.forEach((cb) => cb(snap));
  }

  onRemote(cb: (snap: RunnerNetSnapshot) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }
}

