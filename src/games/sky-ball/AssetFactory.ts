import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Small deterministic PRNG so every procedural texture / prop layout is stable between runs. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number, rng: () => number) => void,
  seed = 1,
  srgb = true,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const rng = mulberry32(seed * 7919 + 17);
  draw(c.getContext('2d')!, w, h, rng);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function repeatTex(tex: THREE.CanvasTexture, x = 1, y = 1): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(x, y);
  return tex;
}

/** Displace a cylinder cliff into layered, craggy rock strata (never a smooth cone). */
function craggyCliffGeo(radiusTop: number, radiusBottom: number, height: number, radialSegs = 32, heightSegs = 10, seed = 1): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegs, heightSegs);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (y + height / 2) / height; // 0 bottom .. 1 top
    if (t > 0.97) continue; // keep top flat for the surface cap
    const ang = Math.atan2(z, x);
    // Horizontal ledges (terraces) + radial ridges make it read as stacked rock shelves.
    const ledge = Math.sin(y * 3.1 + seed * 0.7) * 0.045;
    const ridge = Math.sin(ang * 4 + seed + y * 0.3) * 0.1
      + Math.sin(ang * 9 - seed * 2 + y * 0.55) * 0.05
      + Math.cos(ang * 2 + seed * 0.6) * 0.07;
    const tatter = t < 0.18 ? 0.82 + t * 0.9 : 1;
    let r = (1 + ridge + ledge) * tatter;
    if (t < 0.06) r *= 0.55 + Math.sin(ang * 3 + seed) * 0.12;
    pos.setX(i, x * r);
    pos.setZ(i, z * r);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Displace a sphere into a soft organic foliage puff / mossy boulder. */
function blobGeo(r: number, seed = 1, depth = 0.12, squash = 1): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(r, 18, 14);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = 1 + depth * Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 - seed)
      + depth * 0.6 * Math.sin(z * 4.3 + seed * 1.7);
    pos.setXYZ(i, x * n, y * n * squash, z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Stylized pine tier: drooping skirt with a scalloped branch edge. */
function pineTierGeo(r: number, h: number, seed = 1): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(r, h, 20, 3);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const t = Math.min(1, Math.max(0, (h / 2 - y) / h)); // 0 tip .. 1 base
    const scallop = 1 + (0.12 * Math.sin(ang * 6 + seed) + 0.06 * Math.sin(ang * 11 - seed * 2)) * t;
    const droop = t * t * (0.09 * Math.abs(Math.sin(ang * 6 + seed)) + 0.04);
    pos.setXYZ(i, x * scallop, y - droop, z * scallop);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Helical spring TubeGeometry for the bounce pad. */
function springCoilGeo(radius = 0.5, height = 0.38, turns = 3.2): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = 56;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * Math.PI * 2 * turns;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, t * height, Math.sin(a) * radius));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 56, 0.06, 10, false);
}

/** Rounded triangle prism used for gable roofs (ridge along X). */
function gableRoofGeo(width: number, depth: number, rise: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-depth / 2, 0);
  s.lineTo(depth / 2, 0);
  s.lineTo(0, rise);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false });
  // Shape XY (depth,height) -> extrude along Z, remap to: X width, Y height, Z depth.
  g.rotateY(Math.PI / 2);
  g.translate(-width / 2, 0, 0);
  return g;
}

/**
 * Shared procedural PBR textures, materials, and crafted 3D asset builders for Sky Ball 3D.
 * Art direction: Standard Stylized 3D — soft bevels, clear value contrast, warm/cool lighting split,
 * rich seeded albedo + bump textures, crisp emissive accents.
 */
export class AssetFactory {
  private mats = new Map<string, THREE.Material>();
  private geos = new Map<string, THREE.BufferGeometry>();
  waterTex: THREE.CanvasTexture;

  constructor() {
    this.waterTex = this.buildWaterTex();
  }

