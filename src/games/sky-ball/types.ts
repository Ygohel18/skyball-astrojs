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

export const TIME_TARGET_DISTANCE = 1200;
export const TIME_LIMIT = 90;
export const GEM_RUSH_LIMIT = 60;
export const GEM_RUSH_TARGET = 30;
export const CHECKPOINT_TIME_BONUS = 22;
export const CHECKPOINT_START_TIME = 30;
