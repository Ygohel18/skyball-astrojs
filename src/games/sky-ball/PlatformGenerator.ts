import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { AssetFactory } from './AssetFactory';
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
  /** Surface overlay mesh/group for disappearing & breakable tiles (visual <-> solid sync). */
  overlay: THREE.Object3D | null;
  /** Warning frame / hole panel shown exactly when the tile is not solid. */
  holeFrame: THREE.Group | null;
  centerZ: number;
}

export type ObstacleKind = 'bar' | 'block' | 'hammer' | 'barrier' | 'roller' | 'crane' | 'laser' | 'spiketrap';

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
  mesh: THREE.Object3D;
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

function seededRng(seed: number): () => number {
  // local deterministic PRNG shared by track & prop textures (mirrors AssetFactory).
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Seeded micro-detail maps for the runway (RCI-109) ----
function latticeNoise(x: number, y: number, periodX: number, periodY: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const h = (ix: number, iy: number) => {
    const px = ((ix % periodX) + periodX) % periodX;
    const py = ((iy % periodY) + periodY) % periodY;
    let n = Math.imul(px, 374761393) ^ Math.imul(py, 668265263) ^ Math.imul(seed, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  const top = a + (b - a) * sx;
  const bot = c + (d - c) * sx;
  return top + (bot - top) * sy;
}

const smoothStep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function heightToNormalTexture(w: number, h: number, heights: Float32Array, strength: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const at = (x: number, y: number) => heights[(((y % h) + h) % h) * w + (((x % w) + w) % w)];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * w + x) * 4;
      data[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function fieldToTexture(w: number, h: number, field: Float32Array): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const data = img.data;
  for (let i = 0; i < w * h; i++) {
    const v = Math.round(Math.min(1, Math.max(0, field[i])) * 255);
    data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 2] = v; data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Normal + roughness maps matching the 3x4 staggered tile layout of the runway tops. */
function trackTopDetail(xmas: boolean): { normal: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
  const W = 256, H = 256;
  const cw = W / 3, rh = H / 4;
  const heights = new Float32Array(W * H);
  const rough = new Float32Array(W * H);
  const seed = xmas ? 173 : 47;
  for (let y = 0; y < H; y++) {
    const row = Math.floor(y / rh);
    const ly = y / rh - row;
    const off = (row % 2) ? cw / 2 : 0;
    for (let x = 0; x < W; x++) {
      const fxr = (x - off) / cw;
      const cell = Math.floor(fxr);
      const fx = fxr - cell;
      // Distance in pixels to the nearest tile edge (beveled grout valley).
      const dist = Math.min(Math.min(fx, 1 - fx) * cw, Math.min(ly, 1 - ly) * rh);
      const edge = Math.min(1, dist / (xmas ? 7 : 5.5));
      const bevel = edge * edge * (3 - 2 * edge);
      const tileVar = latticeNoise(cell + 0.5, row + 0.5, 3, 4, xmas ? 31 : 13) - 0.5;
      const grain = latticeNoise(x / 16, y / 16, 16, 16, seed) - 0.5;
      const fine = latticeNoise(x / 8, y / 8, 32, 32, seed + 3) - 0.5;
      const lumps = latticeNoise(x / 64, y / 64, 4, 4, seed + 7) - 0.5;
      const streak = latticeNoise(x / 32, y / 128, 8, 2, seed + 11) - 0.5;
      const idx = y * W + x;
      if (xmas) {
        heights[idx] = bevel * (0.78 + tileVar * 0.12) + lumps * 0.16 + grain * 0.05 + fine * 0.02;
        let r = 0.54 + tileVar * 0.08 + (1 - bevel) * 0.32 + lumps * 0.28 + streak * 0.12 + grain * 0.08;
        if (latticeNoise(x / 64, y / 64, 4, 4, seed + 19) > 0.66) r -= 0.22; // glazed ice patches
        rough[idx] = Math.min(0.95, Math.max(0.2, r));
      } else {
        heights[idx] = bevel * (0.86 + tileVar * 0.1) + grain * 0.06 + fine * 0.025;
        const scuff = latticeNoise(x / 16, y / 16, 16, 16, seed + 23) - 0.5;
        const r = 0.27 + tileVar * 0.06 + (1 - bevel) * 0.45 + streak * 0.18 + scuff * 0.08;
        rough[idx] = Math.min(0.92, Math.max(0.16, r));
      }
    }
  }
  return {
    normal: heightToNormalTexture(W, H, heights, xmas ? 2.4 : 2.1),
    roughness: fieldToTexture(W, H, rough),
  };
}

/** Normal + roughness maps matching the runway flank panels (seams, rivets, belt ridge). */
function trackSideDetail(): { normal: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
  const W = 256, H = 128;
  const heights = new Float32Array(W * H);
  const rough = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const ny = y / H;
    const belt = smoothStep(0.21, 0.235, ny) * (1 - smoothStep(0.305, 0.33, ny));
    for (let x = 0; x < W; x++) {
      let hVal = 0.5 + belt * 0.18;
      // Panel seam grooves (matching 42px pitch in trackSideTexture).
      let seamDist = 999;
      for (let k = 0; k <= 6; k++) seamDist = Math.min(seamDist, Math.abs(x - 42 * k));
      const seam = 1 - smoothStep(0, 2.6, seamDist);
      if (ny > 0.35) hVal -= seam * 0.3;
      // Rivet domes.
      let bump = 0;
      for (let k = 0; k <= 6; k++) {
        const rx = x - (42 * k + 21);
        for (const ry of [0.44 * H, 0.8 * H]) {
          const d = Math.hypot(rx, y - ry);
          bump = Math.max(bump, 1 - smoothStep(0, 4.2, d));
        }
      }
      hVal += bump * 0.32;
      // Gentle plate noise + scuffs.
      const n = latticeNoise(x / 16, y / 16, 16, 8, 91) - 0.5;
      const scuff = latticeNoise(x / 32, y / 16, 8, 8, 97) - 0.5;
      hVal += n * 0.035;
      const idx = y * W + x;
      heights[idx] = hVal;
      let r = 0.5 - belt * 0.2 + seam * 0.22 + bump * -0.14 + n * 0.1 + scuff * 0.12;
      if (ny > 0.86) r += 0.16 * smoothStep(0.86, 1, ny);
      rough[idx] = Math.min(0.9, Math.max(0.24, r));
    }
  }
  return { normal: heightToNormalTexture(W, H, heights, 2.2), roughness: fieldToTexture(W, H, rough) };
}

/** Classic runway top: warm ivory stone tiles, bevelled seams, gold/coral inlays, subtle wear. */
function trackTopTexture(): THREE.CanvasTexture {
  const tex = canvasTexture(256, 256, (ctx) => {
    const rng = seededRng(41);
    const base = ctx.createLinearGradient(0, 0, 256, 0);
    base.addColorStop(0, '#d8cdb8');
    base.addColorStop(0.12, '#f3ead8');
    base.addColorStop(0.5, '#fffaf0');
    base.addColorStop(0.88, '#f3ead8');
    base.addColorStop(1, '#d8cdb8');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 256);

    // Tiled stone slabs (2 columns x 4 rows) with rounded bevel highlights.
    const cw = 256 / 3, rh = 256 / 4;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        const off = (r % 2) * (cw / 2);
        const x = c * cw + off - cw / 2;
        const v = 240 + Math.floor(rng() * 14);
        ctx.fillStyle = `rgba(${v},${v - 6},${v - 20},0.75)`;
        ctx.beginPath();
        ctx.roundRect(x + 2, r * rh + 2, cw - 4, rh - 4, 5);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.fillRect(x + 5, r * rh + 3, cw - 12, 1.6);
        ctx.fillStyle = 'rgba(112,94,66,0.42)';
        ctx.fillRect(x + 5, r * rh + rh - 6, cw - 10, 2.6);
      }
      // Crisp grout line between tile rows.
      ctx.fillStyle = 'rgba(118,100,72,0.34)';
      ctx.fillRect(0, r * rh - 1, 256, 2.4);
    }
    // Fine speckle + faint wear scuffs.
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rng() < 0.5 ? `rgba(150,132,100,${rng() * 0.08})` : `rgba(255,255,255,${rng() * 0.12})`;
      ctx.fillRect(rng() * 256, rng() * 256, 1 + rng() * 2, 1 + rng() * 2);
    }
    // Gold + coral pinstripe inlays just inside each edge.
    ctx.fillStyle = '#f0b429';
    ctx.fillRect(18, 0, 5, 256);
    ctx.fillRect(233, 0, 5, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(19.5, 0, 1.4, 256);
    ctx.fillRect(234.5, 0, 1.4, 256);
    ctx.fillStyle = '#f06a4d';
    ctx.fillRect(28, 0, 2.5, 256);
    ctx.fillRect(225.5, 0, 2.5, 256);

    // Soft edge bevel shading toward both rails.
    const edgeL = ctx.createLinearGradient(0, 0, 40, 0);
    edgeL.addColorStop(0, 'rgba(70,88,120,0.34)'); edgeL.addColorStop(1, 'rgba(70,88,120,0)');
    ctx.fillStyle = edgeL; ctx.fillRect(0, 0, 40, 256);
    const edgeR = ctx.createLinearGradient(256, 0, 216, 0);
    edgeR.addColorStop(0, 'rgba(70,88,120,0.34)'); edgeR.addColorStop(1, 'rgba(70,88,120,0)');
    ctx.fillStyle = edgeR; ctx.fillRect(216, 0, 40, 256);

    // Center dashed guide marks (subtle, blue-grey).
    for (let y = 14; y < 256; y += 44) {
      ctx.fillStyle = 'rgba(110,132,160,0.24)';
      ctx.beginPath();
      ctx.roundRect(124, y, 8, 22, 4);
      ctx.fill();
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 80);
  return tex;
}

function holeTexture(): THREE.CanvasTexture {
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#101f38';
    ctx.fillRect(0, 0, w, h);
    // Diagonal hazard stripes
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = 'rgba(255,51,85,0.85)';
    for (let x = -320; x < 320; x += 72) ctx.fillRect(x, -320, 26, 640);
    ctx.restore();
    // Dark center vignette so it reads as a deep hole
    const g = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.62);
    g.addColorStop(0, 'rgba(2,6,16,0.92)');
    g.addColorStop(0.65, 'rgba(4,10,24,0.55)');
    g.addColorStop(1, 'rgba(4,10,24,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Bright red border frame
    ctx.strokeStyle = '#ff3355';
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, w - 12, h - 12);
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

/** Christmas runway top: packed snow tiles, frosty bevels, red/green inlay stripes, snowflake stamps. */
function christmasTrackTexture(): THREE.CanvasTexture {
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    const rng = seededRng(73);
    const base = ctx.createLinearGradient(0, 0, 256, 0);
    base.addColorStop(0, '#bcd9f2');
    base.addColorStop(0.12, '#e6f3ff');
    base.addColorStop(0.5, '#ffffff');
    base.addColorStop(0.88, '#e6f3ff');
    base.addColorStop(1, '#bcd9f2');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    // Packed snow blocks with soft blue grout.
    const cw = 256 / 3, rh = 256 / 4;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        const off = (r % 2) * (cw / 2);
        const x = c * cw + off - cw / 2;
        const v = 244 + Math.floor(rng() * 11);
        ctx.fillStyle = `rgba(${v - 10},${v - 4},${v},0.7)`;
        ctx.beginPath();
        ctx.roundRect(x + 2, r * rh + 2, cw - 4, rh - 4, 6);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(x + 5, r * rh + 3, cw - 12, 2);
        ctx.fillStyle = 'rgba(120,170,220,0.34)';
        ctx.fillRect(x + 5, r * rh + rh - 6, cw - 10, 2.2);
      }
    }
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = rng() < 0.35 ? `rgba(140,195,245,${rng() * 0.16})` : `rgba(255,255,255,${0.3 + rng() * 0.5})`;
      ctx.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1 + rng() * 2);
    }
    // Festive inlay stripes inside the edges.
    ctx.fillStyle = '#d9232e';
    ctx.fillRect(18, 0, 5, h);
    ctx.fillRect(233, 0, 5, h);
    ctx.fillStyle = '#1e9e4f';
    ctx.fillRect(28, 0, 2.5, h);
    ctx.fillRect(225.5, 0, 2.5, h);
    // Snowflake stamps.
    ctx.strokeStyle = 'rgba(92,168,232,0.62)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (const [fx, fy] of [[128, 58], [62, 170], [194, 170]] as const) {
      for (let a = 0; a < 6; a++) {
        const ang = (a / 6) * Math.PI * 2;
        const ex = fx + Math.cos(ang) * 19, ey = fy + Math.sin(ang) * 19;
        ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(fx + Math.cos(ang) * 11, fy + Math.sin(ang) * 11);
        ctx.lineTo(fx + Math.cos(ang + 0.7) * 17, fy + Math.sin(ang + 0.7) * 17);
        ctx.stroke();
      }
    }
    // Cool edge shading under the snowy rails.
    const edgeL = ctx.createLinearGradient(0, 0, 40, 0);
    edgeL.addColorStop(0, 'rgba(56,94,146,0.36)'); edgeL.addColorStop(1, 'rgba(56,94,146,0)');
    ctx.fillStyle = edgeL; ctx.fillRect(0, 0, 40, h);
    const edgeR = ctx.createLinearGradient(256, 0, 216, 0);
    edgeR.addColorStop(0, 'rgba(56,94,146,0.36)'); edgeR.addColorStop(1, 'rgba(56,94,146,0)');
    ctx.fillStyle = edgeR; ctx.fillRect(216, 0, 40, h);
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 80);
  return tex;
}

function christmasChevronTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // Snowflake emblem
    ctx.strokeStyle = 'rgba(160,225,255,0.95)';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(120,200,255,0.9)';
    ctx.shadowBlur = 14;
    const cx = 128, cy = 62;
    for (let a = 0; a < 6; a++) {
      const ang = (a / 6) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * 38, cy + Math.sin(ang) * 38);
      ctx.stroke();
    }
    // Chevrons below
    ctx.strokeStyle = 'rgba(49,223,255,0.95)';
    ctx.lineWidth = 22;
    ctx.lineJoin = 'round';
    for (const y of [168, 208]) {
      ctx.beginPath();
      ctx.moveTo(44, y + 34);
      ctx.lineTo(128, y - 18);
      ctx.lineTo(212, y + 34);
      ctx.stroke();
    }
  });
}

/** Runway flank: cream machinery panels, blue belt line, rivets and a darker lower chassis. */
function trackSideTexture(): THREE.CanvasTexture {
  const tex = canvasTexture(256, 128, (ctx, w, h) => {
    const rng = seededRng(59);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#eef4fb'); g.addColorStop(0.2, '#d9e6f4'); g.addColorStop(0.72, '#bccde0'); g.addColorStop(1, '#8fa3bc');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // Blue belt near the top.
    ctx.fillStyle = '#1379e6'; ctx.fillRect(0, h * 0.22, w, h * 0.11);
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(0, h * 0.22, w, 2.5);
    ctx.fillStyle = 'rgba(6,44,96,0.4)'; ctx.fillRect(0, h * 0.31, w, 2.5);
    // Vertical panel seams with bevel highlight.
    for (let x = 0; x < w; x += 42) {
      ctx.fillStyle = 'rgba(52,74,104,0.42)'; ctx.fillRect(x, h * 0.36, 3, h * 0.52);
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(x + 3, h * 0.36, 2, h * 0.52);
      // Rivets
      for (const ry of [0.44, 0.8]) {
        ctx.fillStyle = 'rgba(60,84,116,0.55)';
        ctx.beginPath(); ctx.arc(x + 21, h * ry, 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.beginPath(); ctx.arc(x + 20.2, h * ry - 0.8, 1.1, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Scuffs + lower shadow lip.
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(80,104,136,${rng() * 0.1})`;
      ctx.fillRect(rng() * w, h * 0.4 + rng() * h * 0.45, 2 + rng() * 10, 1 + rng() * 2);
    }
    const lip = ctx.createLinearGradient(0, h * 0.86, 0, h);
    lip.addColorStop(0, 'rgba(30,48,74,0)'); lip.addColorStop(1, 'rgba(30,48,74,0.55)');
    ctx.fillStyle = lip; ctx.fillRect(0, h * 0.86, w, h * 0.14);
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(60, 1);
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
  // Brilliant-cut profile: pointed pavilion -> girdle -> crown -> flat table.
  // 16 radial segments + flat shading = many small polished facets (not a chunky hexagon).
  const pts = [
    new THREE.Vector2(0.0, -0.54),
    new THREE.Vector2(0.15, -0.36),
    new THREE.Vector2(0.29, -0.16),
    new THREE.Vector2(0.40, 0.0),
    new THREE.Vector2(0.38, 0.13),
    new THREE.Vector2(0.24, 0.27),
    new THREE.Vector2(0.1, 0.35),
    new THREE.Vector2(0.0, 0.37),
  ];
  return new THREE.LatheGeometry(pts, 16);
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
  private glowGeo = new THREE.CircleGeometry(0.58, 20);
  private glowMats = new Map<number, THREE.MeshBasicMaterial>();
  private chevronMat = new THREE.MeshBasicMaterial({ map: chevronTexture(), transparent: true, depthWrite: false });
  private archMat = new THREE.MeshStandardMaterial({ color: 0xffb02e, emissive: 0xff8a00, emissiveIntensity: 0.8, metalness: 0.3, roughness: 0.35 });
  private archGlowMat = new THREE.MeshStandardMaterial({ color: 0x9be9ff, emissive: 0x31dfff, emissiveIntensity: 1.4, roughness: 0.3 });
  private signMat = new THREE.MeshBasicMaterial({ map: checkpointSignTexture(), transparent: true, side: THREE.DoubleSide });
  private flagMat = new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: 0.7 });
  private starGeo = starGeometry();
  private shieldGeo = (() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.52);
    s.lineTo(0.42, 0.36);
    s.lineTo(0.42, -0.05);
    s.quadraticCurveTo(0.42, -0.38, 0, -0.55);
    s.quadraticCurveTo(-0.42, -0.38, -0.42, -0.05);
    s.lineTo(-0.42, 0.36);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 2 });
    g.center();
    return g;
  })();
  private boltGeo = (() => {
    const s = new THREE.Shape();
    s.moveTo(0.12, 0.55);
    s.lineTo(-0.28, 0.02);
    s.lineTo(-0.02, 0.02);
    s.lineTo(-0.14, -0.55);
    s.lineTo(0.3, -0.04);
    s.lineTo(0.03, -0.04);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 2 });
    g.center();
    return g;
  })();
  private keyGeo = (() => {
    const s = new THREE.Shape();
    s.absarc(-0.28, 0, 0.2, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(-0.28, 0, 0.1, 0, Math.PI * 2, true);
    s.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
    g.center();
    return g;
  })();
  private candyGeo = (() => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) pts.push(new THREE.Vector3(0, (i / 8) * 0.62, 0));
    for (let i = 1; i <= 8; i++) {
      const a = (i / 8) * Math.PI;
      pts.push(new THREE.Vector3(Math.sin(a) * 0.26, 0.62 + Math.cos(a) * 0.26, 0));
    }
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.085, 10);
    g.center();
    return g;
  })();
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
    gemBlue: new THREE.MeshPhysicalMaterial({ color: 0x4db2ff, emissive: 0x1664c0, emissiveIntensity: 0.55, roughness: 0.06, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, iridescence: 0.5, iridescenceIOR: 1.3, flatShading: true, envMapIntensity: 2.2 }),
    gemPurple: new THREE.MeshPhysicalMaterial({ color: 0xb45cff, emissive: 0x7a2fd0, emissiveIntensity: 0.65, roughness: 0.06, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, iridescence: 0.65, iridescenceIOR: 1.3, flatShading: true, envMapIntensity: 2.4 }),
    voidHole: new THREE.MeshStandardMaterial({ map: holeTexture(), roughness: 1, metalness: 0 }),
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
  private assets: AssetFactory;
  theme: 'classic' | 'christmas' = 'classic';
  private trackTopMat!: THREE.MeshStandardMaterial;
  private railMatRef: THREE.Material | null = null;
  private classicTopTex: THREE.Texture | null = null;
  private xmasTopTex: THREE.Texture | null = null;
  private classicTopNormal: THREE.Texture | null = null;
  private classicTopRough: THREE.Texture | null = null;
  private xmasTopNormal: THREE.Texture | null = null;
  private xmasTopRough: THREE.Texture | null = null;
  private kerbMat: THREE.MeshStandardMaterial | null = null;
  private accentMat: THREE.MeshStandardMaterial | null = null;
  private jointMat: THREE.MeshStandardMaterial | null = null;
  private classicChevronTex: THREE.Texture | null = null;
  private xmasChevronTex: THREE.Texture | null = null;

  constructor(scene: THREE.Scene, assets: AssetFactory) {
    this.assets = assets;
    this.starGeo = assets.buildStarGeo();
    scene.add(this.course);
    const topDetail = trackTopDetail(false);
    topDetail.normal.repeat.set(1, 80);
    topDetail.roughness.repeat.set(1, 80);
    this.classicTopNormal = topDetail.normal;
    this.classicTopRough = topDetail.roughness;
    const topMat = new THREE.MeshStandardMaterial({
      map: trackTopTexture(),
      normalMap: topDetail.normal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 1,
      roughnessMap: topDetail.roughness,
      metalness: 0.04,
    });
    this.trackTopMat = topMat;
    this.classicTopTex = topMat.map;
    const sideDetail = trackSideDetail();
    sideDetail.roughness.repeat.set(60, 1);
    sideDetail.normal.repeat.set(60, 1);
    sideDetail.normal.wrapT = THREE.ClampToEdgeWrapping;
    const sideMat = new THREE.MeshStandardMaterial({
      map: trackSideTexture(),
      normalMap: sideDetail.normal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 1,
      roughnessMap: sideDetail.roughness,
      metalness: 0.08,
    });
    const bottomMat = new THREE.MeshStandardMaterial({ color: 0x9fb2c9, roughness: 0.8 });
    // BoxGeometry material order: +x, -x, +y (top), -y (bottom), +z, -z.
    this.runway = new THREE.Mesh(
      new THREE.BoxGeometry(TRACK_WIDTH, 0.9, 400),
      [sideMat, sideMat, topMat, bottomMat, sideMat, sideMat],
    );
    this.runway.position.set(0, -0.45, 0);
    this.runway.castShadow = true;
    this.runway.receiveShadow = true;
    this.trackGroup.add(this.runway);
    // Beveled edge kerbs + accent inlay + periodic expansion joints give real specular breaks up close.
    {
      this.kerbMat = new THREE.MeshStandardMaterial({ color: 0xf2cf7a, roughness: 0.34, metalness: 0.4 });
      this.accentMat = new THREE.MeshStandardMaterial({ color: 0xf06a4d, roughness: 0.42, metalness: 0.12 });
      this.jointMat = new THREE.MeshStandardMaterial({ color: 0xb9a78a, roughness: 0.82 });
      const kerbGeo = new RoundedBoxGeometry(0.15, 0.036, 400, 2, 0.014);
      const accentGeo = new RoundedBoxGeometry(0.045, 0.024, 400, 2, 0.009);
      for (const s of [-1, 1]) {
        const kerb = new THREE.Mesh(kerbGeo, this.kerbMat);
        kerb.position.set(s * (TRACK_WIDTH / 2 - 0.12), 0.014, 0);
        kerb.castShadow = false;
        kerb.receiveShadow = true;
        const accent = new THREE.Mesh(accentGeo, this.accentMat);
        accent.position.set(s * (TRACK_WIDTH / 2 - 0.245), 0.012, 0);
        accent.castShadow = false;
        accent.receiveShadow = true;
        this.trackGroup.add(kerb, accent);
      }
      const jointGeo = new RoundedBoxGeometry(TRACK_WIDTH - 0.54, 0.014, 0.05, 2, 0.006);
      const joints = new THREE.InstancedMesh(jointGeo, this.jointMat, 81);
      joints.receiveShadow = true;
      const jm = new THREE.Matrix4();
      for (let i = 0; i < 81; i++) {
        jm.makeTranslation(0, 0.008, -200 + i * 5);
        joints.setMatrixAt(i, jm);
      }
      joints.instanceMatrix.needsUpdate = true;
      this.trackGroup.add(joints);
    }
    // Golden-yellow outer rails with glowing cyan inner trim (matches Sample Render).
    const railMat = assets.paintMat(0xffc928);
    this.railMatRef = railMat;
    const glowMat = new THREE.MeshStandardMaterial({ color: 0x9be9ff, emissive: 0x31dfff, emissiveIntensity: 1.4, roughness: 0.25 });
    for (const s of [-1, 1]) {
      const railGeo = new THREE.CylinderGeometry(0.21, 0.21, 400, 18);
      railGeo.rotateX(Math.PI / 2);
      railGeo.scale(1, 0.65, 1);
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(s * (TRACK_WIDTH / 2 + 0.19), 0.1, 0);
      rail.castShadow = true;
      rail.receiveShadow = true;
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 400), glowMat);
      glow.position.set(s * (TRACK_WIDTH / 2 + 0.02), 0.21, 0);
      this.trackGroup.add(rail, glow);
    }
    // Chunky rail brackets every 8 m (single InstancedMesh) add speed cues and depth to the edge.
    {
      const count = 50 * 2;
      const bracketGeo = new RoundedBoxGeometry(0.34, 0.2, 0.55, 2, 0.05);
      const bracketMat = new THREE.MeshStandardMaterial({ color: 0x2c4a78, roughness: 0.4, metalness: 0.45 });
      const brackets = new THREE.InstancedMesh(bracketGeo, bracketMat, count);
      brackets.castShadow = true;
      brackets.receiveShadow = true;
      const m4 = new THREE.Matrix4();
      let idx = 0;
      for (const s of [-1, 1]) {
        for (let i = 0; i < 50; i++) {
          m4.makeTranslation(s * (TRACK_WIDTH / 2 + 0.06), 0.04, -196 + i * 8);
          brackets.setMatrixAt(idx++, m4);
        }
      }
      brackets.instanceMatrix.needsUpdate = true;
      this.trackGroup.add(brackets);
    }
    this.trackGroup.position.set(0, 0, -104);
    scene.add(this.trackGroup);
  }

  /** Slide the single runway along the ball (snapped to the 5 m tile) so ends stay beyond fog. */
  followRunway(ballZ: number): void {
    this.trackGroup.position.z = Math.round((ballZ - 110) / 5) * 5;
  }

  /** Swap runway/gem/boost visuals between Classic and Christmas themes (geometry unchanged). */
  setTheme(world: 'classic' | 'christmas'): void {
    this.theme = world;
    const xmas = world === 'christmas';
    if (!this.xmasTopTex) {
      this.xmasTopTex = christmasTrackTexture();
      const d = trackTopDetail(true);
      d.normal.repeat.set(1, 80);
      d.roughness.repeat.set(1, 80);
      this.xmasTopNormal = d.normal;
      this.xmasTopRough = d.roughness;
    }
    this.trackTopMat.map = xmas ? this.xmasTopTex : this.classicTopTex;
    this.trackTopMat.normalMap = xmas ? this.xmasTopNormal : this.classicTopNormal;
    this.trackTopMat.roughnessMap = xmas ? this.xmasTopRough : this.classicTopRough;
    this.trackTopMat.needsUpdate = true;
    if (this.railMatRef instanceof THREE.MeshPhysicalMaterial) {
      this.railMatRef.color.setHex(xmas ? 0xd9232e : 0xffc928);
    }
    if (this.kerbMat) {
      this.kerbMat.color.setHex(xmas ? 0xcfeaff : 0xf2cf7a);
      this.kerbMat.emissive.setHex(xmas ? 0x2a7fc8 : 0x000000);
      this.kerbMat.emissiveIntensity = xmas ? 0.18 : 0;
      this.kerbMat.metalness = xmas ? 0.1 : 0.4;
      this.kerbMat.roughness = xmas ? 0.24 : 0.34;
    }
    if (this.accentMat) this.accentMat.color.setHex(xmas ? 0x1e9e4f : 0xf06a4d);
    if (this.jointMat) this.jointMat.color.setHex(xmas ? 0x8fb2d6 : 0xb9a78a);
    if (!this.classicChevronTex) this.classicChevronTex = this.chevronMat.map;
    if (!this.xmasChevronTex) this.xmasChevronTex = christmasChevronTexture();
    this.chevronMat.map = xmas ? this.xmasChevronTex : this.classicChevronTex;
    this.chevronMat.needsUpdate = true;
    // Gem palette: purple -> ruby red, blue -> ice cyan in Christmas World
    this.mat.gemPurple.color.setHex(xmas ? 0xe8303c : 0xb45cff);
    this.mat.gemPurple.emissive.setHex(xmas ? 0xa01020 : 0x7a2fd0);
    this.mat.gemBlue.color.setHex(xmas ? 0x7fe0ff : 0x4db2ff);
    this.mat.gemBlue.emissive.setHex(xmas ? 0x2f8fc4 : 0x1664c0);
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

  // ---- Cached geometry helpers for crafted obstacle/collectible rigs (RCI-107) ----
  private roundedGeo(w: number, h: number, d: number, r = 0.05): THREE.BufferGeometry {
    return this.assets.geo('rbox-' + w.toFixed(2) + '-' + h.toFixed(2) + '-' + d.toFixed(2) + '-' + r.toFixed(2), () => new RoundedBoxGeometry(w, h, d, 3, r));
  }
  private cylShape(rTop: number, rBot: number, h: number, seg = 16): THREE.BufferGeometry {
    return this.assets.geo('ocyl-' + rTop + '-' + rBot + '-' + h + '-' + seg, () => new THREE.CylinderGeometry(rTop, rBot, h, seg));
  }
  private torusShape(radius: number, tube: number, radialSeg = 8, tubularSeg = 24, arc = Math.PI * 2): THREE.BufferGeometry {
    return this.assets.geo('otor-' + radius + '-' + tube + '-' + radialSeg + '-' + tubularSeg + '-' + arc.toFixed(3), () => new THREE.TorusGeometry(radius, tube, radialSeg, tubularSeg, arc));
  }
  private coneShape(r: number, h: number, seg = 12): THREE.BufferGeometry {
    return this.assets.geo('ocone-' + r + '-' + h + '-' + seg, () => new THREE.ConeGeometry(r, h, seg));
  }
  private sphereShape(r: number, wSeg = 16, hSeg = 12): THREE.BufferGeometry {
    return this.assets.geo('osph-' + r + '-' + wSeg + '-' + hSeg, () => new THREE.SphereGeometry(r, wSeg, hSeg));
  }
  private part(g: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true): THREE.Mesh {
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow; m.receiveShadow = shadow;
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
    let overlayObj: THREE.Object3D | null = null;
    let holeFrameGrp: THREE.Group | null = null;
    if (kind === 'disappearing') {
      fadeMat = new THREE.MeshStandardMaterial({ color: 0xb79aff, roughness: 0.35, transparent: true });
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
      const pad = this.assets.buildBouncePad();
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
      const slabGroup = new THREE.Group();
      const slab = this.box(this.mat.breakable, w, 0.05, d, 0, 0.025, 0);
      slab.castShadow = false;
      slabGroup.add(slab);
      for (let i = 0; i < 3; i++) {
        const crack = this.box(this.mat.crack, rand(0.9, 1.7), 0.04, 0.12, rand(-w / 4, w / 4), 0.05, rand(-d / 4, d / 4));
        crack.rotation.y = rand(0, Math.PI);
        crack.castShadow = false;
        slabGroup.add(crack);
      }
      group.add(slabGroup);
      overlayObj = slabGroup;
      // Dark hole panel revealed the moment the tile breaks (visual == collision).
      const hole = new THREE.Group();
      const holePanel = this.box(this.mat.voidHole, w, 0.04, d, 0, 0.02, 0);
      holePanel.castShadow = false;
      hole.add(holePanel);
      hole.visible = false;
      group.add(hole);
      holeFrameGrp = hole;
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
      // Surface overlay on the continuous runway. Visual and collision are swapped
      // in the SAME frame in update(): flicker while solid, dark HOLE panel the
      // instant it turns non-solid — never a solid-looking road you fall through.
      const overlay = this.box(fadeMat ?? this.mat.trimPurple, w, 0.05, d, 0, 0.03, 0);
      overlay.castShadow = false;
      group.add(overlay);
      overlayObj = overlay;
      const frame = new THREE.Group();
      const edgeMat = this.assets.paintMat(0xff3355, 0xff0033, 1.2);
      for (const s of [-1, 1]) {
        const edgeX = this.box(edgeMat, 0.14, 0.09, d, s * (w / 2 - 0.07), 0.05, 0);
        const edgeZ = this.box(edgeMat, w, 0.09, 0.14, 0, 0.05, s * (d / 2 - 0.07));
        edgeX.castShadow = false; edgeZ.castShadow = false;
        frame.add(edgeX, edgeZ);
      }
      frame.visible = false;
      group.add(frame);
      holeFrameGrp = frame;
    }

    return {
      kind, group, w, d, topY, yFront, yBack,
      baseX: x, baseZ: z, angle: 0, angleDelta: 0,
      delta: new THREE.Vector3(), phase: rand(0, Math.PI * 2),
      speed: rand(0.7, 1.15), range: kind === 'moving' ? rand(0.5, 0.9) : rand(1.2, 2),
      solid: true, stood: 0, broken: false, fallVel: 0, cycleT: rand(0, 1.5),
      checkpointHit: false, boostCooldown: 0, fadeMat, overlay: overlayObj, holeFrame: holeFrameGrp, centerZ: z,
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

  /** Detailed sculpted mini-island prop beside the track, built from AssetFactory parts. */
  private addBiomeProp(group: THREE.Group, biomeIdx: number, w: number, d: number): void {
    if (this.theme === 'christmas') {
      const side = Math.random() < 0.5 ? -1 : 1;
      const px = side * (w / 2 + rand(1.3, 2.8));
      const pz = rand(-d / 3, d / 3);
      const R = rand(1.6, 2.3);
      const base = this.assets.buildIslandBase(R, true, biomeIdx * 3 + 1, this.assets.snowMat());
      base.position.set(px, -0.5, pz);
      const onTop = (obj: THREE.Object3D, x: number, z: number, y = 0.42) => { obj.position.set(x, y, z); base.add(obj); };
      const variant = Math.floor(Math.random() * 4);
      if (variant === 0) {
        onTop(this.assets.buildDecoratedTree(0.62), 0, 0);
        onTop(this.assets.buildSnowman(0.7), R * 0.5, R * 0.35);
      } else if (variant === 1) {
        onTop(this.assets.buildTree('pine', 0.6), -0.3, 0);
        onTop(this.assets.buildGiftBox(0.6, 0xd9232e), 0.55, 0.35);
      } else if (variant === 2) {
        onTop(this.assets.buildCabin(), 0, 0);
      } else {
        onTop(this.assets.buildTree('pine', 0.55), -0.4, 0.1);
        onTop(this.assets.buildProp('lamp'), 0.55, -0.2);
      }
      group.add(base);
      return;
    }
    const side = Math.random() < 0.5 ? -1 : 1;
    const px = side * (w / 2 + rand(1.3, 2.8));
    const pz = rand(-d / 3, d / 3);
    const R = rand(1.6, 2.3);
    const base = this.assets.buildIslandBase(R, biomeIdx === 0 || biomeIdx === 3, biomeIdx * 3 + 1);
    base.position.set(px, -0.5, pz);
    const onTop = (obj: THREE.Object3D, x: number, z: number, y = 0.4) => { obj.position.set(x, y, z); base.add(obj); };

    if (biomeIdx === 1) {
      onTop(this.assets.buildTree('autumn', 0.55), -0.35, 0);
      onTop(this.assets.buildProp('crates'), 0.6, 0.35);
    } else if (biomeIdx === 2) {
      onTop(this.assets.buildTree('pine', 0.58), -0.45, 0.15);
      onTop(this.assets.buildTree('pine', 0.4), 0.6, -0.35);
    } else if (biomeIdx === 3) {
      onTop(this.assets.buildTree('oak', 0.6), -0.35, 0);
      onTop(this.assets.buildProp('crystal'), 0.65, 0.4);
    } else if (biomeIdx === 4) {
      onTop(this.assets.buildProp('crystal'), 0.1, 0);
      onTop(this.assets.buildProp('crates'), -0.75, 0.35);
    } else if (biomeIdx === 5) {
      onTop(this.assets.buildProp('crystal'), -0.35, 0);
      onTop(this.assets.buildProp('lamp'), 0.65, -0.25);
    } else {
      onTop(this.assets.buildTree(Math.random() < 0.4 ? 'cherry' : 'oak', 0.62), -0.2, 0);
      if (Math.random() < 0.55) onTop(this.assets.buildProp('fence'), R * 0.42, 0.5);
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
    const d = kind === 'checkpoint' ? 14
      : kind === 'disappearing' || kind === 'breakable' ? rand(5, 6.5)
      : rand(10, 14);
    const x = 0;
    const yBack = 0;
    const yFront = 0;
    const topY = 0;
    const centerZ = this.nextEdgeZ - d / 2;

    const platform = this.makePlatform({ kind, x, topY, z: centerZ, w, d, dist, biomeIdx, yFront, yBack });
    this.platforms.push(platform);
    this.course.add(platform.group);

    // Gem line (or a gold-coin line) along the runway; occasionally a special pickup.
    if (Math.random() < 0.6 && kind !== 'checkpoint') {
      const gx = clamp(rand(-1, 1) * (w / 2 - 0.8), -(w / 2 - 0.8), w / 2 - 0.8);
      const roll = Math.random();
      if (roll < 0.1) {
        const specials: CollectibleKind[] = ['shield', 'lightning', 'key'];
        this.addCollectible(specials[Math.floor(Math.random() * specials.length)], new THREE.Vector3(gx, 1.2, 0), platform.group);
      } else if (this.theme === 'christmas' && roll < 0.34) {
        const lineKind: CollectibleKind = Math.random() < 0.5 ? 'candy' : 'gift';
        for (let i = -1; i <= 1; i++) {
          this.addCollectible(lineKind, new THREE.Vector3(gx, 1.15, i * 2.2), platform.group);
        }
      } else {
        const coinLine = roll < 0.4;
        for (let i = -1; i <= 1; i++) {
          this.addCollectible(coinLine ? 'coin' : Math.random() < 0.35 ? 'purple' : 'blue', new THREE.Vector3(gx, 1.15, i * 2.2), platform.group);
        }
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
    let mesh: THREE.Object3D;
    if (kind === 'gift') {
      mesh = this.assets.buildGiftBox(0.85, Math.random() < 0.5 ? 0xd9232e : 0x1e9e4f);
      mesh.scale.setScalar(1.05);
    } else if (kind === 'coin') {
      // Struck coin: rounded body, raised outer rim, inner bezel, embossed star on both faces.
      const coin = new THREE.Group();
      const body = this.part(this.cylShape(0.4, 0.4, 0.1, 28), this.mat.coin, 0, 0, 0);
      body.rotation.x = Math.PI / 2;
      const rim = this.part(this.torusShape(0.4, 0.055, 10, 30), this.mat.coin, 0, 0, 0);
      const bezel = this.part(this.torusShape(0.29, 0.024, 8, 26), this.mat.coin, 0, 0, 0.02);
      const embossMat = this.assets.paintMat(0xffdf6b, 0x9a6400, 0.55);
      const face = this.part(this.assets.buildStarGeo(), embossMat, 0, 0, 0.055, false);
      face.scale.setScalar(0.52);
      const faceBack = this.part(this.assets.buildStarGeo(), embossMat, 0, 0, -0.055, false);
      faceBack.scale.setScalar(0.52);
      faceBack.rotation.y = Math.PI;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const stud = this.part(this.sphereShape(0.032, 8, 6), embossMat, Math.cos(a) * 0.345, Math.sin(a) * 0.345, 0.045, false);
        stud.scale.z = 0.8;
        coin.add(stud);
      }
      coin.add(body, rim, bezel, face, faceBack);
      mesh = coin;
    } else {
      const geo = kind === 'star' ? this.starGeo
        : kind === 'shield' ? this.shieldGeo
        : kind === 'lightning' ? this.boltGeo
        : kind === 'key' ? this.keyGeo
        : kind === 'candy' ? this.candyGeo
        : this.gemGeo;
      const mat = kind === 'star' ? this.mat.star
        : kind === 'shield' ? this.assets.paintMat(0x2f8bff, 0x1664c0, 0.8)
        : kind === 'lightning' ? this.assets.paintMat(0xffd84d, 0xcc9500, 1.1)
        : kind === 'key' ? this.assets.paintMat(0xffc928, 0x8a6500, 0.5)
        : kind === 'candy' ? this.assets.redWhiteMat()
        : kind === 'purple' ? this.mat.gemPurple : this.mat.gemBlue;
      mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
    }
    if (kind === 'star') mesh.scale.setScalar(1.55);
    else if (kind === 'coin') mesh.scale.setScalar(1.2);
    else if (kind === 'key') {
      mesh.scale.setScalar(1.5);
      // Shaft + rounded teeth merged visually as children (key silhouette).
      const gold = this.assets.paintMat(0xffc928, 0x8a6500, 0.5);
      const shaft = this.part(this.cylShape(0.05, 0.05, 0.55, 10), gold, 0.3, 0, 0);
      shaft.rotation.z = Math.PI / 2;
      const toothGeo = this.roundedGeo(0.07, 0.22, 0.09, 0.022);
      mesh.add(shaft);
      for (const tx of [0.42, 0.55]) mesh.add(this.part(toothGeo, gold, tx, -0.16, 0));
    }
    else mesh.scale.setScalar(1.4);
    if (kind === 'shield') {
      const rimChild = new THREE.Mesh(this.shieldGeo, this.assets.paintMat(0x9fd8ff, 0x4aa8ff, 0.75));
      rimChild.scale.set(1.1, 1.1, 0.72);
      rimChild.position.z = -0.03;
      mesh.add(rimChild);
      const starChild = new THREE.Mesh(this.starGeo, this.assets.paintMat(0xffffff, 0xbfe8ff, 0.4));
      starChild.scale.setScalar(0.55);
      starChild.position.z = 0.09;
      mesh.add(starChild);
    }
    // Soft glow puddle under gems/coins, as in the references (materials cached per colour).
    if (kind !== 'star') {
      const glowColor = kind === 'purple' ? (this.theme === 'christmas' ? 0xe8303c : 0xa34bff) : kind === 'coin' || kind === 'key' || kind === 'gift' ? 0xffc928 : kind === 'lightning' ? 0xffd84d : kind === 'candy' ? 0xff5566 : 0x3aa0ff;
      let glowMat = this.glowMats.get(glowColor);
      if (!glowMat) {
        glowMat = new THREE.MeshBasicMaterial({ color: glowColor, transparent: true, opacity: 0.32, depthWrite: false });
        this.glowMats.set(glowColor, glowMat);
      }
      const glow = new THREE.Mesh(this.glowGeo, glowMat);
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
      value: kind === 'star' ? 10 : kind === 'purple' ? 5 : kind === 'candy' ? 3 : kind === 'gift' ? 5 : 1, // specials bypass gemsRun in SkyBallGame handlers
    });
  }

  private addObstacle(platform: Platform): void {
    const kinds: ObstacleKind[] = ['bar', 'block', 'barrier', 'hammer', 'roller', 'crane', 'laser', 'spiketrap'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const xmas = this.theme === 'christmas';
    const pivot = new THREE.Group();
    let head: THREE.Object3D | null = null;
    const localZ = rand(-platform.d / 4, platform.d / 4);
    const yellow = this.assets.paintMat(0xffc928);
    const gold = this.assets.paintMat(0xffc928, 0x7a5200, 0.3);
    const red = this.assets.paintMat(0xe22c2e);
    const green = this.assets.paintMat(0x1e9e4f);
    const darkMetal = this.assets.metalMat(0x3a465e, 0.4);
    const chrome = this.assets.metalMat(0xe2eaf4, 0.2);
    const redGlow = this.assets.paintMat(0xff3355, 0xff0033, 1.8);
    const snow = this.assets.snowMat();
    const baseTrimMat = xmas ? gold : chrome;
    const postMat = xmas ? green : darkMetal;

    if (kind === 'bar') {
      const len = platform.w * 1.3;
      const base = this.part(this.cylShape(0.66, 0.74, 0.22, 28), xmas ? snow : yellow, 0, 0.11, 0);
      const baseTrim = this.part(this.torusShape(0.67, 0.06, 10, 32), baseTrimMat, 0, 0.22, 0);
      baseTrim.rotation.x = Math.PI / 2;
      const column = this.part(this.cylShape(0.22, 0.32, 0.78, 20), postMat, 0, 0.6, 0);
      const collar = this.part(this.torusShape(0.26, 0.055, 10, 24), xmas ? red : chrome, 0, 0.82, 0);
      collar.rotation.x = Math.PI / 2;
      pivot.add(base, baseTrim, column, collar);
      if (xmas) {
        // Spinning snowflake sweeper on a snowy machine base with gold bands.
        const cap = this.part(this.cylShape(0.3, 0.22, 0.16, 20), gold, 0, 1.02, 0);
        const flake = this.assets.buildSnowflakeObstacle();
        flake.position.y = 1.55;
        pivot.add(cap, flake);
        head = flake;
      } else {
        // Spinning candy-striped sweeper arm with chrome collars, gold end caps & red knobs.
        const cap = this.part(this.cylShape(0.4, 0.46, 0.16, 24), yellow, 0, 1.04, 0);
        const capRing = this.part(this.torusShape(0.43, 0.05, 10, 26), chrome, 0, 1.13, 0);
        capRing.rotation.x = Math.PI / 2;
        const beacon = this.part(this.sphereShape(0.09, 12, 10), redGlow, 0, 1.25, 0, false);
        const arm = this.part(
          this.assets.geo('sweeper-arm-' + len.toFixed(2), () => new THREE.CylinderGeometry(0.17, 0.17, len - 0.5, 22)),
          this.assets.redWhiteMat(), 0, 0.95, 0,
        );
        arm.rotation.z = Math.PI / 2;
        const collarGeo = this.assets.geo('sweeper-collar', () => new THREE.CylinderGeometry(0.21, 0.21, 0.16, 18));
        const centerCollar = this.part(collarGeo, chrome, 0, 0.95, 0);
        centerCollar.rotation.z = Math.PI / 2;
        pivot.add(cap, capRing, beacon, arm, centerCollar);
        for (const s of [-1, 1]) {
          const endCap = this.part(this.cylShape(0.25, 0.27, 0.24, 20), gold, s * (len / 2 - 0.22), 0.95, 0);
          endCap.rotation.z = Math.PI / 2;
          const midCollar = this.part(collarGeo, chrome, s * len * 0.22, 0.95, 0);
          midCollar.rotation.z = Math.PI / 2;
          const knob = this.part(this.sphereShape(0.24, 18, 14), red, s * (len / 2 + 0.02), 0.95, 0);
          pivot.add(endCap, midCollar, knob);
        }
      }
      pivot.position.set(0, 0, localZ);
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head, speed: rand(1.1, 1.8), phase: rand(0, 6.28), range: 0, len, localZ });
    } else if (kind === 'block') {
      if (xmas) {
        // Giant gift box blocker with a smaller gift on top.
        const gift = this.assets.buildGiftBox(1.3, 0xd9232e);
        pivot.add(gift);
        const topGift = this.assets.buildGiftBox(0.75, 0x1e9e4f);
        topGift.position.set(0.18, 1.02, 0.1);
        topGift.rotation.y = 0.4;
        pivot.add(topGift);
        head = gift;
      } else {
        // Hazard-striped steel block with bolted corner posts, cap plates and a warning beacon.
        const block = new THREE.Group();
        const body = this.part(this.roundedGeo(1.26, 1.22, 1.26, 0.09), this.assets.yellowBlackMat(), 0, 0.68, 0);
        const topPlate = this.part(this.roundedGeo(1.34, 0.14, 1.34, 0.05), chrome, 0, 1.33, 0);
        const botPlate = this.part(this.roundedGeo(1.34, 0.12, 1.34, 0.05), darkMetal, 0, 0.06, 0);
        block.add(body, topPlate, botPlate);
        const cornerGeo = this.roundedGeo(0.14, 1.3, 0.14, 0.04);
        const rivetGeo = this.sphereShape(0.045, 8, 6);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          block.add(this.part(cornerGeo, darkMetal, sx * 0.61, 0.68, sz * 0.61));
          block.add(this.part(rivetGeo, yellow, sx * 0.5, 1.41, sz * 0.5, false));
        }
        const beaconBase = this.part(this.cylShape(0.14, 0.18, 0.1, 14), darkMetal, 0, 1.45, 0);
        const beacon = this.part(this.sphereShape(0.12, 14, 10), redGlow, 0, 1.56, 0, false);
        block.add(beaconBase, beacon);
        pivot.add(block);
        head = block;
      }
      pivot.position.set(0, 0, localZ);
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head, speed: rand(0.9, 1.5), phase: rand(0, 6.28), range: Math.max(0.8, platform.w / 2 - 0.9), len: 0, localZ });
    } else if (kind === 'roller') {
      const roller = new THREE.Group();
      if (xmas) {
        // Giant snowball with ornament dots on both flanks so its roll reads.
        const ball = this.assets.buildSnowball(0.62);
        roller.add(ball);
        const dotCols = [0xff3355, 0xffc928, 0x31dfff];
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          for (const zs of [-1, 1]) {
            const dot = this.part(
              this.sphereShape(0.09, 12, 10), this.assets.paintMat(dotCols[i % 3], dotCols[i % 3], 0.8),
              Math.cos(a) * 0.54, Math.sin(a) * 0.54, zs * 0.26, false,
            );
            roller.add(dot);
          }
        }
      } else {
        // Bulging candy-red stave barrel with gold bands, chrome caps and radial chrome spikes.
        const barrelGeo = this.assets.geo('roller-barrel', () => {
          const profile = [
            new THREE.Vector2(0.0, -0.84), new THREE.Vector2(0.38, -0.84), new THREE.Vector2(0.5, -0.68),
            new THREE.Vector2(0.56, -0.34), new THREE.Vector2(0.58, 0.0), new THREE.Vector2(0.56, 0.34),
            new THREE.Vector2(0.5, 0.68), new THREE.Vector2(0.38, 0.84), new THREE.Vector2(0.0, 0.84),
          ];
          const g = new THREE.LatheGeometry(profile, 26);
          g.rotateZ(Math.PI / 2);
          return g;
        });
        roller.add(this.part(barrelGeo, this.assets.paintMat(0xd92b2b, 0x5a0c0c, 0.12), 0, 0, 0));
        for (const bx of [-0.62, 0, 0.62]) {
          const radius = bx === 0 ? 0.59 : 0.57;
          const band = this.part(this.torusShape(radius, 0.055, 10, 26), bx === 0 ? yellow : gold, bx, 0, 0);
          band.rotation.y = Math.PI / 2;
          roller.add(band);
        }
        for (const s of [-1, 1]) {
          const cap = this.part(this.cylShape(0.36, 0.4, 0.14, 22), chrome, s * 0.86, 0, 0);
          cap.rotation.z = Math.PI / 2;
          const lug = this.part(this.torusShape(0.16, 0.05, 8, 18), yellow, s * 0.94, 0, 0);
          lug.rotation.y = Math.PI / 2;
          roller.add(cap, lug);
        }
        const spikeGeo = this.assets.geo('roller-spike', () => new THREE.ConeGeometry(0.09, 0.34, 10));
        const collarGeo = this.assets.geo('roller-spike-collar', () => new THREE.CylinderGeometry(0.11, 0.13, 0.08, 10));
        const spikeMat = this.assets.metalMat(0xe2eaf4, 0.22);
        for (let ringI = 0; ringI < 5; ringI++) {
          for (let s = 0; s < 6; s++) {
            const a = (s / 6) * Math.PI * 2 + ringI * 0.5;
            const dirY = Math.cos(a), dirZ = Math.sin(a);
            const collar = this.part(collarGeo, yellow, -0.68 + ringI * 0.34, dirY * 0.56, dirZ * 0.56);
            collar.rotation.x = a;
            const spike = this.part(spikeGeo, spikeMat, -0.68 + ringI * 0.34, dirY * 0.7, dirZ * 0.7);
            spike.rotation.x = a;
            roller.add(collar, spike);
          }
        }
      }
      roller.position.set(0, 0.62, 0);
      pivot.add(roller);
      pivot.position.set(0, 0, localZ);
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head: roller, speed: rand(1.0, 1.6), phase: rand(0, 6.28), range: Math.max(0.9, platform.w / 2 - 1.2), len: 0, localZ });
    } else if (kind === 'hammer') {
      // Twin gantry columns with base plates, collars, diagonal braces and end finials.
      for (const s of [-1, 1]) {
        const px = s * (platform.w / 2 + 0.4);
        const foot = this.part(this.cylShape(0.5, 0.58, 0.24, 24), xmas ? snow : yellow, px, 0.12, localZ);
        const footTrim = this.part(this.torusShape(0.5, 0.05, 8, 24), baseTrimMat, px, 0.24, localZ);
        footTrim.rotation.x = Math.PI / 2;
        const post = this.part(this.cylShape(0.12, 0.17, 2.0, 16), postMat, px, 1.12, localZ);
        const postCollar = this.part(this.torusShape(0.16, 0.045, 8, 18), xmas ? red : yellow, px, 2.02, localZ);
        postCollar.rotation.x = Math.PI / 2;
        const brace = this.part(this.cylShape(0.05, 0.05, 0.92, 8), darkMetal, px - s * 0.4, 1.97, localZ);
        brace.rotation.z = s * 1.13;
        platform.group.add(foot, footTrim, post, postCollar, brace);
      }
      const cross = this.part(
        this.assets.geo('hammer-beam-' + platform.w.toFixed(2), () => new THREE.CylinderGeometry(0.11, 0.11, platform.w + 0.8, 16)),
        darkMetal, 0, 2.18, localZ,
      );
      cross.rotation.z = Math.PI / 2;
      platform.group.add(cross);
      for (const s of [-1, 1]) {
        platform.group.add(this.part(this.sphereShape(0.15, 12, 10), s === 1 ? (xmas ? gold : red) : (xmas ? red : gold), s * (platform.w / 2 + 0.72), 2.18, localZ));
      }
      const arm = this.part(this.cylShape(0.085, 0.085, 1.5, 12), darkMetal, 0, -0.75, 0);
      pivot.add(arm);
      if (xmas) {
        // Giant glossy red ornament mallet with gold cap, neck band, belt and snow dusting.
        const orn = this.part(this.assets.geo('orn-mallet', () => new THREE.SphereGeometry(0.55, 26, 20)), this.assets.paintMat(0xd9232e, 0x6a0c14, 0.25), 0, -1.65, 0);
        orn.scale.set(1.25, 1, 1);
        const capTop = this.part(this.cylShape(0.17, 0.19, 0.22, 18), gold, 0, -1.07, 0);
        const capRing = this.part(this.torusShape(0.19, 0.045, 8, 18), gold, 0, -1.17, 0);
        capRing.rotation.x = Math.PI / 2;
        const belt = this.part(this.torusShape(0.56, 0.05, 10, 30), gold, 0, -1.65, 0);
        belt.rotation.y = Math.PI / 2;
        const snowDust = this.part(this.sphereShape(0.2, 12, 10), snow, -0.36, -1.28, 0.14, false);
        snowDust.scale.set(1.3, 0.55, 1.1);
        pivot.add(orn, capTop, capRing, belt, snowDust);
        head = orn;
      } else {
        // Candy-striped mallet drum with chrome end caps, gold lugs and a center hub band.
        const mallet = new THREE.Group();
        const drum = this.part(this.assets.geo('mallet-drum', () => new THREE.CylinderGeometry(0.44, 0.44, 1.18, 26)), this.assets.redWhiteMat(), 0, 0, 0);
        drum.rotation.z = Math.PI / 2;
        mallet.add(drum);
        for (const s of [-1, 1]) {
          const cap = this.part(this.cylShape(0.47, 0.47, 0.12, 24), chrome, s * 0.62, 0, 0);
          cap.rotation.z = Math.PI / 2;
          const rim = this.part(this.torusShape(0.45, 0.06, 10, 26), chrome, s * 0.62, 0, 0);
          rim.rotation.y = Math.PI / 2;
          const hubCap = this.part(this.sphereShape(0.12, 12, 10), yellow, s * 0.72, 0, 0);
          mallet.add(cap, rim, hubCap);
        }
        const band = this.part(this.torusShape(0.455, 0.055, 10, 26), yellow, 0, 0, 0);
        band.rotation.y = Math.PI / 2;
        mallet.add(band);
        mallet.position.set(0, -1.65, 0);
        pivot.add(mallet);
        head = mallet;
      }
      pivot.position.set(0, 2.18, localZ);
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head, speed: rand(1.3, 2.0), phase: rand(0, 6.28), range: 0.95, len: 0, localZ });
    } else if (kind === 'crane') {
        // Gantry post, braced boom, counterweight and sheave.
        const sideX = platform.w / 2 + 0.45;
        const tipX = 0.1 - (platform.w + 0.4) / 2;
        const foot = this.part(this.cylShape(0.52, 0.6, 0.24, 24), xmas ? snow : yellow, sideX, 0.12, localZ);
        const footTrim = this.part(this.torusShape(0.5, 0.05, 8, 24), baseTrimMat, sideX, 0.24, localZ);
        footTrim.rotation.x = Math.PI / 2;
        const post = this.part(this.cylShape(0.12, 0.17, 2.6, 16), postMat, sideX, 1.3, localZ);
        const postRing = this.part(this.torusShape(0.16, 0.045, 8, 18), xmas ? red : yellow, sideX, 2.4, localZ);
        postRing.rotation.x = Math.PI / 2;
        const boom = this.part(
          this.assets.geo('crane-boom-' + platform.w.toFixed(2), () => new THREE.CylinderGeometry(0.1, 0.1, platform.w + 0.4, 16)),
          darkMetal, 0.1, 2.62, localZ,
        );
        boom.rotation.z = Math.PI / 2;
        const brace = this.part(this.cylShape(0.05, 0.05, 1.45, 8), darkMetal, sideX - 0.45, 2.2, localZ);
        brace.rotation.z = 0.83;
        const counterweight = this.part(this.roundedGeo(0.55, 0.5, 0.6, 0.07), xmas ? green : red, sideX + 0.26, 2.3, localZ);
        const pulley = this.part(this.torusShape(0.2, 0.065, 10, 22), gold, tipX, 2.48, localZ);
        const pulleyHub = this.part(this.sphereShape(0.09, 10, 8), chrome, tipX, 2.48, localZ);
        platform.group.add(foot, footTrim, post, postRing, boom, brace, counterweight, pulley, pulleyHub);

        // Sheave block + chain links hanging from the swing pivot.
        const chainMat = this.assets.metalMat(0x8d99ab, 0.35);
        const chain = this.part(this.cylShape(0.04, 0.04, 1.0, 10), chainMat, 0, -0.5, 0);
        const linkGeo = this.torusShape(0.065, 0.022, 6, 12);
        for (let i = 0; i < 4; i++) {
          const link = this.part(linkGeo, chainMat, 0, -0.15 - i * 0.23, 0);
          link.rotation.y = (i % 2) * Math.PI / 2;
          pivot.add(link);
        }
        const blockHead = this.part(this.roundedGeo(0.26, 0.2, 0.18, 0.05), xmas ? gold : yellow, 0, -1.05, 0);
        pivot.add(chain, blockHead);
        if (xmas) {
          // Peppermint swirl ornament ball with gold cap and ribbon loops.
          const ball = this.part(this.assets.geo('crane-orn', () => new THREE.SphereGeometry(0.54, 26, 20)), this.assets.redWhiteMat(), 0, -1.65, 0);
          const capTop = this.part(this.cylShape(0.15, 0.17, 0.18, 16), gold, 0, -1.1, 0);
          for (const s of [-1, 1]) {
            const loop = this.part(this.torusShape(0.14, 0.045, 8, 16), gold, s * 0.14, -1.0, 0);
            loop.rotation.z = s * 0.55;
            loop.scale.set(1.2, 0.8, 1);
            pivot.add(loop);
          }
          pivot.add(ball, capTop);
          head = ball;
        } else {
          // Steel wrecking ball with gold cross-belts, lug ring and rivet studs.
          const ball = this.part(this.assets.geo('crane-wreck', () => new THREE.SphereGeometry(0.52, 26, 20)), this.assets.metalMat(0x4b5563, 0.3), 0, -1.65, 0);
          const beltA = this.part(this.torusShape(0.52, 0.05, 10, 28), yellow, 0, -1.65, 0);
          beltA.rotation.y = Math.PI / 2;
          const beltB = this.part(this.torusShape(0.52, 0.04, 10, 28), gold, 0, -1.65, 0);
          beltB.rotation.x = Math.PI / 2;
          const lug = this.part(this.torusShape(0.11, 0.045, 8, 16), chrome, 0, -1.1, 0);
          pivot.add(ball, beltA, beltB, lug);
          head = ball;
        }
        pivot.position.set(-platform.w / 4, 2.62, localZ);
        platform.group.add(pivot);
        this.obstacles.push({ kind, platform, pivot, head, speed: rand(1.1, 1.7), phase: rand(0, 6.28), range: 0.85, len: 0, localZ });
    } else if (kind === 'laser') {
      const laserMat = new THREE.MeshStandardMaterial({ color: 0xff3355, emissive: 0xff0033, emissiveIntensity: 2.4, roughness: 0.3 });
      const laserGlowMat = this.assets.mat('laser-glow', () => new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, opacity: 0.24, depthWrite: false }));
      const podGeo = this.roundedGeo(0.28, 0.28, 0.3, 0.06);
      for (const s of [-1, 1]) {
        const px = s * (platform.w / 2 + 0.35);
        if (xmas) {
          // Candy-cane laser pylons with gold clamp pods.
          const cane = this.assets.buildCandyCane(1.85);
          cane.position.set(px, 0, localZ);
          platform.group.add(cane);
        } else {
          // Hazard-range pylons: plinth, dark column, hazard collars, cap and warning beacon.
          const plinth = this.part(this.roundedGeo(0.9, 0.2, 0.9, 0.06), yellow, px, 0.1, localZ);
          const plinthTop = this.part(this.roundedGeo(0.72, 0.12, 0.72, 0.04), darkMetal, px, 0.25, localZ);
          const post = this.part(this.cylShape(0.1, 0.14, 1.7, 16), darkMetal, px, 1.1, localZ);
          const cap = this.part(this.cylShape(0.16, 0.12, 0.14, 16), yellow, px, 1.99, localZ);
          const beacon = this.part(this.sphereShape(0.085, 12, 10), redGlow, px, 2.1, localZ, false);
          platform.group.add(plinth, plinthTop, post, cap, beacon);
          for (const by of [0.4, 1.7]) {
            const band = this.part(this.torusShape(0.14, 0.04, 8, 18), yellow, px, by, localZ);
            band.rotation.x = Math.PI / 2;
            platform.group.add(band);
          }
        }
        for (const by of [0.55, 1.25]) {
          const pod = this.part(podGeo, xmas ? gold : yellow, px, by, localZ);
          const emitter = this.part(this.cylShape(0.12, 0.12, 0.2, 16), laserMat, px - s * 0.12, by, localZ);
          emitter.rotation.z = Math.PI / 2;
          const lensRing = this.part(this.torusShape(0.13, 0.04, 8, 18), redGlow, px - s * 0.23, by, localZ);
          lensRing.rotation.y = Math.PI / 2;
          platform.group.add(pod, emitter, lensRing);
        }
      }
      for (const by of [0.55, 1.25]) {
        // Bright core + soft outer glow sheath spanning the runway.
        const glowBeam = this.part(this.cylShape(0.14, 0.14, platform.w + 0.5, 14), laserGlowMat, 0, by, localZ, false);
        glowBeam.rotation.z = Math.PI / 2;
        glowBeam.renderOrder = 2;
        pivot.add(glowBeam);
        const beam = this.part(this.cylShape(0.045, 0.045, platform.w + 0.5, 12), laserMat, 0, by, localZ, false);
        beam.rotation.z = Math.PI / 2;
        pivot.add(beam);
      }
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head: null, speed: 0, phase: 0, range: 0, len: 0, localZ });
    } else if (kind === 'spiketrap') {
      if (xmas) {
        const trap = this.assets.buildIceSpikes(2.6);
        pivot.add(trap);
        head = trap.children[0] ?? trap;
      } else {
        // Red steel plate with gold rim, front hazard strip, chrome spike collars and rounded spikes.
        const plate = this.part(this.roundedGeo(2.6, 0.16, 1.1, 0.06), this.assets.paintMat(0xd92b2b, 0x4a0808, 0.12), 0, 0.08, 0);
        const rim = this.part(this.roundedGeo(2.5, 0.08, 1.0, 0.03), gold, 0, 0.17, 0);
        pivot.add(plate, rim);
        // Segmented hazard-tape inlay along the front edge (crisp alternating blocks).
        const segGeo = this.roundedGeo(0.24, 0.035, 0.15, 0.012);
        for (let i = 0; i < 8; i++) {
          pivot.add(this.part(segGeo, i % 2 ? darkMetal : yellow, -0.84 + i * 0.24, 0.215, 0.38, false));
        }
        const spikeMat2 = this.assets.metalMat(0xe8eef6, 0.2);
        for (let i = 0; i < 5; i++) {
          const sx = -1.05 + i * 0.52;
          const h = i % 2 === 0 ? 0.66 : 0.5;
          const collar = this.part(this.cylShape(0.21, 0.26, 0.1, 16), gold, sx, 0.22, -0.04);
          const spike = this.part(this.assets.geo('trap-spike-' + h, () => new THREE.ConeGeometry(0.17, h, 14)), spikeMat2, sx, 0.27 + h / 2, -0.04);
          pivot.add(collar, spike);
        }
        head = plate;
      }
      pivot.position.set(0, 0, localZ);
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head, speed: 0, phase: 0, range: 0, len: 0, localZ });
    } else {
      // Direction barrier wall (classic: hazard chevron steel wall; christmas: ice barrier).
      const side = Math.random() < 0.5 ? -1 : 1;
      const bw = platform.w * 0.58;
      const wx = side * (platform.w / 2 - bw / 2);
      if (xmas) {
        const ice = this.assets.buildIceBarrier(bw);
        ice.position.set(wx, 0, localZ);
        pivot.add(ice);
        head = ice;
      } else {
        // Crafted hazard wall: beveled steel body, rounded chevron panels front/back, frame rails,
        // corner posts and red/amber beacons.
        const wallG = new THREE.Group();
        wallG.position.set(wx, 0.8, localZ);
        const wall = this.part(this.roundedGeo(bw, 1.6, 0.36, 0.07), darkMetal, 0, 0, 0);
        const panelGeo = this.assets.geo('barrier-panel-' + bw.toFixed(2), () => new THREE.PlaneGeometry(bw - 0.28, 0.98));
        const panel = this.part(panelGeo, this.assets.hazardChevronMat(), 0, 0.08, 0.185, false);
        panel.receiveShadow = true;
        const panelBack = this.part(panelGeo, this.assets.hazardChevronMat(), 0, 0.08, -0.185, false);
        panelBack.rotation.y = Math.PI;
        panelBack.receiveShadow = true;
        const topRail = this.part(this.roundedGeo(bw + 0.08, 0.14, 0.46, 0.05), yellow, 0, 0.78, 0);
        const botRail = this.part(this.roundedGeo(bw + 0.08, 0.14, 0.46, 0.05), yellow, 0, -0.76, 0);
        wallG.add(wall, panel, panelBack, topRail, botRail);
        for (const sx of [-1, 1]) {
          const endPost = this.part(this.roundedGeo(0.16, 1.62, 0.46, 0.05), yellow, sx * (bw / 2 - 0.06), 0, 0);
          const lamp = this.part(this.sphereShape(0.1, 12, 10), redGlow, sx * (bw / 2 - 0.33), 0.9, 0, false);
          const lampBase = this.part(this.cylShape(0.1, 0.12, 0.07, 12), darkMetal, sx * (bw / 2 - 0.33), 0.82, 0);
          wallG.add(endPost, lamp, lampBase);
        }
        const midLamp = this.part(this.sphereShape(0.09, 12, 10), gold, 0, 0.92, 0, false);
        wallG.add(midLamp);
        pivot.add(wallG);
        head = wallG;
      }
      platform.group.add(pivot);
      this.obstacles.push({ kind, platform, pivot, head, speed: 0, phase: 0, range: 0, len: bw, localZ });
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
        const ov = p.overlay instanceof THREE.Mesh ? p.overlay : null;
        if (cyc < 2.4) {
          p.solid = true;
          if (ov && p.fadeMat) { ov.visible = true; ov.material = p.fadeMat; ov.position.y = 0.03; p.fadeMat.opacity = 0.9; }
          if (p.holeFrame) p.holeFrame.visible = false;
        } else if (cyc < 3.0) {
          // Warning flicker (still solid) with red edge frame.
          p.solid = true;
          if (ov && p.fadeMat) { ov.visible = true; ov.material = p.fadeMat; ov.position.y = 0.03; p.fadeMat.opacity = 0.35 + Math.sin(time * 26) * 0.25; }
          if (p.holeFrame) p.holeFrame.visible = true;
        } else {
          // GONE: dark hole panel replaces the surface in the same frame collision
          // turns off — the road visibly has a hole where you will fall.
          p.solid = false;
          if (ov) { ov.visible = true; ov.material = this.mat.voidHole; ov.position.y = 0.025; }
          if (p.holeFrame) p.holeFrame.visible = true;
        }
      } else if (p.kind !== 'disappearing') {
        p.solid = !p.broken;
      }
      if (p.kind === 'breakable') {
        if (!p.broken && p.stood > 0.85) {
          // Tile cracks away: slab hides and the dark hole panel shows instantly.
          p.broken = true; p.solid = false; p.fallVel = 0;
          if (p.overlay) p.overlay.visible = false;
          if (p.holeFrame) p.holeFrame.visible = true;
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
      else if (o.kind === 'block' || o.kind === 'roller') {
        o.pivot.position.x = Math.sin(time * o.speed + o.phase) * o.range;
        if (o.kind === 'roller' && o.head) o.head.rotation.x += dt * 3.2;
      }
      else if (o.kind === 'hammer' || o.kind === 'crane') o.pivot.rotation.z = Math.sin(time * o.speed + o.phase) * o.range;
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
      } else if (o.kind === 'block' || o.kind === 'roller') {
        const bx = o.pivot.position.x, bz = o.localZ;
        const halfX = o.kind === 'roller' ? 1.25 : 1.15;
        const halfZ = o.kind === 'roller' ? 0.95 : 1.15;
        if (relY < 1.7 && Math.abs(local.x - bx) < halfX && Math.abs(local.z - bz) < halfZ) {
          knock.set(Math.sign(local.x - bx || 0.1) * 8, 3, Math.sign(local.z - bz || 0.1) * 5);
          hit = true;
        }
      } else if (o.kind === 'barrier') {
        const wall = (o.head ?? o.pivot.children[0]) as THREE.Object3D;
        const halfW = o.len > 0 ? o.len / 2 : (wall.scale.x / 2);
        if (relY < 1.9 && Math.abs(local.z - o.localZ) < 0.75 && Math.abs(local.x - wall.position.x) < halfW + 0.45) {
          knock.set(0, 2.4, 6);
          hit = true;
        }
      } else if (o.kind === 'spiketrap') {
        if (relY < 1.0 && Math.abs(local.x) < 1.55 && Math.abs(local.z - o.localZ) < 0.85) {
          knock.set(0, 6.5, 4);
          hit = true;
        }
      } else if (o.kind === 'laser') {
        if (relY < 1.3 && Math.abs(local.z - o.localZ) < 0.4) {
          knock.set(0, 2.6, 7);
          hit = true;
        }
      } else if (o.kind === 'hammer' || o.kind === 'crane') {
        if (o.head) {
          const hw = new THREE.Vector3();
          o.head.getWorldPosition(hw);
          const dx = ballPos.x - hw.x, dy = ballPos.y - hw.y, dz = ballPos.z - hw.z;
          const radius = o.kind === 'crane' ? 1.05 : 1.25;
          if (dx * dx + dy * dy + dz * dz < radius * radius) {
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
