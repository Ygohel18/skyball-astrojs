export interface InputState {
  /** Combined digital + analog steering, -1..1 */
  axisX: number;
  axisZ: number; // -1 forward .. 1 back
  jumpQueued: boolean;
}

/**
 * Keyboard + floating touch joystick + JUMP button + swipe-anywhere steering.
 * The joystick is analog: drag direction/size maps straight to ball movement,
 * so the ball rolls exactly where the thumb points. Multi-touch supported:
 * one thumb on the joystick, another tapping JUMP.
 */
export class InputManager {
  private keys = new Set<string>();
  private joy = { x: 0, z: 0 };
  private joyPointerId: number | null = null;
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
    this.bindJoystick();
    this.bindJump();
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

  private bindJoystick(): void {
    const base = document.getElementById('joystick');
    const knob = document.getElementById('joystick-knob');
    if (!base || !knob) return;
    const MAX = 42; // px of knob travel = full deflection

    const setFromEvent = (e: PointerEvent) => {
      const r = base.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const len = Math.hypot(dx, dy);
      if (len > MAX) { dx = (dx / len) * MAX; dy = (dy / len) * MAX; }
      // Small dead zone so a resting thumb does not creep the ball.
      const dead = 6;
      this.joy.x = Math.abs(dx) < dead ? 0 : dx / MAX;
      this.joy.z = Math.abs(dy) < dead ? 0 : dy / MAX;
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };
    const reset = () => {
      this.joy.x = 0; this.joy.z = 0;
      this.joyPointerId = null;
      base.classList.remove('active');
      knob.style.transform = 'translate(-50%, -50%)';
    };

    base.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (this.joyPointerId !== null) return;
      this.joyPointerId = e.pointerId;
      base.classList.add('active');
      try { base.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      setFromEvent(e);
      this.onFirstTouch?.();
    });
    base.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.stopPropagation();
      setFromEvent(e);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.joyPointerId) { e.stopPropagation(); reset(); }
    };
    base.addEventListener('pointerup', end);
    base.addEventListener('pointercancel', end);
    base.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private bindJump(): void {
    const jump = document.getElementById('touch-jump');
    if (!jump) return;
    jump.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      this.jumpRequested = true;
      jump.classList.add('pressed');
      this.onFirstTouch?.();
    });
    const release = () => jump.classList.remove('pressed');
    jump.addEventListener('pointerup', release);
    jump.addEventListener('pointercancel', release);
    jump.addEventListener('pointerleave', release);
    jump.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private bindSwipe(): void {
    // Dragging anywhere else on the canvas steers analogically (mouse + touch).
    // Joystick / JUMP touches are excluded so the two never fight.
    const isControl = (e: PointerEvent) =>
      (e.target as HTMLElement | null)?.closest?.('#touch-controls') != null;
    this.container.addEventListener('pointerdown', (e) => {
      if (this.swipePointerId !== null || isControl(e)) return;
      this.swipePointerId = e.pointerId;
      this.swipeStartX = e.clientX;
      try { this.container.setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ }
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
    let axisX = this.steerAnalog + this.joy.x;
    if (k.has('ArrowLeft') || k.has('KeyA')) axisX -= 1;
    if (k.has('ArrowRight') || k.has('KeyD')) axisX += 1;
    let axisZ = this.joy.z;
    if (k.has('ArrowUp') || k.has('KeyW')) axisZ -= 1;
    if (k.has('ArrowDown') || k.has('KeyS')) axisZ += 1;
    const jumpQueued = this.jumpRequested;
    this.jumpRequested = false;
    return {
      axisX: Math.max(-1, Math.min(1, axisX)),
      axisZ: Math.max(-1, Math.min(1, axisZ)),
      jumpQueued,
    };
  }

  clearJump(): void { this.jumpRequested = false; }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
  }
}
