import { LEVELS, MODE_INFO, SKINS, playerLevel, type GameMode, type GraphicsQuality, type SaveData, type WorldMode } from './types';

const $ = (id: string) => document.getElementById(id)!;
const GEM_SVG = '<svg viewBox="0 0 24 24" class="gem-icon" aria-hidden="true"><path d="M12 2 L20 9 L12 22 L4 9 Z" fill="#c44dff"/><path d="M12 2 L16 9 L12 22 L8 9 Z" fill="#e09dff"/><path d="M4 9 H20" stroke="#f3d9ff" stroke-width="1.6"/></svg>';
const COIN_SVG = '<svg viewBox="0 0 24 24" class="coin-icon" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#ffc928"/><circle cx="12" cy="12" r="7" fill="#ffd84d"/><path d="M12 7.5l1.4 2.9 3.2.4-2.3 2.2.6 3.1L12 14.6l-2.9 1.5.6-3.1-2.3-2.2 3.2-.4z" fill="#e8960c"/></svg>';
const STAR_SVG = '<svg viewBox="0 0 24 24" class="star-icon" aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 17.6l-6 3.3 1.3-6.7-5-4.7 6.8-.8z" fill="#ffc928"/></svg>';

const SKIN_THUMB: Record<string, string> = {
  classic: 'background:linear-gradient(165deg,transparent 40%,#fff 40%,#fff 54%,transparent 54%),radial-gradient(circle at 35% 30%,#7cc4ff,#1565d8 62%,#0d47a1)',
  soccer: 'background:radial-gradient(circle at 30% 35%,#18202c 0 12%,transparent 13%),radial-gradient(circle at 68% 30%,#18202c 0 12%,transparent 13%),radial-gradient(circle at 50% 62%,#18202c 0 13%,transparent 14%),radial-gradient(circle at 22% 78%,#18202c 0 10%,transparent 11%),radial-gradient(circle at 80% 75%,#18202c 0 10%,transparent 11%),radial-gradient(circle at 38% 28%,#ffffff,#dfe6ee)',
  gold: 'background:radial-gradient(circle at 35% 30%,#ffe9a8,#ffc928 55%,#b97e0a)',
  galaxy: 'background:radial-gradient(circle at 30% 35%,#b79aff,#4a1e8f 55%,#160b3d)',
  lava: 'background:radial-gradient(circle at 35% 30%,#ffb03a,#e83e0c 58%,#4a0d02)',
  neon: 'background:linear-gradient(165deg,transparent 40%,#eaffef 40%,#eaffef 54%,transparent 54%),radial-gradient(circle at 35% 30%,#8affb8,#0fce62 60%,#067a38)',
  rainbow: 'background:linear-gradient(160deg,#ff3b30 0 18%,#ff9500 18% 36%,#ffd60a 36% 54%,#32d74b 54% 72%,#0a84ff 72% 86%,#bf5af2 86%)',
  crystal: 'background:radial-gradient(circle at 35% 30%,#ffffff,#bfe8ff 55%,#6db9e8)',
  crimson: 'background:linear-gradient(165deg,transparent 40%,#ffd3dc 40%,#ffd3dc 54%,transparent 54%),radial-gradient(circle at 35% 30%,#ff7a93,#c21430 62%,#7a0a20)',
  silver: 'background:radial-gradient(circle at 35% 30%,#ffffff,#d8dee8 55%,#8d99ab)',
};

const fmt = (n: number) => n.toLocaleString('en-US');

export class UIManager {
  onWorldSelect: ((world: WorldMode) => void) | null = null;
  selectedMode: GameMode = 'classic';
  selectedSkinId: string = 'classic';
  onPlay: ((mode: GameMode) => void) | null = null;
  onPause: (() => void) | null = null;
  onResume: (() => void) | null = null;
  onRestart: (() => void) | null = null;
  onMenu: (() => void) | null = null;
  onToggleSound: (() => void) | null = null;
  onToggleMusic: (() => void) | null = null;
  onResetProgress: (() => void) | null = null;
  onSkinAction: ((id: string) => void) | null = null;
  onSkinPreview: ((id: string) => void) | null = null;
  onOpenShop: (() => void) | null = null;
  onCloseShop: (() => void) | null = null;
  onOpenSettings: (() => void) | null = null;
  onCloseSettings: (() => void) | null = null;
  onLevelSelect: ((index: number) => void) | null = null;
  onQuality: ((q: GraphicsQuality) => void) | null = null;
  onCameraSens: ((v: number) => void) | null = null;
  onControlSens: ((v: number) => void) | null = null;
  onVibration: (() => void) | null = null;
  onFullscreen: (() => void) | null = null;

  private bannerTimer: number | null = null;
  private hudCache = new Map<string, string>();
  private resetArmed = false;
  private resetTimer: number | null = null;
  private countAnim: number | null = null;

