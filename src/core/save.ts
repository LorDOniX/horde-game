import { NO_TRAINING, NO_UPGRADES, type UnitId, type UnitLevels, type Upgrades } from '../sim/config';
import type { Metric, QuestState } from './quests';
import { SKINS, type SkinId } from './skins';

/** Hlasitost 0–1, nula znamená vypnuto. */
export interface Volume {
  sound: number;
  music: number;
}

export const DEFAULT_VOLUME = 0.7;

export interface SaveData {
  unlocked: number;
  coins: number;
  upgrades: Upgrades;
  /** Úrovně specialistů a kdo z nich jde s četou od začátku. */
  training: UnitLevels;
  starter: UnitId | null;
  volume: Volume;
  vibration: boolean;
  /** Nejlepší počet hvězd podle čísla levelu. */
  stars: Record<number, number>;
  skins: SkinId[];
  skin: SkinId;
  daily: { last: string; streak: number };
  /** Dnešní úkoly, celkové statistiky a vyzvednuté stupně úspěchů. */
  quests: QuestState;
  stats: Partial<Record<Metric, number>>;
  claimed: Partial<Record<Metric, number>>;
  /** Rekord nekonečného režimu v metrech. */
  best: number;
  /** Kolikrát po sobě hráč prohrál tentýž level. */
  fails: { level: number; count: number };
}

const KEY = 'horde-assault';

export function loadSave(): SaveData {
  const fresh: SaveData = {
    unlocked: 1, coins: 0, upgrades: { ...NO_UPGRADES }, training: { ...NO_TRAINING }, starter: null, volume: { sound: DEFAULT_VOLUME, music: DEFAULT_VOLUME }, vibration: true,
    stars: {}, skins: ['soldier'], skin: 'soldier', daily: { last: '', streak: 0 }, quests: { day: '', list: [] }, stats: {}, claimed: {}, best: 0, fails: { level: 0, count: 0 },
  };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (Partial<SaveData> & { muted?: boolean }) | null;
    if (!raw) return fresh;
    const { muted, ...rest } = raw;
    // Starší verze uměla zvuk jen zapnout a vypnout.
    const volume = { ...(muted ? { sound: 0, music: 0 } : fresh.volume), ...raw.volume };
    const save = { ...fresh, ...rest, volume, upgrades: { ...fresh.upgrades, ...raw.upgrades }, training: { ...fresh.training, ...raw.training } };
    if (!(save.skin in SKINS)) save.skin = 'soldier';
    return save;
  } catch {
    return fresh;
  }
}

export function writeSave(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Anonymní režim nebo plné úložiště: hra běží dál, jen si nic nezapamatuje.
  }
}
