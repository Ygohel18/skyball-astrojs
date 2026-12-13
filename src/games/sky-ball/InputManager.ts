export interface InputState {
  /** Combined digital + analog steering, -1..1 */
  axisX: number;
  axisZ: number; // -1 forward .. 1 back
  jumpQueued: boolean;
}

/** Keyboard + on-screen touch buttons + swipe steering. Listeners are bound once. */
export class InputManager {
  private keys = new Set<string>();
  private touch = { left: false, right: false, forward: false, back: false };
  private steerAnalog = 0;
  private jumpRequested = false;
  onPauseKey: (() => void) | null = null;
  onFirstTouch: (() => void) | null = null;
  private disposed = false;
  private swipePointerId: number | null = null;
  private swipeStartX = 0;

  constructor(private container: HTMLElement) {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    this.bindTouchButtons();
    this.bindSwipe();
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) e.preventDefault();
    if (code === 'Space' && !e.repeat) this.jumpRequested = true;
    if ((code === 'KeyP' || code === 'Escape') && !e.repeat) this.onPauseKey?.();
    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => { this.keys.delete(e.code); };

  private bindTouchButtons(): void {
    const bind = (id: string, key: keyof InputManager['touch']) => {
      const el = document.getElementById(id);
      if (!el) return;
      const set = (v: boolean) => (e: Event) => {
        e.preventDefault();
        this.touch[key] = v;
        el.classList.toggle('pressed', v);
        if (v) this.onFirstTouch?.();
      };
      el.addEventListener('pointerdown', set(true));
      el.addEventListener('pointerup', set(false));
      el.addEventListener('pointercancel', set(false));
      el.addEventListener('pointerleave', set(false));
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    bind('touch-left', 'left'); bind('touch-right', 'right');
    bind('touch-forward', 'forward'); bind('touch-back', 'back');
    const jump = document.getElementById('touch-jump');
    if (jump) {
      jump.addEventListener('pointerdown', (e) => { e.preventDefault(); this.jumpRequested = true; jump.classList.add('pressed'); this.onFirstTouch?.(); });
      const release = () => jump.classList.remove('pressed');
      jump.addEventListener('pointerup', release);
      jump.addEventListener('pointercancel', release);
      jump.addEventListener('pointerleave', release);
      jump.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  private bindSwipe(): void {
    // Horizontal drag on the canvas steers analogically (mouse + touch).
    this.container.addEventListener('pointerdown', (e) => {
      if (this.swipePointerId !== null) return;
      this.swipePointerId = e.pointerId;
      this.swipeStartX = e.clientX;
      this.container.setPointerCapture?.(e.pointerId);
    });
    this.container.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.swipePointerId) return;
      const dx = e.clientX - this.swipeStartX;
      this.steerAnalog = Math.max(-1, Math.min(1, dx / 90));
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.swipePointerId) { this.swipePointerId = null; this.steerAnalog = 0; }
    };
    this.container.addEventListener('pointerup', end);
    this.container.addEventListener('pointercancel', end);
  }

  read(): InputState {
    const k = this.keys;
    let axisX = this.steerAnalog;
    if (k.has('ArrowLeft') || k.has('KeyA') || this.touch.left) axisX -= 1;
    if (k.has('ArrowRight') || k.has('KeyD') || this.touch.right) axisX += 1;
    let axisZ = 0;
    if (k.has('ArrowUp') || k.has('KeyW') || this.touch.forward) axisZ -= 1;
    if (k.has('ArrowDown') || k.has('KeyS') || this.touch.back) axisZ += 1;
    const jumpQueued = this.jumpRequested;
    this.jumpRequested = false;
    return { axisX: Math.max(-1, Math.min(1, axisX)), axisZ, jumpQueued };
  }

  clearJump(): void { this.jumpRequested = false; }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
  }
}
