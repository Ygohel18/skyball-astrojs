import * as THREE from 'three';
import type { CollectibleKind, PlatformKind } from './types';

export interface Platform {
  kind: PlatformKind;
  group: THREE.Group;
  w: number;
  d: number;
  topY: number;
  baseX: number;
  baseZ: number;
  angle: number;
  angleDelta: number;
  delta: THREE.Vector3;
  phase: number;
  speed: number;
  range: number;
  solid: boolean;
  stood: number;
  broken: boolean;
  fallVel: number;
  cycleT: number;
  checkpointHit: boolean;
  boostCooldown: number;
  fadeMat: THREE.MeshStandardMaterial | null;
  centerZ: number;
}

export type ObstacleKind = 'bar' | 'block' | 'hammer' | 'barrier';

export interface Obstacle {
  kind: ObstacleKind;
  platform: Platform;
  pivot: THREE.Group;
  head: THREE.Object3D | null;
  speed: number;
  phase: number;
  range: number;
  len: number;
  localZ: number;
}

export interface Collectible {
  kind: CollectibleKind;
  mesh: THREE.Mesh;
  baseY: number;
  phase: number;
  taken: boolean;
  value: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = THREE.MathUtils.clamp;

function starGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const outer = 0.52, inner = 0.23;
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false });
  geo.translate(0, 0, -0.08);
  return geo;
}

/** Endless procedural course: platforms, obstacles and collectibles, bounded around the player. */
export class PlatformGenerator {
  platforms: Platform[] = [];
  obstacles: Obstacle[] = [];
  collectibles: Collectible[] = [];
  private course = new THREE.Group();
  private nextEdgeZ = -5;
  private prevX = 0;
  private prevTopY = 0;
  private nextCheckpointAt = 380;
  private sinceObstacle = 0;

  private unitBox = new THREE.BoxGeometry(1, 1, 1);
  private coneGeo = new THREE.ConeGeometry(1, 1, 6);
  private cylGeo = new THREE.CylinderGeometry(1, 1, 1, 14);
  private gemGeo = new THREE.OctahedronGeometry(0.42);
  private starGeo = starGeometry();
  private torusGeo = new THREE.TorusGeometry(1, 0.09, 8, 28);

