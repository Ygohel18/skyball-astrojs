import { SKINS, type GameMode, type SaveData } from './types';

const KEY = 'skyball-save-v1';

function defaults(): SaveData {
  return {
    best: 0,
    bestByMode: { classic: 0, time: 0, gems: 0, checkpoint: 0 },
    totalGems: 0,
    unlocked: ['classic'],
    skin: 'classic',
    sound: true,
    music: true,
  };
}

/** localStorage-backed progression. Swap the load/save bodies for a backend later. */
export class ProgressManager {
  data: SaveData = defaults();

  constructor() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = { ...defaults(), ...(JSON.parse(raw) as Partial<SaveData>) };
        parsed.bestByMode = { ...defaults().bestByMode, ...(parsed.bestByMode ?? {}) };
        if (!parsed.unlocked.includes(parsed.skin)) parsed.skin = 'classic';
        this.data = parsed;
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

  addGems(amount: number): void {
    this.data.totalGems += amount;
    this.save();
  }

  buySkin(id: string): boolean {
    const def = SKINS.find((s) => s.id === id);
    if (!def || this.data.unlocked.includes(id)) return false;
    if (this.data.totalGems < def.cost) return false;
    this.data.totalGems -= def.cost;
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
