import * as THREE from 'three';
import { biomeIndexAt, type CollectibleKind, type PlatformKind } from './types';

export interface Platform {
  kind: PlatformKind;
  group: THREE.Group;
  w: number;
  d: number;
  /** Centre height; surface height varies linearly yFront (far end) -> yBack (near end). */
  topY: number;
  yFront: number;
  yBack: number;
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

/** The one and only track width. Constant from start to horizon — never tapered. */
export const TRACK_WIDTH = 7;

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
  private sphereGeo = new THREE.SphereGeometry(1, 10, 8);
  private icosaGeo = new THREE.IcosahedronGeometry(1, 0);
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

  private propMatCache = new Map<string, THREE.MeshStandardMaterial>();

  private propMat(color: number, emissive = 0): THREE.MeshStandardMaterial {
    const key = `${color}-${emissive}`;
    let m = this.propMatCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, emissive, emissiveIntensity: emissive ? 0.9 : 0 });
      this.propMatCache.set(key, m);
    }
    return m;
  }

  /** THE runway: a single continuous rectangular mesh. No segments, no taper, no joints. */
  runway: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    scene.add(this.course);
    const topMat = new THREE.MeshStandardMaterial({ color: 0xf7f2e7, roughness: 0.55 });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0xd9e4ef, roughness: 0.6 });
    const bottomMat = new THREE.MeshStandardMaterial({ color: 0xaebdcb, roughness: 0.8 });
    // BoxGeometry material order: +x, -x, +y (top), -y (bottom), +z, -z.
    this.runway = new THREE.Mesh(
      new THREE.BoxGeometry(TRACK_WIDTH, 0.9, 400),
      [sideMat, sideMat, topMat, bottomMat, sideMat, sideMat],
    );
    this.runway.position.set(0, -0.45, -104);
    this.runway.castShadow = true;
    this.runway.receiveShadow = true;
    scene.add(this.runway);
  }

  /** Slide the single runway mesh along the ball so its ends stay beyond the fog. */
  followRunway(ballZ: number): void {
    this.runway.position.z = ballZ - 110;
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
    const start = this.makePlatform({ kind: 'standard', x: 0, topY: 0, z: 3, w: TRACK_WIDTH, d: 16, dist: 0 });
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

  private makePlatform(opts: { kind: PlatformKind; x: number; topY: number; z: number; w: number; d: number; dist: number; biomeIdx?: number; yFront?: number; yBack?: number }): Platform {
    const { kind, x, topY, z, w, d } = opts;
    const biomeIdx = opts.biomeIdx ?? biomeIndexAt(opts.dist);
    const yFront = opts.yFront ?? topY;
    const yBack = opts.yBack ?? topY;
    const group = new THREE.Group();
    group.position.set(x, topY, z);
    // No pitch, no per-segment slab: the visible track is the single runway mesh
    // (see constructor). A platform group carries only gameplay state plus, for
    // special sections, a thin surface overlay/decor sitting flush on that runway.

    let fadeMat: THREE.MeshStandardMaterial | null = null;
    if (kind === 'disappearing') {
      fadeMat = new THREE.MeshStandardMaterial({ color: 0xb79aff, roughness: 0.4, transparent: true });
    }

    // Biome side prop on a mini floating islet beside the track.
    if (kind !== 'checkpoint' && Math.random() < 0.5) {
      this.addBiomeProp(group, biomeIdx, w, d);
    }

    if (kind === 'slippery') {
      const ice = this.box(this.mat.slippery, w, 0.05, d, 0, 0.025, 0);
      ice.castShadow = false;
      group.add(ice);
    } else if (kind === 'bouncing') {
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
      const slab = this.box(this.mat.breakable, w, 0.05, d, 0, 0.025, 0);
      slab.castShadow = false;
      group.add(slab);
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
      group.add(this.box(this.propMat(0xffffff), w - 1.1, 0.34, 0.12, 0, 2.1, -d / 2 + 0.35));
      const ring = new THREE.Mesh(this.torusGeo, this.mat.ring);
      ring.scale.setScalar(1.15);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.07;
      group.add(ring);
    } else if (kind === 'disappearing') {
      // Surface overlay only (the runway itself never has holes in its geometry);
      // it blinks/vanishes in sync with the hitbox solid state in update().
      const overlay = this.box(fadeMat ?? this.mat.trimPurple, w, 0.05, d, 0, 0.03, 0);
      overlay.castShadow = false;
      group.add(overlay);
      const stripe = this.box(this.mat.trimPurple, w * 0.6, 0.07, 0.4, 0, 0.06, 0);
      stripe.castShadow = false;
      group.add(stripe);
    }

    return {
      kind, group, w, d, topY, yFront, yBack,
      baseX: x, baseZ: z, angle: 0, angleDelta: 0,
      delta: new THREE.Vector3(), phase: rand(0, Math.PI * 2),
      speed: rand(0.7, 1.15), range: kind === 'moving' ? rand(0.5, 0.9) : rand(1.2, 2),
      solid: true, stood: 0, broken: false, fallVel: 0, cycleT: rand(0, 1.5),
      checkpointHit: false, boostCooldown: 0, fadeMat, centerZ: z,
    };
  }

  /** Decorative biome prop on a mini islet floating beside the track. */
  private addBiomeProp(group: THREE.Group, biomeIdx: number, w: number, d: number): void {
    const side = Math.random() < 0.5 ? -1 : 1;
    const px = side * (w / 2 + rand(1.2, 2.4));
    const pz = rand(-d / 3, d / 3);
    const base = new THREE.Group();
    base.position.set(px, -1.15, pz);

    const disc = new THREE.Mesh(this.cylGeo, this.propMat(biomeIdx === 1 ? 0xe8c48a : biomeIdx === 4 ? 0x4a4038 : 0x8a97a8));
    disc.scale.set(rand(1.1, 1.7), 0.35, rand(1.1, 1.7));
    disc.receiveShadow = true;
    const rock = new THREE.Mesh(this.coneGeo, this.propMat(0x7d7468));
    rock.scale.set(1.3, 1.8, 1.3);
    rock.rotation.x = Math.PI;
    rock.position.y = -1.0;
    base.add(disc, rock);

    const addMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number, rx = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(sx, sy, sz);
      m.position.set(x, y, z);
      m.rotation.x = rx;
      m.castShadow = true;
      base.add(m);
      return m;
    };

    if (biomeIdx === 1) {
      // Desert cactus.
      const green = this.propMat(0x2f9e4f);
      addMesh(this.cylGeo, green, 0.34, 1.7, 0.34, 0, 1.0, 0);
      addMesh(this.sphereGeo, green, 0.34, 0.34, 0.34, 0, 1.85, 0);
      addMesh(this.cylGeo, green, 0.2, 0.7, 0.2, 0.55, 1.15, 0);
      addMesh(this.cylGeo, green, 0.2, 0.55, 0.2, -0.5, 0.95, 0);
    } else if (biomeIdx === 2) {
      // Snowy pine.
      addMesh(this.cylGeo, this.propMat(0x7a5230), 0.22, 1.0, 0.22, 0, 0.6, 0);
      addMesh(this.coneGeo, this.propMat(0x2e7d5b), 1.15, 1.7, 1.15, 0, 1.7, 0);
      addMesh(this.coneGeo, this.propMat(0xffffff), 0.75, 1.25, 0.75, 0, 2.55, 0);
    } else if (biomeIdx === 3) {
      // Palm-ish jungle tree.
      const trunk = addMesh(this.cylGeo, this.propMat(0x8a6238), 0.24, 2.0, 0.24, 0, 1.1, 0);
      trunk.rotation.z = 0.22;
      addMesh(this.coneGeo, this.propMat(0x2f9e4f), 1.5, 0.7, 1.5, 0.35, 2.3, 0, Math.PI);
      addMesh(this.icosaGeo, this.propMat(0x3cb371), 0.75, 0.6, 0.75, -0.7, 0.35, 0.4);
    } else if (biomeIdx === 4) {
      // Volcanic rock + glowing crystal.
      addMesh(this.coneGeo, this.propMat(0x3a3230), 0.9, 1.6, 0.9, 0, 0.8, 0);
      const crystal = addMesh(this.gemGeo, this.propMat(0xff7a3c, 0xcc4400), 0.55, 1.5, 0.55, 0.55, 0.75, 0.2);
      crystal.rotation.z = 0.35;
    } else if (biomeIdx === 5) {
      // Neon crystal cluster.
      const c1 = addMesh(this.gemGeo, this.propMat(0x9d71ff, 0x5b2ee0), 0.7, 1.9, 0.7, 0, 1.0, 0);
      c1.rotation.z = 0.18;
      const c2 = addMesh(this.gemGeo, this.propMat(0x19e3ff, 0x0a7d99), 0.5, 1.3, 0.5, 0.65, 0.7, 0.25);
      c2.rotation.z = -0.3;
    } else {
      // Meadow tree + bush.
      addMesh(this.cylGeo, this.propMat(0x7a5230), 0.24, 1.3, 0.24, 0, 0.75, 0);
      addMesh(this.icosaGeo, this.propMat(0x3cb371), 1.05, 1.25, 1.05, 0, 1.95, 0);
      addMesh(this.icosaGeo, this.propMat(0x5cc86e), 0.5, 0.42, 0.5, 0.75, 0.35, 0.3);
    }
    group.add(base);
  }

  private pickKind(dist: number, biomeIdx = 0): PlatformKind {
    if (dist < 70) return 'standard';
    const pool: Array<[PlatformKind, number, number]> = [
      ['standard', 34, 0], ['narrow', 10, 70], ['moving', 8, 180], ['bouncing', 6, 200],
      ['breakable', 6, 250], ['disappearing', 5, 300], ['slippery', 6, 350], ['boost', 7, 400],
      ['rotating', 6, 450],
    ];
    // Each biome flavours the track sections it contains.
    const bump = (k: PlatformKind, wgt: number) => {
      const e = pool.find(([name]) => name === k);
      if (e) e[1] = wgt;
    };
    if (biomeIdx === 1) { bump('bouncing', 12); bump('narrow', 16); } // desert: dunes + tight straights
    else if (biomeIdx === 2) { bump('slippery', 22); bump('standard', 24); } // snow: ice slides
    else if (biomeIdx === 3) { bump('rotating', 13); bump('moving', 14); } // jungle: twisting sections
    else if (biomeIdx === 4) { bump('breakable', 15); bump('boost', 11); } // volcano: crumbly rock + launches
    else if (biomeIdx === 5) { bump('disappearing', 13); bump('rotating', 12); } // neon: vanishing light tracks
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
    const biomeIdx = biomeIndexAt(dist);
    const kind: PlatformKind = isCheckpoint ? 'checkpoint' : this.pickKind(dist, biomeIdx);
    if (isCheckpoint) this.nextCheckpointAt += rand(360, 460);

    // One straight, flat runway: constant width, centreline x = 0, height 0, no gaps.
    // Segment length here is only a gameplay spawn cadence — nothing visible is built per segment.
    const w = TRACK_WIDTH;
    const d = kind === 'checkpoint' ? 14 : rand(10, 14);
    const x = 0;
    const yBack = 0;
    const yFront = 0;
    const topY = 0;
    const centerZ = this.nextEdgeZ - d / 2;

    const platform = this.makePlatform({ kind, x, topY, z: centerZ, w, d, dist, biomeIdx, yFront, yBack });
    this.platforms.push(platform);
    this.course.add(platform.group);

    // Gem line along the runway.
    if (Math.random() < 0.55 && kind !== 'checkpoint') {
      const gx = clamp(rand(-1, 1) * (w / 2 - 0.8), -(w / 2 - 0.8), w / 2 - 0.8);
      for (let i = -1; i <= 1; i++) {
        this.addCollectible(Math.random() < 0.12 ? 'purple' : 'blue', new THREE.Vector3(gx, 1.15, i * 2.2), platform.group);
      }
    }

    // Obstacles from ~120 m out, never on special platforms.
    this.sinceObstacle++;
    const obstacleOk = ['standard', 'narrow', 'slippery'].includes(kind);
    const chance = clamp(0.2 + difficulty * 0.2, 0.2, 0.42);
    if (dist > 120 && obstacleOk && this.sinceObstacle >= 2 && Math.random() < chance) {
      this.sinceObstacle = 0;
      this.addObstacle(platform);
    }

    this.nextEdgeZ = centerZ - d / 2;
    this.prevX = x;
    this.prevTopY = 0;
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

  /** Surface height of a (possibly pitched) segment at a world z. Linear yFront -> yBack. */
  surfaceY(p: Platform, worldZ: number): number {
    const frontZ = p.baseZ - p.d / 2;
    const t = clamp((worldZ - frontZ) / p.d, 0, 1);
    return p.yFront + (p.yBack - p.yFront) * t;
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

  update(dt: number, time: number, ballZ?: number): void {
    if (ballZ !== undefined) this.followRunway(ballZ);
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
      const relY = ballPos.y - this.surfaceY(p, ballPos.z);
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
