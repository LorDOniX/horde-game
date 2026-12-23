import type { Simulation } from '../sim/Simulation';
import type { SaveData } from './save';

/** Podíl čety, který musí dojít do cíle, na druhou a třetí hvězdu. */
export const STAR_SHARE = [0, 0.4, 0.75];

export const DAILY = [60, 90, 130, 180, 240, 320, 500];
export const ENDLESS_FROM = 4;

export interface Outcome {
  stars: number;
  /** Mince za hvězdy, které hráč na tomhle levelu ještě neměl. */
  starBonus: number;
  meters: number;
  record: boolean;
}

export function starsFor(sim: Simulation): number {
  if (sim.state !== 'won') return 0;
  const share = sim.soldiers / sim.peakSoldiers;
  return STAR_SHARE.filter((s) => share >= s).length;
}

export function starsOf(save: SaveData, level: number): number {
  return save.stars[level] ?? 0;
}

/** Zapíše výsledek hry do uloženého postupu. */
export function settle(save: SaveData, sim: Simulation): Outcome {
  const level = sim.level.id;
  const out: Outcome = { stars: 0, starBonus: 0, meters: sim.meters, record: false };
  save.coins += sim.coins;
  if (sim.level.endless) {
    out.record = sim.meters > save.best;
    save.best = Math.max(save.best, sim.meters);
    return out;
  }
  if (sim.state !== 'won') {
    save.fails = { level, count: save.fails.level === level ? save.fails.count + 1 : 1 };
    return out;
  }
  save.fails = { level: 0, count: 0 };
  save.unlocked = Math.max(save.unlocked, level + 1);
  out.stars = starsFor(sim);
  const fresh = Math.max(0, out.stars - starsOf(save, level));
  out.starBonus = fresh * (20 + level * 5);
  save.coins += out.starBonus;
  save.stars[level] = Math.max(out.stars, starsOf(save, level));
  return out;
}

export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Denní odměny rostou s postupem hráče. */
export function dayScale(save: SaveData): number {
  return 1 + (save.unlocked - 1) * 0.15;
}

export interface DailyState {
  ready: boolean;
  /** Den v sedmidenní řadě (0–6), který je na řadě nebo byl dnes vyzvednutý. */
  day: number;
  rewards: number[];
}

export function dailyState(save: SaveData, now = new Date()): DailyState {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const ready = save.daily.last < today;
  const streak = ready ? (save.daily.last === yesterday ? save.daily.streak : 0) : save.daily.streak - 1;
  const scale = dayScale(save);
  return { ready, day: streak % DAILY.length, rewards: DAILY.map((r) => Math.round((r * scale) / 10) * 10) };
}

export function claimDaily(save: SaveData, now = new Date()): number {
  const state = dailyState(save, now);
  if (!state.ready) return 0;
  const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  save.daily = { last: dayKey(now), streak: save.daily.last === yesterday ? save.daily.streak + 1 : 1 };
  save.coins += state.rewards[state.day];
  return state.rewards[state.day];
}
