import * as THREE from 'three';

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

  private mat(color: number, rough = 0.55, emissive = 0, ei = 0): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.1, emissive, emissiveIntensity: ei });
  }

  private buildReindeer(lead: boolean): THREE.Group {
    const g = new THREE.Group();
    const brown = this.mat(0x8a5a33, 0.8);
    const dark = this.mat(0x5a3a20, 0.8);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 14), brown);
    body.scale.set(1.5, 0.85, 0.8);
    body.castShadow = true;
    g.add(body);
    const headG = new THREE.Group();
    headG.position.set(0.85, 0.35, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), brown);
    head.scale.set(1.15, 0.9, 0.8);
    head.castShadow = true;
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.28), this.mat(0xa87448, 0.8));
    snout.position.set(0.32, -0.06, 0);
    headG.add(head, snout);
    if (lead) {
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), this.mat(0xff2233, 0.3, 0xff0022, 2.2));
      nose.position.set(0.52, -0.04, 0);
      headG.add(nose);
    }
    for (const s of [-1, 1]) {
      for (let bI = 0; bI < 2; bI++) {
        const antler = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.55 - bI * 0.12, 6), dark);
        antler.position.set(-0.05 - bI * 0.1, 0.38 + bI * 0.08, s * (0.14 + bI * 0.08));
        antler.rotation.z = 0.5 + bI * 0.4;
        antler.rotation.x = s * 0.35;
        headG.add(antler);
      }
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 8), brown);
      ear.position.set(-0.18, 0.18, s * 0.26);
      ear.rotation.x = s * 1.1;
      headG.add(ear);
    }
    g.add(headG);
    this.heads.push(headG);
    // Galloping legs (pivots at shoulders/hips)
    for (const [lx, lz] of [[0.55, 0.22], [0.55, -0.22], [-0.6, 0.22], [-0.6, -0.22]] as const) {
      const legP = new THREE.Group();
      legP.position.set(lx, -0.3, lz);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.75, 8), brown);
      leg.position.y = -0.36;
      leg.castShadow = true;
      legP.add(leg);
      g.add(legP);
      this.legs.push(legP);
    }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.4, 8), this.mat(0xffffff, 0.9));
    tail.position.set(-0.85, 0.18, 0);
    tail.rotation.z = 1.1;
    g.add(tail);
    return g;
  }

  private buildSleigh(): void {
    const red = this.mat(0xc2182e, 0.35);
    const gold = this.mat(0xffc928, 0.3, 0x8a6500, 0.4);
    const wood = this.mat(0x7a4a26, 0.75);

    // Reindeer team ahead (+X), lead has the glowing nose
    const positions: Array<[number, number, boolean]> = [[7.6, 0, true], [5.2, 0.55, false], [5.2, -0.55, false]];
    for (const [x, z, lead] of positions) {
      const r = this.buildReindeer(lead);
      r.position.set(x, rand(-0.15, 0.15), z);
      this.group.add(r);
    }
    // Harnesses
    for (const z of [0.4, -0.4]) {
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 4.4, 6), this.mat(0x4a2f18, 0.7));
      line.rotation.z = Math.PI / 2;
      line.position.set(2.6, 0.15, z);
      this.group.add(line);
    }

    // Sleigh body
    const body = new THREE.Group();
    const tub = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.7, 1.5), red);
    tub.position.y = 0.35; tub.castShadow = true;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.16, 1.6), gold);
    trim.position.y = 0.72;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.0, 1.5), red);
    back.position.set(-1.15, 0.85, 0); back.rotation.z = 0.18;
    body.add(tub, trim, back);
    for (const s of [-1, 1]) {
      const runner = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.06, 8, 20, Math.PI * 0.85), gold);
      runner.rotation.z = Math.PI * 1.08;
      runner.position.set(0, -0.35, s * 0.62);
      runner.scale.set(1.15, 0.55, 1);
      body.add(runner);
    }
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), this.mat(0x9a7b4f, 0.95));
    sack.scale.set(1, 0.85, 1);
    sack.position.set(-0.75, 0.95, 0);
    body.add(sack);
    const giftCols = [0x2f9e4f, 0x1685f9];
    giftCols.forEach((c, i) => {
      const gift = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.42), this.mat(c, 0.4));
      gift.position.set(-0.2 + i * 0.5, 0.9, 0.3 - i * 0.55);
      gift.rotation.y = i * 0.5;
      body.add(gift);
    });
    this.group.add(body);

    // Santa
    const santa = new THREE.Group();
    santa.position.set(0.45, 0.75, 0);
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.46, 0.95, 14), this.mat(0xd92323, 0.6));
    robe.position.y = 0.45;
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.07, 8, 18), this.mat(0x2b2b2b, 0.5));
    belt.rotation.x = Math.PI / 2; belt.position.y = 0.5;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 14), this.mat(0xffd9b3, 0.6));
    head.position.y = 1.12;
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.55, 14), this.mat(0xffffff, 0.95));
    beard.position.set(0.08, 0.78, 0); beard.rotation.z = -0.25;
    const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.5, 14), this.mat(0xd92323, 0.6));
    hatTop.position.set(-0.04, 1.48, 0); hatTop.rotation.z = 0.35;
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.09, 8, 18), this.mat(0xffffff, 0.9));
    brim.rotation.x = Math.PI / 2; brim.position.y = 1.32;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), this.mat(0xffffff, 0.9));
    pom.position.set(-0.2, 1.68, 0);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.7, 8), this.mat(0xd92323, 0.6));
    arm.position.set(0.42, 0.78, 0.18); arm.rotation.z = -1.1;
    santa.add(robe, belt, head, beard, hatTop, brim, pom, arm);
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
    // Gallop + head bob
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
