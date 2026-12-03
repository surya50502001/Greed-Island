import * as THREE from 'three';
import {
  CharacterLocomotionState,
  ClipResolution,
  resolveClipForState,
} from './CharacterStates';

export class CharacterAnimationController {
  private currentState: CharacterLocomotionState | null = null;
  private currentClipName: string | null = null;
  private currentReverse = false;
  private currentIsOneShot = false;
  private currentOneShotId = -1;
  private activeOneShotAction: THREE.AnimationAction | null = null;
  private activeOneShotState: CharacterLocomotionState | null = null;

  private boundMixer: THREE.AnimationMixer | null = null;
  private onOneShotFinishedCb: ((state: CharacterLocomotionState) => void) | null = null;

  private cachedActionsRef: Record<string, THREE.AnimationAction | null> | null = null;
  private cachedActiveCount = -1;
  private cachedAvailableClips: string[] = [];
  private readonly resolvedClipCache = new Map<CharacterLocomotionState, ClipResolution>();

  private readonly handleMixerFinished = (event: { action: THREE.AnimationAction }) => {
    if (
      this.activeOneShotAction &&
      event.action === this.activeOneShotAction &&
      this.activeOneShotState
    ) {
      const finishedState = this.activeOneShotState;
      this.activeOneShotAction = null;
      this.activeOneShotState = null;
      this.onOneShotFinishedCb?.(finishedState);
    }
  };

  public bindMixer(
    mixer: THREE.AnimationMixer,
    onOneShotFinished: (state: CharacterLocomotionState) => void
  ): void {
    if (this.boundMixer === mixer) {
      this.onOneShotFinishedCb = onOneShotFinished;
      return;
    }
    this.unbindMixer();
    this.boundMixer = mixer;
    this.onOneShotFinishedCb = onOneShotFinished;
    mixer.addEventListener('finished', this.handleMixerFinished);
  }

  public unbindMixer(): void {
    if (this.boundMixer) {
      this.boundMixer.removeEventListener('finished', this.handleMixerFinished);
      this.boundMixer = null;
    }
    this.onOneShotFinishedCb = null;
    this.activeOneShotAction = null;
    this.activeOneShotState = null;
  }

