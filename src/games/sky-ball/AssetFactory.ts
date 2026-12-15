import * as THREE from 'three';

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  srgb = true,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Displace vertices of a cylinder/cone cliff to create sculpted craggy rock (never a smooth cone). */
function craggyCliffGeo(radiusTop: number, radiusBottom: number, height: number, radialSegs = 28, heightSegs = 8, seed = 1): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegs, heightSegs);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (y + height / 2) / height; // 0 bottom .. 1 top
    if (t > 0.96) continue; // keep top flat for grass cap
    const ang = Math.atan2(z, x);
    const ridge = Math.sin(ang * 5 + seed + y * 0.4) * 0.14
      + Math.sin(ang * 11 - seed * 2 + y * 0.8) * 0.08
      + Math.cos(ang * 3 + seed * 0.5) * 0.12;
    const taper = t < 0.15 ? 0.85 : 1 + ridge * (1 - t * 0.35);
    pos.setX(i, x * taper);
    pos.setZ(i, z * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Displace a sphere into an organic mossy boulder. */
function boulderGeo(r: number, seed = 1): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(r, 20, 14);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = 1 + 0.16 * Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 - seed)
      + 0.1 * Math.sin(z * 4.3 + seed * 1.7);
    pos.setXYZ(i, x * n, y * n * 0.78, z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Helical spring TubeGeometry for the bounce pad. */
function springCoilGeo(radius = 0.52, height = 0.42, turns = 3.2): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * Math.PI * 2 * turns;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, t * height, Math.sin(a) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 48, 0.065, 10, false);
}

/**
 * Shared procedural PBR textures, materials, and multi-part AAA 3D asset builders
 * matching the Sky Ball 3D Game Asset Pack.
 */
export class AssetFactory {
  private mats = new Map<string, THREE.Material>();
  private geos = new Map<string, THREE.BufferGeometry>();
  waterTex: THREE.CanvasTexture;

  constructor() {
    this.waterTex = this.buildWaterTex();
  }

