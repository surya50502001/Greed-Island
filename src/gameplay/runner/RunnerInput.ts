import { RunnerIntent } from '../../entities/CyborgRunner';

export interface RunnerUiCallbacks {
  onHeroSelect?: (heroIndex: number) => void;
  onToggleArmory?: () => void;
  onClosePanels?: () => void;
  onToggleHelp?: () => void;
  onRestart?: () => void;
}

export class RunnerInput {
  private readonly callbacks: RunnerUiCallbacks;
  private readonly held = new Set<string>();
  private mouseFire = false;

  private pendingLaneDir: -1 | 0 | 1 = 0;
  private pendingJump = false;
  private pendingSlide = false;
  private pendingDodge = false;
  private pendingMelee = false;
  private pendingGadget = false;
  private pendingGearUp = false;
  private pendingGearDown = false;

  private canvasEl: HTMLElement | null = null;

  constructor(callbacks: RunnerUiCallbacks = {}) {
    this.callbacks = callbacks;
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('blur', this.handleBlur);
  }

  attachCanvas(el: HTMLElement | null): void {
    if (this.canvasEl) {
      this.canvasEl.removeEventListener('contextmenu', this.handleContextMenu);
    }
    this.canvasEl = el;
    if (this.canvasEl) {
      this.canvasEl.addEventListener('contextmenu', this.handleContextMenu);
    }
  }

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleBlur = (): void => {
    this.held.clear();
    this.mouseFire = false;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (e.repeat) {
      this.held.add(code);
      return;
    }
    this.held.add(code);

    if (code === 'KeyA' || code === 'ArrowLeft') {
      this.pendingLaneDir = -1;
    } else if (code === 'KeyD' || code === 'ArrowRight') {
      this.pendingLaneDir = 1;
    } else if (code === 'KeyW' || code === 'ArrowUp') {
      this.pendingJump = true;
    } else if (code === 'KeyS' || code === 'ArrowDown') {
      this.pendingSlide = true;
    } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
      this.pendingDodge = true;
    } else if (code === 'KeyE') {
      this.pendingGearUp = true;
    } else if (code === 'KeyQ') {
      this.pendingGearDown = true;
    } else if (code === 'KeyK') {
      this.pendingMelee = true;
    } else if (code === 'KeyF') {
      this.pendingGadget = true;
    } else if (code === 'Digit1') {
      this.callbacks.onHeroSelect?.(0);
    } else if (code === 'Digit2') {
      this.callbacks.onHeroSelect?.(1);
    } else if (code === 'Digit3') {
      this.callbacks.onHeroSelect?.(2);
    } else if (code === 'Digit4') {
      this.callbacks.onHeroSelect?.(3);
    } else if (code === 'KeyB') {
      this.callbacks.onToggleArmory?.();
    } else if (code === 'Escape') {
      this.callbacks.onClosePanels?.();
    } else if (code === 'KeyH') {
      this.callbacks.onToggleHelp?.();
    } else if (code === 'KeyR') {
      this.callbacks.onRestart?.();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('.runner-ui-interactive')) return;
    if (e.button === 0) {
      this.mouseFire = true;
    } else if (e.button === 2) {
      this.pendingMelee = true;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseFire = false;
    }
  };

  consumeIntent(out: RunnerIntent): void {
    out.laneDir = this.pendingLaneDir;
    out.jump = this.pendingJump;
    out.slide = this.pendingSlide;
    out.dodge = this.pendingDodge;
    out.melee = this.pendingMelee;
    out.gadget = this.pendingGadget;
    out.gearUp = this.pendingGearUp;
    out.gearDown = this.pendingGearDown;

    out.boostHeld = this.held.has('Space');
    out.fireHeld = this.held.has('KeyJ') || this.mouseFire;
    out.sprintHeld = this.held.has('KeyC') || this.held.has('ControlLeft');

    this.pendingLaneDir = 0;
    this.pendingJump = false;
    this.pendingSlide = false;
    this.pendingDodge = false;
    this.pendingMelee = false;
    this.pendingGadget = false;
    this.pendingGearUp = false;
    this.pendingGearDown = false;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('blur', this.handleBlur);
    if (this.canvasEl) {
      this.canvasEl.removeEventListener('contextmenu', this.handleContextMenu);
      this.canvasEl = null;
    }
  }
}

