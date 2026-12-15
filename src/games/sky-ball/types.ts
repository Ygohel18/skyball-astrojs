export type GamePhase = 'LOADING' | 'MAIN_MENU' | 'PLAYING' | 'PAUSED' | 'FALLING' | 'GAME_OVER' | 'BALL_SHOP' | 'SETTINGS';
export type GameMode = 'classic' | 'time' | 'gems' | 'checkpoint';
export type PlatformKind =
  | 'standard' | 'narrow' | 'moving' | 'disappearing' | 'bouncing'
  | 'slippery' | 'rotating' | 'breakable' | 'checkpoint' | 'boost';
export type CollectibleKind = 'blue' | 'purple' | 'star' | 'coin' | 'shield' | 'lightning' | 'key' | 'candy' | 'gift';
export type WorldMode = 'classic' | 'christmas';
export type SkinRarity = 'Common' | 'Rare' | 'Epic' | 'Legendary';
export type Currency = 'gems' | 'coins';
export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface SkinDef {
  id: string;
  name: string;
  cost: number;
  currency: Currency;
  rarity: SkinRarity;
  perks: string[];
  /** Ball color (used directly or as canvas-texture base tint). */
  color: number;
  metalness?: number;
  roughness?: number;
  emissive?: number;
}

export const SKINS: SkinDef[] = [
  { id: 'christmas', name: 'Christmas Snowball', cost: 0, currency: 'gems', rarity: 'Epic', perks: ['Free Skin', 'Festive Design', 'Snowflake Pattern'], color: 0xffffff, roughness: 0.3 },
  { id: 'classic', name: 'Classic Blue', cost: 0, currency: 'gems', rarity: 'Common', perks: ['Unique Design', 'Glossy Finish'], color: 0x1e90ff, roughness: 0.22 },
  { id: 'crimson', name: 'Crimson Ball', cost: 120, currency: 'coins', rarity: 'Common', perks: ['Unique Design', 'Glossy Finish'], color: 0xe0183c, roughness: 0.2 },
  { id: 'silver', name: 'Metallic Silver', cost: 80, currency: 'gems', rarity: 'Common', perks: ['Metallic Shine', 'Unique Design'], color: 0xd8dee8, metalness: 1, roughness: 0.3 },
  { id: 'soccer', name: 'Soccer Ball', cost: 50, currency: 'gems', rarity: 'Rare', perks: ['Unique Design', 'Sport Texture'], color: 0xffffff, roughness: 0.35 },
  { id: 'neon', name: 'Neon Green', cost: 100, currency: 'gems', rarity: 'Rare', perks: ['Glow Effect', 'Trail Effect'], color: 0x19ff7a, emissive: 0x0aa84f, roughness: 0.3 },
  { id: 'lava', name: 'Lava Ball', cost: 200, currency: 'coins', rarity: 'Rare', perks: ['Glow Effect', 'Unique Design'], color: 0xff5a1e, emissive: 0xcc3300, roughness: 0.45 },
  { id: 'crystal', name: 'Crystal Ball', cost: 250, currency: 'gems', rarity: 'Epic', perks: ['Glass Finish', 'Unique Design'], color: 0xbfe8ff, roughness: 0.08 },
  { id: 'galaxy', name: 'Galaxy Ball', cost: 300, currency: 'gems', rarity: 'Epic', perks: ['Unique Design', 'Glow Effect', 'Trail Effect'], color: 0x2a1e5c, emissive: 0x5533aa, roughness: 0.25 },
  { id: 'rainbow', name: 'Rainbow Ball', cost: 350, currency: 'coins', rarity: 'Epic', perks: ['Unique Design', 'Colour Shift'], color: 0xff7a3c, roughness: 0.3 },
  { id: 'gold', name: 'Golden Ball', cost: 500, currency: 'gems', rarity: 'Legendary', perks: ['Metallic Shine', 'Unique Design', 'Glow Effect'], color: 0xffbf2e, metalness: 1, roughness: 0.22 },
];

export interface SettingsData {
  quality: GraphicsQuality;
  cameraSens: number; // 0.4 .. 2
  controlSens: number; // 0.4 .. 2
  vibration: boolean;
}