  private mat = {
    top: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }),
    slippery: new THREE.MeshStandardMaterial({ color: 0xaee6ff, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.94 }),
    breakable: new THREE.MeshStandardMaterial({ color: 0xc98a5e, roughness: 0.9 }),
    boostTop: new THREE.MeshStandardMaterial({ color: 0x3a4a6b, roughness: 0.5 }),
    rock: new THREE.MeshStandardMaterial({ color: 0x8a97a8, roughness: 1, flatShading: true }),
    trimBlue: new THREE.MeshStandardMaterial({ color: 0x63b8ff, roughness: 0.5 }),
    trimYellow: new THREE.MeshStandardMaterial({ color: 0xffb02e, roughness: 0.5 }),
    trimPurple: new THREE.MeshStandardMaterial({ color: 0x9d71ff, roughness: 0.5 }),
    trimRed: new THREE.MeshStandardMaterial({ color: 0xff5a5a, roughness: 0.5 }),
    trimIce: new THREE.MeshStandardMaterial({ color: 0x7fd4ff, roughness: 0.3 }),
    trimTeal: new THREE.MeshStandardMaterial({ color: 0x14c8a8, roughness: 0.5 }),
    trimGreen: new THREE.MeshStandardMaterial({ color: 0x2fe0a8, roughness: 0.45, emissive: 0x0d7a52 }),
    crack: new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 1 }),
    padRed: new THREE.MeshStandardMaterial({ color: 0xff4d4d, roughness: 0.45, emissive: 0x7a1010 }),
    chevron: new THREE.MeshStandardMaterial({ color: 0xffd84d, roughness: 0.4, emissive: 0x8a6500 }),
    pole: new THREE.MeshStandardMaterial({ color: 0x5a6b84, roughness: 0.6, metalness: 0.4 }),
    banner: new THREE.MeshStandardMaterial({ color: 0x2fe0a8, roughness: 0.6 }),
    ring: new THREE.MeshStandardMaterial({ color: 0x2fe0a8, roughness: 0.3, emissive: 0x12b981, emissiveIntensity: 0.9 }),
    obstacleRed: new THREE.MeshStandardMaterial({ color: 0xff5a5a, roughness: 0.5 }),
    obstacleDark: new THREE.MeshStandardMaterial({ color: 0x33415e, roughness: 0.55, metalness: 0.2 }),
    obstacleMetal: new THREE.MeshStandardMaterial({ color: 0xb8c4d4, roughness: 0.35, metalness: 0.7 }),
    gemBlue: new THREE.MeshStandardMaterial({ color: 0x3aa0ff, emissive: 0x1664c0, roughness: 0.2, metalness: 0.15, flatShading: true }),
    gemPurple: new THREE.MeshStandardMaterial({ color: 0x9d71ff, emissive: 0x5b2ee0, roughness: 0.2, metalness: 0.15, flatShading: true }),
    star: new THREE.MeshStandardMaterial({ color: 0xffd84d, emissive: 0xc78a00, roughness: 0.3, metalness: 0.55 }),
  };

  constructor(scene: THREE.Scene) {
    scene.add(this.course);
  }

  reset(): void {
    for (const p of this.platforms) {
      this.course.remove(p.group);
      p.fadeMat?.dispose();
    }
    for (const c of this.collectibles) c.mesh.parent?.remove(c.mesh);
    this.platforms = [];
    this.obstacles = [];
    this.collectibles = [];
    this.nextEdgeZ = -5;
    this.prevX = 0;
    this.prevTopY = 0;
    this.nextCheckpointAt = 380;
    this.sinceObstacle = 0;
    // Generous start island the ball spawns on.
    const start = this.makePlatform({ kind: 'standard', x: 0, topY: 0, z: 3, w: 9, d: 16, dist: 0 });
    this.platforms.push(start);
    this.course.add(start.group);
  }

  private box(mat: THREE.Material, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0): THREE.Mesh {
    const m = new THREE.Mesh(this.unitBox, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  private makePlatform(opts: { kind: PlatformKind; x: number; topY: number; z: number; w: number; d: number; dist: number }): Platform {
    const { kind, x, topY, z, w, d } = opts;
    const group = new THREE.Group();
    group.position.set(x, topY, z);

    let fadeMat: THREE.MeshStandardMaterial | null = null;
    let topMat: THREE.Material = this.mat.top;
    let trimMat: THREE.Material = this.mat.trimBlue;
    if (kind === 'slippery') { topMat = this.mat.slippery; trimMat = this.mat.trimIce; }
    else if (kind === 'breakable') { topMat = this.mat.breakable; trimMat = this.mat.crack; }
    else if (kind === 'boost') { topMat = this.mat.boostTop; trimMat = this.mat.trimYellow; }
    else if (kind === 'moving') trimMat = this.mat.trimYellow;
    else if (kind === 'bouncing') trimMat = this.mat.trimRed;
    else if (kind === 'rotating') trimMat = this.mat.trimTeal;
    else if (kind === 'checkpoint') trimMat = this.mat.trimGreen;
    else if (kind === 'disappearing') {
      fadeMat = new THREE.MeshStandardMaterial({ color: 0xb79aff, roughness: 0.4, transparent: true });
      topMat = fadeMat; trimMat = this.mat.trimPurple;
    }

    group.add(this.box(topMat, w, 0.8, d, 0, -0.4, 0));
    group.add(this.box(trimMat, w + 0.16, 0.14, d + 0.16, 0, -0.87, 0));

    // Floating-island rock underside.
    if (kind !== 'boost') {
      const rock = new THREE.Mesh(this.coneGeo, this.mat.rock);
      rock.scale.set(w * 0.42, 2.3, d * 0.42);
      rock.rotation.x = Math.PI;
      rock.position.y = -2.05;
      rock.receiveShadow = true;
      group.add(rock);
    }

    if (kind === 'bouncing') {
      const pad = new THREE.Mesh(this.cylGeo, this.mat.padRed);
      pad.scale.set(0.95, 0.28, 0.95); pad.position.y = 0.14;
      pad.castShadow = true; pad.receiveShadow = true;
      group.add(pad);
    } else if (kind === 'moving') {
      for (const s of [-1, 1]) {
        const stripe = this.box(this.mat.chevron, w * 0.7, 0.08, 0.32, 0, 0.04, s * (d / 2 - 0.45));
        stripe.castShadow = false;
        group.add(stripe);
      }
    } else if (kind === 'boost') {
      for (let i = 0; i < 2; i++) {
        const g = new THREE.Group();
        const l = this.box(this.mat.chevron, 0.95, 0.1, 0.3, -0.42, 0, 0); l.rotation.y = 0.65; l.castShadow = false;
        const r = this.box(this.mat.chevron, 0.95, 0.1, 0.3, 0.42, 0, 0); r.rotation.y = -0.65; r.castShadow = false;
        g.add(l, r);
        g.position.set(0, 0.06, -0.9 + i * 1.5);
        group.add(g);
      }
    } else if (kind === 'rotating') {
      const hub = new THREE.Mesh(this.cylGeo, this.mat.pole);
      hub.scale.set(0.32, 0.5, 0.32); hub.position.y = 0.25; hub.castShadow = true;
      group.add(hub);
      const arrow = this.box(this.mat.obstacleMetal, 0.5, 0.1, 1.5, 0, 0.05, -d / 2 + 1);
      arrow.castShadow = false;
      group.add(arrow);
    } else if (kind === 'breakable') {
      for (let i = 0; i < 3; i++) {
        const crack = this.box(this.mat.crack, rand(0.9, 1.7), 0.04, 0.12, rand(-w / 4, w / 4), 0.02, rand(-d / 4, d / 4));
        crack.rotation.y = rand(0, Math.PI);
        crack.castShadow = false;
        group.add(crack);
      }
    } else if (kind === 'checkpoint') {
      for (const s of [-1, 1]) {
        const pole = new THREE.Mesh(this.cylGeo, this.mat.pole);
        pole.scale.set(0.13, 2.4, 0.13);
        pole.position.set(s * (w / 2 - 0.35), 1.2, -d / 2 + 0.35);
        pole.castShadow = true;
        group.add(pole);
      }
      group.add(this.box(this.mat.banner, w - 0.4, 0.62, 0.1, 0, 2.1, -d / 2 + 0.35));
      group.add(this.box(this.mat.top, w - 1.1, 0.34, 0.12, 0, 2.1, -d / 2 + 0.35));
      const ring = new THREE.Mesh(this.torusGeo, this.mat.ring);
      ring.scale.setScalar(1.15);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.07;
      group.add(ring);
    } else if (kind === 'disappearing') {
      const stripe = this.box(this.mat.trimPurple, w * 0.6, 0.07, 0.4, 0, 0.04, 0);
      stripe.castShadow = false;
      group.add(stripe);
    }

    return {
      kind, group, w, d, topY,
      baseX: x, baseZ: z, angle: 0, angleDelta: 0,
      delta: new THREE.Vector3(), phase: rand(0, Math.PI * 2),
      speed: rand(0.7, 1.15), range: kind === 'moving' ? rand(1.6, 2.6) : rand(1.2, 2),
      solid: true, stood: 0, broken: false, fallVel: 0, cycleT: rand(0, 1.5),
      checkpointHit: false, boostCooldown: 0, fadeMat, centerZ: z,
    };
  }

  private pickKind(dist: number): PlatformKind {
    if (dist < 70) return 'standard';
    const pool: Array<[PlatformKind, number, number]> = [
      ['standard', 30, 0], ['narrow', 13, 70], ['moving', 12, 180], ['bouncing', 7, 200],
      ['breakable', 9, 250], ['disappearing', 8, 300], ['slippery', 8, 350], ['boost', 6, 400],
      ['rotating', 8, 450],
    ];
    const available = pool.filter(([, , min]) => dist >= min);
    const total = available.reduce((s, [, wgt]) => s + wgt, 0);
    let r = Math.random() * total;
    for (const [kind, wgt] of available) { r -= wgt; if (r <= 0) return kind; }
    return 'standard';
  }

  ensureAhead(ballZ: number): void {
    while (this.nextEdgeZ > ballZ - 150) this.generateNext();
  }

  private generateNext(): void {
    const dist = -this.nextEdgeZ;
    const difficulty = clamp(dist / 1600, 0, 1);
    const isCheckpoint = dist >= this.nextCheckpointAt;
    const kind: PlatformKind = isCheckpoint ? 'checkpoint' : this.pickKind(dist);
    if (isCheckpoint) this.nextCheckpointAt += rand(360, 460);

    let w = THREE.MathUtils.lerp(5.4, 3.6, difficulty);
    let d = THREE.MathUtils.lerp(5.6, 4.2, difficulty);
    if (kind === 'narrow') { w *= 0.62; d *= 0.8; }
    if (kind === 'checkpoint') { w = 6.8; d = 6.8; }
    if (kind === 'rotating') { w = Math.max(w, 4.4); d = Math.max(d, 4.4); }
    if (kind === 'boost') { w = Math.max(w, 4.2); d = Math.max(d, 5); }

    const gap = rand(2.0, 2.0 + 1.6 * difficulty + 0.9);
    const maxShift = Math.min(1.5 + difficulty * 1.5, 1.1 + gap * 0.55);
    let x = clamp(this.prevX + rand(-maxShift, maxShift), -6.5, 6.5);
    if (kind === 'checkpoint') x = clamp(this.prevX, -5, 5);
    const topY = isCheckpoint
      ? clamp(this.prevTopY + rand(-0.3, 0.3), -2.4, 4.5)
      : clamp(this.prevTopY + rand(-1.15, 1.3), -2.4, 4.5);
    const centerZ = this.nextEdgeZ - gap - d / 2;

    const platform = this.makePlatform({ kind, x, topY, z: centerZ, w, d, dist });
    this.platforms.push(platform);
    this.course.add(platform.group);

    // Gem line above the platform, or a bonus arc over the gap.
    if (Math.random() < 0.55 && kind !== 'checkpoint') {
      const gx = clamp(rand(-1, 1) * (w / 2 - 0.7), -(w / 2 - 0.7), w / 2 - 0.7);
      for (let i = -1; i <= 1; i++) {
        this.addCollectible(Math.random() < 0.12 ? 'purple' : 'blue', new THREE.Vector3(gx, 1.15, i * 1.25), platform.group);
      }
    } else if (dist > 120 && Math.random() < 0.4) {
      const kind2: CollectibleKind = Math.random() < 0.3 ? 'star' : 'blue';
      for (let i = 0; i < 3; i++) {
        const t = (i + 1) / 4;
        const z = THREE.MathUtils.lerp(this.nextEdgeZ, centerZ + d / 2, t);
        const px = THREE.MathUtils.lerp(this.prevX, x, t);
        const py = THREE.MathUtils.lerp(this.prevTopY, topY, t) + 1.1 + Math.sin(t * Math.PI) * 1.2;
        this.addCollectible(kind2, new THREE.Vector3(px, py - topY + topY, z), null, true);
      }
    }

    // Obstacles from ~120 m out, never on special platforms.
    this.sinceObstacle++;
    const obstacleOk = ['standard', 'narrow', 'slippery'].includes(kind);
    const chance = clamp(0.14 + difficulty * 0.22, 0.14, 0.38);
    if (dist > 120 && obstacleOk && this.sinceObstacle >= 2 && Math.random() < chance) {
      this.sinceObstacle = 0;
      this.addObstacle(platform);
    }

    this.nextEdgeZ = centerZ - d / 2;
    this.prevX = x;
    this.prevTopY = topY;
  }

  private addCollectible(kind: CollectibleKind, localPos: THREE.Vector3, parent: THREE.Group | null, worldPos = false): void {
    const geo = kind === 'star' ? this.starGeo : this.gemGeo;
    const mat = kind === 'star' ? this.mat.star : kind === 'purple' ? this.mat.gemPurple : this.mat.gemBlue;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    if (kind === 'star') mesh.scale.setScalar(1.35);
    if (worldPos) {
      mesh.position.copy(localPos);
      this.course.add(mesh);
    } else {
      mesh.position.copy(localPos);
      (parent ?? this.course).add(mesh);
    }
    this.collectibles.push({
      kind, mesh, baseY: localPos.y,
      phase: rand(0, Math.PI * 2), taken: false,
      value: kind === 'star' ? 10 : kind === 'purple' ? 5 : 1,
    });
  }

  private addObstacle(platform: Platform): void {
    const kinds: ObstacleKind[] = ['bar', 'block', 'barrier', 'hammer'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const pivot = new THREE.Group();
    let head: THREE.Object3D | null = null;
    const localZ = rand(-platform.d / 4, platform.d / 4);

    if (kind === 'bar') {
      const len = platform.w * 1.5;
      const bar = this.box(this.mat.obstacleRed, len, 0.45, 0.45, 0, 0.85, 0);
      const tipL = this.box(this.mat.obstacleDark, 0.5, 0.7, 0.55, -len / 2, 0.85, 0);
      const tipR = this.box(this.mat.obstacleDark, 0.5, 0.7, 0.55, len / 2, 0.85, 0);
      const hub = new THREE.Mesh(this.cylGeo, this.mat.obstacleMetal);
      hub.scale.set(0.3, 1.1, 0.3); hub.position.y = 0.55; hub.castShadow = true;
      pivot.add(bar, tipL, tipR, hub);
      pivot.position.set(0, 0, localZ);
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head: null, speed: rand(1.1, 1.9), phase: rand(0, 6.28), range: 0, len, localZ });
    } else if (kind === 'block') {
      const block = this.box(this.mat.obstacleDark, 1.25, 1.25, 1.25, 0, 0.63, 0);
      const stripe = this.box(this.mat.obstacleRed, 1.3, 0.3, 1.3, 0, 0.85, 0);
      pivot.add(block, stripe);
      pivot.position.set(0, 0, localZ);
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head: block, speed: rand(0.9, 1.5), phase: rand(0, 6.28), range: Math.max(0.8, platform.w / 2 - 0.9), len: 0, localZ });
    } else if (kind === 'barrier') {
      const side = Math.random() < 0.5 ? -1 : 1;
      const bw = platform.w * 0.58;
      const wall = this.box(this.mat.obstacleDark, bw, 1.6, 0.4, side * (platform.w / 2 - bw / 2), 0.8, localZ);
      const stripe = this.box(this.mat.obstacleRed, bw, 0.3, 0.44, side * (platform.w / 2 - bw / 2), 1.35, localZ);
      pivot.add(wall, stripe);
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head: wall, speed: 0, phase: 0, range: 0, len: 0, localZ });
    } else {
      // Hammer: swinging head on a pivot frame.
      const postL = this.box(this.mat.obstacleMetal, 0.22, 2.1, 0.22, -platform.w / 2 + 0.3, 1.05, localZ);
      const postR = this.box(this.mat.obstacleMetal, 0.22, 2.1, 0.22, platform.w / 2 - 0.3, 1.05, localZ);
      const cross = this.box(this.mat.obstacleMetal, platform.w - 0.4, 0.22, 0.22, 0, 2.1, localZ);
      platform.group.add(postL, postR, cross);
      const arm = this.box(this.mat.obstacleDark, 0.22, 1.5, 0.22, 0, -0.75, 0);
      const hammerHead = this.box(this.mat.obstacleRed, 0.95, 0.8, 0.8, 0, -1.6, 0);
      pivot.add(arm, hammerHead);
      pivot.position.set(0, 2.1, localZ);
      platform.group.add(pivot);
      head = hammerHead;
      this.obstacles.push({ kind, platform, pivot, head, speed: rand(1.4, 2.1), phase: rand(0, 6.28), range: 0.95, len: 0, localZ });
    }
  }

  /** Convert a world position into a platform's local frame (handles rotation). */
  toLocal(p: Platform, world: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    out.copy(world).sub(p.group.position);
    if (p.angle !== 0) {
      const c = Math.cos(-p.angle), s = Math.sin(-p.angle);
      const lx = out.x * c - out.z * s;
      const lz = out.x * s + out.z * c;
      out.x = lx; out.z = lz;
    }
    return out;
  }

  update(dt: number, time: number): void {
    for (const p of this.platforms) {
      const prevX = p.group.position.x, prevZ = p.group.position.z, prevY = p.group.position.y;
      if (p.kind === 'moving') {
        p.group.position.x = p.baseX + Math.sin(time * p.speed + p.phase) * p.range;
      }
      p.angleDelta = 0;
      if (p.kind === 'rotating') {
        const prevAngle = p.angle;
        p.angle = Math.sin(time * p.speed * 0.7 + p.phase) * 0.5;
        p.angleDelta = p.angle - prevAngle;
        p.group.rotation.y = p.angle;
      }
      if (p.kind === 'disappearing' && !p.broken) {
        p.cycleT += dt;
        const cyc = p.cycleT % 4.4;
        if (cyc < 2.4) {
          p.solid = true;
          if (p.fadeMat) { p.fadeMat.opacity = 1; p.group.visible = true; }
        } else if (cyc < 3.0) {
          p.solid = true;
          if (p.fadeMat) p.fadeMat.opacity = 0.45 + Math.sin(time * 26) * 0.25;
          p.group.visible = true;
        } else {
          p.solid = false;
          p.group.visible = false;
        }
      } else if (p.kind !== 'disappearing') {
        p.solid = !p.broken;
      }
      if (p.kind === 'breakable') {
        if (!p.broken && p.stood > 0.85) {
          p.broken = true; p.solid = false; p.fallVel = 0;
        }
        if (p.broken) {
          p.fallVel = Math.min(18, p.fallVel + 30 * dt);
          p.group.position.y -= p.fallVel * dt;
          p.group.rotation.x = Math.min(0.5, p.group.rotation.x + dt * 1.4);
        }
      }
      p.delta.set(p.group.position.x - prevX, p.group.position.y - prevY, p.group.position.z - prevZ);
      p.boostCooldown = Math.max(0, p.boostCooldown - dt);
      if (p.kind === 'checkpoint' && !p.checkpointHit) {
        const s = 1 + Math.sin(time * 3) * 0.06;
        p.group.children.forEach((ch) => { if (ch instanceof THREE.Mesh && ch.geometry === this.torusGeo) ch.scale.setScalar(1.15 * s); });
      }
    }

    for (const o of this.obstacles) {
      if (o.kind === 'bar') o.pivot.rotation.y = time * o.speed + o.phase;
      else if (o.kind === 'block') o.pivot.position.x = Math.sin(time * o.speed + o.phase) * o.range;
      else if (o.kind === 'hammer') o.pivot.rotation.z = Math.sin(time * o.speed + o.phase) * o.range;
    }

    for (const c of this.collectibles) {
      if (c.taken) continue;
      c.mesh.rotation.y += dt * 2.4;
      c.mesh.position.y = c.baseY + Math.sin(time * 2.6 + c.phase) * 0.16;
    }
  }

  cleanup(ballZ: number): void {
    const keepP: Platform[] = [];
    for (const p of this.platforms) {
      if (p.centerZ > ballZ + 32) {
        this.course.remove(p.group);
        p.fadeMat?.dispose();
        this.obstacles = this.obstacles.filter((o) => o.platform !== p);
      } else keepP.push(p);
    }
    this.platforms = keepP;
    this.collectibles = this.collectibles.filter((c) => {
      if (c.taken) return false;
      const wp = new THREE.Vector3();
      c.mesh.getWorldPosition(wp);
      if (wp.z > ballZ + 32) { c.mesh.parent?.remove(c.mesh); return false; }
      return true;
    });
  }

  /**
   * Returns a horizontal knockback vector when the ball overlaps an obstacle, else null.
   * The caller applies an invulnerability window so hits don't chain every frame.
   */
  collideObstacles(ballPos: THREE.Vector3, ballYBottom: number, knock: THREE.Vector3, tmp: THREE.Vector3): boolean {
    let hit = false;
    for (const o of this.obstacles) {
      const p = o.platform;
      if (!p.solid) continue;
      const local = this.toLocal(p, ballPos, tmp);
      if (Math.abs(local.x) > p.w / 2 + 14 || Math.abs(local.z) > p.d / 2 + 14) continue;
      const relY = ballPos.y - p.topY;
      if (relY < -0.4 || relY > 2.6) continue;
      if (o.kind === 'bar') {
        if (relY > 1.7) continue;
        const ang = p.angle + o.pivot.rotation.y;
        const dirX = Math.cos(ang), dirZ = -Math.sin(ang);
        const cx = p.group.position.x, cz = p.group.position.z;
        // Bar centre in world: platform centre + rotated local offset.
        const lox = 0, loz = o.localZ;
        const wx = cx + lox * Math.cos(p.angle) + loz * Math.sin(p.angle);
        const wz = cz - lox * Math.sin(p.angle) + loz * Math.cos(p.angle);
        const px = ballPos.x - wx, pz = ballPos.z - wz;
        const t = clamp(px * dirX + pz * dirZ, -o.len / 2, o.len / 2);
        const dx = px - dirX * t, dz = pz - dirZ * t;
        if (dx * dx + dz * dz < 0.95 * 0.95) {
          const d = Math.max(0.15, Math.hypot(dx, dz));
          knock.set((dx / d) * 9, 3.2, (dz / d) * 9 - 2);
          hit = true;
        }
      } else if (o.kind === 'block') {
        const bx = o.pivot.position.x, bz = o.localZ;
        if (relY < 1.7 && Math.abs(local.x - bx) < 1.15 && Math.abs(local.z - bz) < 1.15) {
          knock.set(Math.sign(local.x - bx || 0.1) * 8, 3, Math.sign(local.z - bz || 0.1) * 5);
          hit = true;
        }
      } else if (o.kind === 'barrier') {
        const wall = o.pivot.children[0];
        if (relY < 1.9 && Math.abs(local.z - o.localZ) < 0.75 && Math.abs(local.x - wall.position.x) < wall.scale.x / 2 + 0.45) {
          knock.set(0, 2.4, 6);
          hit = true;
        }
      } else if (o.kind === 'hammer') {
        if (o.head) {
          const hw = new THREE.Vector3();
          o.head.getWorldPosition(hw);
          const dx = ballPos.x - hw.x, dy = ballPos.y - hw.y, dz = ballPos.z - hw.z;
          if (dx * dx + dy * dy + dz * dz < 1.25 * 1.25) {
            const d = Math.max(0.2, Math.hypot(dx, dz));
            knock.set((dx / d) * 10, 3.5, (dz / d) * 10 - 2);
            hit = true;
          }
        }
      }
      if (hit) break;
    }
    void ballYBottom;
    return hit;
  }
}
