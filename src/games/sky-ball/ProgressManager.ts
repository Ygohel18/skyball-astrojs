import { LEVELS, SKINS, type GameMode, type SaveData } from './types';

const KEY = 'skyball-save-v2';

function defaults(): SaveData {
  return {
    best: 0,
    bestByMode: { classic: 0, time: 0, gems: 0, checkpoint: 0 },
    totalGems: 0,
    totalCoins: 0,
    totalDistance: 0,
    unlocked: ['classic', 'christmas'],
    skin: 'classic',
    sound: true,
    music: true,
    levelStars: LEVELS.map(() => 0),
    settings: { quality: 'high', cameraSens: 1, controlSens: 1, vibration: true },
    world: 'classic',
  };
}

/** localStorage-backed progression. Swap the load/save bodies for a backend later. */
export class ProgressManager {
  data: SaveData = defaults();

  constructor() {
    try {
      // Migrate the v1 save (same key family) if present.
      const raw = localStorage.getItem(KEY) ?? localStorage.getItem('skyball-save-v1');
      if (raw) {
        const base = defaults();
        const parsed = JSON.parse(raw) as Partial<SaveData>;
        const merged: SaveData = {
          ...base,
          ...parsed,
          bestByMode: { ...base.bestByMode, ...(parsed.bestByMode ?? {}) },
          settings: { ...base.settings, ...(parsed.settings ?? {}) },
          levelStars: base.levelStars.map((_, i) => parsed.levelStars?.[i] ?? 0),
        };
        if (!merged.unlocked.includes(merged.skin)) merged.skin = 'classic';
        if (!merged.unlocked.includes('christmas')) merged.unlocked.push('christmas');
        if (merged.world !== 'christmas') merged.world = 'classic';
        this.data = merged;
      }
    } catch {
      this.data = defaults();
    }
  }

  save(): void {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* storage unavailable */ }
  }

  /** Returns true when a new personal best was set for the mode. */
  recordScore(mode: GameMode, score: number): boolean {
    const prev = this.data.bestByMode[mode] ?? 0;
    const isNew = score > prev;
    if (isNew) this.data.bestByMode[mode] = score;
    if (score > this.data.best) this.data.best = score;
    this.save();
    return isNew;
  }

  bankRun(gems: number, coins: number, distance: number): void {
    this.data.totalGems += gems;
    this.data.totalCoins += coins;
    this.data.totalDistance += Math.floor(distance);
    this.save();
  }

  /** Record stars (1..3) for a completed level. Returns true if improved. */
  recordLevel(levelIndex: number, stars: number): boolean {
    const prev = this.data.levelStars[levelIndex] ?? 0;
    if (stars <= prev) return false;
    this.data.levelStars[levelIndex] = stars;
    this.save();
    return true;
  }

  levelUnlocked(levelIndex: number): boolean {
    if (levelIndex === 0) return true;
    return (this.data.levelStars[levelIndex - 1] ?? 0) >= 1;
  }

  balance(currency: 'gems' | 'coins'): number {
    return currency === 'gems' ? this.data.totalGems : this.data.totalCoins;
  }

  buySkin(id: string): boolean {
    const def = SKINS.find((s) => s.id === id);
    if (!def || this.data.unlocked.includes(id)) return false;
    if (this.balance(def.currency) < def.cost) return false;
    if (def.currency === 'gems') this.data.totalGems -= def.cost;
    else this.data.totalCoins -= def.cost;
    this.data.unlocked.push(id);
    this.data.skin = id;
    this.save();
    return true;
  }

  equipSkin(id: string): void {
    if (this.data.unlocked.includes(id)) {
      this.data.skin = id;
      this.save();
    }
  }

  resetProgress(): void {
    this.data = defaults();
    this.save();
  }
}
