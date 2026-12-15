import * as THREE from 'three';

const MAX = 1500;
const BOX = 95;
const HEIGHT = 48;

/** Pooled continuous snowfall around the ball (recycled, count by graphics quality). */
export class SnowfallSystem {
  points: THREE.Points;
  private positions: Float32Array;
  private speeds: Float32Array;
  private phases: Float32Array;
  private time = 0;

  constructor(scene: THREE.Scene) {
    this.positions = new Float32Array(MAX * 3);
    this.speeds = new Float32Array(MAX);
    this.phases = new Float32Array(MAX);
    for (let i = 0; i < MAX; i++) {
      this.positions[i * 3] = (Math.random() - 0.5) * BOX;
      this.positions[i * 3 + 1] = Math.random() * HEIGHT - 10;
      this.positions[i * 3 + 2] = (Math.random() - 0.5) * BOX;
      this.speeds[i] = 2.2 + Math.random() * 2.6;
      this.phases[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.PointsMaterial({
      size: 0.42, map: tex, transparent: true, opacity: 0.92,
      depthWrite: false, sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.visible = false;
    scene.add(this.points);
  }

  setCount(quality: 'low' | 'medium' | 'high'): void {
    const n = quality === 'high' ? MAX : quality === 'medium' ? 800 : 350;
    this.points.geometry.setDrawRange(0, n);
  }

  update(dt: number, center: THREE.Vector3): void {
    if (!this.points.visible) return;
    this.time += dt;
    const range = this.points.geometry.drawRange.count === Infinity ? MAX : this.points.geometry.drawRange.count;
    const pos = this.positions;
    const yMin = center.y - 14;
    const yMax = center.y + HEIGHT - 14;
    for (let i = 0; i < range; i++) {
      const i3 = i * 3;
      pos[i3 + 1] -= this.speeds[i] * dt;
      pos[i3] += (Math.sin(this.time * 1.4 + this.phases[i]) * 0.9 + 0.55) * dt; // wind drift + sway
      pos[i3 + 2] += Math.cos(this.time * 1.1 + this.phases[i]) * 0.5 * dt;
      if (pos[i3 + 1] < yMin) pos[i3 + 1] = yMax;
      // Wrap around the ball's local box
      let dx = pos[i3] - center.x;
      if (dx > BOX / 2) pos[i3] -= BOX; else if (dx < -BOX / 2) pos[i3] += BOX;
      let dz = pos[i3 + 2] - center.z;
      if (dz > BOX / 2) pos[i3 + 2] -= BOX; else if (dz < -BOX / 2) pos[i3 + 2] += BOX;
    }
    (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }
}
