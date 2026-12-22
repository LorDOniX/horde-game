import { NO_UPGRADES, type Upgrades } from '../sim/config';
import { SKINS, type SkinId } from './skins';

export interface SaveData {
  unlocked: number;
  coins: number;
  upgrades: Upgrades;
  muted: boolean;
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
    unlocked: 1, coins: 0, upgrades: { ...NO_UPGRADES }, muted: false,
    stars: {}, skins: ['soldier'], skin: 'soldier', daily: { last: '', streak: 0 }, best: 0, fails: { level: 0, count: 0 },
  };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<SaveData> | null;
    if (!raw) return fresh;
    const save = { ...fresh, ...raw, upgrades: { ...fresh.upgrades, ...raw.upgrades } };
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