export interface SaveData {
  best: number;
  bestByMode: Record<GameMode, number>;
  totalGems: number;
  totalCoins: number;
  totalDistance: number;
  unlocked: string[];
  skin: string;
  sound: boolean;
  music: boolean;
  levelStars: number[]; // index 0 = level 1, 0..3 stars, -1/locked implicit by unlock rule
  settings: SettingsData;
  world: 'classic' | 'christmas';
}

export const MODE_INFO: Record<GameMode, { title: string; desc: string; objective: string }> = {
  classic: { title: 'Classic', desc: 'How far can you roll?', objective: 'Roll as far as you can!' },
  time: { title: 'Time Challenge', desc: 'Reach 1,200 m in 90 s', objective: 'Reach 1,200 m!' },
  gems: { title: 'Gem Rush', desc: 'Grab 30 gems in 60 s', objective: 'Collect 30 gems!' },
  checkpoint: { title: 'Checkpoint', desc: 'Beat the clock between flags', objective: 'Reach each flag in time!' },
};

/** Level targets in metres. Level n unlocks when level n-1 has at least 1 star. */
export const LEVELS = [300, 600, 1000, 1400, 1800, 2200, 2700, 3200, 3800, 4500];

export function playerLevel(totalDistance: number): number {
  return Math.floor(totalDistance / 2000) + 1;
}

/** Continuous-track biomes. The world cycles through these every BIOME_LENGTH metres. */
export interface BiomeDef {
  name: string;
  tagline: string;
  top: number;
  trim: number;
  fog: number;
  skyTop: number;
  skyMid: number;
  skyBot: number;
  sea: number;
  sun: number;
}

export const BIOME_LENGTH = 450;

export const BIOMES: BiomeDef[] = [
  { name: 'Sky Fields', tagline: 'Roll through sunny sky fields', top: 0xdff5c8, trim: 0x2e8ef0, fog: 0x86c2f2, skyTop: 0x1758c0, skyMid: 0x4a9eea, skyBot: 0xcfe9ff, sea: 0x9ecdf0, sun: 0xfff0cf },
  { name: 'Golden Dunes', tagline: 'Blazing tracks of the desert', top: 0xffe3ae, trim: 0xe8960c, fog: 0xf2c283, skyTop: 0x2560c2, skyMid: 0xf0a04c, skyBot: 0xffd9a0, sea: 0xe6bf8a, sun: 0xffe2a8 },
  { name: 'Frost Peaks', tagline: 'Icy slopes — mind the slides!', top: 0xffffff, trim: 0x7fd4ff, fog: 0xb4d8f6, skyTop: 0x2d5fa8, skyMid: 0x86c2f5, skyBot: 0xe4f2ff, sea: 0xc6e2fa, sun: 0xfff2d6 },
  { name: 'Jungle Canopy', tagline: 'Wild twists through the canopy', top: 0xf2ffe8, trim: 0x2f9e4f, fog: 0x86d6aa, skyTop: 0x12657a, skyMid: 0x45b096, skyBot: 0xc2f2d6, sea: 0x86d4ae, sun: 0xeaffd0 },
  { name: 'Lava Ridge', tagline: 'Hot tracks over molten rock', top: 0x5a4a42, trim: 0xff7a3c, fog: 0x744642, skyTop: 0x1c1628, skyMid: 0x5c3346, skyBot: 0xff9458, sea: 0x52362c, sun: 0xffa868 },
  { name: 'Neon Night', tagline: 'Glowing tracks under starlight', top: 0x232a4d, trim: 0x9d71ff, fog: 0x3d4c98, skyTop: 0x0b112c, skyMid: 0x2f3f92, skyBot: 0x5a4ac2, sea: 0x222c60, sun: 0xb8c8ff },
];

export function biomeIndexAt(distance: number): number {
  const i = Math.floor(Math.max(0, distance) / BIOME_LENGTH) % BIOMES.length;
  return i;
}

export const TIME_TARGET_DISTANCE = 1200;
export const TIME_LIMIT = 90;
export const GEM_RUSH_LIMIT = 60;
export const GEM_RUSH_TARGET = 30;
export const CHECKPOINT_TIME_BONUS = 22;
export const CHECKPOINT_START_TIME = 30;