  private buildWaterTex(): THREE.CanvasTexture {
    const tex = makeCanvasTex(256, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, 'rgba(70,185,255,0.72)');
      g.addColorStop(0.5, 'rgba(155,230,255,0.88)');
      g.addColorStop(1, 'rgba(70,185,255,0.72)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 65; i++) {
        const x = Math.random() * w;
        ctx.strokeStyle = `rgba(255,255,255,${0.35 + Math.random() * 0.55})`;
        ctx.lineWidth = 2 + Math.random() * 5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + (Math.random() - 0.5) * 6, h);
        ctx.stroke();
      }
      // Foam at bottom
      const fg = ctx.createLinearGradient(0, h - 42, 0, h);
      fg.addColorStop(0, 'rgba(255,255,255,0)');
      fg.addColorStop(1, 'rgba(255,255,255,0.95)');
      ctx.fillStyle = fg;
      ctx.fillRect(0, h - 42, w, 42);
    });
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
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
      const tex = makeCanvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#e5e9f0';
        ctx.fillRect(0, 0, w, h);
        const rows = 6, cols = 4;
        const rh = h / rows, cw = w / cols;
        for (let r = 0; r < rows; r++) {
          const off = (r % 2) * (cw / 2);
          for (let c = -1; c <= cols; c++) {
            const shade = 222 + Math.floor(Math.random() * 24);
            ctx.fillStyle = `rgb(${shade},${shade + 3},${shade + 8})`;
            ctx.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
          }
        }
      });
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.04, roughness: 0.65 });
    }) as THREE.MeshStandardMaterial;
  }

  cliffMat(): THREE.MeshStandardMaterial {
    return this.mat('cliff', () => {
      const tex = makeCanvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#9a7b5e';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 80; i++) {
          ctx.fillStyle = `rgba(${100 + Math.random() * 65},${75 + Math.random() * 50},${50 + Math.random() * 35},0.38)`;
          ctx.beginPath();
          ctx.ellipse(Math.random() * w, Math.random() * h, 14 + Math.random() * 44, 6 + Math.random() * 14, rand(-0.3, 0.3), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(55,38,24,0.35)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 16; i++) {
          const y = Math.random() * h;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(w * 0.3, y + 10, w * 0.7, y - 10, w, y + 4); ctx.stroke();
        }
      });
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.08, roughness: 0.9 });
    }) as THREE.MeshStandardMaterial;
  }

  grassMat(): THREE.MeshStandardMaterial {
    return this.mat('grass', () => {
      const tex = makeCanvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#4ec449';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 1100; i++) {
          ctx.fillStyle = `rgba(${50 + Math.random() * 70},${165 + Math.random() * 70},55,0.55)`;
          ctx.beginPath();
          ctx.ellipse(Math.random() * w, Math.random() * h, 3 + Math.random() * 5, 2 + Math.random() * 3, Math.random() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 });
    }) as THREE.MeshStandardMaterial;
  }

  woodMat(): THREE.MeshStandardMaterial {
    return this.mat('wood', () => {
      const tex = makeCanvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#9e6837';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 64) {
          ctx.fillStyle = 'rgba(55,32,12,0.45)';
          ctx.fillRect(0, y, w, 3);
        }
        for (let i = 0; i < 80; i++) {
          ctx.strokeStyle = Math.random() < 0.5 ? 'rgba(65,38,14,0.35)' : 'rgba(190,138,80,0.3)';
          ctx.lineWidth = 1 + Math.random() * 2;
          const y = Math.random() * h;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(w * 0.35, y + 4, w * 0.65, y - 4, w, y); ctx.stroke();
        }
      });
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.04, roughness: 0.72 });
    }) as THREE.MeshStandardMaterial;
  }

  barkMat(): THREE.MeshStandardMaterial {
    return this.mat('bark', () => {
      const tex = makeCanvasTex(128, 256, (ctx, w, h) => {
        ctx.fillStyle = '#6f4827';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 90; i++) {
          ctx.strokeStyle = Math.random() < 0.5 ? 'rgba(42,24,10,0.55)' : 'rgba(155,105,60,0.45)';
          ctx.lineWidth = 1.5 + Math.random() * 2.5;
          const x = Math.random() * w;
          ctx.beginPath(); ctx.moveTo(x, 0); ctx.bezierCurveTo(x + 5, h * 0.33, x - 5, h * 0.66, x + 2, h); ctx.stroke();
        }
      });
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.05, roughness: 0.9 });
    }) as THREE.MeshStandardMaterial;
  }

  foliageMat(variant: 'oak' | 'cherry' | 'autumn' | 'pine'): THREE.MeshStandardMaterial {
    return this.mat(`foliage-${variant}`, () => {
      const pal: Record<typeof variant, [string, string[]]> = {
        oak: ['#2d9a44', ['#45c955', '#227a34', '#7ce66e', '#38b54c']],
        cherry: ['#eb7aa8', ['#ffadd0', '#d9548b', '#ffd4e7', '#f48ab6']],
        autumn: ['#e57322', ['#ff9e38', '#c94c14', '#ffc547', '#f27824']],
        pine: ['#1e6e43', ['#2c8f58', '#145231', '#42ab6e', '#237a4b']],
      };
      const [bg, shades] = pal[variant];
      const tex = makeCanvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 800; i++) {
          ctx.fillStyle = shades[Math.floor(Math.random() * shades.length)];
          ctx.globalAlpha = 0.55 + Math.random() * 0.45;
          ctx.beginPath();
          ctx.ellipse(Math.random() * w, Math.random() * h, 4 + Math.random() * 7, 2.5 + Math.random() * 4.5, Math.random() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      });
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.03, roughness: 0.78 });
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
        roughness: 0.25, metalness: 0.1, clearcoat: 0.85, clearcoatRoughness: 0.15, envMapIntensity: 1.2,
      }),
    ) as THREE.MeshPhysicalMaterial;
  }

  hazardChevronMat(): THREE.MeshStandardMaterial {
    return this.mat('hazard-chev', () => {
      const tex = makeCanvasTex(256, 128, (ctx, w, h) => {
        ctx.fillStyle = '#734b26';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#ffc928';
        ctx.lineWidth = 18;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const x of [68, 128, 188]) {
          ctx.beginPath();
          ctx.moveTo(x - 24, 24);
          ctx.lineTo(x + 14, h / 2);
          ctx.lineTo(x - 24, h - 24);
          ctx.stroke();
        }
      });
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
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
      });
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.2 });
    }) as THREE.MeshStandardMaterial;
  }

  redWhiteMat(): THREE.MeshStandardMaterial {
    return this.mat('red-white', () => {
      const tex = makeCanvasTex(64, 128, (ctx) => {
        for (let y = 0; y < 128; y += 32) {
          ctx.fillStyle = '#e8302e'; ctx.fillRect(0, y, 64, 16);
          ctx.fillStyle = '#ffffff'; ctx.fillRect(0, y + 16, 64, 16);
        }
      });
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1, 2);
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.28, metalness: 0.1 });
    }) as THREE.MeshStandardMaterial;
  }

  // ---- Sculpted Environment Builders ----

  buildTree(variant: 'oak' | 'cherry' | 'autumn' | 'pine', scale = 1): THREE.Group {
    const g = new THREE.Group();
    g.scale.setScalar(scale);
    const bark = this.barkMat();
    const fol = this.foliageMat(variant);

    if (variant === 'pine') {
      const trunk = new THREE.Mesh(this.geo('pine-trunk', () => new THREE.CylinderGeometry(0.12, 0.22, 1.3, 12)), bark);
      trunk.position.y = 0.65; trunk.castShadow = true;
      g.add(trunk);
      const tiers: Array<[number, number, number]> = [[1.15, 1.4, 1.2], [0.9, 1.25, 2.05], [0.62, 1.1, 2.8], [0.35, 0.8, 3.4]];
      for (const [r, h, y] of tiers) {
        const cone = new THREE.Mesh(this.geo(`pine-${r}-${h}`, () => new THREE.ConeGeometry(r, h, 24)), fol);
        cone.position.y = y; cone.castShadow = true; cone.receiveShadow = true;
        g.add(cone);
      }
      return g;
    }

    const trunk = new THREE.Mesh(this.geo('oak-trunk', () => new THREE.CylinderGeometry(0.14, 0.28, 1.45, 14)), bark);
    trunk.position.y = 0.72; trunk.castShadow = true;
    g.add(trunk);
    // Two angled branches + lush clustered canopy
    for (const [ang, bx, by] of [[0.45, 0.35, 1.35], [-0.5, -0.32, 1.28]] as const) {
      const br = new THREE.Mesh(this.geo('oak-br', () => new THREE.CylinderGeometry(0.06, 0.11, 0.8, 10)), bark);
      br.position.set(bx, by, 0); br.rotation.z = ang; br.castShadow = true;
      g.add(br);
    }
    const clusters: Array<[number, number, number, number]> = [
      [0, 2.1, 0, 0.92], [0.68, 1.75, 0.25, 0.64], [-0.65, 1.82, -0.2, 0.68],
      [0.2, 1.85, -0.58, 0.6], [-0.22, 1.9, 0.56, 0.58], [0.05, 2.65, 0.04, 0.55],
    ];
    for (const [cx, cy, cz, cr] of clusters) {
      const puff = new THREE.Mesh(this.geo(`puff-${cr}`, () => new THREE.SphereGeometry(cr, 20, 16)), fol);
      puff.position.set(cx, cy, cz); puff.castShadow = true; puff.receiveShadow = true;
      g.add(puff);
    }
    return g;
  }

  /** Sculpted floating island with craggy rock cliff, grass overhang, optional waterfall. */
  buildIslandBase(radius: number, withWaterfall = true, seed = 1, topMaterial?: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const cliff = new THREE.Mesh(craggyCliffGeo(radius * 0.96, radius * 0.14, radius * 1.15, 28, 8, seed), this.cliffMat());
    cliff.position.y = -radius * 0.58;
    cliff.castShadow = true; cliff.receiveShadow = true;
    const grass = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.06, radius * 0.95, 0.52, 28), topMaterial ?? this.grassMat());
    grass.position.y = 0.15;
    grass.castShadow = true; grass.receiveShadow = true;
    g.add(cliff, grass);
    if (topMaterial) {
      // Icicles hanging from the snowy rim
      const iceMat = this.paintMat(0xcdeeff, 0x9fd8ff, 0.35);
      const icicleGeo = this.geo('icicle', () => new THREE.ConeGeometry(0.09, 0.5, 8));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + seed;
        const ic = new THREE.Mesh(icicleGeo, iceMat);
        ic.position.set(Math.cos(a) * radius * 0.98, -0.28, Math.sin(a) * radius * 0.98);
        ic.rotation.x = Math.PI;
        ic.scale.setScalar(rand(0.7, 1.5));
        g.add(ic);
      }
    }

    // Mossy boulder details on the edge
    for (let i = 0; i < 3; i++) {
      const a = seed + i * 2.1;
      const b = new THREE.Mesh(boulderGeo(rand(0.28, 0.48), i + seed), this.cliffMat());
      b.position.set(Math.cos(a) * radius * 0.72, 0.42, Math.sin(a) * radius * 0.72);
      b.castShadow = true;
      g.add(b);
    }

    if (withWaterfall) {
      const waterMat = this.mat('waterfall', () =>
        new THREE.MeshBasicMaterial({ map: this.waterTex, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false }),
      );
      const wa = rand(-0.6, 0.6);
      const fall = new THREE.Mesh(new THREE.PlaneGeometry(radius * 0.46, radius * 1.35), waterMat);
      fall.position.set(Math.sin(wa) * radius * 0.95, -radius * 0.55, Math.cos(wa) * radius * 0.95);
      fall.rotation.y = wa;
      const foam = new THREE.Mesh(
        new THREE.CircleGeometry(radius * 0.42, 20),
        this.mat('foam', () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false })),
      );
      foam.rotation.x = -Math.PI / 2;
      foam.position.set(Math.sin(wa) * radius * 1.08, -radius * 1.18, Math.cos(wa) * radius * 1.08);
      g.add(fall, foam);
    }
    return g;
  }

  /** Grand fairytale castle matching the top-right Asset Pack island. */
  buildCastle(): THREE.Group {
    const g = new THREE.Group();
    const stone = this.stoneMat();
    const roof = this.paintMat(0x2878f5);
    const gold = this.paintMat(0xffc928);
    const doorMat = this.woodMat();

    // Central keep
    const keep = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 1.7), stone);
    keep.position.y = 1.1; keep.castShadow = true; keep.receiveShadow = true;
    g.add(keep);
    // Central tall spire
    const spireT = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.54, 2.2, 18), stone);
    spireT.position.set(0, 3.0, -0.1); spireT.castShadow = true;
    const spireR = new THREE.Mesh(new THREE.ConeGeometry(0.66, 1.35, 18), roof);
    spireR.position.set(0, 4.75, -0.1); spireR.castShadow = true;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), gold);
    finial.position.set(0, 5.45, -0.1);
    g.add(spireT, spireR, finial);

    // 4 Corner turrets with blue roofs + gold tips
    for (const [tx, tz, th] of [[-1.15, 0.72, 2.7], [1.15, 0.72, 2.7], [-1.15, -0.72, 3.1], [1.15, -0.72, 3.1]] as const) {
      const tur = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.43, th, 16), stone);
      tur.position.set(tx, th / 2, tz); tur.castShadow = true;
      const r = new THREE.Mesh(new THREE.ConeGeometry(0.54, 1.05, 16), roof);
      r.position.set(tx, th + 0.5, tz); r.castShadow = true;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), gold);
      tip.position.set(tx, th + 1.05, tz);
      g.add(tur, r, tip);
    }

    // Arched front gate
    const gate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 16, 1, false, 0, Math.PI), doorMat);
    gate.rotation.x = Math.PI / 2; gate.rotation.z = -Math.PI / 2;
    gate.position.set(0, 0.65, 0.86);
    g.add(gate);
    return g;
  }

  /** Ruined stone arch matching the top-right Asset Pack island. */
  buildStoneArch(): THREE.Group {
    const g = new THREE.Group();
    const stone = this.stoneMat();
    for (const s of [-1, 1]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.35, 0.75), stone);
      base.position.set(s * 1.1, 0.18, 0); base.castShadow = true;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 2.0, 16), stone);
      col.position.set(s * 1.1, 1.35, 0); col.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.26, 0.68), stone);
      cap.position.set(s * 1.1, 2.42, 0); cap.castShadow = true;
      g.add(base, col, cap);
    }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.26, 12, 24, Math.PI), stone);
    arch.position.set(0, 2.45, 0); arch.castShadow = true;
    g.add(arch);
    return g;
  }

  /** Track-side Environment Props (lamp, crate/barrel, fence, crystal cluster). */
  buildProp(kind: 'crystal' | 'crates' | 'lamp' | 'fence'): THREE.Group {
    const g = new THREE.Group();
    if (kind === 'crystal') {
      const cMat = this.paintMat(0xa34bff, 0x7a2fd0, 1.0);
      const specs: Array<[number, number, number, number, number]> = [
        [0, 0, 0.28, 1.35, 0.14], [0.35, 0.18, 0.22, 0.95, -0.28], [-0.32, 0.12, 0.2, 0.82, 0.32],
      ];
      for (const [x, z, r, h, tilt] of specs) {
        const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), cMat);
        m.position.set(x, h / 2, z); m.rotation.z = tilt; m.castShadow = true;
        g.add(m);
      }
      const rock = new THREE.Mesh(boulderGeo(0.55, 4), this.cliffMat());
      rock.position.y = 0.22; rock.castShadow = true;
      g.add(rock);
    } else if (kind === 'crates') {
      const wood = this.woodMat();
      const iron = this.metalMat(0x4b5563, 0.4);
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.85), wood);
      crate.position.set(-0.35, 0.42, 0); crate.castShadow = true; crate.receiveShadow = true;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.92, 16), wood);
      barrel.position.set(0.45, 0.46, 0.15); barrel.castShadow = true;
      const hoop1 = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.03, 8, 20), iron);
      hoop1.rotation.x = Math.PI / 2; hoop1.position.set(0.45, 0.22, 0.15);
      const hoop2 = hoop1.clone(); hoop2.position.y = 0.7;
      g.add(crate, barrel, hoop1, hoop2);
    } else if (kind === 'lamp') {
      const iron = this.metalMat(0x283244, 0.35);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 2.5, 12), iron);
      post.position.y = 1.25; post.castShadow = true;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), this.paintMat(0xfff1a8, 0xffc928, 1.6));
      bulb.position.y = 2.65;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.24, 12), iron);
      cap.position.y = 2.88;
      g.add(post, bulb, cap);
    } else {
      const wood = this.woodMat();
      for (const x of [-0.7, 0.7]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.9, 0.14), wood);
        post.position.set(x, 0.45, 0); post.castShadow = true;
        g.add(post);
      }
      for (const y of [0.3, 0.65]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 0.07), wood);
        rail.position.set(0, y, 0); rail.castShadow = true;
        g.add(rail);
      }
    }
    return g;
  }

  /** Coiled spring bounce pad matching the Boost & Interactive row. */
  buildBouncePad(): THREE.Group {
    const g = new THREE.Group();
    const metal = this.metalMat(0xc8d4e3, 0.25);
    const blueRim = this.paintMat(0x1685f9);
    const goldTop = this.paintMat(0xffc928, 0xff9500, 0.4);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.16, 28), blueRim);
    base.position.y = 0.08; base.castShadow = true; base.receiveShadow = true;
    const spring = new THREE.Mesh(this.geo('spring', () => springCoilGeo()), metal);
    spring.position.y = 0.12; spring.castShadow = true;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.14, 28), goldTop);
    top.position.y = 0.56; top.castShadow = true;
    g.add(base, spring, top);
    return g;
  }

  /** Sparkly snow surface material for Christmas island tops. */
  snowMat(): THREE.MeshStandardMaterial {
    return this.mat('snow', () => {
      const tex = makeCanvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#f4faff';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 500; i++) {
          ctx.fillStyle = `rgba(190,220,245,${0.15 + Math.random() * 0.3})`;
          ctx.beginPath();
          ctx.ellipse(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 1.5 + Math.random() * 3, Math.random() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#ffffff';
        for (let i = 0; i < 160; i++) ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      });
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
    }) as THREE.MeshStandardMaterial;
  }

  /** Glowing warm window material for cabins (driven by day/night). */
  windowGlowMat(): THREE.MeshStandardMaterial {
    return this.mat('window-glow', () =>
      new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffb84d, emissiveIntensity: 0.7, roughness: 0.4 }),
    ) as THREE.MeshStandardMaterial;
  }

  /** Snowman with carrot nose, coal buttons, stick arms and top hat. */
  buildSnowman(scale = 1): THREE.Group {
    const g = new THREE.Group();
    g.scale.setScalar(scale);
    const snow = this.snowMat();
    const base = new THREE.Mesh(new THREE.SphereGeometry(0.52, 22, 16), snow);
    base.position.y = 0.42; base.scale.y = 0.85; base.castShadow = true;
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.38, 20, 14), snow);
    torso.position.y = 1.1; torso.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 14), snow);
    head.position.y = 1.62; head.castShadow = true;
    g.add(base, torso, head);
    const carrot = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.34, 10), this.paintMat(0xff9500));
    carrot.rotation.z = -Math.PI / 2;
    carrot.position.set(0.36, 1.6, 0);
    g.add(carrot);
    const coal = this.paintMat(0x1c2430, 0, 0);
    for (const [ex, ey, ez] of [[0.2, 1.72, 0.14], [0.2, 1.72, -0.14], [0.3, 1.35, 0], [0.3, 1.12, 0]] as const) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), coal);
      eye.position.set(ex, ey, ez);
      g.add(eye);
    }
    const hatMat = this.paintMat(0x22242c);
    const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.34, 16), hatMat);
    hatTop.position.y = 1.98;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 16), hatMat);
    brim.position.y = 1.84;
    g.add(hatTop, brim);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.09, 10, 18), this.paintMat(0xd92323));
    scarf.rotation.x = Math.PI / 2 - 0.25;
    scarf.position.y = 1.42;
    g.add(scarf);
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.8, 8), this.barkMat());
      arm.position.set(0, 1.25, s * 0.5);
      arm.rotation.x = s * 1.1;
      arm.castShadow = true;
      g.add(arm);
    }
    return g;
  }

  /** Decorated Christmas tree: snowy pine tiers, glowing ornaments, gold star topper. */
  buildDecoratedTree(scale = 1): THREE.Group {
    const g = new THREE.Group();
    g.scale.setScalar(scale);
    const pine = this.buildTree('pine', 1);
    g.add(pine);
    const snow = this.snowMat();
    for (const [r, y] of [[0.95, 1.85], [0.72, 2.6], [0.48, 3.25]] as const) {
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.72, 0.5, 20), snow);
      cap.position.y = y;
      cap.castShadow = true;
      g.add(cap);
    }
    const ornamentCols = [0xff3355, 0xffc928, 0x31dfff, 0xa34bff];
    for (let i = 0; i < 14; i++) {
      const tier = Math.floor(Math.random() * 3);
      const y = [1.5, 2.25, 2.95][tier];
      const r = [1.0, 0.78, 0.52][tier] * rand(0.55, 0.95);
      const a = Math.random() * Math.PI * 2;
      const orn = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 12, 10),
        this.paintMat(ornamentCols[i % ornamentCols.length], ornamentCols[i % ornamentCols.length], 0.9),
      );
      orn.position.set(Math.cos(a) * r, y + rand(-0.15, 0.15), Math.sin(a) * r);
      g.add(orn);
    }
    const star = new THREE.Mesh(this.buildStarGeo(), this.paintMat(0xffc928, 0xff9500, 1.0));
    star.scale.setScalar(0.55);
    star.position.y = 3.85;
    g.add(star);
    // Gift boxes at the base
    const gift = this.buildGiftBox(0.5, 0xd9232e);
    gift.position.set(0.7, 0.25, 0.3);
    const gift2 = this.buildGiftBox(0.38, 0x2f9e4f);
    gift2.position.set(-0.65, 0.19, 0.45);
    g.add(gift, gift2);
    return g;
  }

  /** Cozy wooden cabin with snow roof, glowing windows, chimney smoke puffs. */
  buildCabin(): THREE.Group {
    const g = new THREE.Group();
    const wood = this.woodMat();
    const snow = this.snowMat();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.25, 1.5), wood);
    walls.position.y = 0.62; walls.castShadow = true; walls.receiveShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.95, 4), this.barkMat());
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1, 1, 0.78);
    roof.position.y = 1.72; roof.castShadow = true;
    const roofSnow = new THREE.Mesh(new THREE.ConeGeometry(1.82, 0.5, 4), snow);
    roofSnow.rotation.y = Math.PI / 4;
    roofSnow.scale.set(1, 1, 0.78);
    roofSnow.position.y = 1.95;
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.78, 0.06), this.paintMat(0x7a3b14));
    door.position.set(0, 0.42, 0.77);
    g.add(walls, roof, roofSnow, door);
    const winMat = this.windowGlowMat();
    for (const [wx, wy] of [[-0.58, 0.8], [0.58, 0.8]] as const) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), winMat);
      win.position.set(wx, wy, 0.76);
      g.add(win);
    }
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.7, 0.3), this.stoneMat());
    chimney.position.set(0.55, 2.05, -0.2);
    g.add(chimney);
    const smokeMat = this.mat('smoke', () => new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, roughness: 1 }));
    for (let i = 0; i < 3; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.18 + i * 0.09, 12, 10), smokeMat);
      puff.position.set(0.55 + i * 0.16, 2.55 + i * 0.3, -0.2);
      puff.castShadow = false;
      g.add(puff);
    }
    return g;
  }

  /** Wrapped gift box with ribbon cross and bow. */
  buildGiftBox(size = 0.8, color = 0xd9232e): THREE.Group {
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(size, size * 0.78, size), this.paintMat(color));
    box.position.y = size * 0.39;
    box.castShadow = true; box.receiveShadow = true;
    const ribbon = this.paintMat(0xffc928, 0x8a6500, 0.35);
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(size * 1.02, size * 0.8, size * 0.18), ribbon);
    r1.position.y = size * 0.39;
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(size * 0.18, size * 0.8, size * 1.02), ribbon);
    r2.position.y = size * 0.39;
    const bowMat = ribbon;
    for (const s of [-1, 1]) {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(size * 0.16, size * 0.05, 8, 14), bowMat);
      loop.position.set(s * size * 0.16, size * 0.85, 0);
      loop.rotation.z = s * 0.5;
      g.add(loop);
    }
    g.add(box, r1, r2);
    return g;
  }

  /** Candy cane (tube along a cane curve). */
  buildCandyCane(height = 2.2): THREE.Group {
    const g = new THREE.Group();
    const pts: THREE.Vector3[] = [];
    const hookR = 0.42;
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      pts.push(new THREE.Vector3(0, t * (height - hookR), 0));
    }
    for (let i = 1; i <= 10; i++) {
      const a = (i / 10) * Math.PI;
      pts.push(new THREE.Vector3(Math.sin(a) * hookR, (height - hookR) + Math.cos(a) * hookR + 0.0, 0));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const cane = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.11, 12), this.redWhiteMat());
    cane.castShadow = true;
    g.add(cane);
    return g;
  }

  /** Six-point snowflake obstacle disc (XY plane) for the sweeper slot. */
  buildSnowflakeObstacle(): THREE.Group {
    const g = new THREE.Group();
    const ice = this.paintMat(0xbfe9ff, 0x6fc4ff, 0.55);
    const white = this.paintMat(0xffffff, 0xbfe9ff, 0.35);
    const armGeo = this.geo('snow-arm', () => new THREE.ConeGeometry(0.17, 1.5, 8));
    for (let i = 0; i < 6; i++) {
      const pivotA = new THREE.Group();
      pivotA.rotation.z = (i / 6) * Math.PI * 2;
      const arm = new THREE.Mesh(armGeo, i % 2 ? white : ice);
      arm.position.y = 0.85;
      arm.castShadow = true;
      pivotA.add(arm);
      for (const s of [-1, 1]) {
        const branch = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.55, 8), ice);
        branch.position.set(s * 0.22, 0.95, 0);
        branch.rotation.z = s * -0.9;
        pivotA.add(branch);
      }
      g.add(pivotA);
    }
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 14), ice);
    hub.castShadow = true;
    g.add(hub);
    return g;
  }

  /** Translucent ice barrier block with snow cap. */
  buildIceBarrier(w: number): THREE.Group {
    const g = new THREE.Group();
    const iceMat = this.mat('ice-block', () =>
      new THREE.MeshPhysicalMaterial({
        color: 0xbfe9ff, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.62,
        clearcoat: 1, envMapIntensity: 1.6, emissive: 0x4db2ff, emissiveIntensity: 0.18,
      }),
    );
    const block = new THREE.Mesh(new THREE.BoxGeometry(w, 1.55, 0.42), iceMat);
    block.position.y = 0.78;
    block.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 1.04, 0.22, 0.55), this.snowMat());
    cap.position.y = 1.62;
    cap.castShadow = true;
    g.add(block, cap);
    return g;
  }

  /** Giant smooth snowball with sparkly snow texture. */
  buildSnowball(radius = 0.62): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 28, 20), this.snowMat());
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  /** Row of icy spikes on a festive plate (spike trap slot). */
  buildIceSpikes(width = 2.6): THREE.Group {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, 1.1), this.paintMat(0xd9232e));
    plate.position.y = 0.07;
    plate.castShadow = true; plate.receiveShadow = true;
    g.add(plate);
    const iceMat = this.paintMat(0xcdeeff, 0x9fd8ff, 0.5);
    const spikeGeo = this.geo('ice-spike', () => new THREE.ConeGeometry(0.17, 0.7, 10));
    for (let i = 0; i < 5; i++) {
      const spike = new THREE.Mesh(spikeGeo, iceMat);
      spike.position.set(-width / 2 + 0.35 + i * ((width - 0.7) / 4), 0.45, 0);
      spike.castShadow = true;
      g.add(spike);
    }
    return g;
  }

  /** Embossed 5-pointed star with bevel. */
  buildStarGeo(): THREE.ExtrudeGeometry {
    return this.geo('star-bevel', () => {
      const shape = new THREE.Shape();
      const outer = 0.5, inner = 0.22;
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
      }
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 3 });
      geo.center();
      return geo;
    }) as THREE.ExtrudeGeometry;
  }
}
