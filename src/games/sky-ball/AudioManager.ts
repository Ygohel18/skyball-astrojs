/** Procedural WebAudio music + SFX. No audio assets needed. */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private rollGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  soundOn = true;
  musicOn = true;

  /** Must be called from a user gesture at least once. */
  init(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = this.soundOn ? 0.9 : 0;
      this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = this.musicOn ? 0.32 : 0;
      this.sfxGain.connect(this.ctx.destination);
      this.musicGain.connect(this.ctx.destination);
      this.startRollLoop();
    } catch { this.ctx = null; }
  }

  setSound(on: boolean): void {
    this.soundOn = on;
    if (this.ctx && this.sfxGain) this.sfxGain.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.03);
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    if (this.ctx && this.musicGain) this.musicGain.gain.setTargetAtTime(on ? 0.32 : 0, this.ctx.currentTime, 0.1);
  }

  private noiseBuffer(): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  private startRollLoop(): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(); src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = 420; filter.Q.value = 0.8;
    this.rollGain = ctx.createGain(); this.rollGain.gain.value = 0;
    src.connect(filter).connect(this.rollGain).connect(this.sfxGain!);
    src.start();
  }

  /** 0..1 rolling intensity, called every frame while playing. */
  setRolling(intensity: number): void {
    if (this.ctx && this.rollGain) {
      this.rollGain.gain.setTargetAtTime(this.soundOn ? intensity * 0.16 : 0, this.ctx.currentTime, 0.08);
    }
  }

  startMusic(): void {
    if (!this.ctx || this.musicTimer !== null) return;
    const STEP_MS = 268; // ~112bpm eighth notes
    const tick = () => this.playMusicStep();
    tick();
    this.musicTimer = window.setInterval(tick, STEP_MS);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) { clearInterval(this.musicTimer); this.musicTimer = null; }
    this.setRolling(0);
  }

  private playMusicStep(): void {
    if (!this.ctx || !this.musicGain || !this.musicOn) return;
    // Happy C-major arcade loop: bass on quarter notes, sparkle arpeggio on eighths.
    const bass = [130.81, 110.0, 174.61, 98.0]; // C3 A2 F3 G2
    const arp = [523.25, 659.25, 783.99, 659.25, 587.33, 659.25, 783.99, 1046.5];
    const bar = Math.floor(this.musicStep / 8) % 4;
    if (this.musicStep % 2 === 0) this.tone(bass[bar], 0.5, 'triangle', 0.16, this.musicGain);
    this.tone(arp[this.musicStep % 8], 0.24, 'sine', 0.07, this.musicGain);
    this.musicStep++;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, dest?: GainNode, slideTo?: number, delay = 0): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(dest ?? this.sfxGain!);
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  private noiseBurst(dur: number, vol: number, freq: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer();
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    src.connect(filter).connect(gain).connect(this.sfxGain);
    src.start(); src.stop(ctx.currentTime + dur + 0.05);
  }

  click(): void { this.tone(740, 0.08, 'sine', 0.12); }
  jump(): void { this.tone(320, 0.22, 'sine', 0.18, undefined, 720); }
  land(hard: boolean): void { this.noiseBurst(hard ? 0.16 : 0.08, hard ? 0.3 : 0.14, 700); if (hard) this.tone(120, 0.14, 'sine', 0.22, undefined, 60); }
  bounce(): void { this.tone(220, 0.28, 'sine', 0.2, undefined, 880); }
  boost(): void { this.tone(240, 0.4, 'sawtooth', 0.12, undefined, 980); }
  gem(combo: number): void {
    const base = 880 * Math.pow(1.059, Math.min(combo, 8));
    this.tone(base, 0.1, 'sine', 0.16);
    this.tone(base * 1.5, 0.16, 'sine', 0.14, undefined, undefined, 0.06);
  }
  star(): void { [880, 1108, 1318, 1760].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.14, undefined, undefined, i * 0.055)); }
  coin(): void { this.tone(988, 0.07, 'square', 0.07); this.tone(1319, 0.22, 'square', 0.07, undefined, undefined, 0.07); }
  bells(): void {
    // Sleigh-bell jingle: bright high triangles in a galloping pattern.
    const pattern = [1568, 2093, 1760, 2093, 1568, 2093, 2349, 2093];
    pattern.forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.1, undefined, undefined, i * 0.13));
    pattern.forEach((f, i) => this.tone(f, 0.12, 'sine', 0.06, undefined, undefined, i * 0.13 + 0.06));
  }
  hit(): void { this.tone(160, 0.18, 'square', 0.18, undefined, 70); this.noiseBurst(0.12, 0.16, 1200); }
  checkpoint(): void { [523.25, 659.25, 783.99].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.16, undefined, undefined, i * 0.07)); }
  countGo(): void { this.tone(660, 0.12, 'triangle', 0.16); this.tone(990, 0.3, 'triangle', 0.18, undefined, undefined, 0.1); }
  gameOver(win: boolean): void {
    if (win) { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.16, undefined, undefined, i * 0.09)); }
    else { this.tone(392, 0.3, 'triangle', 0.16); this.tone(311.13, 0.3, 'triangle', 0.16, undefined, undefined, 0.16); this.tone(261.63, 0.55, 'triangle', 0.16, undefined, undefined, 0.32); }
  }
  fall(): void { this.tone(700, 0.9, 'sine', 0.16, undefined, 90); }
}
