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

export type ObstacleKind = 'bar' | 'block' | 'hammer' | 'barrier' | 'spikeball' | 'cone';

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

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function trackTopTexture(): THREE.CanvasTexture {
  const tex = canvasTexture(256, 256, (ctx) => {
    const base = ctx.createLinearGradient(0, 0, 256, 0);
    base.addColorStop(0, '#f3e7cf');
    base.addColorStop(0.18, '#faf3e3');
    base.addColorStop(0.5, '#fffaf0');
    base.addColorStop(0.82, '#faf3e3');
    base.addColorStop(1, '#f3e7cf');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = `rgba(160,145,110,${Math.random() * 0.05})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    // Soft bevel shading toward both edges.
    const edgeL = ctx.createLinearGradient(0, 0, 34, 0);
    edgeL.addColorStop(0, 'rgba(90,110,140,0.22)'); edgeL.addColorStop(1, 'rgba(90,110,140,0)');
    ctx.fillStyle = edgeL; ctx.fillRect(0, 0, 34, 256);
    const edgeR = ctx.createLinearGradient(256, 0, 222, 0);
    edgeR.addColorStop(0, 'rgba(90,110,140,0.22)'); edgeR.addColorStop(1, 'rgba(90,110,140,0)');
    ctx.fillStyle = edgeR; ctx.fillRect(222, 0, 34, 256);
    // Tile seams across the track.
    ctx.fillStyle = 'rgba(140,125,95,0.38)';
    ctx.fillRect(0, 0, 256, 4);
    ctx.fillStyle = 'rgba(140,125,95,0.14)';
    ctx.fillRect(0, 128, 256, 2);
    ctx.fillRect(85, 0, 2, 256);
    ctx.fillRect(170, 0, 2, 256);
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 80);
  return tex;
}

function trackSideTexture(): THREE.CanvasTexture {
  const tex = canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#cfe0f2'; ctx.fillRect(0, 0, w, h * 0.2);
    ctx.fillStyle = '#1685f9'; ctx.fillRect(0, h * 0.2, w, h * 0.08);
    ctx.fillStyle = '#d9e4ef'; ctx.fillRect(0, h * 0.28, w, h * 0.42);
    ctx.fillStyle = '#aebdcb'; ctx.fillRect(0, h * 0.7, w, h * 0.3);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let x = 0; x < w; x += 32) ctx.fillRect(x, h * 0.28, 2, h * 0.42);
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(60, 1);
  return tex;
}

function stripeArmTexture(): THREE.CanvasTexture {
  const tex = canvasTexture(64, 128, (ctx) => {
    for (let y = 0; y < 128; y += 32) {
      ctx.fillStyle = '#e8302e'; ctx.fillRect(0, y, 64, 16);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, y + 16, 64, 16);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  return tex;
}

function stripeWallTexture(): THREE.CanvasTexture {
  const tex = canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 128, 128);
    ctx.save();
    ctx.translate(64, 64); ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = '#e8302e';
    for (let x = -160; x < 160; x += 48) ctx.fillRect(x, -160, 24, 320);
    ctx.restore();
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

function chevronTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(49,223,255,0.95)';
    ctx.lineWidth = 26;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(49,223,255,0.9)';
    ctx.shadowBlur = 18;
    for (const y of [150, 84]) {
      ctx.beginPath();
      ctx.moveTo(38, y + 52);
      ctx.lineTo(128, y - 28);
      ctx.lineTo(218, y + 52);
      ctx.stroke();
    }
  });
}

function checkpointSignTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 164, (ctx) => {
    ctx.clearRect(0, 0, 512, 164);
    ctx.beginPath();
    ctx.roundRect(8, 8, 496, 148, 42);
    ctx.fillStyle = '#1685f9';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    // Checkered flag badge.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.roundRect(28, 38, 88, 88, 16); ctx.fill();
    const cell = 22;
    ctx.fillStyle = '#14243d';
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      if ((r + c) % 2 === 0) ctx.fillRect(28 + c * cell, 38 + r * cell, cell, cell);
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 52px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CHECKPOINT', 316, 86);
  });
}

function flagTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 192, (ctx) => {
    ctx.fillStyle = '#8b3dff';
    ctx.fillRect(0, 0, 128, 192);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const y of [78, 128]) {
      ctx.beginPath();
      ctx.moveTo(26, y + 22);
      ctx.lineTo(64, y - 18);
      ctx.lineTo(102, y + 22);
      ctx.stroke();
    }
  });
}

function gemGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0, -0.48),
    new THREE.Vector2(0.30, -0.30),
    new THREE.Vector2(0.44, -0.02),
    new THREE.Vector2(0.34, 0.20),
    new THREE.Vector2(0.12, 0.44),
    new THREE.Vector2(0, 0.54),
  ];
  return new THREE.LatheGeometry(pts, 6);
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
  private gemGeo = gemGeometry();
  private coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.09, 24).rotateX(Math.PI / 2);
  private glowGeo = new THREE.CircleGeometry(0.58, 20);
  private stripeArmMat = new THREE.MeshStandardMaterial({ map: stripeArmTexture(), roughness: 0.4 });
  private stripeWallMat = new THREE.MeshStandardMaterial({ map: stripeWallTexture(), roughness: 0.5 });
  private chevronMat = new THREE.MeshBasicMaterial({ map: chevronTexture(), transparent: true, depthWrite: false });
  private archMat = new THREE.MeshStandardMaterial({ color: 0xffb02e, emissive: 0xff8a00, emissiveIntensity: 0.8, metalness: 0.3, roughness: 0.35 });
  private archGlowMat = new THREE.MeshStandardMaterial({ color: 0x9be9ff, emissive: 0x31dfff, emissiveIntensity: 1.4, roughness: 0.3 });
  private signMat = new THREE.MeshBasicMaterial({ map: checkpointSignTexture(), transparent: true, side: THREE.DoubleSide });
  private flagMat = new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: 0.7 });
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
    gemBlue: new THREE.MeshPhysicalMaterial({ color: 0x3aa0ff, emissive: 0x1664c0, emissiveIntensity: 0.7, roughness: 0.12, metalness: 0.1, clearcoat: 1, flatShading: true, envMapIntensity: 1.4 }),
    gemPurple: new THREE.MeshPhysicalMaterial({ color: 0xa34bff, emissive: 0x7a2fd0, emissiveIntensity: 0.95, roughness: 0.12, metalness: 0.1, clearcoat: 1, flatShading: true, envMapIntensity: 1.5 }),
    star: new THREE.MeshPhysicalMaterial({ color: 0xffc928, emissive: 0xc78a00, emissiveIntensity: 0.7, roughness: 0.25, metalness: 0.6, clearcoat: 1, envMapIntensity: 1.4 }),
    coin: new THREE.MeshPhysicalMaterial({ color: 0xffc93c, emissive: 0x7a5200, emissiveIntensity: 0.35, roughness: 0.28, metalness: 1, clearcoat: 0.6, envMapIntensity: 1.4 }),
  };

  private propMatCache = new Map<string, THREE.MeshStandardMaterial>();

  private propMat(color: number, emissive = 0): THREE.MeshStandardMaterial {
    const key = `${color}-${emissive}`;
    let m = this.propMatCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, emissive, emissiveIntensity: emissive ? 0.9 : 0 });
      this.propMatCache.set(key, m);
    }
    return m;
  }

  /** THE runway: a single continuous rectangular mesh. No segments, no taper, no joints. */
  runway: THREE.Mesh;
  trackGroup = new THREE.Group();

  constructor(scene: THREE.Scene) {
    scene.add(this.course);
    const topMat = new THREE.MeshStandardMaterial({ map: trackTopTexture(), roughness: 0.45 });
    const sideMat = new THREE.MeshStandardMaterial({ map: trackSideTexture(), roughness: 0.55 });
    const bottomMat = new THREE.MeshStandardMaterial({ color: 0xaebdcb, roughness: 0.8 });
    // BoxGeometry material order: +x, -x, +y (top), -y (bottom), +z, -z.
    this.runway = new THREE.Mesh(
      new THREE.BoxGeometry(TRACK_WIDTH, 0.9, 400),
      [sideMat, sideMat, topMat, bottomMat, sideMat, sideMat],
    );
    this.runway.position.set(0, -0.45, 0);
    this.runway.castShadow = true;
    this.runway.receiveShadow = true;
    this.trackGroup.add(this.runway);
    // Blue edge rails with a glowing inner strip, part of the same dressing group.
    const railMat = new THREE.MeshStandardMaterial({ color: 0x1685f9, roughness: 0.35, metalness: 0.15 });
    const glowMat = new THREE.MeshStandardMaterial({ color: 0x9be9ff, emissive: 0x31dfff, emissiveIntensity: 1.3, roughness: 0.3 });
    for (const s of [-1, 1]) {
      const railGeo = new THREE.CylinderGeometry(0.2, 0.2, 400, 18);
      railGeo.rotateX(Math.PI / 2);
      railGeo.scale(1, 0.62, 1);
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(s * (TRACK_WIDTH / 2 + 0.18), 0.1, 0);
      rail.castShadow = true;
      rail.receiveShadow = true;
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 400), glowMat);
      glow.position.set(s * (TRACK_WIDTH / 2 + 0.02), 0.2, 0);
      this.trackGroup.add(rail, glow);
    }
    this.trackGroup.position.set(0, 0, -104);
    scene.add(this.trackGroup);
  }

  /** Slide the single runway along the ball (snapped to the 5 m tile) so ends stay beyond fog. */
  followRunway(ballZ: number): void {
    this.trackGroup.position.z = Math.round((ballZ - 110) / 5) * 5;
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
      // Glowing double-chevron decals flush on the runway surface.
      for (let i = 0; i < 2; i++) {
        const decal = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), this.chevronMat);
        decal.rotation.x = -Math.PI / 2;
        decal.position.set(0, 0.03, -1.6 + i * 3.2);
        decal.renderOrder = 2;
        group.add(decal);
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
      // Glowing arch spanning the runway with a CHECKPOINT sign and purple flags.
      const archZ = -d / 2 + 0.6;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(w / 2 + 0.15, 0.17, 12, 36, Math.PI), this.archMat);
      arch.position.set(0, 0.05, archZ);
      arch.castShadow = true;
      const glowArch = new THREE.Mesh(new THREE.TorusGeometry(w / 2 - 0.12, 0.07, 10, 36, Math.PI), this.archGlowMat);
      glowArch.position.set(0, 0.05, archZ);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 1.18), this.signMat);
      sign.position.set(0, w / 2 + 0.48, archZ);
      group.add(arch, glowArch, sign);
      for (let i = 0; i <= 10; i++) {
        const a = (i / 10) * Math.PI;
        const bulb = new THREE.Mesh(this.sphereGeo, i % 2 ? this.archGlowMat : this.archMat);
        bulb.scale.setScalar(0.1);
        bulb.position.set(Math.cos(a) * (w / 2 + 0.15), Math.sin(a) * (w / 2 + 0.15) + 0.05, archZ);
        group.add(bulb);
      }
      for (const s of [-1, 1]) {
        const pole = new THREE.Mesh(this.cylGeo, this.propMat(0x8a6238));
        pole.scale.set(0.07, 2.6, 0.07);
        pole.position.set(s * (w / 2 + 0.65), 1.3, archZ + 1.2);
        pole.castShadow = true;
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 1.15), this.flagMat);
        flag.position.set(s * (w / 2 + 0.65) + (s < 0 ? 0.42 : -0.42), 1.95, archZ + 1.2);
        flag.rotation.y = s < 0 ? 0.25 : -0.25;
        group.add(pole, flag);
      }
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
  private propGrassMatCache: THREE.MeshStandardMaterial | null = null;
  private propRockMatCache: THREE.MeshStandardMaterial | null = null;

  private grassTexMat(): THREE.MeshStandardMaterial {
    if (!this.propGrassMatCache) {
      const tex = canvasTexture(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#58b84e'; ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 800; i++) {
          ctx.strokeStyle = `rgba(${40 + Math.random() * 60},${140 + Math.random() * 80},60,0.5)`;
          const x = Math.random() * w, y = Math.random() * h;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() - 0.5) * 4, y - 4 - Math.random() * 5); ctx.stroke();
        }
      });
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      this.propGrassMatCache = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
    }
    return this.propGrassMatCache;
  }

  private rockTexMat(): THREE.MeshStandardMaterial {
    if (!this.propRockMatCache) {
      const tex = canvasTexture(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#a98a6d'; ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 60; i++) {
          ctx.fillStyle = `rgba(${110 + Math.random() * 70},${85 + Math.random() * 55},${55 + Math.random() * 40},0.35)`;
          ctx.beginPath();
          ctx.ellipse(Math.random() * w, Math.random() * h, 12 + Math.random() * 42, 6 + Math.random() * 16, Math.random() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(80,60,40,0.25)';
        for (let i = 0; i < 14; i++) {
          ctx.beginPath();
          const y = Math.random() * h;
          ctx.moveTo(0, y); ctx.bezierCurveTo(w * 0.3, y + 8, w * 0.6, y - 8, w, y + 4); ctx.stroke();
        }
      });
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      this.propRockMatCache = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
    }
    return this.propRockMatCache;
  }

  private texMatCache = new Map<string, THREE.MeshStandardMaterial>();

  private leafTexMat(pink = false): THREE.MeshStandardMaterial {
    const key = pink ? 'leafpink' : 'leaf';
    let m = this.texMatCache.get(key);
    if (!m) {
      const tex = canvasTexture(256, 256, (ctx, w, h) => {
        ctx.fillStyle = pink ? '#e87fa8' : '#2e8f47'; ctx.fillRect(0, 0, w, h);
        const shades = pink ? ['#f7a8c9', '#f28bb4', '#ffd3e6', '#e05b96'] : ['#57c84e', '#1f7a3c', '#8fe08a', '#2f9e4f', '#7bd88a'];
        for (let i = 0; i < 650; i++) {
          ctx.fillStyle = shades[Math.floor(Math.random() * shades.length)];
          ctx.globalAlpha = 0.5 + Math.random() * 0.5;
          ctx.beginPath();
          ctx.ellipse(Math.random() * w, Math.random() * h, 3 + Math.random() * 7, 2 + Math.random() * 4, Math.random() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      });
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
      this.texMatCache.set(key, m);
    }
    return m;
  }

  private barkTexMat(): THREE.MeshStandardMaterial {
    let m = this.texMatCache.get('bark');
    if (!m) {
      const tex = canvasTexture(128, 256, (ctx, w, h) => {
        ctx.fillStyle = '#7a5230'; ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 90; i++) {
          ctx.strokeStyle = Math.random() < 0.5 ? 'rgba(52,32,14,0.55)' : 'rgba(170,120,70,0.5)';
          ctx.lineWidth = 1 + Math.random() * 3;
          const x = Math.random() * w;
          ctx.beginPath(); ctx.moveTo(x, 0);
          ctx.bezierCurveTo(x + 6, h * 0.33, x - 6, h * 0.66, x + 3, h);
          ctx.stroke();
        }
      });
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
      this.texMatCache.set('bark', m);
    }
    return m;
  }

  /** Detailed smooth mini-island prop beside the track (no low-poly cones/icosahedra). */
  private addBiomeProp(group: THREE.Group, biomeIdx: number, w: number, d: number): void {
    const side = Math.random() < 0.5 ? -1 : 1;
    const px = side * (w / 2 + rand(1.3, 2.6));
    const pz = rand(-d / 3, d / 3);
    const base = new THREE.Group();
    base.position.set(px, -1.05, pz);
    const R = rand(1.5, 2.1);

    const cliff = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.18, R * 1.25, 22), this.rockTexMat());
    cliff.position.y = -R * 0.62;
    cliff.castShadow = true; cliff.receiveShadow = true;
    const groundMat = biomeIdx === 1 ? this.propMat(0xe8c48a) : biomeIdx === 2 ? this.propMat(0xffffff) : biomeIdx === 4 ? this.propMat(0x4a4038) : biomeIdx === 5 ? this.propMat(0x2c3468) : this.grassTexMat();
    const top = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.08, R * 0.94, 0.5, 22), groundMat);
    top.position.y = 0.22;
    top.receiveShadow = true; top.castShadow = true;
    base.add(cliff, top);

    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = base) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const trunkMat = this.barkTexMat();
    const makeTree = (x: number, z: number, s: number, pink = false) => {
      const t = new THREE.Group();
      t.position.set(x, 0.45, z);
      t.scale.setScalar(s);
      base.add(t);
      mesh(new THREE.CylinderGeometry(0.09, 0.17, 1.25, 10), trunkMat, 0, 0.62, 0, t);
      const blobs: Array<[number, number, number, number]> = [[0, 1.6, 0, 0.8], [0.55, 1.25, 0.2, 0.54], [-0.5, 1.32, -0.16, 0.58], [0.06, 2.0, -0.1, 0.52]];
      for (const [bx, by, bz, br] of blobs) {
        mesh(new THREE.SphereGeometry(br, 18, 14), this.leafTexMat(pink), bx, by, bz, t);
      }
      return t;
    };

    if (biomeIdx === 1) {
      // Desert: smooth cactus with arms + flower, sand rocks.
      const green = this.propMat(0x2f9e4f);
      mesh(new THREE.CylinderGeometry(0.3, 0.37, 1.8, 16), green, 0, 1.35, 0);
      mesh(new THREE.SphereGeometry(0.3, 16, 12), green, 0, 2.25, 0);
      for (const s of [-1, 1]) {
        const horiz = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.55, 12), green, s * 0.5, 1.35, 0);
        horiz.rotation.z = Math.PI / 2;
        mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.7, 12), green, s * 0.74, 1.62, 0);
        mesh(new THREE.SphereGeometry(0.16, 12, 10), green, s * 0.74, 1.97, 0);
      }
      mesh(new THREE.SphereGeometry(0.13, 12, 10), this.propMat(0xf472b6), 0, 2.52, 0);
      for (let i = 0; i < 3; i++) {
        const r = mesh(new THREE.SphereGeometry(rand(0.3, 0.5), 14, 10), this.rockTexMat(), rand(-1, 1) * R * 0.6, 0.5, rand(-1, 1) * R * 0.6);
        r.scale.y = 0.6;
      }
    } else if (biomeIdx === 2) {
      // Snow: layered smooth pine + snowman + mounds.
      mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.9, 10), trunkMat, -0.5, 0.85, 0);
      const pineAt = (x: number, z: number, s: number) => {
        const layers: Array<[number, number, number]> = [[1.0, 1.5, 1.15], [0.78, 1.3, 2.0], [0.52, 1.1, 2.8]];
        for (const [r, h, y] of layers) {
          mesh(new THREE.ConeGeometry(r * s, h * s, 20), this.propMat(0x2e7d5b), x, y * s + 0.45, z);
          const cap = mesh(new THREE.ConeGeometry(r * 0.55 * s, h * 0.45 * s, 20), this.propMat(0xffffff), x, (y + h * 0.32) * s + 0.45, z);
          cap.castShadow = false;
        }
      };
      pineAt(-0.55, 0.15, 0.85);
      pineAt(0.6, -0.3, 0.6);
      // Snowman.
      mesh(new THREE.SphereGeometry(0.42, 18, 14), this.propMat(0xffffff), 0.55, 0.85, 0.55);
      mesh(new THREE.SphereGeometry(0.28, 16, 12), this.propMat(0xffffff), 0.55, 1.5, 0.55);
      const carrot = mesh(new THREE.ConeGeometry(0.07, 0.35, 10), this.propMat(0xff9500), 0.55, 1.52, 0.85);
      carrot.rotation.x = Math.PI / 2;
      for (let i = 0; i < 3; i++) {
        const mound = mesh(new THREE.SphereGeometry(rand(0.35, 0.6), 16, 12), this.propMat(0xffffff), rand(-1, 1) * R * 0.6, 0.45, rand(-1, 1) * R * 0.6);
        mound.scale.y = 0.45;
      }
    } else if (biomeIdx === 3) {
      // Jungle: leaning palm with fronds + bush.
      const palm = new THREE.Group();
      palm.position.set(-0.3, 0.45, 0);
      base.add(palm);
      let px2 = 0, py2 = 0;
      for (let i = 0; i < 3; i++) {
        const seg = mesh(new THREE.CylinderGeometry(0.16 - i * 0.03, 0.19 - i * 0.03, 0.95, 12), this.propMat(0x8a6238), px2, py2 + 0.45, 0, palm);
        seg.rotation.z = -0.16 - i * 0.07;
        px2 += 0.22; py2 += 0.85;
      }
      const topX = px2, topY = py2 + 0.5;
      for (let i = 0; i < 7; i++) {
        const pivotF = new THREE.Group();
        pivotF.position.set(topX, topY, 0);
        pivotF.rotation.y = (i / 7) * Math.PI * 2;
        palm.add(pivotF);
        const frond = mesh(new THREE.ConeGeometry(0.17, 1.7, 8), this.propMat(0x2f9e4f), 0.75, 0, 0, pivotF);
        frond.rotation.z = -1.25;
        frond.scale.z = 0.35;
      }
      mesh(new THREE.SphereGeometry(0.16, 12, 10), this.propMat(0x7a5230), topX + 0.15, topY - 0.12, 0.1, palm);
      mesh(new THREE.SphereGeometry(0.14, 12, 10), this.propMat(0x7a5230), topX - 0.1, topY - 0.16, -0.08, palm);
      makeTree(R * 0.55, R * 0.3, 0.8);
    } else if (biomeIdx === 4) {
      // Volcano: dark boulders, lava pool, glowing crystal cones.
      for (let i = 0; i < 3; i++) {
        const b = mesh(new THREE.SphereGeometry(rand(0.45, 0.7), 16, 12), this.propMat(0x3a3230), rand(-0.8, 0.8), 0.55, rand(-0.8, 0.8));
        b.scale.y = 0.7;
      }
      const lava = mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.1, 20), this.propMat(0xff7a1e, 0xcc4400), 0.1, 0.48, 0.35);
      lava.castShadow = false;
      for (const [cx, cz, tilt] of [[-0.7, -0.3, 0.35], [0.75, -0.45, -0.28], [0.1, -0.75, 0.12]] as const) {
        const crystal = mesh(new THREE.ConeGeometry(0.26, 1.25, 6), this.propMat(0xff7a3c, 0xcc4400), cx, 1.05, cz);
        crystal.rotation.z = tilt;
      }
    } else if (biomeIdx === 5) {
      // Neon: glowing crystal cluster on dark ground.
      const shards: Array<[number, number, number, number, number]> = [[0, 0, 1.5, 0xff9d2e, 0.15], [0.65, 0.3, 1.05, 0x19e3ff, -0.3], [-0.6, 0.35, 0.85, 0xa34bff, 0.3], [0.25, -0.55, 0.65, 0x19e3ff, 0.45]];
      for (const [cx, cz, len, col, tilt] of shards) {
        const c = mesh(new THREE.ConeGeometry(0.3, len, 6), this.propMat(col, col), cx, 0.45 + len / 2, cz);
        c.rotation.z = tilt;
      }
      for (let i = 0; i < 4; i++) {
        const orb = mesh(new THREE.SphereGeometry(0.13, 12, 10), this.propMat(0x31dfff, 0x31dfff), rand(-1, 1) * R * 0.6, 0.55, rand(-1, 1) * R * 0.6);
        orb.castShadow = false;
      }
    } else {
      // Meadow: detailed tree, bushes, flowers, waterfall strip.
      makeTree(rand(-0.4, 0.2), 0, rand(0.9, 1.25), Math.random() < 0.25);
      makeTree(R * 0.55, -R * 0.35, 0.65);
      for (let i = 0; i < 3; i++) {
        const bush = mesh(new THREE.SphereGeometry(rand(0.35, 0.5), 16, 12), this.propMat(0x3cb371), rand(-1, 1) * R * 0.7, 0.55, rand(-1, 1) * R * 0.7);
        bush.scale.y = 0.7;
      }
      const flowerCols = [0xffffff, 0xffd84d, 0xf472b6];
      for (let i = 0; i < 7; i++) {
        mesh(new THREE.SphereGeometry(0.09, 8, 8), this.propMat(flowerCols[i % 3]), rand(-1, 1) * R * 0.75, 0.52, rand(-1, 1) * R * 0.75);
      }
      const fall = new THREE.Mesh(new THREE.PlaneGeometry(0.55, R * 1.15), new THREE.MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
      fall.position.set(side * -0.4, -R * 0.55, R * 0.82);
      fall.rotation.y = rand(-0.4, 0.4);
      base.add(fall);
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

    // Gem line (or a gold-coin line) along the runway.
    if (Math.random() < 0.6 && kind !== 'checkpoint') {
      const gx = clamp(rand(-1, 1) * (w / 2 - 0.8), -(w / 2 - 0.8), w / 2 - 0.8);
      const coinLine = Math.random() < 0.3;
      for (let i = -1; i <= 1; i++) {
        this.addCollectible(coinLine ? 'coin' : Math.random() < 0.35 ? 'purple' : 'blue', new THREE.Vector3(gx, 1.15, i * 2.2), platform.group);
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
    const geo = kind === 'star' ? this.starGeo : kind === 'coin' ? this.coinGeo : this.gemGeo;
    const mat = kind === 'star' ? this.mat.star : kind === 'coin' ? this.mat.coin : kind === 'purple' ? this.mat.gemPurple : this.mat.gemBlue;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    if (kind === 'star') mesh.scale.setScalar(1.55);
    else if (kind === 'coin') mesh.scale.setScalar(1.2);
    else mesh.scale.setScalar(1.4);
    // Soft glow puddle under gems/coins, as in the references.
    if (kind !== 'star') {
      const glowColor = kind === 'purple' ? 0xa34bff : kind === 'coin' ? 0xffc928 : 0x3aa0ff;
      const glow = new THREE.Mesh(this.glowGeo, new THREE.MeshBasicMaterial({ color: glowColor, transparent: true, opacity: 0.32, depthWrite: false }));
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = -0.88;
      glow.renderOrder = 3;
      mesh.add(glow);
    }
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
      value: kind === 'star' ? 10 : kind === 'purple' ? 5 : 1, // coin: 1 coin currency (handled separately in game)
    });
  }

  private addObstacle(platform: Platform): void {
    const kinds: ObstacleKind[] = ['bar', 'block', 'barrier', 'hammer', 'spikeball', 'cone'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const pivot = new THREE.Group();
    let head: THREE.Object3D | null = null;
    const localZ = rand(-platform.d / 4, platform.d / 4);

    const yellowMat = this.propMat(0xffc928);
    const cyl = (mat: THREE.Material, r: number, len: number, x: number, y: number, z: number, axisX = false) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 18), mat);
      m.position.set(x, y, z);
      if (axisX) m.rotation.z = Math.PI / 2;
      m.castShadow = true; m.receiveShadow = true;
      return m;
    };

    if (kind === 'bar') {
      // Rotating sweeper: yellow hub machine with a red/white striped arm.
      const len = platform.w * 1.3;
      const arm = cyl(this.stripeArmMat, 0.17, len, 0, 0.92, 0, true);
      const tipL = new THREE.Mesh(this.sphereGeo, this.propMat(0xe8302e));
      tipL.scale.setScalar(0.3); tipL.position.set(-len / 2, 0.92, 0); tipL.castShadow = true;
      const tipR = tipL.clone();
      tipR.position.x = len / 2;
      const base = cyl(yellowMat, 0.58, 0.3, 0, 0.15, 0);
      const column = cyl(this.mat.obstacleMetal, 0.3, 0.85, 0, 0.62, 0);
      const cap = cyl(yellowMat, 0.38, 0.2, 0, 1.08, 0);
      const button = cyl(this.propMat(0xe8302e), 0.16, 0.14, 0, 1.24, 0);
      pivot.add(arm, tipL, tipR, base, column, cap, button);
      pivot.position.set(0, 0, localZ);
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head: null, speed: rand(1.1, 1.9), phase: rand(0, 6.28), range: 0, len, localZ });
    } else if (kind === 'block') {
      const block = this.box(this.stripeWallMat, 1.3, 1.3, 1.3, 0, 0.65, 0);
      const stripe = this.box(yellowMat, 1.36, 0.24, 1.36, 0, 1.36, 0);
      pivot.add(block, stripe);
      pivot.position.set(0, 0, localZ);
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head: block, speed: rand(0.9, 1.5), phase: rand(0, 6.28), range: Math.max(0.8, platform.w / 2 - 0.9), len: 0, localZ });
    } else if (kind === 'barrier') {
      const side = Math.random() < 0.5 ? -1 : 1;
      const bw = platform.w * 0.58;
      const wall = this.box(this.stripeWallMat, bw, 1.6, 0.4, side * (platform.w / 2 - bw / 2), 0.8, localZ);
      const capBar = this.box(yellowMat, bw + 0.1, 0.22, 0.5, side * (platform.w / 2 - bw / 2), 1.68, localZ);
      pivot.add(wall, capBar);
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head: wall, speed: 0, phase: 0, range: 0, len: 0, localZ });
    } else if (kind === 'hammer') {
      // Hammer: swinging striped mallet on a pivot frame.
      const postMat = this.propMat(0x3a465e);
      for (const s of [-1, 1]) {
        const foot = cyl(yellowMat, 0.42, 0.22, s * (platform.w / 2 + 0.35), 0.11, localZ);
        const post = cyl(postMat, 0.13, 2.1, s * (platform.w / 2 + 0.35), 1.1, localZ);
        platform.group.add(foot, post);
      }
      const cross = cyl(postMat, 0.11, platform.w + 0.7, 0, 2.15, localZ, true);
      platform.group.add(cross);
      const arm = cyl(postMat, 0.09, 1.5, 0, -0.75, 0);
      const hammerHead = cyl(this.stripeArmMat, 0.44, 1.15, 0, -1.65, 0, true);
      pivot.add(arm, hammerHead);
      pivot.position.set(0, 2.15, localZ);
      platform.group.add(pivot);
      head = hammerHead;
      this.obstacles.push({ kind, platform, pivot, head, speed: rand(1.4, 2.1), phase: rand(0, 6.28), range: 0.95, len: 0, localZ });
    } else if (kind === 'cone') {
      // Traffic cone: glossy orange cone with white band — jump it or dodge it.
      const orange = new THREE.MeshPhysicalMaterial({ color: 0xff7a1e, roughness: 0.35, clearcoat: 0.7 });
      const baseBox = this.box(this.propMat(0xd85f0e), 0.72, 0.1, 0.72, 0, 0.05, 0);
      const coneMesh = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.0, 22), orange);
      coneMesh.position.set(0, 0.6, 0);
      coneMesh.castShadow = true;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.33, 0.24, 22), this.propMat(0xffffff));
      band.position.set(0, 0.62, 0);
      band.castShadow = true;
      pivot.add(baseBox, coneMesh, band);
      pivot.position.set(rand(-1.5, 1.5), 0, localZ);
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head: coneMesh, speed: 0, phase: 0, range: 0, len: 0, localZ });
    } else {
      // Spiky ball: a smooth purple hazard ball with gold spikes sweeping side to side.
      const ballG = new THREE.Group();
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.6, 24, 18), this.propMat(0xa34bff, 0x5b2ee0));
      core.castShadow = true;
      ballG.add(core);
      const spikeMat = this.propMat(0xffc928);
      const spikeGeo = new THREE.ConeGeometry(0.1, 0.42, 8);
      const dirs: Array<[number, number, number]> = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0.7, -0.7, 0], [-0.7, -0.7, 0], [0, 0.7, 0.7], [0, -0.7, 0.7], [0.7, 0, 0.7], [-0.7, 0, -0.7]];
      const up = new THREE.Vector3(0, 1, 0);
      for (const d of dirs) {
        const dir = new THREE.Vector3(...d).normalize();
        const spike = new THREE.Mesh(spikeGeo, spikeMat);
        spike.position.copy(dir).multiplyScalar(0.72);
        spike.quaternion.setFromUnitVectors(up, dir);
        spike.castShadow = true;
        ballG.add(spike);
      }
      ballG.position.set(0, 1.25, 0);
      pivot.add(ballG);
      pivot.position.set(0, 0, localZ);
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head: ballG, speed: rand(1.2, 1.8), phase: rand(0, 6.28), range: Math.max(0.9, platform.w / 2 - 1.1), len: 0, localZ });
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
        this.archMat.emissiveIntensity = 0.75 + Math.sin(time * 3.2) * 0.3;
      }
    }

    for (const o of this.obstacles) {
      if (o.kind === 'bar') o.pivot.rotation.y = time * o.speed + o.phase;
      else if (o.kind === 'block') o.pivot.position.x = Math.sin(time * o.speed + o.phase) * o.range;
      else if (o.kind === 'hammer') o.pivot.rotation.z = Math.sin(time * o.speed + o.phase) * o.range;
      else if (o.kind === 'spikeball') {
        o.pivot.position.x = Math.sin(time * o.speed + o.phase) * o.range;
        if (o.head) { o.head.rotation.y += dt * 2.6; o.head.rotation.x += dt * 0.8; }
      }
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
      } else if (o.kind === 'cone') {
        if (relY < 1.35 && Math.abs(local.x - o.pivot.position.x) < 0.62 && Math.abs(local.z - o.localZ) < 0.62) {
          knock.set(Math.sign(local.x - o.pivot.position.x || 1) * 4, 5, -2);
          hit = true;
        }
      } else if (o.kind === 'spikeball') {
        if (o.head) {
          const hw = new THREE.Vector3();
          o.head.getWorldPosition(hw);
          const dx = ballPos.x - hw.x, dy = ballPos.y - hw.y, dz = ballPos.z - hw.z;
          if (dx * dx + dy * dy + dz * dz < 1.15 * 1.15) {
            const d = Math.max(0.2, Math.hypot(dx, dz));
            knock.set((dx / d) * 10, 3.5, (dz / d) * 10 - 2);
            hit = true;
          }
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