  private buildWaterTex(): THREE.CanvasTexture {
    const tex = makeCanvasTex(256, 256, (ctx, w, h, rng) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#2f9fe8');
      g.addColorStop(0.5, '#8fdfff');
      g.addColorStop(1, '#2f9fe8');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        const x = rng() * w;
        ctx.strokeStyle = `rgba(255,255,255,${0.25 + rng() * 0.55})`;
        ctx.lineWidth = 1.5 + rng() * 4;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + (rng() - 0.5) * 6, h);
        ctx.stroke();
      }
      const fg = ctx.createLinearGradient(0, h - 46, 0, h);
      fg.addColorStop(0, 'rgba(255,255,255,0)');
      fg.addColorStop(1, 'rgba(255,255,255,0.95)');
      ctx.fillStyle = fg;
      ctx.fillRect(0, h - 46, w, 46);
    }, 11);
    return repeatTex(tex);
  }

  mat(key: string, create: () => THREE.Material): THREE.Material {
    let m = this.mats.get(key);
    if (!m) { m = create(); this.mats.set(key, m); }
    return m;
  }

  geo(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
    let g = this.geos.get(key);
    if (!g) { g = create(); this.geos.set(key, g); }
    return g;
  }

  // ---- Shared PBR Materials ----

  stoneMat(): THREE.MeshStandardMaterial {
    return this.mat('stone', () => {
      const tex = makeCanvasTex(256, 256, (ctx, w, h, rng) => {
        ctx.fillStyle = '#8f97a8';
        ctx.fillRect(0, 0, w, h);
        const rows = 6, cols = 4;
        const rh = h / rows, cw = w / cols;
        for (let r = 0; r < rows; r++) {
          const off = (r % 2) * (cw / 2);
          for (let c = -1; c <= cols; c++) {
            const v = 205 + Math.floor(rng() * 38);
            ctx.fillStyle = `rgb(${v - 6},${v},${v + 10})`;
            ctx.beginPath();
            ctx.roundRect(c * cw + off + 2.5, r * rh + 2.5, cw - 5, rh - 5, 4);
            ctx.fill();
            // Bevel highlight top-left, shade bottom-right.
            ctx.fillStyle = 'rgba(255,255,255,0.4)';
            ctx.fillRect(c * cw + off + 5, r * rh + 4, cw - 12, 2);
            ctx.fillStyle = 'rgba(70,80,110,0.28)';
            ctx.fillRect(c * cw + off + 5, r * rh + rh - 7, cw - 10, 2.5);
            for (let s = 0; s < 14; s++) {
              ctx.fillStyle = `rgba(90,100,125,${0.06 + rng() * 0.1})`;
              ctx.fillRect(c * cw + off + 4 + rng() * (cw - 10), r * rh + 5 + rng() * (rh - 10), 2 + rng() * 3, 2);
            }
          }
        }
      }, 2);
      repeatTex(tex);
      return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.05, roughness: 0.72 });
    }) as THREE.MeshStandardMaterial;
  }

  cliffMat(): THREE.MeshStandardMaterial {
    return this.mat('cliff', () => {
      const tex = makeCanvasTex(256, 256, (ctx, w, h, rng) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#b08962');
        g.addColorStop(0.55, '#8d6845');
        g.addColorStop(1, '#6a4c33');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        // Sedimentary strata bands.
        for (let i = 0; i < 9; i++) {
          const y = (i / 9) * h + rng() * 8;
          ctx.fillStyle = i % 2 ? 'rgba(60,40,24,0.24)' : 'rgba(232,190,140,0.18)';
          ctx.fillRect(0, y, w, 5 + rng() * 9);
        }
        // Cracked stone facets.
        for (let i = 0; i < 26; i++) {
          ctx.strokeStyle = `rgba(48,32,20,${0.2 + rng() * 0.32})`;
          ctx.lineWidth = 1 + rng() * 2.5;
          const x = rng() * w, y = rng() * h;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + (rng() - 0.5) * 42, y + 14 + rng() * 30);
          ctx.stroke();
        }
        for (let i = 0; i < 90; i++) {
          ctx.fillStyle = `rgba(${150 + rng() * 70},${105 + rng() * 55},${60 + rng() * 35},0.2)`;
          ctx.beginPath();
          ctx.ellipse(rng() * w, rng() * h, 6 + rng() * 18, 3 + rng() * 7, rng() * 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }, 3);
      repeatTex(tex);
      return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.09, roughness: 0.9 });
    }) as THREE.MeshStandardMaterial;
  }

  /** Cold blue-slate cliff with snow dusting for Christmas islands. */
  snowCliffMat(): THREE.MeshStandardMaterial {
    return this.mat('snow-cliff', () => {
      const tex = makeCanvasTex(256, 256, (ctx, w, h, rng) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#93a8c4');
        g.addColorStop(0.5, '#6b80a0');
        g.addColorStop(1, '#465a7c');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 10; i++) {
          const y = (i / 10) * h + rng() * 6;
          ctx.fillStyle = i % 2 ? 'rgba(30,44,70,0.28)' : 'rgba(225,240,255,0.28)';
          ctx.fillRect(0, y, w, 4 + rng() * 8);
        }
        // Snow ledges on upper edges of rock shelves.
        for (let i = 0; i < 16; i++) {
          const y = rng() * h * 0.7;
          const x = rng() * w;
          ctx.fillStyle = `rgba(244,250,255,${0.55 + rng() * 0.4})`;
          ctx.beginPath();
          ctx.ellipse(x, y, 14 + rng() * 28, 3 + rng() * 5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let i = 0; i < 20; i++) {
          ctx.strokeStyle = `rgba(28,40,64,${0.25 + rng() * 0.3})`;
          ctx.lineWidth = 1 + rng() * 2;
          const x = rng() * w, y = rng() * h;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + (rng() - 0.5) * 26, y + 16 + rng() * 26);
          ctx.stroke();
        }
      }, 5);
      repeatTex(tex);
      return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.08, roughness: 0.82 });
    }) as THREE.MeshStandardMaterial;
  }

  grassMat(): THREE.MeshStandardMaterial {
    return this.mat('grass', () => {
      const tex = makeCanvasTex(256, 256, (ctx, w, h, rng) => {
        ctx.fillStyle = '#318234';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 170; i++) {
          ctx.fillStyle = `rgba(${24 + rng() * 30},${92 + rng() * 48},${30 + rng() * 24},${0.2 + rng() * 0.24})`;
          ctx.beginPath();
          ctx.ellipse(rng() * w, rng() * h, 10 + rng() * 26, 6 + rng() * 14, rng() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let i = 0; i < 1300; i++) {
          const x = rng() * w, y = rng() * h;
          ctx.strokeStyle = rng() < 0.45 ? 'rgba(118,206,84,0.7)' : 'rgba(20,78,32,0.6)';
          ctx.lineWidth = 1.5 + rng() * 1.6;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + (rng() - 0.5) * 4, y - 4 - rng() * 7);
          ctx.stroke();
        }
        // Sparse tiny wildflowers.
        for (let i = 0; i < 12; i++) {
          ctx.fillStyle = ['#fff0a0', '#ffc9e0', '#ffffff'][Math.floor(rng() * 3)];
          ctx.beginPath();
          ctx.arc(rng() * w, rng() * h, 1.4 + rng() * 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }, 6);
      repeatTex(tex, 3, 3);
      return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.04, roughness: 0.86 });
    }) as THREE.MeshStandardMaterial;
  }

  woodMat(): THREE.MeshStandardMaterial {
    return this.mat('wood', () => {
      const tex = makeCanvasTex(256, 256, (ctx, w, h, rng) => {
        ctx.fillStyle = '#b77a41';
        ctx.fillRect(0, 0, w, h);
        const planks = 4, ph = h / planks;
        for (let p = 0; p < planks; p++) {
          const y0 = p * ph;
          const tone = 165 + Math.floor(rng() * 28);
          ctx.fillStyle = `rgb(${tone + 28},${tone - 12},${Math.max(40, tone - 80)})`;
          ctx.fillRect(0, y0 + 2, w, ph - 4);
          // Grain streaks.
          for (let i = 0; i < 16; i++) {
            ctx.strokeStyle = rng() < 0.5 ? 'rgba(86,50,22,0.28)' : 'rgba(240,196,132,0.3)';
            ctx.lineWidth = 1 + rng() * 2;
            const gy = y0 + 5 + rng() * (ph - 10);
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.bezierCurveTo(w * 0.35, gy + 3, w * 0.65, gy - 3, w, gy + 1);
            ctx.stroke();
          }
          // Knots.
          if (rng() < 0.7) {
            const kx = 30 + rng() * (w - 60), ky = y0 + ph * 0.5;
            ctx.strokeStyle = 'rgba(80,45,20,0.45)';
            ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.ellipse(kx, ky, 7, 4, 0, 0, Math.PI * 2); ctx.stroke();
          }
          // Dark seam between planks with a warm bevel highlight.
          ctx.fillStyle = 'rgba(48,26,10,0.85)';
          ctx.fillRect(0, y0, w, 3);
          ctx.fillStyle = 'rgba(255,220,170,0.35)';
          ctx.fillRect(0, y0 + 3, w, 1.5);
        }
        // Horizontal plank end joints.
        ctx.fillStyle = 'rgba(48,26,10,0.6)';
        for (let p = 0; p < planks; p++) {
          const x = rng() * w;
          ctx.fillRect(x, p * ph + 3, 2.5, ph - 6);
        }
      }, 7);
      repeatTex(tex);
      return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.05, roughness: 0.68 });
    }) as THREE.MeshStandardMaterial;
  }

  /** Dark timber shingles for cozy cabin roofs. */
  roofMat(): THREE.MeshStandardMaterial {
    return this.mat('roof', () => {
      const tex = makeCanvasTex(256, 256, (ctx, w, h, rng) => {
        ctx.fillStyle = '#4d362c';
        ctx.fillRect(0, 0, w, h);
        const rows = 6, cols = 6;
        const rh = h / rows, cw = w / cols;
        for (let r = 0; r < rows; r++) {
          const off = (r % 2) * (cw / 2);
          for (let c = -1; c <= cols; c++) {
            const t = 86 + Math.floor(rng() * 34);
            ctx.fillStyle = `rgb(${t + 22},${t - 8},${t - 22})`;
            ctx.beginPath();
            ctx.roundRect(c * cw + off + 1.5, r * rh + 1.5, cw - 3, rh - 3, 4);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,214,170,0.2)';
            ctx.fillRect(c * cw + off + 3, r * rh + 2, cw - 6, 2);
            ctx.fillStyle = 'rgba(18,10,8,0.5)';
            ctx.fillRect(c * cw + off + 2, r * rh + rh - 5, cw - 4, 3);
          }
        }
      }, 8);
      repeatTex(tex, 2, 2);
      return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.06, roughness: 0.82 });
    }) as THREE.MeshStandardMaterial;
  }

  barkMat(): THREE.MeshStandardMaterial {
    return this.mat('bark', () => {
      const tex = makeCanvasTex(128, 256, (ctx, w, h, rng) => {
        ctx.fillStyle = '#7c5230';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 26; i++) {
          const x = rng() * w;
          ctx.fillStyle = `rgba(${40 + rng() * 30},${24 + rng() * 18},${10 + rng() * 10},0.4)`;
          ctx.fillRect(x, 0, 2 + rng() * 5, h);
        }
        for (let i = 0; i < 80; i++) {
          ctx.strokeStyle = rng() < 0.55 ? 'rgba(40,22,10,0.55)' : 'rgba(184,132,80,0.45)';
          ctx.lineWidth = 1.2 + rng() * 2.2;
          const x = rng() * w;
          ctx.beginPath(); ctx.moveTo(x, 0);
          ctx.bezierCurveTo(x + 5, h * 0.33, x - 5, h * 0.66, x + 2, h); ctx.stroke();
        }
      }, 9);
      repeatTex(tex);
      return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.06, roughness: 0.9 });
    }) as THREE.MeshStandardMaterial;
  }

  foliageMat(variant: 'oak' | 'cherry' | 'autumn' | 'pine'): THREE.MeshStandardMaterial {
    return this.mat(`foliage-${variant}`, () => {
      const pal: Record<typeof variant, [string, string[]]> = {
        oak: ['#267238', ['#49b556', '#165a2a', '#6fce6a', '#33994a']],
        cherry: ['#dd5f92', ['#ff9ec6', '#bf3f76', '#ffc6e0', '#ec7aaa']],
        autumn: ['#c85617', ['#f28a2e', '#9e3a0a', '#f7b93e', '#e06a1c']],
        pine: ['#175a37', ['#267a4c', '#0d3e25', '#3a9c66', '#1d6d42']],
      };
      const [bg, shades] = pal[variant];
      const tex = makeCanvasTex(256, 256, (ctx, w, h, rng) => {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        // Leafy mottling with tiny leaf strokes + light dapples.
        for (let i = 0; i < 60; i++) {
          ctx.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.1)';
          ctx.beginPath();
          ctx.ellipse(rng() * w, rng() * h, 14 + rng() * 30, 10 + rng() * 20, rng() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let i = 0; i < 950; i++) {
          ctx.fillStyle = shades[Math.floor(rng() * shades.length)];
          ctx.globalAlpha = 0.5 + rng() * 0.5;
          ctx.beginPath();
          ctx.ellipse(rng() * w, rng() * h, 3 + rng() * 6, 2 + rng() * 3.5, rng() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }, 10 + variant.length);
      repeatTex(tex, 2, 2);
      return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.04, roughness: 0.8 });
    }) as THREE.MeshStandardMaterial;
  }

  metalMat(color = 0xb8c5d6, roughness = 0.28): THREE.MeshStandardMaterial {
    return this.mat(`metal-${color}-${roughness}`, () =>
      new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness, envMapIntensity: 1.4 }),
    ) as THREE.MeshStandardMaterial;
  }

  paintMat(color: number, emissive = 0, emissiveIntensity = 0): THREE.MeshPhysicalMaterial {
    return this.mat(`paint-${color}-${emissive}-${emissiveIntensity}`, () =>
      new THREE.MeshPhysicalMaterial({
        color, emissive, emissiveIntensity,
        roughness: 0.28, metalness: 0.08, clearcoat: 0.85, clearcoatRoughness: 0.16, envMapIntensity: 1.15,
      }),
    ) as THREE.MeshPhysicalMaterial;
  }

  hazardChevronMat(): THREE.MeshStandardMaterial {
    return this.mat('hazard-chev', () => {
      const tex = makeCanvasTex(256, 128, (ctx, w, h) => {
        ctx.fillStyle = '#5a3a1c';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#ffc928';
        ctx.lineWidth = 20;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const x of [68, 128, 188]) {
          ctx.beginPath();
          ctx.moveTo(x - 24, 24);
          ctx.lineTo(x + 14, h / 2);
          ctx.lineTo(x - 24, h - 24);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 4;
        for (const x of [68, 128, 188]) {
          ctx.beginPath();
          ctx.moveTo(x - 30, 24);
          ctx.lineTo(x + 8, h / 2);
          ctx.lineTo(x - 30, h - 24);
          ctx.stroke();
        }
      }, 12);
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
    }) as THREE.MeshStandardMaterial;
  }

  yellowBlackMat(): THREE.MeshStandardMaterial {
    return this.mat('yellow-black', () => {
      const tex = makeCanvasTex(128, 128, (ctx, w, h) => {
        ctx.fillStyle = '#ffc928'; ctx.fillRect(0, 0, w, h);
        ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(-Math.PI / 4);
        ctx.fillStyle = '#1f2838';
        for (let x = -160; x < 160; x += 40) ctx.fillRect(x, -160, 20, 320);
        ctx.restore();
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, 'rgba(255,255,255,0.28)');
        g.addColorStop(0.45, 'rgba(255,255,255,0)');
        g.addColorStop(1, 'rgba(0,0,0,0.22)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }, 13);
      repeatTex(tex);
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.32, metalness: 0.15 });
    }) as THREE.MeshStandardMaterial;
  }

  redWhiteMat(): THREE.MeshStandardMaterial {
    return this.mat('red-white', () => {
      const tex = makeCanvasTex(64, 128, (ctx, w, h, rng) => {
        for (let y = 0; y < 128; y += 32) {
          ctx.fillStyle = '#e22c2c'; ctx.fillRect(0, y, 64, 16);
          ctx.fillStyle = '#fff8f2'; ctx.fillRect(0, y + 16, 64, 16);
        }
        // Soft cylinder shading so stripes read as glossy painted tubes.
        const g = ctx.createLinearGradient(0, 0, 64, 0);
        g.addColorStop(0, 'rgba(0,0,0,0.22)');
        g.addColorStop(0.35, 'rgba(255,255,255,0.25)');
        g.addColorStop(0.6, 'rgba(255,255,255,0.08)');
        g.addColorStop(1, 'rgba(0,0,0,0.26)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 128);
        for (let i = 0; i < 24; i++) {
          ctx.fillStyle = `rgba(255,255,255,${0.08 + rng() * 0.1})`;
          ctx.fillRect(rng() * 64, rng() * 128, 1.5, 4 + rng() * 6);
        }
      }, 14);
      repeatTex(tex, 1, 2);
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.26, metalness: 0.08 });
    }) as THREE.MeshStandardMaterial;
  }

  // ---- Crafted Environment Builders ----

  buildTree(variant: 'oak' | 'cherry' | 'autumn' | 'pine', scale = 1): THREE.Group {
    const g = new THREE.Group();
    g.scale.setScalar(scale);
    const bark = this.barkMat();
    const fol = this.foliageMat(variant);

    if (variant === 'pine') {
      g.add(this.makePine(1, fol, bark));
      return g;
    }

    const trunk = new THREE.Mesh(this.geo('tree-trunk', () => {
      const geo = new THREE.CylinderGeometry(0.13, 0.3, 1.5, 12, 4);
      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i), x = pos.getX(i), z = pos.getZ(i);
        const flare = y < -0.55 ? 1 + (-0.55 - y) * 0.9 : 1;
        const bend = Math.sin(y * 1.3) * 0.05;
        pos.setXYZ(i, x * flare + bend, y, z * flare);
      }
      geo.computeVertexNormals();
      return geo;
    }), bark);
    trunk.position.y = 0.75; trunk.castShadow = true; trunk.receiveShadow = true;
    g.add(trunk);
    for (const [ang, bx, by] of [[0.55, 0.36, 1.32], [-0.6, -0.34, 1.25]] as const) {
      const br = new THREE.Mesh(this.geo('tree-br', () => new THREE.CylinderGeometry(0.055, 0.12, 0.85, 8)), bark);
      br.position.set(bx, by, 0); br.rotation.z = ang; br.castShadow = true;
      g.add(br);
    }
    // Layered canopy: dark under-puffs, bright top cluster, small rim puffs for a fluffy silhouette.
    const puffs: Array<[number, number, number, number, number]> = [
      [0, 2.05, 0, 0.95, 1], [0.72, 1.68, 0.28, 0.67, 1], [-0.7, 1.74, -0.22, 0.7, 1],
      [0.2, 1.78, -0.62, 0.64, 1], [-0.24, 1.84, 0.6, 0.62, 1], [0.04, 2.62, 0.05, 0.62, 1],
      [0.58, 2.28, -0.26, 0.46, 2], [-0.52, 2.32, 0.34, 0.44, 2], [0.1, 2.1, 0.72, 0.4, 2],
    ];
    puffs.forEach(([cx, cy, cz, cr, layer], i) => {
      const geoKey = `puff-${cr.toFixed(2)}-${layer}`;
      const puff = new THREE.Mesh(this.geo(geoKey, () => blobGeo(cr, i * 1.9 + 3, layer === 2 ? 0.16 : 0.13, 0.92)), fol);
      puff.position.set(cx, cy, cz);
      if (layer === 1) puff.scale.setScalar(1.04);
      puff.castShadow = true; puff.receiveShadow = true;
      g.add(puff);
    });
    return g;
  }

  /** Reusable stylized pine: tapered trunk + 5 scalloped branch tiers. */
  private makePine(heightScale: number, fol: THREE.Material, bark: THREE.Material, snowy = false): THREE.Group {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(this.geo('pine-trunk', () => {
      const geo = new THREE.CylinderGeometry(0.11, 0.24, 1.5, 12, 3);
      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const flare = y < -0.5 ? 1 + (-0.5 - y) * 0.6 : 1;
        pos.setX(i, pos.getX(i) * flare);
        pos.setZ(i, pos.getZ(i) * flare);
      }
      geo.computeVertexNormals();
      return geo;
    }), bark);
    trunk.position.y = 0.75 * heightScale; trunk.scale.y = heightScale; trunk.castShadow = true;
    g.add(trunk);
    const tiers: Array<[number, number, number, number]> = [
      [1.2, 1.35, 1.25, 1], [1.02, 1.25, 2.0, 2], [0.82, 1.15, 2.7, 3], [0.6, 1.05, 3.35, 4], [0.36, 0.9, 3.95, 5],
    ];
    for (const [r, h, y, seed] of tiers) {
      const tier = new THREE.Mesh(this.geo(`pine-tier-${r}-${h}`, () => pineTierGeo(r, h, seed)), fol);
      tier.position.y = y * heightScale;
      tier.scale.setScalar(heightScale === 1 ? 1 : 1);
      tier.castShadow = true; tier.receiveShadow = true;
      g.add(tier);
      if (snowy) {
        const snow = this.snowMat();
        const cap = new THREE.Mesh(this.geo(`pine-snow-${r}-${h}`, () => pineTierGeo(r * 0.86, h * 0.62, seed + 0.7)), snow);
        cap.position.y = y * heightScale + h * 0.28;
        cap.castShadow = false;
        g.add(cap);
      }
    }
    return g;
  }

  /** Sculpted floating island: craggy cliff, lush overhanging turf/snow cap, boulders, waterfall. */
  buildIslandBase(radius: number, withWaterfall = true, seed = 1, topMaterial?: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const snowy = !!topMaterial;
    const cliffMat = snowy ? this.snowCliffMat() : this.cliffMat();
    const topMat = topMaterial ?? this.grassMat();
    const cliff = new THREE.Mesh(craggyCliffGeo(radius * 0.97, radius * 0.1, radius * 1.22, 32, 10, seed), cliffMat);
    cliff.position.y = -radius * 0.62;
    cliff.castShadow = true; cliff.receiveShadow = true;
    g.add(cliff);

    // Turf / snow cap: rounded dome top with an overhanging lip.
    const cap = new THREE.Mesh(
      this.geo(`island-cap-${radius.toFixed(2)}`, () => {
        const geo = new THREE.CylinderGeometry(radius * 1.07, radius * 0.98, 0.44, 36, 2);
        const pos = geo.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          if (y < 0) {
            const ang = Math.atan2(pos.getZ(i), pos.getX(i));
            const k = 1 + 0.035 * Math.sin(ang * 6 + seed);
            pos.setX(i, pos.getX(i) * k);
            pos.setZ(i, pos.getZ(i) * k);
          }
        }
        geo.computeVertexNormals();
        return geo;
      }),
      topMat,
    );
    cap.position.y = 0.16;
    cap.castShadow = true; cap.receiveShadow = true;
    g.add(cap);
    // Soft rounded rim roll (slightly darker edge line) reads as thick turf.
    const rim = new THREE.Mesh(
      this.geo(`island-rim-${radius.toFixed(2)}`, () => new THREE.TorusGeometry(radius * 1.06, 0.11, 8, 40)),
      topMat,
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.02;
    g.add(rim);

    if (snowy) {
      // Snow drifts + icicles on the rim.
      const snow = this.snowMat();
      for (let i = 0; i < 4; i++) {
        const a = seed * 1.3 + i * 1.7;
        const drift = new THREE.Mesh(this.geo(`snow-drift-${i % 3}`, () => blobGeo(0.5, i * 2.3, 0.08, 0.42)), snow);
        drift.position.set(Math.cos(a) * radius * 0.62, 0.4, Math.sin(a) * radius * 0.62);
        drift.scale.setScalar(0.7 + (i % 3) * 0.28);
        drift.castShadow = true;
        g.add(drift);
      }
      const iceMat = this.paintMat(0xd8f2ff, 0x8fd4ff, 0.28);
      const icicleGeo = this.geo('icicle', () => new THREE.ConeGeometry(0.08, 0.52, 8));
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + seed;
        const ic = new THREE.Mesh(icicleGeo, iceMat);
        ic.position.set(Math.cos(a) * radius * 1.0, -0.32, Math.sin(a) * radius * 1.0);
        ic.rotation.x = Math.PI;
        ic.scale.setScalar(0.65 + ((i * 37 + seed * 13) % 10) / 10);
        g.add(ic);
      }
    } else {
      // Mossy boulder outcrops + tiny bushes on the edge.
      for (let i = 0; i < 3; i++) {
        const a = seed + i * 2.1;
        const b = new THREE.Mesh(this.geo(`boulder-${i}`, () => blobGeo(0.4, i * 2.7 + seed, 0.18, 0.72)), cliffMat);
        b.position.set(Math.cos(a) * radius * 0.74, 0.36, Math.sin(a) * radius * 0.74);
        b.scale.setScalar(0.75 + ((i * 53 + seed * 7) % 10) / 14);
        b.castShadow = true;
        g.add(b);
      }
      for (let i = 0; i < 2; i++) {
        const a = seed * 2.3 + i * 2.6 + 0.8;
        const bush = new THREE.Mesh(this.geo('island-bush', () => blobGeo(0.34, 5.2, 0.14, 0.78)), this.foliageMat('oak'));
        bush.position.set(Math.cos(a) * radius * 0.86, 0.42, Math.sin(a) * radius * 0.86);
        bush.castShadow = true;
        g.add(bush);
      }
    }

    if (withWaterfall) {
      const waterMat = this.mat('waterfall', () =>
        new THREE.MeshBasicMaterial({ map: this.waterTex, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
      );
      const wa = ((seed * 137) % 10) / 10 * 1.2 - 0.6;
      const fall = new THREE.Mesh(new THREE.PlaneGeometry(radius * 0.42, radius * 1.3), waterMat);
      fall.position.set(Math.sin(wa) * radius * 0.92, -radius * 0.5, Math.cos(wa) * radius * 0.92);
      fall.rotation.y = wa;
      const foam = new THREE.Mesh(
        this.geo('foam', () => new THREE.CircleGeometry(1, 22)),
        this.mat('foam', () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false })),
      );
      foam.rotation.x = -Math.PI / 2;
      foam.scale.setScalar(radius * 0.4);
      foam.position.set(Math.sin(wa) * radius * 1.05, -radius * 1.2, Math.cos(wa) * radius * 1.05);
      g.add(fall, foam);
    }
    return g;
  }

  /** Grand fairytale castle: stone keep, crenellations, arched gate, glowing windows, blue spires. */
  buildCastle(): THREE.Group {
    const g = new THREE.Group();
    const stone = this.stoneMat();
    const roof = this.paintMat(0x2f7df2);
    const gold = this.paintMat(0xffc928, 0x6a4a00, 0.25);
    const doorMat = this.woodMat();
    const win = this.windowGlowMat();
    const rbox = (w: number, h: number, d: number, r = 0.08) => new RoundedBoxGeometry(w, h, d, 3, r);

    // Central keep + cornice + battlements.
    const keep = new THREE.Mesh(rbox(2.3, 2.15, 1.75, 0.1), stone);
    keep.position.y = 1.1; keep.castShadow = true; keep.receiveShadow = true;
    const cornice = new THREE.Mesh(rbox(2.5, 0.2, 1.95, 0.07), stone);
    cornice.position.y = 2.22; cornice.castShadow = true;
    g.add(keep, cornice);
    for (let i = 0; i < 4; i++) {
      for (const zs of [-1, 1]) {
        const crenel = new THREE.Mesh(rbox(0.28, 0.26, 0.2, 0.05), stone);
        crenel.position.set(-0.9 + i * 0.6, 2.44, zs * 0.86);
        crenel.castShadow = true;
        g.add(crenel);
      }
    }

    // Central tall spire with balcony ring + flag.
    const spireT = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 2.5, 20), stone);
    spireT.position.set(0, 3.2, -0.1); spireT.castShadow = true;
    const spireBalcony = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.09, 10, 24), stone);
    spireBalcony.rotation.x = Math.PI / 2; spireBalcony.position.set(0, 4.32, -0.1);
    const spireR = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.55, 22), roof);
    spireR.position.set(0, 5.1, -0.1); spireR.castShadow = true;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), gold);
    finial.position.set(0, 5.92, -0.1);
    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 6), gold);
    flagPole.position.set(0, 6.22, -0.1);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), this.paintMat(0xffc928, 0xff9500, 0.3));
    flag.position.set(0.22, 6.36, -0.1);
    g.add(spireT, spireBalcony, spireR, finial, flagPole, flag);

    // 4 Corner turrets with blue roofs + gold tips.
    for (const [tx, tz, th] of [[-1.12, 0.74, 2.6], [1.12, 0.74, 2.6], [-1.12, -0.74, 3.0], [1.12, -0.74, 3.0]] as const) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.4, 18), stone);
      base.position.set(tx, 0.2, tz); base.castShadow = true;
      const tur = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, th, 18), stone);
      tur.position.set(tx, th / 2 + 0.3, tz); tur.castShadow = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.06, 8, 20), stone);
      ring.rotation.x = Math.PI / 2; ring.position.set(tx, th + 0.28, tz);
      const r = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.15, 20), roof);
      r.position.set(tx, th + 0.95, tz); r.castShadow = true;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), gold);
      tip.position.set(tx, th + 1.56, tz);
      g.add(base, tur, ring, r, tip);
    }

    // Arched front gate with stone surround + warm window slits.
    const archFrame = new THREE.Mesh(new RoundedBoxGeometry(1.1, 1.35, 0.18, 3, 0.08), stone);
    archFrame.position.set(0, 0.72, 0.86);
    const gate = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.16, 18, 1, false, 0, Math.PI), doorMat);
    gate.rotation.x = Math.PI / 2; gate.rotation.z = -Math.PI / 2;
    gate.position.set(0, 0.52, 0.95);
    const doorBase = new THREE.Mesh(new RoundedBoxGeometry(0.8, 0.5, 0.14, 2, 0.04), doorMat);
    doorBase.position.set(0, 0.28, 0.95);
    g.add(archFrame, gate, doorBase);
    for (const wx of [-0.68, 0.68]) {
      const winFrame = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.44, 0.1, 2, 0.05), stone);
      winFrame.position.set(wx, 1.45, 0.88);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.3), win);
      pane.position.set(wx, 1.45, 0.94);
      g.add(winFrame, pane);
    }
    return g;
  }

  /** Weathered stone arch with plinths, fluted columns and a keystone. */
  buildStoneArch(): THREE.Group {
    const g = new THREE.Group();
    const stone = this.stoneMat();
    const moss = this.foliageMat('oak');
    for (const s of [-1, 1]) {
      const base = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.34, 0.86, 3, 0.07), stone);
      base.position.set(s * 1.1, 0.17, 0); base.castShadow = true; base.receiveShadow = true;
      const plinth = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.16, 0.68, 2, 0.05), stone);
      plinth.position.set(s * 1.1, 0.42, 0); plinth.castShadow = true;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.29, 1.85, 18), stone);
      col.position.set(s * 1.1, 1.42, 0); col.castShadow = true;
      const cap = new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.24, 0.72, 3, 0.06), stone);
      cap.position.set(s * 1.1, 2.42, 0); cap.castShadow = true;
      g.add(base, plinth, col, cap);
      // Moss tufts tucked at the base.
      const tuft = new THREE.Mesh(this.geo('arch-moss', () => blobGeo(0.2, 4.4, 0.16, 0.6)), moss);
      tuft.position.set(s * 1.36, 0.36, 0.22);
      tuft.castShadow = true;
      g.add(tuft);
    }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.25, 14, 30, Math.PI), stone);
    arch.position.set(0, 2.45, 0); arch.castShadow = true; arch.receiveShadow = true;
    const key = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.52, 0.62, 3, 0.06), stone);
    key.position.set(0, 3.62, 0); key.castShadow = true;
    g.add(arch, key);
    return g;
  }

  /** Track-side & island props: amethyst crystal cluster, crates & barrel, lantern post, fence. */
  buildProp(kind: 'crystal' | 'crates' | 'lamp' | 'fence'): THREE.Group {
    const g = new THREE.Group();
    if (kind === 'crystal') {
      const cMat = this.paintMat(0xa855ff, 0x6a24c8, 0.85);
      const cMatLight = this.paintMat(0xd8b4ff, 0x9a5cff, 0.7);
      const specs: Array<[number, number, number, number, number, number]> = [
        [0, 0, 0.26, 1.5, 0.1, 0], [0.34, 0.14, 0.2, 1.05, -0.3, 0.12], [-0.3, 0.1, 0.19, 0.92, 0.34, -0.1],
        [0.08, -0.28, 0.16, 0.72, 0.1, 0.36], [-0.12, 0.26, 0.14, 0.62, -0.18, -0.34],
      ];
      specs.forEach(([x, z, r, h, tiltZ, tiltX], i) => {
        const m = new THREE.Mesh(
          this.geo(`crystal-shard-${r}`, () => new THREE.CylinderGeometry(r * 0.16, r, h, 6, 1)),
          i % 2 ? cMatLight : cMat,
        );
        m.position.set(x, h * 0.46, z);
        m.rotation.set(tiltX, i * 0.7, tiltZ);
        m.castShadow = true;
        g.add(m);
      });
      const rock = new THREE.Mesh(this.geo('crystal-rock', () => blobGeo(0.52, 4.2, 0.2, 0.68)), this.cliffMat());
      rock.position.y = 0.2; rock.castShadow = true; rock.receiveShadow = true;
      g.add(rock);
    } else if (kind === 'crates') {
      const wood = this.woodMat();
      const iron = this.metalMat(0x4b5563, 0.38);
      const crate = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.86, 0.86, 3, 0.06), wood);
      crate.position.set(-0.36, 0.43, 0); crate.rotation.y = 0.18; crate.castShadow = true; crate.receiveShadow = true;
      const braceGeo = this.geo('crate-brace', () => new THREE.BoxGeometry(0.9, 0.1, 0.04));
      for (const y of [0.12, 0.74]) {
        const band = new THREE.Mesh(braceGeo, iron);
        band.position.set(-0.36, y, 0.44); band.rotation.y = 0.18;
        g.add(band);
      }
      // Bulging barrel via lathe profile.
      const barrel = new THREE.Mesh(
        this.geo('barrel', () => {
          const pts = [new THREE.Vector2(0.3, 0), new THREE.Vector2(0.36, 0.22), new THREE.Vector2(0.38, 0.46), new THREE.Vector2(0.36, 0.7), new THREE.Vector2(0.3, 0.92)];
          return new THREE.LatheGeometry(pts, 18);
        }),
        wood,
      );
      barrel.position.set(0.46, 0, 0.14); barrel.castShadow = true; barrel.receiveShadow = true;
      const hoopGeo = this.geo('barrel-hoop', () => new THREE.TorusGeometry(0.375, 0.03, 8, 22));
      for (const hy of [0.2, 0.72]) {
        const hoop = new THREE.Mesh(hoopGeo, iron);
        hoop.rotation.x = Math.PI / 2; hoop.position.set(0.46, hy, 0.14);
        g.add(hoop);
      }
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 18), this.woodMat());
      lid.position.set(0.46, 0.93, 0.14);
      g.add(crate, barrel, lid);
    } else if (kind === 'lamp') {
      const iron = this.metalMat(0x2a3446, 0.35);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.16, 14), iron);
      base.position.y = 0.08; base.castShadow = true;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 2.35, 12), iron);
      post.position.y = 1.28; post.castShadow = true;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.035, 8, 16), iron);
      collar.rotation.x = Math.PI / 2; collar.position.y = 2.42;
      const lantern = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.4, 0.32, 2, 0.05), this.paintMat(0xfff2b0, 0xffc24d, 1.5));
      lantern.position.y = 2.68;
      const lanternFrame = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.36), iron);
      lanternFrame.position.y = 2.46;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.24, 8), iron);
      cap.position.y = 2.98; cap.castShadow = true;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), iron);
      knob.position.y = 3.12;
      g.add(base, post, collar, lantern, lanternFrame, cap, knob);
    } else {
      const wood = this.woodMat();
      for (const x of [-0.7, 0.7]) {
        const post = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.95, 0.15, 2, 0.035), wood);
        post.position.set(x, 0.47, 0); post.castShadow = true;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.14, 4), wood);
        cap.position.set(x, 1.02, 0); cap.rotation.y = Math.PI / 4;
        g.add(post, cap);
      }
      for (const y of [0.32, 0.66]) {
        const rail = new THREE.Mesh(new RoundedBoxGeometry(1.74, 0.13, 0.075, 2, 0.03), wood);
        rail.position.set(0, y, 0); rail.castShadow = true;
        g.add(rail);
      }
    }
    return g;
  }

  /** Coiled spring bounce pad: beveled blue base, steel spring, gold launch plate with cyan ring. */
  buildBouncePad(): THREE.Group {
    const g = new THREE.Group();
    const metal = this.metalMat(0xc8d4e3, 0.24);
    const blue = this.paintMat(0x1685f9);
    const goldTop = this.paintMat(0xffc928, 0xc27a00, 0.35);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.94, 1.08, 0.18, 32), blue);
    base.position.y = 0.09; base.castShadow = true; base.receiveShadow = true;
    const baseRim = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.07, 10, 32), this.paintMat(0x0e5fc4));
    baseRim.rotation.x = Math.PI / 2; baseRim.position.y = 0.16;
    const spring = new THREE.Mesh(this.geo('spring', () => springCoilGeo()), metal);
    spring.position.y = 0.12; spring.castShadow = true;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.94, 0.15, 32), goldTop);
    top.position.y = 0.58; top.castShadow = true;
    const topRim = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.055, 10, 32), this.paintMat(0xfff0a8, 0xffc928, 0.6));
    topRim.rotation.x = Math.PI / 2; topRim.position.y = 0.64;
    const emblem = new THREE.Mesh(this.buildStarGeo(), this.paintMat(0xffffff, 0x9be9ff, 0.55));
    emblem.rotation.x = -Math.PI / 2;
    emblem.scale.setScalar(0.85);
    emblem.position.y = 0.665;
    g.add(base, baseRim, spring, top, topRim, emblem);
    return g;
  }

  // ---- Christmas World Materials & Builders ----

  /** Sparkly snow surface: cool white with soft blue drift shadows and ice crystal glints. */
  snowMat(): THREE.MeshStandardMaterial {
    return this.mat('snow', () => {
      const tex = makeCanvasTex(256, 256, (ctx, w, h, rng) => {
        ctx.fillStyle = '#f2f8ff';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 40; i++) {
          const x = rng() * w, y = rng() * h;
          const g = ctx.createRadialGradient(x, y, 2, x, y, 26 + rng() * 34);
          g.addColorStop(0, 'rgba(174,210,244,0.34)');
          g.addColorStop(1, 'rgba(174,210,244,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(x, y, 58, 0, Math.PI * 2); ctx.fill();
        }
        for (let i = 0; i < 26; i++) {
          ctx.fillStyle = `rgba(255,255,255,${0.5 + rng() * 0.4})`;
          ctx.beginPath();
          ctx.ellipse(rng() * w, rng() * h, 14 + rng() * 26, 5 + rng() * 10, rng() * 0.6 - 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let i = 0; i < 220; i++) {
          ctx.fillStyle = rng() < 0.3 ? 'rgba(150,205,255,0.75)' : 'rgba(255,255,255,0.95)';
          ctx.fillRect(rng() * w, rng() * h, 2, 2);
        }
      }, 21);
      repeatTex(tex, 2, 2);
      return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.035, roughness: 0.46, envMapIntensity: 0.8 });
    }) as THREE.MeshStandardMaterial;
  }

  /** Glowing warm window material for cabins & castle (driven by day/night). */
  windowGlowMat(): THREE.MeshStandardMaterial {
    return this.mat('window-glow', () =>
      new THREE.MeshStandardMaterial({ color: 0xffe3a0, emissive: 0xffb042, emissiveIntensity: 0.7, roughness: 0.35 }),
    ) as THREE.MeshStandardMaterial;
  }

  /** Frosted-glass ice material with subtle inner blue glow. */
  iceMat(): THREE.MeshPhysicalMaterial {
    return this.mat('ice', () =>
      new THREE.MeshPhysicalMaterial({
        color: 0xbfe9ff, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.66,
        clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.7, emissive: 0x3fa8f5, emissiveIntensity: 0.22,
      }),
    ) as THREE.MeshPhysicalMaterial;
  }

  /** Snowman: snowballs, striped scarf with tail, carrot nose, coal buttons, twig arms, top hat. */
  buildSnowman(scale = 1): THREE.Group {
    const g = new THREE.Group();
    g.scale.setScalar(scale);
    const snow = this.snowMat();
    const coal = this.paintMat(0x1c2430);
    const scarfMat = this.paintMat(0xd92323);
    const hatMat = this.paintMat(0x22242c);
    const rng = mulberry32(77);

    const base = new THREE.Mesh(this.geo('snowman-base', () => blobGeo(0.54, 2.1, 0.05, 1)), snow);
    base.position.y = 0.42; base.scale.y = 0.86; base.castShadow = true; base.receiveShadow = true;
    const torso = new THREE.Mesh(this.geo('snowman-torso', () => blobGeo(0.39, 3.3, 0.05, 1)), snow);
    torso.position.y = 1.1; torso.castShadow = true;
    const head = new THREE.Mesh(this.geo('snowman-head', () => blobGeo(0.285, 4.4, 0.04, 1)), snow);
    head.position.y = 1.63; head.castShadow = true;
    g.add(base, torso, head);

    // Face
    const carrot = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.38, 10), this.paintMat(0xff8a1e));
    carrot.rotation.z = -Math.PI / 2;
    carrot.position.set(0.4, 1.6, 0);
    g.add(carrot);
    for (const ez of [-0.1, 0.1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), coal);
      eye.position.set(0.245, 1.71, ez);
      g.add(eye);
    }
    for (let i = 0; i < 4; i++) {
      const smile = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), coal);
      const a = -0.5 + i * 0.33;
      smile.position.set(0.255, 1.52 - Math.abs(a) * 0.06, a * 0.18);
      g.add(smile);
    }
    // Buttons
    for (const [by, bz] of [[1.28, 0.36], [1.08, 0.38], [0.9, 0.34]] as const) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), coal);
      b.position.set(bz * 0.9, by, bz * 0.25);
      g.add(b);
    }
    // Hat with band + tilted crown
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.055, 20), hatMat);
    brim.position.y = 1.87; brim.rotation.z = -0.08;
    const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.38, 20), hatMat);
    hatTop.position.set(-0.03, 2.07, 0); hatTop.rotation.z = -0.08; hatTop.castShadow = true;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.24, 0.08, 20), scarfMat);
    band.position.set(-0.02, 1.92, 0); band.rotation.z = -0.08;
    g.add(brim, hatTop, band);
    // Scarf: torus wrap + hanging tail with fringe
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.095, 12, 22), scarfMat);
    scarf.rotation.x = Math.PI / 2 - 0.18;
    scarf.position.y = 1.4;
    const tail = new THREE.Mesh(new RoundedBoxGeometry(0.17, 0.5, 0.08, 2, 0.03), scarfMat);
    tail.position.set(0.24, 1.2, 0.2); tail.rotation.z = -0.22; tail.rotation.x = 0.15;
    g.add(scarf, tail);
    // Twig arms with forked tips
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.05, 0.82, 8), this.barkMat());
      arm.position.set(0.06 * s, 1.28, s * 0.48);
      arm.rotation.x = s * 1.05; arm.rotation.z = 0.2 * s;
      arm.castShadow = true;
      const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.03, 0.34, 6), this.barkMat());
      twig.position.set(0.12 * s, 1.52, s * 0.78);
      twig.rotation.x = s * 0.5; twig.rotation.z = -s * 0.7;
      g.add(arm, twig);
    }
    // Tiny random snow bumps to break the silhouette
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(this.geo(`snowman-lump-${i}`, () => blobGeo(0.09, i + 0.7, 0.2, 0.7)), snow);
      const a = rng() * Math.PI * 2;
      b.position.set(Math.cos(a) * 0.36, 0.1 + i * 0.03, Math.sin(a) * 0.36);
      g.add(b);
    }
    return g;
  }

  /** Decorated Christmas tree: snowy scalloped pine tiers, glowing baubles, gold star, gifts at base. */
  buildDecoratedTree(scale = 1): THREE.Group {
    const g = new THREE.Group();
    g.scale.setScalar(scale);
    const fol = this.foliageMat('pine');
    const bark = this.barkMat();
    const snow = this.snowMat();
    const rng = mulberry32(303);
    g.add(this.makePine(1, fol, bark, true));

    const ornamentCols = [0xff3355, 0xffc928, 0x31dfff, 0xa34bff, 0xffffff];
    const tiers: Array<[number, number, number[]]> = [
      [1.08, 1.42, [0, 0.42, 0.78]],
      [0.92, 2.12, [0.14, 0.5]],
      [0.72, 2.82, [0.24, 0.58]],
      [0.5, 3.44, [0.34]],
    ];
    let idx = 0;
    for (const [r, y, angles] of tiers) {
      for (const a0 of angles) {
        const a = a0 * Math.PI * 2 + rng() * 0.9;
        const orn = new THREE.Mesh(
          this.geo('bauble', () => new THREE.SphereGeometry(0.095, 14, 12)),
          this.paintMat(ornamentCols[idx % ornamentCols.length], ornamentCols[idx % ornamentCols.length], 0.75),
        );
        orn.position.set(Math.cos(a) * r * 0.86, y - 0.28, Math.sin(a) * r * 0.86);
        orn.castShadow = true;
        g.add(orn);
        idx++;
      }
    }
    // String-light garland studs winding around the tiers.
    for (let i = 0; i < 16; i++) {
      const t = i / 16;
      const a = t * Math.PI * 6.2;
      const rad = 1.08 * (1 - t * 0.78) * 0.9;
      const y = 1.25 + t * 2.35;
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 8, 6),
        this.paintMat(i % 2 ? 0xfff2b0 : 0xffd05c, 0xffc24d, 1.6),
      );
      bulb.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
      g.add(bulb);
    }
    const star = new THREE.Mesh(this.buildStarGeo(), this.paintMat(0xffd23c, 0xffaa00, 0.85));
    star.scale.setScalar(0.62);
    star.position.y = 4.28;
    star.castShadow = true;
    g.add(star);
    const gift = this.buildGiftBox(0.52, 0xd9232e);
    gift.position.set(0.74, 0.26, 0.32);
    const gift2 = this.buildGiftBox(0.4, 0x2f9e4f);
    gift2.position.set(-0.68, 0.2, 0.46);
    g.add(gift, gift2);
    return g;
  }

  /** Cozy log cabin: stone foundation, timber walls, gable roof with snow blanket, glowing windows, chimney. */
  buildCabin(): THREE.Group {
    const g = new THREE.Group();
    const wood = this.woodMat();
    const stone = this.stoneMat();
    const snow = this.snowMat();
    const roofMat = this.roofMat();
    const winMat = this.windowGlowMat();
    const trimMat = this.paintMat(0x6e3d1a);

    // Stone footing + timber walls
    const footing = new THREE.Mesh(new RoundedBoxGeometry(2.02, 0.22, 1.62, 2, 0.05), stone);
    footing.position.y = 0.11; footing.castShadow = true; footing.receiveShadow = true;
    const walls = new THREE.Mesh(new RoundedBoxGeometry(1.9, 1.2, 1.5, 3, 0.07), wood);
    walls.position.y = 0.82; walls.castShadow = true; walls.receiveShadow = true;
    // Corner timber posts
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new RoundedBoxGeometry(0.14, 1.22, 0.14, 2, 0.03), trimMat);
      post.position.set(sx * 0.9, 0.82, sz * 0.7);
      g.add(post);
    }
    // Gable ends (timber) + roof slabs + snow blanket.
    const gable = new THREE.Mesh(this.geo('cabin-gable', () => gableRoofGeo(1.9, 1.5, 0.72)), wood);
    gable.position.y = 1.42; gable.castShadow = true;
    const roofL = new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.13, 1.12, 2, 0.04), roofMat);
    roofL.position.set(0, 1.72, -0.42); roofL.rotation.x = -0.73; roofL.castShadow = true;
    const roofR = roofL.clone();
    roofR.position.z = 0.42; roofR.rotation.x = 0.73;
    const snowL = new THREE.Mesh(new RoundedBoxGeometry(2.28, 0.14, 1.12, 2, 0.06), snow);
    snowL.position.set(0, 1.83, -0.45); snowL.rotation.x = -0.73; snowL.castShadow = true;
    const snowR = snowL.clone();
    snowR.position.z = 0.45; snowR.rotation.x = 0.73;
    const ridgeSnow = new THREE.Mesh(this.geo('ridge-snow', () => new THREE.CapsuleGeometry(0.11, 2.15, 4, 10)), snow);
    ridgeSnow.rotation.z = Math.PI / 2; ridgeSnow.position.y = 2.24;
    g.add(footing, walls, gable, roofL, roofR, snowL, snowR, ridgeSnow);

    // Door with frame + knob
    const doorFrame = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.92, 0.08, 2, 0.04), trimMat);
    doorFrame.position.set(0, 0.68, 0.76);
    const door = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.8, 0.08, 2, 0.03), this.paintMat(0x7a3b14));
    door.position.set(0, 0.64, 0.79);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), this.paintMat(0xffc928, 0x6a4a00, 0.3));
    knob.position.set(0.14, 0.64, 0.84);
    g.add(doorFrame, door, knob);

    // Glowing windows with timber frames and snow sills (front + sides).
    const addWindow = (x: number, y: number, z: number, ry: number, wide = 0.4) => {
      const wg = new THREE.Group();
      const frame = new THREE.Mesh(new RoundedBoxGeometry(wide + 0.12, 0.48, 0.08, 2, 0.03), trimMat);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(wide, 0.36), winMat);
      pane.position.z = 0.045;
      const sill = new THREE.Mesh(new RoundedBoxGeometry(wide + 0.22, 0.08, 0.16, 2, 0.03), snow);
      sill.position.set(0, -0.28, 0.05);
      const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.38, 0.03), trimMat);
      mullionV.position.z = 0.06;
      const mullionH = new THREE.Mesh(new THREE.BoxGeometry(wide, 0.035, 0.03), trimMat);
      mullionH.position.z = 0.06;
      wg.add(frame, pane, sill, mullionV, mullionH);
      wg.position.set(x, y, z); wg.rotation.y = ry;
      g.add(wg);
    };
    addWindow(-0.6, 0.95, 0.76, 0);
    addWindow(0.6, 0.95, 0.76, 0);
    addWindow(0.96, 0.95, 0, Math.PI / 2, 0.34);
    addWindow(-0.96, 0.95, 0, -Math.PI / 2, 0.34);

    // Chimney with snow cap + drifting smoke puffs.
    const chimney = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.9, 0.32, 2, 0.04), stone);
    chimney.position.set(0.58, 2.1, -0.22); chimney.castShadow = true;
    const chimCap = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.12, 0.38, 2, 0.04), snow);
    chimCap.position.set(0.58, 2.58, -0.22);
    g.add(chimney, chimCap);
    const smokeMat = this.mat('smoke', () => new THREE.MeshStandardMaterial({ color: 0xf4f8ff, transparent: true, opacity: 0.36, roughness: 1, depthWrite: false }));
    for (let i = 0; i < 3; i++) {
      const puff = new THREE.Mesh(this.geo(`smoke-puff-${i}`, () => blobGeo(1, i * 1.3, 0.14, 0.92)), smokeMat);
      puff.scale.setScalar(0.16 + i * 0.075);
      puff.position.set(0.58 + i * 0.17, 2.77 + i * 0.3, -0.22);
      puff.castShadow = false;
      g.add(puff);
    }
    // Warm light pool spilling from the front window/door onto the snow.
    const glow = new THREE.Mesh(
      new THREE.CircleGeometry(0.85, 20),
      this.mat('cabin-glow', () => new THREE.MeshBasicMaterial({ color: 0xffc56a, transparent: true, opacity: 0.22, depthWrite: false })),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.scale.set(1.25, 0.65, 1);
    glow.position.set(0, 0.012, 1.05);
    g.add(glow);
    return g;
  }

  /** Wrapped gift box with rounded body, glossy ribbon cross, bow loops and tag. */
  buildGiftBox(size = 0.8, color = 0xd9232e): THREE.Group {
    const g = new THREE.Group();
    const boxMat = this.paintMat(color);
    const ribbon = this.paintMat(0xffc928, 0x7a5600, 0.28);
    const h = size * 0.78;
    const box = new THREE.Mesh(new RoundedBoxGeometry(size, h, size, 3, size * 0.07), boxMat);
    box.position.y = h / 2; box.castShadow = true; box.receiveShadow = true;
    const lid = new THREE.Mesh(new RoundedBoxGeometry(size * 1.08, h * 0.26, size * 1.08, 3, size * 0.06), boxMat);
    lid.position.y = h * 0.93; lid.castShadow = true;
    const r1 = new THREE.Mesh(new RoundedBoxGeometry(size * 1.1, h * 1.06, size * 0.19, 2, size * 0.02), ribbon);
    r1.position.y = h * 0.5;
    const r2 = new THREE.Mesh(new RoundedBoxGeometry(size * 0.19, h * 1.06, size * 1.1, 2, size * 0.02), ribbon);
    r2.position.y = h * 0.5;
    g.add(box, lid, r1, r2);
    for (const s of [-1, 1]) {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(size * 0.17, size * 0.052, 10, 18), ribbon);
      loop.position.set(s * size * 0.17, h * 1.12, 0);
      loop.rotation.z = s * 0.55;
      loop.rotation.y = s * 0.2;
      loop.castShadow = true;
      g.add(loop);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(size * 0.085, 10, 8), ribbon);
    knot.position.y = h * 1.08;
    g.add(knot);
    return g;
  }

  /** Candy cane: thick glossy tube with proper hook curve. */
  buildCandyCane(height = 2.2): THREE.Group {
    const g = new THREE.Group();
    const pts: THREE.Vector3[] = [];
    const hookR = 0.42;
    const straightTop = height - hookR;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      pts.push(new THREE.Vector3(0, t * straightTop, 0));
    }
    for (let i = 1; i <= 10; i++) {
      const a = (i / 10) * Math.PI;
      pts.push(new THREE.Vector3(Math.sin(a) * hookR, straightTop + Math.cos(a) * hookR - (1 - Math.sin(a)) * 0.02, 0));
    }
    for (let i = 1; i <= 3; i++) {
      const a = Math.PI + (i / 3) * 0.5;
      pts.push(new THREE.Vector3(Math.sin(a) * hookR, straightTop + Math.cos(a) * hookR, 0));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const cane = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.12, 14), this.redWhiteMat());
    cane.castShadow = true;
    g.add(cane);
    return g;
  }

  /** Six-point snowflake sweeper (XY plane, radius ~1.4 preserved for collision). */
  buildSnowflakeObstacle(): THREE.Group {
    const g = new THREE.Group();
    const ice = this.paintMat(0xc8ecff, 0x5fc0ff, 0.5);
    const white = this.paintMat(0xffffff, 0xa8dcff, 0.3);
    const armGeo = this.geo('snow-arm', () => new THREE.CylinderGeometry(0.1, 0.19, 1.5, 8));
    const branchGeo = this.geo('snow-branch', () => new THREE.ConeGeometry(0.1, 0.6, 8));
    const tipGeo = this.geo('snow-tip', () => new THREE.OctahedronGeometry(0.2, 0));
    for (let i = 0; i < 6; i++) {
      const armPivot = new THREE.Group();
      armPivot.rotation.z = (i / 6) * Math.PI * 2;
      const arm = new THREE.Mesh(armGeo, i % 2 ? white : ice);
      arm.position.y = 0.82; arm.castShadow = true;
      const tip = new THREE.Mesh(tipGeo, i % 2 ? ice : white);
      tip.position.y = 1.6; tip.scale.set(0.8, 1.2, 0.8); tip.castShadow = true;
      armPivot.add(arm, tip);
      for (const s of [-1, 1]) {
        const branch = new THREE.Mesh(branchGeo, ice);
        branch.position.set(s * 0.22, 0.92, 0);
        branch.rotation.z = s * -0.95;
        branch.castShadow = true;
        armPivot.add(branch);
      }
      g.add(armPivot);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.24, 6), ice);
    hub.rotation.x = Math.PI / 2; hub.castShadow = true;
    const hubGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), white);
    hubGem.position.z = 0.13;
    g.add(hub, hubGem);
    return g;
  }

  /** Translucent faceted ice barrier block with beveled snow cap and frost pillars. */
  buildIceBarrier(w: number): THREE.Group {
    const g = new THREE.Group();
    // Deeper cyan glass so the barrier keeps contrast against bright snow/sky.
    const iceMat = this.mat('ice-barrier', () =>
      new THREE.MeshPhysicalMaterial({
        color: 0x86d2ff, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.76,
        clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.9, emissive: 0x2f9bff, emissiveIntensity: 0.34,
      }),
    ) as THREE.MeshPhysicalMaterial;
    const block = new THREE.Mesh(new RoundedBoxGeometry(w, 1.55, 0.42, 4, 0.12), iceMat);
    block.position.y = 0.78; block.castShadow = true; block.receiveShadow = true;
    // Frosted inner core so the barrier reads solid from distance.
    const core = new THREE.Mesh(
      new RoundedBoxGeometry(w * 0.78, 1.05, 0.2, 3, 0.08),
      this.mat('ice-core', () => new THREE.MeshPhysicalMaterial({ color: 0xd6f2ff, roughness: 0.32, metalness: 0, transparent: true, opacity: 0.7, emissive: 0x4fb8ff, emissiveIntensity: 0.36 })),
    );
    core.position.y = 0.72;
    const cap = new THREE.Mesh(new RoundedBoxGeometry(w * 1.05, 0.26, 0.56, 3, 0.11), this.snowMat());
    cap.position.y = 1.64; cap.castShadow = true;
    const trim = new THREE.Mesh(new RoundedBoxGeometry(w * 1.02, 0.16, 0.48, 2, 0.06), this.paintMat(0xffffff, 0x7fd0ff, 0.45));
    trim.position.y = 0.1;
    g.add(block, core, cap, trim);
    // Glossy frost corner pillars framing the slab.
    const pillarMat = this.paintMat(0x9fdcff, 0x3fa8ff, 0.45);
    const pillar = new THREE.Mesh(this.geo('barrier-pillar', () => new RoundedBoxGeometry(0.26, 1.5, 0.52, 2, 0.08)), pillarMat);
    pillar.castShadow = true;
    for (const s of [-1, 1]) {
      const p = pillar.clone();
      p.position.set(s * (w / 2 - 0.08), 0.8, 0);
      g.add(p);
    }
    // Icicle drops along the top rim.
    const icicleGeo = this.geo('barrier-icicle', () => new THREE.ConeGeometry(0.07, 0.34, 8));
    const n = Math.max(2, Math.floor(w / 0.55));
    for (let i = 0; i < n; i++) {
      const ic = new THREE.Mesh(icicleGeo, this.paintMat(0xd8f2ff, 0x8fd4ff, 0.35));
      ic.position.set(-w / 2 + 0.24 + i * ((w - 0.48) / Math.max(1, n - 1)), 1.42, 0.2);
      ic.rotation.x = Math.PI;
      g.add(ic);
    }
    return g;
  }

  /** Giant smooth snowball with fresh-snow texture. */
  buildSnowball(radius = 0.62): THREE.Mesh {
    const m = new THREE.Mesh(this.geo(`snowball-${radius}`, () => blobGeo(radius, 9.1, 0.03, 1)), this.snowMat());
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  /** Festive toy-plate with icy crystal spikes (spike trap slot). */
  buildIceSpikes(width = 2.6): THREE.Group {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(new RoundedBoxGeometry(width, 0.16, 1.1, 3, 0.06), this.paintMat(0xd9232e));
    plate.position.y = 0.09; plate.castShadow = true; plate.receiveShadow = true;
    const rim = new THREE.Mesh(new RoundedBoxGeometry(width * 0.98, 0.07, 1.04, 2, 0.03), this.paintMat(0xffc928, 0x7a5600, 0.25));
    rim.position.y = 0.17;
    g.add(plate, rim);
    const ice = this.paintMat(0xb2e4ff, 0x56b8ff, 0.4);
    const iceDeep = this.paintMat(0x7ccbff, 0x2f96f0, 0.42);
    for (let i = 0; i < 5; i++) {
      const x = -width / 2 + 0.36 + i * ((width - 0.72) / 4);
      const spike = new THREE.Mesh(
        this.geo(`ice-spike-${i % 2}`, () => new THREE.CylinderGeometry(0.03, 0.19, 0.74, 7)),
        i % 2 ? ice : iceDeep,
      );
      spike.position.set(x, 0.53, i % 2 ? 0.1 : -0.08);
      spike.rotation.y = i * 0.6;
      spike.castShadow = true;
      const small = new THREE.Mesh(this.geo('ice-spike-s', () => new THREE.CylinderGeometry(0.02, 0.12, 0.44, 6)), ice);
      small.position.set(x + 0.16 * (i % 2 ? -1 : 1), 0.38, i % 2 ? -0.22 : 0.2);
      small.castShadow = true;
      g.add(spike, small);
    }
    return g;
  }

  /** Embossed 5-pointed star with bevel. */
  buildStarGeo(): THREE.ExtrudeGeometry {
    return this.geo('star-bevel', () => {
      const shape = new THREE.Shape();
      const outer = 0.52, inner = 0.21;
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
      }
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.045, bevelSegments: 3, curveSegments: 4 });
      geo.center();
      return geo;
    }) as THREE.ExtrudeGeometry;
  }
}