  constructor() {
    $('btn-play').addEventListener('click', () => this.onPlay?.(this.selectedMode));
    $('btn-pause').addEventListener('click', () => this.onPause?.());
    $('hud-gems-plus').addEventListener('click', () => this.onOpenShop?.());
    $('btn-resume').addEventListener('click', () => this.onResume?.());
    $('btn-restart-pause').addEventListener('click', () => this.onRestart?.());
    $('btn-settings-pause').addEventListener('click', () => this.onOpenSettings?.());
    $('btn-menu-pause').addEventListener('click', () => this.onMenu?.());
    $('btn-restart-go').addEventListener('click', () => this.onRestart?.());
    $('btn-menu-go').addEventListener('click', () => this.onMenu?.());
    $('pause-sound').addEventListener('click', () => this.onToggleSound?.());
    $('pause-music').addEventListener('click', () => this.onToggleMusic?.());
    $('set-sound').addEventListener('click', () => this.onToggleSound?.());
    $('set-music').addEventListener('click', () => this.onToggleMusic?.());
    $('set-vibration').addEventListener('click', () => this.onVibration?.());
    $('set-fullscreen').addEventListener('click', () => this.onFullscreen?.());
    document.querySelectorAll<HTMLButtonElement>('.quality-btn').forEach((b) => {
      b.addEventListener('click', () => this.onQuality?.(b.dataset.q as GraphicsQuality));
    });
    $('set-camera').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value) / 100;
      this.onCameraSens?.(v);
      this.setText('set-camera-val', `${Math.round(v * 100)}%`);
    });
    $('set-control').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value) / 100;
      this.onControlSens?.(v);
      this.setText('set-control-val', `${Math.round(v * 100)}%`);
    });

    $('btn-skins').addEventListener('click', () => this.onOpenShop?.());
    $('menu-gems-plus').addEventListener('click', () => this.onOpenShop?.());
    $('menu-coins-plus').addEventListener('click', () => this.onOpenShop?.());
    $('skins-close').addEventListener('click', () => this.onCloseShop?.());
    $('skin-action-btn').addEventListener('click', () => this.onSkinAction?.(this.selectedSkinId));
    $('btn-settings').addEventListener('click', () => this.onOpenSettings?.());
    $('settings-close').addEventListener('click', () => this.onCloseSettings?.());
    $('btn-reset-progress').addEventListener('click', () => this.handleReset());
    $('btn-levels').addEventListener('click', () => this.openLevels());
    $('levels-close').addEventListener('click', () => $('levels-panel').classList.add('hidden'));

    document.querySelectorAll<HTMLButtonElement>('.mode-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        this.selectedMode = chip.dataset.mode as GameMode;
        document.querySelectorAll('.mode-chip').forEach((c) => c.classList.toggle('active', c === chip));
      });
    });
    document.querySelectorAll<HTMLButtonElement>('.world-card').forEach((card) => {
      card.addEventListener('click', () => this.onWorldSelect?.(card.dataset.world as WorldMode));
    });
  }

  private handleReset(): void {
    const btn = $('btn-reset-progress');
    if (!this.resetArmed) {
      this.resetArmed = true;
      btn.textContent = 'Tap again to erase everything';
      btn.classList.add('danger-armed');
      this.resetTimer = window.setTimeout(() => this.disarmReset(), 3000);
      return;
    }
    this.disarmReset();
    this.onResetProgress?.();
  }

  private disarmReset(): void {
    this.resetArmed = false;
    if (this.resetTimer) clearTimeout(this.resetTimer);
    const btn = $('btn-reset-progress');
    btn.textContent = 'Reset progress';
    btn.classList.remove('danger-armed');
  }

  setWorld(world: WorldMode): void {
    document.querySelectorAll<HTMLButtonElement>('.world-card').forEach((c) => {
      c.classList.toggle('active', c.dataset.world === world);
    });
    $('btn-play').classList.toggle('xmas', world === 'christmas');
  }

  openLevels(): void {
    $('levels-panel').classList.remove('hidden');
  }

  setSwitcherVisible(phase: string): void {
    $('loading').classList.toggle('hidden', phase !== 'LOADING');
    $('main-menu').classList.toggle('hidden', phase !== 'MAIN_MENU');
    $('hud').classList.toggle('hidden', phase !== 'PLAYING' && phase !== 'FALLING');
    $('pause-menu').classList.toggle('hidden', phase !== 'PAUSED');
    $('gameover-menu').classList.toggle('hidden', phase !== 'GAME_OVER');
    $('skins-panel').classList.toggle('hidden', phase !== 'BALL_SHOP');
    $('settings-panel').classList.toggle('hidden', phase !== 'SETTINGS');
    $('touch-controls').classList.toggle('hidden', phase !== 'PLAYING');
    if (phase !== 'MAIN_MENU') $('levels-panel').classList.add('hidden');
    if (phase !== 'PLAYING') this.setBoostVignette(false);
  }

  setBoostVignette(on: boolean): void {
    $('boost-vignette').classList.toggle('on', on);
  }

  updateMenuStats(save: SaveData, mode: GameMode): void {
    this.setText('menu-best', fmt(save.bestByMode[mode] ?? save.best));
    this.setText('menu-gems-count', fmt(save.totalGems));
    this.setText('menu-coins-count', fmt(save.totalCoins));
    this.setText('skins-gems-count', fmt(save.totalGems));
    this.setText('skins-coins-count', fmt(save.totalCoins));
    this.setText('levels-gems-count', fmt(save.totalGems));
    const lvl = playerLevel(save.totalDistance);
    this.setText('menu-level', `Lv. ${lvl}`);
    const bar = $('menu-level-bar') as HTMLElement | null;
    if (bar) bar.style.transform = `scaleX(${((save.totalDistance % 2000) / 2000).toFixed(3)})`;
    this.setStaticText('pause-mode-label', MODE_INFO[mode].title);
    this.renderLevels(save);
  }

  setToggle(id: string, on: boolean): void {
    const el = $(id);
    if (!el) return;
    el.classList.toggle('on', on);
    el.querySelector('.toggle-state')!.textContent = on ? 'ON' : 'OFF';
  }

  refreshToggles(save: SaveData): void {
    this.setToggle('set-sound', save.sound);
    this.setToggle('set-music', save.music);
    this.setToggle('pause-sound', save.sound);
    this.setToggle('pause-music', save.music);
    this.setToggle('set-vibration', save.settings.vibration);
    this.setToggle('set-fullscreen', !!document.fullscreenElement);
    document.querySelectorAll<HTMLButtonElement>('.quality-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.q === save.settings.quality);
    });
    const cam = $('set-camera') as HTMLInputElement;
    if (cam) { cam.value = String(Math.round(save.settings.cameraSens * 100)); this.setText('set-camera-val', `${Math.round(save.settings.cameraSens * 100)}%`); }
    const ctl = $('set-control') as HTMLInputElement;
    if (ctl) { ctl.value = String(Math.round(save.settings.controlSens * 100)); this.setText('set-control-val', `${Math.round(save.settings.controlSens * 100)}%`); }
  }

  renderLevels(save: SaveData): void {
    const grid = $('levels-grid');
    if (!grid) return;
    grid.innerHTML = '';
    LEVELS.forEach((target, i) => {
      const unlocked = i === 0 || (save.levelStars[i - 1] ?? 0) >= 1;
      const stars = save.levelStars[i] ?? 0;
      const card = document.createElement('button');
      card.className = 'level-card' + (unlocked ? '' : ' locked') + (stars >= 3 ? ' done' : '');
      card.disabled = !unlocked;
      const starRow = [1, 2, 3].map((s) => `<span class="level-star ${stars >= s ? 'on' : ''}">★</span>`).join('');
      card.innerHTML = unlocked
        ? `<span class="level-num">${i + 1}</span><span class="level-stars">${starRow}</span><span class="level-target">${fmt(target)} m</span>`
        : `<span class="level-num">${i + 1}</span><svg viewBox="0 0 24 24" class="lock-icon" aria-hidden="true"><path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 1 1 6 0v3H9z" fill="currentColor"/></svg><span class="level-target">${fmt(target)} m</span>`;
      card.addEventListener('click', () => this.onLevelSelect?.(i));
      grid.appendChild(card);
    });
  }

  renderSkins(save: SaveData): void {
    const grid = $('skins-grid');
    grid.innerHTML = '';
    if (!SKINS.some((s) => s.id === this.selectedSkinId)) this.selectedSkinId = save.skin;
    for (const skin of SKINS) {
      const owned = save.unlocked.includes(skin.id);
      const card = document.createElement('button');
      card.className = 'skin-card' + (this.selectedSkinId === skin.id ? ' selected' : '');
      card.dataset.skinId = skin.id;
      card.innerHTML = `
        <span class="skin-thumb" style="${SKIN_THUMB[skin.id] ?? ''}"></span>
        <span class="skin-card-name">${skin.name}</span>
        ${owned ? '' : `<span class="skin-price">${skin.currency === 'gems' ? GEM_SVG : COIN_SVG} ${fmt(skin.cost)}</span>`}
        ${save.skin === skin.id ? '<span class="skin-equipped-badge">Equipped</span>' : skin.id === 'christmas' ? '<span class="skin-free-badge">FREE</span>' : ''}`;
      card.addEventListener('click', () => {
        this.selectedSkinId = skin.id;
        this.onSkinPreview?.(skin.id);
        this.updateSkinInfo(save);
        grid.querySelectorAll('.skin-card').forEach((c) => c.classList.toggle('selected', (c as HTMLElement).dataset.skinId === skin.id));
      });
      grid.appendChild(card);
    }
    this.updateSkinInfo(save);
    this.setText('skins-gems-count', fmt(save.totalGems));
    this.setText('skins-coins-count', fmt(save.totalCoins));
  }

  updateSkinInfo(save: SaveData): void {
    const def = SKINS.find((s) => s.id === this.selectedSkinId) ?? SKINS[0];
    this.setText('skin-preview-name', def.name);
    const rarityEl = $('skin-preview-rarity');
    rarityEl.textContent = def.rarity;
    rarityEl.className = `rarity-badge rarity-${def.rarity.toLowerCase()}`;
    $('skin-preview-perks').innerHTML = def.perks.map((p) => `<li>${p}</li>`).join('');
    const btn = $('skin-action-btn') as HTMLButtonElement;
    const owned = save.unlocked.includes(def.id);
    const equipped = save.skin === def.id;
    const afford = (def.currency === 'gems' ? save.totalGems : save.totalCoins) >= def.cost;
    btn.disabled = equipped;
    btn.classList.toggle('is-equipped', equipped);
    btn.innerHTML = equipped
      ? '✓ Equipped'
      : owned
        ? 'Equip'
        : `${def.currency === 'gems' ? GEM_SVG : COIN_SVG} ${fmt(def.cost)} — Buy`;
    btn.classList.toggle('cant-afford', !owned && !afford);
  }

  private setText(id: string, value: string): void {
    const el = document.getElementById(id);
    if (!el || this.hudCache.get(id) === value) return;
    this.hudCache.set(id, value);
    el.textContent = value;
  }

  updateHUD(score: number, dist: number, gemBalance: number, combo: number, objectiveText: string, progress01: number, timerText: string | null, biomeText = ''): void {
    this.setText('hud-score', fmt(score));
    this.setText('hud-dist', `${fmt(dist)} m`);
    this.setText('hud-gems', fmt(gemBalance));
    this.setText('hud-objective', objectiveText);
    if (biomeText) this.setText('hud-biome', biomeText);
    const comboEl = $('hud-combo');
    comboEl.classList.toggle('hidden', combo < 2);
    if (combo >= 2) this.setText('hud-combo', `COMBO x${combo}`);
    const timerWrap = $('hud-timer-wrap');
    timerWrap.classList.toggle('hidden', timerText === null);
    if (timerText !== null) {
      this.setText('hud-timer', timerText);
      const secs = parseInt(timerText.split(':')[1] ?? '99', 10);
      timerWrap.classList.toggle('danger', secs <= 10);
    }
    const bar = $('hud-progress-fill') as HTMLElement;
    bar.style.transform = `scaleX(${Math.max(0, Math.min(1, progress01))})`;
  }

  objectiveFor(mode: GameMode): string {
    return MODE_INFO[mode].objective;
  }

  banner(title: string, sub = ''): void {
    const el = $('banner');
    $('banner-title').textContent = title;
    $('banner-sub').textContent = sub;
    el.classList.add('show');
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => el.classList.remove('show'), 1700);
  }

  popup(screenX: number, screenY: number, text: string, cls = ''): void {
    const layer = $('popups');
    const el = document.createElement('div');
    el.className = `popup ${cls}`;
    el.textContent = text;
    el.style.left = `${screenX}px`;
    el.style.top = `${screenY}px`;
    layer.appendChild(el);
    window.setTimeout(() => el.remove(), 950);
  }

  showGameOver(opts: { win: boolean; title: string; score: number; dist: number; gems: number; coins: number; best: number; newBest: boolean; mode: GameMode }): void {
    const titleEl = $('go-title');
    titleEl.textContent = opts.title;
    titleEl.classList.toggle('win', opts.win);
    this.setStaticText('go-dist', `${fmt(opts.dist)} m`);
    this.setStaticText('go-gems', fmt(opts.gems));
    this.setStaticText('go-coins', fmt(opts.coins));
    this.setStaticText('go-best', fmt(opts.best));
    this.setStaticText('go-mode', MODE_INFO[opts.mode].title);
    $('go-newbest').classList.toggle('hidden', !opts.newBest);
    this.setSwitcherVisible('GAME_OVER');
    // Satisfying count-up for the final score.
    const scoreEl = $('go-score');
    if (this.countAnim) cancelAnimationFrame(this.countAnim);
    const start = performance.now();
    const dur = 900;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      scoreEl.textContent = fmt(Math.round(opts.score * eased));
      if (t < 1) this.countAnim = requestAnimationFrame(tick);
    };
    this.countAnim = requestAnimationFrame(tick);
  }

  private setStaticText(id: string, value: string): void {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }
}
