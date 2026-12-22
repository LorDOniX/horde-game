import { NO_UPGRADES, type Upgrades } from '../sim/config';

export interface SaveData {
  unlocked: number;
  coins: number;
  upgrades: Upgrades;
  muted: boolean;
}

const KEY = 'horde-assault';

export function loadSave(): SaveData {
  const fresh: SaveData = { unlocked: 1, coins: 0, upgrades: { ...NO_UPGRADES }, muted: false };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<SaveData> | null;
    if (!raw) return fresh;
    return { ...fresh, ...raw, upgrades: { ...fresh.upgrades, ...raw.upgrades } };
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