  public update(
    state: CharacterLocomotionState,
    horizSpeed: number,
    actions: Record<string, THREE.AnimationAction | null>,
    stateDuration?: number,
    oneShotId?: number
  ): void {
    let activeCount = 0;
    for (const k in actions) {
      if (actions[k]) activeCount++;
    }
    if (activeCount === 0) return;

    if (this.cachedActionsRef !== actions || this.cachedActiveCount !== activeCount) {
      if (this.cachedActionsRef !== actions) {
        // Mixer/scene swapped (e.g. Cid Shadow Sovereign costume swap) — force fresh clip playback
        this.currentClipName = null;
        this.currentState = null;
        this.activeOneShotAction = null;
        this.activeOneShotState = null;
      }
      this.cachedActionsRef = actions;
      this.cachedActiveCount = activeCount;
      this.cachedAvailableClips.length = 0;
      for (const k in actions) {
        if (actions[k]) this.cachedAvailableClips.push(k);
      }
      this.resolvedClipCache.clear();
    }

    let resolved = this.resolvedClipCache.get(state);
    if (!resolved) {
      resolved = resolveClipForState(state, this.cachedAvailableClips);
      this.resolvedClipCache.set(state, resolved);
    }
    if (!resolved.clipName) return;
    const nextAction = actions[resolved.clipName];
    if (!nextAction) return;

    const clipChanged = this.currentClipName !== resolved.clipName;
    const stateChanged = this.currentState !== state;
    const isOneShot = Boolean(resolved.loopOnce && resolved.isNativeClip);
    const reverse = Boolean(resolved.reverse);
    const retriggeredOneShot =
      isOneShot && oneShotId !== undefined && oneShotId !== this.currentOneShotId;

    // Update loop & clamp settings whenever logical state OR clip changes,
    // so looping states never stay clamped after a one-shot on a shared clip.
    if (clipChanged || stateChanged || retriggeredOneShot || this.currentIsOneShot !== isOneShot) {
      if (isOneShot) {
        nextAction.setLoop(THREE.LoopOnce, 1);
        nextAction.clampWhenFinished = true;
        this.activeOneShotAction = nextAction;
        this.activeOneShotState = state;
      } else {
        nextAction.setLoop(THREE.LoopRepeat, Infinity);
        nextAction.clampWhenFinished = false;
        nextAction.paused = false;
        this.activeOneShotAction = null;
        this.activeOneShotState = null;
      }
      this.currentIsOneShot = isOneShot;
    }

    // Crossfade & reset when the underlying clip changes, or when entering/re-triggering a one-shot.
    if (clipChanged || (isOneShot && (stateChanged || retriggeredOneShot))) {
      const prevAction = this.currentClipName ? actions[this.currentClipName] : null;
      const isFlight =
        state === 'FlightHover' ||
        state === 'FlightForward' ||
        state === 'FlightAscend' ||
        state === 'FlightDescend' ||
        state === 'FlightTakeoff' ||
        state === 'FlightLand';
      const isFastOneShot =
        state === 'JumpStart' ||
        state === 'HitReaction' ||
        state === 'ArcherDraw' ||
        state === 'ArcherRelease' ||
        state === 'Attack1' ||
        state === 'Attack2' ||
        state === 'Attack3' ||
        state === 'Attack4' ||
        state === 'Attack5' ||
        state === 'Attack6';
      const isSwordSlash = state === 'Attack';
      const blendDuration = isSwordSlash ? 0.08 : isFastOneShot ? 0.065 : isFlight ? 0.28 : 0.18;

      if (prevAction && prevAction !== nextAction) {
        prevAction.fadeOut(blendDuration);
      }

      nextAction.reset();
      nextAction.enabled = true;
      nextAction.setEffectiveWeight(1);

      if (reverse) {
        const dur = nextAction.getClip().duration;
        nextAction.time = dur > 0 ? dur : 0;
      }

      nextAction.fadeIn(blendDuration).play();
      this.currentClipName = resolved.clipName;
      if (isOneShot && oneShotId !== undefined) {
        this.currentOneShotId = oneShotId;
      }
    }

    this.currentState = state;
    this.currentReverse = reverse;

    // Guard negative timeScale playback against invalid/negative time positions
    if (reverse && !isOneShot) {
      const dur = nextAction.getClip().duration;
      if (dur > 0 && (nextAction.time <= 0 || nextAction.time > dur)) {
        nextAction.time = dur;
      }
    }

    // Match animation playback speed to ground movement speed or authored attack duration
    const isComboAttack =
      state === 'Attack' ||
      state === 'Attack1' ||
      state === 'Attack2' ||
      state === 'Attack3' ||
      state === 'Attack4' ||
      state === 'Attack5' ||
      state === 'Attack6';

    if (resolved.clipName === 'Walk') {
      const rate = THREE.MathUtils.clamp(horizSpeed / 4.6, 0.55, 1.4);
      nextAction.timeScale = this.currentReverse ? -rate : rate;
    } else if (resolved.clipName === 'CombatRun') {
      nextAction.timeScale = THREE.MathUtils.clamp(horizSpeed / 8.8, 0.82, 1.45);
    } else if (resolved.clipName === 'Run') {
      const rate = THREE.MathUtils.clamp(horizSpeed / 12.2, 0.85, 1.35);
      nextAction.timeScale = rate;
    } else if (resolved.clipName === 'StrafeLeft' || resolved.clipName === 'StrafeRight') {
      nextAction.timeScale = THREE.MathUtils.clamp(horizSpeed / 4.4, 0.65, 1.35);
    } else if (isComboAttack && stateDuration && stateDuration > 0) {
      const clipDur = nextAction.getClip().duration;
      nextAction.timeScale = clipDur > 0 ? clipDur / stateDuration : 1.0;
    } else if (state === 'ArcherDraw') {
      nextAction.timeScale = 1.85;
    } else {
      nextAction.timeScale = this.currentReverse ? -1.0 : 1.0;
    }
  }

  public getCurrentState(): CharacterLocomotionState | null {
    return this.currentState;
  }

  public dispose(actions: Record<string, THREE.AnimationAction | null>): void {
    this.unbindMixer();
    Object.values(actions).forEach((action) => {
      if (action) {
        action.stop();
        action.enabled = false;
      }
    });
    this.currentState = null;
    this.currentClipName = null;
    this.currentReverse = false;
    this.currentIsOneShot = false;
    this.currentOneShotId = -1;
    this.cachedActionsRef = null;
    this.cachedActiveCount = -1;
    this.cachedAvailableClips.length = 0;
    this.resolvedClipCache.clear();
  }
}
