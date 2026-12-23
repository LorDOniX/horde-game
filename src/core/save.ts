import { NO_UPGRADES, type Upgrades } from '../sim/config';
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
  volume: Volume;
  vibration: boolean;
  /** Nejlepší počet hvězd podle čísla levelu. */
  stars: Record<number, number>;
  skins: SkinId[];
  skin: SkinId;
  daily: { last: string; streak: number };
  /** Rekord nekonečného režimu v metrech. */
  best: number;
  /** Kolikrát po sobě hráč prohrál tentýž level. */
  fails: { level: number; count: number };
}

const KEY = 'horde-assault';

export function loadSave(): SaveData {
  const fresh: SaveData = {
    unlocked: 1, coins: 0, upgrades: { ...NO_UPGRADES }, volume: { sound: DEFAULT_VOLUME, music: DEFAULT_VOLUME }, vibration: true,
    stars: {}, skins: ['soldier'], skin: 'soldier', daily: { last: '', streak: 0 }, best: 0, fails: { level: 0, count: 0 },
  };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (Partial<SaveData> & { muted?: boolean }) | null;
    if (!raw) return fresh;
    const { muted, ...rest } = raw;
    // Starší verze uměla zvuk jen zapnout a vypnout.
    const volume = { ...(muted ? { sound: 0, music: 0 } : fresh.volume), ...raw.volume };
    const save = { ...fresh, ...rest, volume, upgrades: { ...fresh.upgrades, ...raw.upgrades } };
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
