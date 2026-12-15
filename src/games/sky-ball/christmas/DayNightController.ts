import * as THREE from 'three';

export interface DayNightState {
  top: THREE.Color;
  mid: THREE.Color;
  bot: THREE.Color;
  fog: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  night: number; // 0 day .. 1 night
}

interface Stop {
  t: number; // 0..1 of cycle
  top: number; mid: number; bot: number; fog: number;
  sun: number; sunI: number;
  hemiSky: number; hemiGround: number;
  night: number;
}

// Day 50s -> Sunset 12s -> Night 70s -> Sunrise 12s (144s cycle, configurable below).
// Cycle starts at t=38 (late afternoon) so the first night arrives ~24s into a run.
const STOPS: Stop[] = [
  { t: 0.0, top: 0x2b6fe0, mid: 0x63b8ff, bot: 0xeaf6ff, fog: 0xcfe8ff, sun: 0xfff2d8, sunI: 2.4, hemiSky: 0xbfe3ff, hemiGround: 0xffffff, night: 0 },
  { t: 0.347, top: 0x2b6fe0, mid: 0x63b8ff, bot: 0xeaf6ff, fog: 0xcfe8ff, sun: 0xfff2d8, sunI: 2.4, hemiSky: 0xbfe3ff, hemiGround: 0xffffff, night: 0 },
  { t: 0.431, top: 0x050a2b, mid: 0x101736, bot: 0x22335e, fog: 0x18264d, sun: 0x9db8ff, sunI: 0.5, hemiSky: 0x33508f, hemiGround: 0x1c2b4d, night: 1 },
  { t: 0.917, top: 0x050a2b, mid: 0x101736, bot: 0x22335e, fog: 0x18264d, sun: 0x9db8ff, sunI: 0.5, hemiSky: 0x33508f, hemiGround: 0x1c2b4d, night: 1 },
  { t: 1.0, top: 0x2b6fe0, mid: 0x63b8ff, bot: 0xeaf6ff, fog: 0xcfe8ff, sun: 0xfff2d8, sunI: 2.4, hemiSky: 0xbfe3ff, hemiGround: 0xffffff, night: 0 },
];

/** Continuous day/night cycle for Christmas World. Smoothly interpolated keyframes. */
export class DayNightController {
  t = 38;
  readonly CYCLE = 144;
  nightFactor = 0;
  state: DayNightState = {
    top: new THREE.Color(), mid: new THREE.Color(), bot: new THREE.Color(),
    fog: new THREE.Color(), sunColor: new THREE.Color(), sunIntensity: 2.4,
    hemiSky: new THREE.Color(), hemiGround: new THREE.Color(), night: 0,
  };
  private cA = new THREE.Color();
  private cB = new THREE.Color();

  update(dt: number): DayNightState {
    this.t = (this.t + dt) % this.CYCLE;
    const u = this.t / this.CYCLE;
    let a = STOPS[0];
    let b = STOPS[STOPS.length - 1];
    for (let i = 0; i < STOPS.length - 1; i++) {
      if (u >= STOPS[i].t && u <= STOPS[i + 1].t) { a = STOPS[i]; b = STOPS[i + 1]; break; }
    }
    const span = Math.max(0.0001, b.t - a.t);
    const f = Math.min(1, Math.max(0, (u - a.t) / span));
    const L = (ka: number, kb: number) => ka + (kb - ka) * f;
    this.state.top.copy(this.cA.setHex(a.top)).lerp(this.cB.setHex(b.top), f);
    this.state.mid.copy(this.cA.setHex(a.mid)).lerp(this.cB.setHex(b.mid), f);
    this.state.bot.copy(this.cA.setHex(a.bot)).lerp(this.cB.setHex(b.bot), f);
    this.state.fog.copy(this.cA.setHex(a.fog)).lerp(this.cB.setHex(b.fog), f);
    this.state.sunColor.copy(this.cA.setHex(a.sun)).lerp(this.cB.setHex(b.sun), f);
    this.state.sunIntensity = L(a.sunI, b.sunI);
    this.state.hemiSky.copy(this.cA.setHex(a.hemiSky)).lerp(this.cB.setHex(b.hemiSky), f);
    this.state.hemiGround.copy(this.cA.setHex(a.hemiGround)).lerp(this.cB.setHex(b.hemiGround), f);
    this.state.night = L(a.night, b.night);
    this.nightFactor = this.state.night;
    return this.state;
  }

  reset(): void { this.t = 38; this.nightFactor = 0; }
}
