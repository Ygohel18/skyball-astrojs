import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Santa's sleigh + reindeer team flyby event (background spectacle only). */
export class SantaFlybyController {
  group = new THREE.Group();
  private legs: THREE.Group[] = [];
  private heads: THREE.Object3D[] = [];
  private nextAt: number;
  hasFlown = false;
  private flyT = -1;
  private duration = 16;
  private dir = 1;
  private baseY = 28;
  private zOff = 45;
  private sparkleAcc = 0;
  onSparkle: ((pos: THREE.Vector3) => void) | null = null;
  onBells: (() => void) | null = null;

  constructor(scene: THREE.Scene, elapsed0: number) {
    this.nextAt = elapsed0 + rand(18, 30); // first visit sooner; then 90-180s
    this.buildSleigh();
    this.group.scale.setScalar(2.0);
    this.group.visible = false;
    scene.add(this.group);
  }

  private mat(color: number, rough = 0.55, emissive = 0, ei = 0, metal = 0.08): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive, emissiveIntensity: ei });
  }

  private blob(r: number, sx: number, sy: number, sz: number, material: THREE.Material): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), material);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    return m;
  }

  private tube(points: THREE.Vector3[], radius: number, material: THREE.Material, segs = 24, radial = 8): THREE.Mesh {
    const curve = new THREE.CatmullRomCurve3(points);
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, radius, radial, false), material);
    m.castShadow = true;
    return m;
  }

  private buildReindeer(lead: boolean): THREE.Group {
    const g = new THREE.Group();
    const brown = this.mat(0x9a6338, 0.78);
    const light = this.mat(0xc28a5a, 0.8);
    const dark = this.mat(0x4a2f1a, 0.7);
    const hoof = this.mat(0x2a1c12, 0.5);
    const white = this.mat(0xfff6e8, 0.85);

    // Torso: chest + rump spheres blended with a belly, warm underside patch.
    const chest = this.blob(0.46, 1.15, 0.95, 0.82, brown);
    chest.position.set(0.2, 0.08, 0);
    const rump = this.blob(0.42, 1.0, 0.98, 0.84, brown);
    rump.position.set(-0.32, 0.06, 0);
    const belly = this.blob(0.34, 1.35, 0.62, 0.74, light);
    belly.position.set(-0.04, -0.12, 0);
    g.add(chest, rump, belly);
    // White tail tuft.
    const tail = this.blob(0.14, 1.0, 1.25, 0.8, white);
    tail.position.set(-0.78, 0.26, 0);
    tail.rotation.z = 0.6;
    g.add(tail);

    // Neck + head (pivots for bob animation).
    const headG = new THREE.Group();
    headG.position.set(0.74, 0.28, 0);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.26, 0.6, 12), brown);
    neck.position.set(-0.14, 0.12, 0);
    neck.rotation.z = 0.62;
    neck.castShadow = true;
    const head = this.blob(0.27, 1.12, 0.95, 0.82, brown);
    head.position.set(0.14, 0.38, 0);
    const snout = this.blob(0.16, 1.35, 0.82, 0.86, light);
    snout.position.set(0.42, 0.3, 0);
    const nose = this.blob(lead ? 0.105 : 0.07, 1, 0.9, 1, lead
      ? this.mat(0xff3344, 0.3, 0xff0022, 2.4)
      : this.mat(0x2c1c14, 0.45));
    nose.position.set(0.6, 0.3, 0);
    headG.add(neck, head, snout, nose);
    // Eyes
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), this.mat(0x16100c, 0.3));
      eye.position.set(0.3, 0.45, s * 0.18);
      headG.add(eye);
      // Ears
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.26, 8), brown);
      ear.position.set(-0.02, 0.46, s * 0.25);
      ear.rotation.x = s * 1.15;
      ear.rotation.z = -0.3;
      headG.add(ear);
      // Branching antlers: main beam + two tines.
      const beam = this.tube([
        new THREE.Vector3(-0.06, 0.56, s * 0.12),
        new THREE.Vector3(-0.22, 0.86, s * 0.22),
        new THREE.Vector3(-0.08, 1.08, s * 0.3),
        new THREE.Vector3(0.1, 1.18, s * 0.36),
      ], 0.035, dark, 14, 6);
      headG.add(beam);
      for (const [tx, ty, tz, rz] of [[-0.3, 0.94, s * 0.24, 0.75], [-0.02, 0.98, s * 0.28, -0.5]] as const) {
        const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.032, 0.3, 6), dark);
        tine.position.set(tx, ty, tz);
        tine.rotation.z = rz;
        tine.rotation.x = s * 0.25;
        headG.add(tine);
      }
    }
    g.add(headG);
    this.heads.push(headG);

    // Festive red collar + gold bell on every reindeer.
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 8, 18), this.mat(0xd9232e, 0.5));
    collar.position.set(0.58, 0.2, 0);
    collar.rotation.y = Math.PI / 2;
    collar.rotation.z = -0.55;
    g.add(collar);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), this.mat(0xffc928, 0.3, 0x8a6500, 0.35, 0.6));
    bell.position.set(0.64, -0.04, 0);
    g.add(bell);

    // Galloping legs: tapered with dark hooves (pivots at shoulders/hips).
    for (const [lx, lz, front] of [[0.48, 0.2, true], [0.48, -0.2, true], [-0.56, 0.2, false], [-0.56, -0.2, false]] as const) {
      const legP = new THREE.Group();
      legP.position.set(lx, -0.22, lz);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.065, 0.42, 8), brown);
      upper.position.y = -0.2; upper.castShadow = true;
      const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.05, 0.42, 8), front ? brown : brown);
      lower.position.y = -0.56; lower.castShadow = true;
      const hoofM = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.075, 0.1, 8), hoof);
      hoofM.position.y = -0.8;
      legP.add(upper, lower, hoofM);
      g.add(legP);
      this.legs.push(legP);
    }
    return g;
  }

  private buildSleigh(): void {
    const red = this.mat(0xc2182e, 0.32);
    const redDark = this.mat(0x8f0f22, 0.45);
    const gold = this.mat(0xffc928, 0.28, 0x8a6500, 0.3, 0.45);
    const wood = this.mat(0x7a4a26, 0.75);
    const white = this.mat(0xfffaf0, 0.85);

    // Reindeer team ahead (+X), lead has the glowing nose.
    const positions: Array<[number, number, boolean]> = [[7.6, 0, true], [5.2, 0.6, false], [5.2, -0.6, false]];
    positions.forEach(([x, z, lead], i) => {
      const r = this.buildReindeer(lead);
      r.position.set(x, rand(-0.12, 0.12), z);
      this.group.add(r);
      // Reins from each reindeer back toward the sleigh.
      const reinMat = this.mat(0x5a3a20, 0.65);
      const startX = x - 0.35;
      for (const side of [-1, 1]) {
        const pts = [
          new THREE.Vector3(startX, 0.35, z + side * 0.12),
          new THREE.Vector3((startX + 1.1) / 2, 0.2, z * 0.5 + side * 0.1),
          new THREE.Vector3(1.15, 0.82, side * 0.34),
        ];
        if (i === 0 || side === 1) this.group.add(this.tube(pts, 0.026, reinMat, 14, 6));
      }
      // Harness shafts between the paired reindeer.
      if (z !== 0) {
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.4, 6), wood);
        shaft.rotation.z = Math.PI / 2;
        shaft.position.set(3.5, 0.1, z * 0.62);
        this.group.add(shaft);
      }
    });

    // ---- Sleigh body ----
    const body = new THREE.Group();
    // Rounded red tub with high curved prow and backrest.
    const tub = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 1.3, 6, 14), red);
    tub.rotation.z = Math.PI / 2;
    tub.scale.set(0.92, 1.0, 1.12);
    tub.position.set(-0.1, 0.45, 0);
    tub.castShadow = true;
    const tubInner = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.5, 1.0, 3, 0.22), redDark);
    tubInner.position.set(-0.15, 0.62, 0);
    const goldRail = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.06, 8, 28), gold);
    goldRail.rotation.x = Math.PI / 2;
    goldRail.scale.set(1.0, 0.62, 1);
    goldRail.position.set(-0.1, 0.74, 0);
    const back = new THREE.Mesh(new RoundedBoxGeometry(0.36, 1.12, 1.32, 3, 0.16), red);
    back.position.set(-1.12, 0.88, 0);
    back.rotation.z = 0.24;
    back.castShadow = true;
    const backTrim = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.14, 1.36, 2, 0.05), gold);
    backTrim.position.set(-1.24, 1.42, 0);
    backTrim.rotation.z = 0.24;
    // Curved prow scroll at the front.
    const prow = this.tube([
      new THREE.Vector3(0.72, 0.62, 0), new THREE.Vector3(1.12, 0.78, 0),
      new THREE.Vector3(1.3, 1.05, 0), new THREE.Vector3(1.16, 1.22, 0),
      new THREE.Vector3(0.98, 1.1, 0),
    ], 0.075, gold, 22, 10);
    const prowL = prow.clone(); prowL.position.z = 0.5;
    const prowR = prow.clone(); prowR.position.z = -0.5;
    body.add(tub, tubInner, goldRail, back, backTrim, prowL, prowR);

    // Runners: swept tubular skis with curled front tips + struts.
    for (const s of [-1, 1]) {
      const runner = this.tube([
        new THREE.Vector3(-1.5, -0.5, s * 0.62),
        new THREE.Vector3(-0.4, -0.62, s * 0.62),
        new THREE.Vector3(0.9, -0.62, s * 0.62),
        new THREE.Vector3(1.45, -0.42, s * 0.62),
        new THREE.Vector3(1.38, -0.08, s * 0.62),
        new THREE.Vector3(1.08, 0.02, s * 0.62),
      ], 0.062, gold, 36, 10);
      body.add(runner);
      for (const sx of [-0.85, 0.35]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.52, 8), gold);
        strut.position.set(sx, -0.32, s * 0.62);
        strut.rotation.z = sx > 0 ? 0.28 : -0.22;
        body.add(strut);
      }
    }

    // Gift sack with drawstring + peeking gifts.
    const sack = this.blob(0.62, 1.0, 0.95, 0.95, this.mat(0x9a7b4f, 0.95));
    sack.position.set(-0.72, 1.14, 0);
    const sackTie = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.045, 8, 16), this.mat(0x5a3a20, 0.8));
    sackTie.position.set(-0.72, 1.68, 0);
    sackTie.rotation.x = Math.PI / 2;
    body.add(sack, sackTie);
    const giftCols = [0x2f9e4f, 0x1685f9, 0xffc928];
    giftCols.forEach((c, i) => {
      const gift = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.36, 0.4, 2, 0.06), this.mat(c, 0.4));
      gift.position.set(-0.2 + i * 0.46, 0.86, 0.3 - i * 0.5);
      gift.rotation.y = i * 0.5;
      const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.1), this.mat(i === 1 ? 0xffc928 : 0xffffff, 0.4));
      ribbon.rotation.y = gift.rotation.y;
      ribbon.position.copy(gift.position);
      body.add(gift, ribbon);
    });

    // Warm lantern hanging from the prow.
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), this.mat(0xffe6a0, 0.4, 0xffb02e, 2.2));
    lantern.position.set(1.18, 0.86, 0);
    const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.14, 10), gold);
    lanternCap.position.set(1.18, 1.02, 0);
    body.add(lantern, lanternCap);

    this.group.add(body);

    // ---- Santa ----
    const santa = new THREE.Group();
    santa.position.set(0.12, 0.66, 0);
    const coatRed = this.mat(0xd92323, 0.58);
    const coatTrim = this.mat(0xfffaf0, 0.92);
    const skin = this.mat(0xffd2a6, 0.6);
    const black = this.mat(0x26221f, 0.5);
    // Bell-shaped coat (lathe) leaning slightly forward.
    const coat = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0, 0), new THREE.Vector2(0.42, 0), new THREE.Vector2(0.46, 0.12),
      new THREE.Vector2(0.4, 0.5), new THREE.Vector2(0.32, 0.78), new THREE.Vector2(0.2, 0.9), new THREE.Vector2(0, 0.92),
    ], 18), coatRed);
    coat.castShadow = true;
    const coatHem = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.075, 10, 22), coatTrim);
    coatHem.rotation.x = Math.PI / 2;
    coatHem.position.y = 0.08;
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.062, 10, 22), black);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 0.46;
    const buckle = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.16, 0.06, 2, 0.02), gold);
    buckle.position.set(0.39, 0.46, 0);
    // Head + rosy cheeks.
    const head = this.blob(0.27, 1.0, 0.98, 0.95, skin);
    head.position.set(0.06, 1.06, 0);
    const noseM = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), this.mat(0xf28a7a, 0.55));
    noseM.position.set(0.31, 1.06, 0);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), black);
      eye.position.set(0.27, 1.14, s * 0.09);
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), this.mat(0xff9f8f, 0.7));
      cheek.position.set(0.23, 1.0, s * 0.13);
      santa.add(eye, cheek);
    }
    // Fluffy beard + moustache.
    const beard = this.blob(0.27, 1.0, 1.25, 0.95, coatTrim);
    beard.position.set(0.18, 0.79, 0);
    const stache1 = this.blob(0.085, 1.5, 0.65, 0.8, coatTrim);
    stache1.position.set(0.3, 0.96, 0.09);
    const stache2 = stache1.clone(); stache2.position.z = -0.09;
    // Bent hat with white brim and pom-pom.
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.29, 0.62, 16), coatRed);
    hat.position.set(-0.08, 1.46, 0); hat.rotation.z = 0.5; hat.castShadow = true;
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.085, 10, 20), coatTrim);
    brim.rotation.x = Math.PI / 2; brim.position.set(0.04, 1.27, 0);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), coatTrim);
    pom.position.set(-0.26, 1.58, 0);
    // Reins arm (mitten) reaching forward, other arm resting on the sack.
    const arm1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.46, 4, 10), coatRed);
    arm1.position.set(0.42, 0.74, 0.28); arm1.rotation.z = -1.05; arm1.rotation.x = 0.3; arm1.castShadow = true;
    const mitten1 = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), coatTrim);
    mitten1.position.set(0.72, 0.84, 0.4);
    const arm2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.42, 4, 10), coatRed);
    arm2.position.set(-0.08, 0.72, -0.34); arm2.rotation.z = 1.05; arm2.castShadow = true;
    const mitten2 = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), coatTrim);
    mitten2.position.set(-0.36, 0.64, -0.42);
    santa.add(coat, coatHem, belt, buckle, head, noseM, beard, stache1, stache2, hat, brim, pom, arm1, mitten1, arm2, mitten2);
    this.group.add(santa);
  }

  resetSchedule(elapsed: number, first = false): void {
    this.flyT = -1;
    this.group.visible = false;
    this.nextAt = elapsed + (first ? rand(12, 20) : rand(90, 180));
  }

  update(dt: number, elapsed: number, ballPos: THREE.Vector3): void {
    if (this.flyT < 0) {
      if (elapsed >= this.nextAt) {
        this.flyT = 0;
        this.dir = Math.random() < 0.5 ? 1 : -1;
        this.baseY = rand(10.5, 13);
        this.zOff = rand(38, 52);
        this.group.visible = true;
        this.group.rotation.y = this.dir > 0 ? 0 : Math.PI;
        this.onBells?.();
      } else return;
    }
    this.flyT += dt;
    const t = this.flyT / this.duration;
    if (t >= 1) {
      this.flyT = -1;
      this.hasFlown = true;
      this.group.visible = false;
      this.nextAt = elapsed + rand(90, 180);
      return;
    }
    const x = THREE.MathUtils.lerp(-(95 * this.dir), 105 * this.dir, t);
    const y = this.baseY + Math.sin(t * Math.PI) * 3.5 + Math.sin(elapsed * 2.2) * 0.5;
    // Follow the ball down-track so the whole crossing stays in view.
    this.group.position.set(ballPos.x + x * 0.55, y, ballPos.z - this.zOff + Math.sin(t * Math.PI * 2) * 3);
    // Gallop + head bob + gentle sleigh pitch.
    this.group.rotation.z = Math.sin(t * Math.PI) * 0.06;
    this.legs.forEach((leg, i) => { leg.rotation.z = Math.sin(elapsed * 7 + i * 1.7) * 0.55; });
    this.heads.forEach((h, i) => { h.rotation.z = Math.sin(elapsed * 7 + i) * 0.08; });
    // Sparkle trail
    this.sparkleAcc += dt;
    if (this.sparkleAcc > 0.14) {
      this.sparkleAcc = 0;
      const p = new THREE.Vector3();
      this.group.getWorldPosition(p);
      p.x -= this.dir * 2;
      this.onSparkle?.(p);
    }
  }
}
