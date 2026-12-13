export type GamePhase = 'LOADING' | 'MAIN_MENU' | 'PLAYING' | 'PAUSED' | 'FALLING' | 'GAME_OVER';
export type GameMode = 'classic' | 'time' | 'gems' | 'checkpoint';
export type PlatformKind =
  | 'standard' | 'narrow' | 'moving' | 'disappearing' | 'bouncing'
  | 'slippery' | 'rotating' | 'breakable' | 'checkpoint' | 'boost';
export type CollectibleKind = 'blue' | 'purple' | 'star';

export interface SkinDef {
  id: string;
  name: string;
  cost: number;
  color: number;
  emissive?: number;
  metalness?: number;
  roughness?: number;
  gradient?: boolean;
}

export const SKINS: SkinDef[] = [
  { id: 'classic', name: 'Sky Classic', cost: 0, color: 0x2f8bff, roughness: 0.35 },
  { id: 'sunny', name: 'Sunny Side', cost: 25, color: 0xffd84d, roughness: 0.4 },
  { id: 'grape', name: 'Grape Pop', cost: 50, color: 0x9d71ff, roughness: 0.35 },
  { id: 'mint', name: 'Mint Fresh', cost: 75, color: 0x2fe0a8, roughness: 0.3 },
  { id: 'gold', name: 'Pure Gold', cost: 150, color: 0xffc93c, metalness: 1, roughness: 0.22 },
  { id: 'neon', name: 'Neon Bolt', cost: 250, color: 0x19e3ff, emissive: 0x0a7d99, roughness: 0.25 },
  { id: 'sunset', name: 'Sunset', cost: 400, color: 0xff7a3c, roughness: 0.35, gradient: true },
  { id: 'galaxy', name: 'Galaxy', cost: 600, color: 0x2a1e5c, emissive: 0x5533aa, roughness: 0.3 },
];

export interface SaveData {
  best: number;
  bestByMode: Record<GameMode, number>;
  totalGems: number;
  unlocked: string[];
  skin: string;
  sound: boolean;
  music: boolean;
}

export const MODE_INFO: Record<GameMode, { title: string; desc: string; objective: string }> = {
  classic: { title: 'Classic', desc: 'How far can you roll?', objective: 'Roll as far as you can!' },
  time: { title: 'Time Challenge', desc: 'Reach 1,200 m in 90 s', objective: 'Reach 1,200 m!' },
  gems: { title: 'Gem Rush', desc: 'Grab 30 gems in 60 s', objective: 'Collect 30 gems!' },
  checkpoint: { title: 'Checkpoint', desc: 'Beat the clock between flags', objective: 'Reach each flag in time!' },
};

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
  { name: 'Sky Fields', tagline: 'Roll through sunny sky fields', top: 0xe2f7cf, trim: 0x63b8ff, fog: 0x9fd4ff, skyTop: 0x246bce, skyMid: 0x63b8ff, skyBot: 0xe8f6ff, sea: 0xdff2ff, sun: 0xfff2d8 },
  { name: 'Golden Dunes', tagline: 'Blazing tracks of the desert', top: 0xffe3ae, trim: 0xe8960c, fog: 0xffd9a0, skyTop: 0x2f6fd0, skyMid: 0xffb45e, skyBot: 0xffe6bd, sea: 0xf7d9a8, sun: 0xffe6b3 },
  { name: 'Frost Peaks', tagline: 'Icy slopes — mind the slides!', top: 0xffffff, trim: 0x7fd4ff, fog: 0xcfeaff, skyTop: 0x3d6fb8, skyMid: 0xa8d8ff, skyBot: 0xffffff, sea: 0xeef7ff, sun: 0xfff4e0 },
  { name: 'Jungle Canopy', tagline: 'Wild twists through the canopy', top: 0xf2ffe8, trim: 0x2f9e4f, fog: 0xa8e6bf, skyTop: 0x1f7a8c, skyMid: 0x63c8a8, skyBot: 0xdcffe8, sea: 0xaee8c8, sun: 0xeaffd8 },
  { name: 'Lava Ridge', tagline: 'Hot tracks over molten rock', top: 0x5a4a42, trim: 0xff7a3c, fog: 0x8c5a4a, skyTop: 0x2a2438, skyMid: 0x7a4a5a, skyBot: 0xffb37a, sea: 0x6b4a3a, sun: 0xffb37a },
  { name: 'Neon Night', tagline: 'Glowing tracks under starlight', top: 0x232a4d, trim: 0x9d71ff, fog: 0x4a5aa8, skyTop: 0x101736, skyMid: 0x3a4a9d, skyBot: 0x6a5acd, sea: 0x2a3468, sun: 0xb8c8ff },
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
