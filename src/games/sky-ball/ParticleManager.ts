import * as THREE from 'three';

const MAX = 500;

/** Pooled THREE.Points particle system — zero allocation during bursts after init. */
export class ParticleManager {
  points: THREE.Points;
  private positions: Float32Array;
  private colors: Float32Array;
  private velocities: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    this.positions = new Float32Array(MAX * 3);
    this.colors = new Float32Array(MAX * 3);
    this.velocities = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    this.maxLife = new Float32Array(MAX).fill(1);
    for (let i = 0; i < MAX; i++) this.positions[i * 3 + 1] = -9999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.22, vertexColors: true, transparent: true, opacity: 0.95,
      depthWrite: false, sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  burst(pos: THREE.Vector3, color: THREE.ColorRepresentation, count: number, speed = 3.2, lifeTime = 0.55, upBias = 2.2): void {
    const c = new THREE.Color(color);
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % MAX;
      const i3 = i * 3;
      this.positions[i3] = pos.x; this.positions[i3 + 1] = pos.y; this.positions[i3 + 2] = pos.z;
      const theta = Math.random() * Math.PI * 2;
      const r = (0.3 + Math.random() * 0.7) * speed;
      this.velocities[i3] = Math.cos(theta) * r;
      this.velocities[i3 + 1] = Math.random() * upBias + 0.6;
      this.velocities[i3 + 2] = Math.sin(theta) * r;
      const shade = 0.8 + Math.random() * 0.35;
      this.colors[i3] = c.r * shade; this.colors[i3 + 1] = c.g * shade; this.colors[i3 + 2] = c.b * shade;
      this.life[i] = lifeTime * (0.6 + Math.random() * 0.6);
      this.maxLife[i] = this.life[i];
    }
    (this.points.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  update(dt: number): void {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const i3 = i * 3;
      if (this.life[i] <= 0) { this.positions[i3 + 1] = -9999; continue; }
      this.velocities[i3 + 1] -= 7 * dt;
      this.positions[i3] += this.velocities[i3] * dt;
      this.positions[i3 + 1] += this.velocities[i3 + 1] * dt;
      this.positions[i3 + 2] += this.velocities[i3 + 2] * dt;
    }
    (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }
}
