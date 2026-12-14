import * as THREE from 'three';

/** Smooth third-person follow camera with drag yaw, jump lift, boost FOV and shake. */
export class CameraController {
  private pos = new THREE.Vector3(0, 8, 11);
  private look = new THREE.Vector3(0, 1, 0);
  private shake = 0;
  yawOffset = 0;
  /** User camera sensitivity (settings), multiplies drag speed. */
  sensitivity = 1;
  private dragging = false;
  private lastX = 0;

  constructor(private camera: THREE.PerspectiveCamera, private dom: HTMLElement) {
    this.bindDrag();
  }

  private bindDrag(): void {
    this.dom.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') { this.dragging = true; this.lastX = e.clientX; }
    });
    this.dom.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.yawOffset = THREE.MathUtils.clamp(this.yawOffset + (e.clientX - this.lastX) * 0.004 * this.sensitivity, -0.9, 0.9);
      this.lastX = e.clientX;
    });
    const end = () => { this.dragging = false; };
    this.dom.addEventListener('pointerup', end);
    this.dom.addEventListener('pointercancel', end);
  }

  addShake(amount: number): void { this.shake = Math.min(0.5, this.shake + amount); }

  snap(targetPos: THREE.Vector3): void {
    this.pos.set(targetPos.x, targetPos.y + 8.6, targetPos.z + 12.8);
    this.look.copy(targetPos).add(new THREE.Vector3(0, 1, -4));
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  resetYaw(): void { this.yawOffset = 0; }

  update(dt: number, ballPos: THREE.Vector3, ballVelY: number, boostAmount: number, menuOrbit: boolean, time: number): void {
    if (menuOrbit) {
      const a = time * 0.35;
      const desired = new THREE.Vector3(ballPos.x + Math.sin(a) * 6.4, ballPos.y + 2.3, ballPos.z + Math.cos(a) * 6.4);
      this.pos.lerp(desired, 1 - Math.exp(-dt * 2.5));
      this.look.lerp(new THREE.Vector3(ballPos.x, ballPos.y + 0.8, ballPos.z), 1 - Math.exp(-dt * 4));
    } else {
      const lift = Math.max(0, ballVelY) * 0.12;
      // Further back and higher with a narrower lens: parallel runway edges stay
      // parallel-looking, the foreground does not balloon into a triangle.
      const off = new THREE.Vector3(0, 8.6 + lift, 12.8).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yawOffset);
      const desired = new THREE.Vector3(ballPos.x + off.x, Math.max(ballPos.y + off.y, 2.2), ballPos.z + off.z);
      this.pos.lerp(desired, 1 - Math.exp(-dt * 5.5));
      const lookTarget = new THREE.Vector3(ballPos.x * 0.92, ballPos.y + 1.1, ballPos.z - 6.5 - boostAmount * 3);
      this.look.lerp(lookTarget, 1 - Math.exp(-dt * 7));
      // Ease the drag yaw back to centre so upcoming obstacles stay readable.
      this.yawOffset *= Math.exp(-dt * 0.35);
    }
    this.shake = Math.max(0, this.shake - dt * 1.6);
    const sx = (Math.random() - 0.5) * this.shake * 0.5;
    const sy = (Math.random() - 0.5) * this.shake * 0.5;
    this.camera.position.set(this.pos.x + sx, this.pos.y + sy, this.pos.z);
    this.camera.lookAt(this.look.x + sx * 0.5, this.look.y + sy * 0.5, this.look.z);
    const targetFov = 58 + boostAmount * 12;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
    }
  }
}
