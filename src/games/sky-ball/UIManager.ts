import { MODE_INFO, SKINS, type GameMode, type SaveData } from './types';

const $ = (id: string) => document.getElementById(id)!;
const GEM_SVG = '<svg viewBox="0 0 24 24" class="gem-icon" aria-hidden="true"><path d="M12 2 L20 9 L12 22 L4 9 Z" fill="#3aa0ff"/><path d="M12 2 L16 9 L12 22 L8 9 Z" fill="#7cc4ff"/><path d="M4 9 H20" stroke="#bfe3ff" stroke-width="1.6"/></svg>';

export class UIManager {
  selectedMode: GameMode = 'classic';
  onPlay: ((mode: GameMode) => void) | null = null;
  onPause: (() => void) | null = null;
  onResume: (() => void) | null = null;
  onRestart: (() => void) | null = null;
  onMenu: (() => void) | null = null;
  onToggleSound: (() => void) | null = null;
  onToggleMusic: (() => void) | null = null;
  onResetProgress: (() => void) | null = null;
  onSkinAction: ((id: string) => void) | null = null;

  private bannerTimer: number | null = null;
  private hudCache = new Map<string, string>();
  private resetArmed = false;
  private resetTimer: number | null = null;

  constructor() {
    $('btn-play').addEventListener('click', () => this.onPlay?.(this.selectedMode));
    $('btn-pause').addEventListener('click', () => this.onPause?.());
    $('btn-resume').addEventListener('click', () => this.onResume?.());
    $('btn-restart-pause').addEventListener('click', () => this.onRestart?.());
    $('btn-menu-pause').addEventListener('click', () => this.onMenu?.());
    $('btn-restart-go').addEventListener('click', () => this.onRestart?.());
    $('btn-menu-go').addEventListener('click', () => this.onMenu?.());
    $('pause-sound').addEventListener('click', () => this.onToggleSound?.());
    $('pause-music').addEventListener('click', () => this.onToggleMusic?.());
    $('set-sound').addEventListener('click', () => this.onToggleSound?.());
    $('set-music').addEventListener('click', () => this.onToggleMusic?.());
    $('btn-skins').addEventListener('click', () => this.openPanel('skins-panel'));
    $('btn-settings').addEventListener('click', () => this.openPanel('settings-panel'));
    $('skins-close').addEventListener('click', () => this.closePanels());
    $('settings-close').addEventListener('click', () => this.closePanels());
    $('btn-reset-progress').addEventListener('click', () => this.handleReset());

    document.querySelectorAll<HTMLButtonElement>('.mode-card').forEach((card) => {
      card.addEventListener('click', () => {
        this.selectedMode = card.dataset.mode as GameMode;
        document.querySelectorAll('.mode-card').forEach((c) => c.classList.toggle('active', c === card));
      });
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

  openPanel(id: string): void {
    this.closePanels();
    $(id).classList.remove('hidden');
  }

  closePanels(): void {
    $('skins-panel').classList.add('hidden');
    $('settings-panel').classList.add('hidden');
  }

  setSwitcherVisible(phase: string): void {
    $('loading').classList.toggle('hidden', phase !== 'LOADING');
    $('main-menu').classList.toggle('hidden', phase !== 'MAIN_MENU');
    $('hud').classList.toggle('hidden', phase !== 'PLAYING' && phase !== 'FALLING');
    $('pause-menu').classList.toggle('hidden', phase !== 'PAUSED');
    $('gameover-menu').classList.toggle('hidden', phase !== 'GAME_OVER');
    $('touch-controls').classList.toggle('hidden', phase !== 'PLAYING');
    if (phase !== 'MAIN_MENU') this.closePanels();
    if (phase !== 'PLAYING') this.setBoostVignette(false);
  }

  setBoostVignette(on: boolean): void {
    $('boost-vignette').classList.toggle('on', on);
  }

  updateMenuStats(save: SaveData, mode: GameMode): void {
    $('menu-best').textContent = String(save.bestByMode[mode] ?? save.best);
    $('menu-gems-count').textContent = String(save.totalGems);
    $('skins-gems-count').textContent = String(save.totalGems);
  }

  setToggle(id: string, on: boolean): void {
    const el = $(id);
    el.classList.toggle('on', on);
    el.querySelector('.toggle-state')!.textContent = on ? 'ON' : 'OFF';
  }

  refreshToggles(save: SaveData): void {
    this.setToggle('set-sound', save.sound);
    this.setToggle('set-music', save.music);
    this.setToggle('pause-sound', save.sound);
    this.setToggle('pause-music', save.music);
  }

  renderSkins(save: SaveData): void {
    const grid = $('skins-grid');
    grid.innerHTML = '';
    for (const skin of SKINS) {
      const owned = save.unlocked.includes(skin.id);
      const equipped = save.skin === skin.id;
      const afford = save.totalGems >= skin.cost;
      const card = document.createElement('div');
      card.className = 'skin-card' + (equipped ? ' equipped' : '');
      const ballStyle = skin.gradient
        ? 'background:linear-gradient(145deg,#2f8bff,#9d71ff 55%,#ffd84d)'
        : `background:${'#' + skin.color.toString(16).padStart(6, '0')}`;
      const glow = skin.emissive ? `box-shadow:0 0 18px #${skin.emissive.toString(16).padStart(6, '0')}, inset -6px -8px 14px rgba(0,0,0,.35)` : 'box-shadow: inset -6px -8px 14px rgba(0,0,0,.3), inset 5px 6px 10px rgba(255,255,255,.45)';
      card.innerHTML = `
        <div class="skin-ball" style="${ballStyle};${glow}"></div>
        <div class="skin-name">${skin.name}</div>
        <button class="skin-btn" ${equipped || (!owned && !afford) ? 'disabled' : ''}>
          ${equipped ? 'Equipped' : owned ? 'Equip' : `${GEM_SVG} ${skin.cost}`}
        </button>`;
      card.querySelector('.skin-btn')?.addEventListener('click', () => this.onSkinAction?.(skin.id));
      grid.appendChild(card);
    }
    $('skins-gems-count').textContent = String(save.totalGems);
  }

  private setText(id: string, value: string): void {
    if (this.hudCache.get(id) === value) return;
    this.hudCache.set(id, value);
    $(id).textContent = value;
  }

  updateHUD(score: number, dist: number, gemsRun: number, combo: number, objectiveText: string, progress01: number, timerText: string | null, biomeText = ''): void {
    if (biomeText) this.setText('hud-biome', biomeText);
    this.setText('hud-score', String(score));
    this.setText('hud-dist', `${dist} m`);
    this.setText('hud-gems', String(gemsRun));
    this.setText('hud-objective', objectiveText);
    const comboEl = $('hud-combo');
    comboEl.classList.toggle('hidden', combo < 2);
    if (combo >= 2) this.setText('hud-combo', `COMBO x${combo}`);
    const timerWrap = $('hud-timer-wrap');
    timerWrap.classList.toggle('hidden', timerText === null);
    if (timerText !== null) {
      this.setText('hud-timer', timerText);
      timerWrap.classList.toggle('danger', timerText === '0:05' || timerText === '0:04' || timerText === '0:03' || timerWrap.classList.contains('danger') && parseInt(timerText.split(':')[1]) <= 10);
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

  showGameOver(opts: { win: boolean; title: string; score: number; dist: number; gems: number; best: number; newBest: boolean; mode: GameMode }): void {
    $('go-title').textContent = opts.title;
    $('go-title').classList.toggle('win', opts.win);
    $('go-score').textContent = String(opts.score);
    $('go-dist').textContent = `${opts.dist} m`;
    $('go-gems').textContent = String(opts.gems);
    $('go-best').textContent = String(opts.best);
    $('go-mode').textContent = MODE_INFO[opts.mode].title;
    $('go-newbest').classList.toggle('hidden', !opts.newBest);
    this.setSwitcherVisible('GAME_OVER');
  }
}
