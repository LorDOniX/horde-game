/** Všechna čísla pro vyvažování hry na jednom místě. */

/** Souřadnice: x = napříč silnicí, z = podél silnice. Četa stojí u z = 0, vše přichází ze záporného z. */
export const ROAD_HALF = 6;
export const SPAWN_Z = -62;
export const DESPAWN_Z = 9;
export const RIGHT_LANE_X = 3.1;
export const LEFT_LANE_X = -3.1;
export const LANE_WIDTH = 5.2;
export const MAX_SOLDIERS = 100;
export const MAX_ENEMIES = 520;
export const MAX_BULLETS = 2000;
export const SOLDIER_SPACING = 0.56;
export const MAX_COLUMNS = 10;

export type WeaponId = 'pistol' | 'smg' | 'rifle' | 'shotgun' | 'minigun' | 'rocket' | 'laser';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  tier: number;
  damage: number;
  /** Výstřelů za sekundu na jednoho vojáka. */
  rate: number;
  pellets: number;
  /** Rozptyl v radiánech. */
  spread: number;
  speed: number;
  range: number;
  pierce: number;
  splash: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pistol: { id: 'pistol', name: 'Pistole', tier: 0, damage: 10, rate: 2.6, pellets: 1, spread: 0.015, speed: 38, range: 34, pierce: 0, splash: 0 },
  smg: { id: 'smg', name: 'Samopal', tier: 1, damage: 8, rate: 6, pellets: 1, spread: 0.045, speed: 40, range: 33, pierce: 0, splash: 0 },
  rifle: { id: 'rifle', name: 'Útočná puška', tier: 2, damage: 18, rate: 4, pellets: 1, spread: 0.02, speed: 46, range: 42, pierce: 0, splash: 0 },
  shotgun: { id: 'shotgun', name: 'Brokovnice', tier: 3, damage: 13, rate: 1.6, pellets: 5, spread: 0.16, speed: 40, range: 28, pierce: 0, splash: 0 },
  minigun: { id: 'minigun', name: 'Minigun', tier: 4, damage: 12, rate: 10, pellets: 1, spread: 0.05, speed: 46, range: 40, pierce: 0, splash: 0 },
  rocket: { id: 'rocket', name: 'Raketomet', tier: 5, damage: 62, rate: 1.1, pellets: 1, spread: 0.03, speed: 27, range: 44, pierce: 0, splash: 1.9 },
  laser: { id: 'laser', name: 'Laser', tier: 6, damage: 34, rate: 4, pellets: 1, spread: 0.006, speed: 62, range: 48, pierce: 4, splash: 0 },
};

export const WEAPON_ORDER: WeaponId[] = ['pistol', 'smg', 'rifle', 'shotgun', 'minigun', 'rocket', 'laser'];

export function weaponDps(id: WeaponId): number {
  const w = WEAPONS[id];
  // Průraz a výbuch zasáhnou víc cílů, proto malá přirážka.
  return w.damage * w.rate * w.pellets * (1 + w.pierce * 0.12 + w.splash * 0.4);
}

export type EnemyId = 'zombie' | 'runner' | 'armored' | 'exploder' | 'tank' | 'mutant' | 'miniboss' | 'boss';

export interface EnemyDef {
  id: EnemyId;
  name: string;
  hp: number;
  /** Vlastní rychlost, přičítá se k rychlosti posunu světa. */
  speed: number;
  radius: number;
  scale: number;
  /** Kolik vojáků vezme s sebou při nárazu do čety. */
  bite: number;
  coins: number;
  fromLevel: number;
}

export const ENEMIES: Record<EnemyId, EnemyDef> = {
  zombie: { id: 'zombie', name: 'Zombie', hp: 30, speed: 0.6, radius: 0.36, scale: 1, bite: 1, coins: 1, fromLevel: 1 },
  runner: { id: 'runner', name: 'Běžec', hp: 20, speed: 3.6, radius: 0.33, scale: 0.92, bite: 1, coins: 1, fromLevel: 2 },
  armored: { id: 'armored', name: 'Obrněnec', hp: 120, speed: 0.4, radius: 0.42, scale: 1.12, bite: 2, coins: 3, fromLevel: 3 },
  exploder: { id: 'exploder', name: 'Výbušník', hp: 55, speed: 1.6, radius: 0.46, scale: 1.1, bite: 4, coins: 3, fromLevel: 4 },
  tank: { id: 'tank', name: 'Tank', hp: 420, speed: 0.1, radius: 0.8, scale: 1.9, bite: 7, coins: 8, fromLevel: 5 },
  mutant: { id: 'mutant', name: 'Mutant', hp: 900, speed: 1.0, radius: 0.95, scale: 2.3, bite: 12, coins: 15, fromLevel: 7 },
  miniboss: { id: 'miniboss', name: 'Drtič', hp: 3000, speed: 0, radius: 1.5, scale: 3.8, bite: 100, coins: 60, fromLevel: 1 },
  boss: { id: 'boss', name: 'Kolos', hp: 9000, speed: 0, radius: 2.1, scale: 5.6, bite: 100, coins: 150, fromLevel: 1 },
};

export const BOSS_NAMES = ['Kolos z mostu', 'Městský požírač', 'Písečný titán', 'Mrazivý obr', 'Vládce prázdnoty', 'Pán džungle'];

/** Zvláštní útok, který má každý boss navíc k házení balvanů. */
export type BossSkill = 'swarm' | 'charge' | 'quake' | 'shield' | 'beams' | 'poison';

/** Velký boss podle prostředí, stejné pořadí jako BOSS_NAMES. */
export const BOSS_SKILLS: BossSkill[] = ['swarm', 'charge', 'quake', 'shield', 'beams', 'poison'];

/** Pokyn, který se hráči ukáže, když boss útok spustí. */
export const SKILL_HINTS: Record<BossSkill, string> = {
  swarm: 'Přivolal hordu!',
  charge: 'Výpad, uhni!',
  quake: 'Běž do mezery!',
  shield: 'Rozstřel štít!',
  beams: 'Nestůj na místě!',
  poison: 'Vyhni se jedu!',
};

/** Zátaras se musí objet, mina vybuchne pod kýmkoli, zúžení zavře kus silnice. */
export type ObstacleKind = 'wreck' | 'mine' | 'narrow';
export const OBSTACLE_FROM: Record<ObstacleKind, number> = { wreck: 3, mine: 4, narrow: 5 };
export const OBSTACLE_HINTS: Record<ObstacleKind, string> = {
  wreck: 'Objeď zátaras!',
  mine: 'Pozor, miny!',
  narrow: 'Silnice se zužuje!',
};

export type GateKind = 'soldiers' | 'multiply' | 'damage' | 'rate' | 'pierce' | 'multishot';
export type PowerId = 'airstrike' | 'freeze' | 'shield' | 'rage';

export const POWERS: Record<PowerId, { name: string; duration: number }> = {
  airstrike: { name: 'Nálet', duration: 0 },
  freeze: { name: 'Zmrazení', duration: 5 },
  shield: { name: 'Štít', duration: 8 },
  rage: { name: 'Zuřivost', duration: 8 },
};

/** Speciální vojáci, které hráč získá ze sudů. Počítají se do čety a stojí v první řadě. */
export type UnitId = 'medic' | 'sniper' | 'flamer';

export const UNITS: Record<UnitId, { name: string; about: string; max: number; fromLevel: number }> = {
  medic: { name: 'Medik', about: 'vrací padlé do čety', max: 3, fromLevel: 2 },
  sniper: { name: 'Odstřelovač', about: 'míří na nejsilnější', max: 4, fromLevel: 3 },
  flamer: { name: 'Plamenometčík', about: 'pálí vše zblízka', max: 4, fromLevel: 4 },
};
/** Trvalá úroveň specialisty: 0 = nenajatý, od úrovně 1 může jít s četou už od startu. */
export type UnitLevels = Record<UnitId, number>;
export const NO_TRAINING: UnitLevels = { medic: 0, sniper: 0, flamer: 0 };
export const UNIT_MAX_LEVEL = 6;

/** O kolik je specialista lepší s každou úrovní nad první. */
const UNIT_GAIN: Record<UnitId, number> = { medic: 0.2, sniper: 0.3, flamer: 0.25 };

export function unitBoost(id: UnitId, level: number): number {
  return 1 + Math.max(0, level - 1) * UNIT_GAIN[id];
}

export function unitCost(id: UnitId, level: number): number {
  const base = { medic: 140, sniper: 180, flamer: 220 }[id];
  return Math.round((base * Math.pow(1.75, level)) / 10) * 10;
}

/** Účinek specialisty na dané úrovni slovy. */
export function unitEffect(id: UnitId, level: number): string {
  const boost = unitBoost(id, level);
  if (id === 'medic') return `voják zpět za ${(MEDIC_EVERY / boost).toFixed(1).replace('.', ',')} s`;
  return id === 'sniper' ? `rána za ${Math.round(SNIPER_POWER * boost)} vojáků` : `plamen +${Math.round((boost - 1) * 100)} %`;
}

export const UNIT_ORDER: UnitId[] = ['flamer', 'sniper', 'medic'];

export const MEDIC_EVERY = 3.4;
export const SNIPER_EVERY = 1.5;
/** Zásah odstřelovače a plamen za sekundu, v násobcích palebné síly jednoho vojáka. */
export const SNIPER_POWER = 9;
export const FLAMER_POWER = 2.2;
export const FLAMER_RANGE = 9.5;

/** Schopnosti, které hráč spouští sám. Energie (0–100) se nabíjí zabíjením. */
export type AbilityId = 'freeze' | 'airstrike';

export const ABILITIES: Record<AbilityId, { cost: number }> = { freeze: { cost: 50 }, airstrike: { cost: 100 } };
/** Energie za celou pobitou hordu a za hordu přivolanou bossem. */
export const HORDE_ENERGY = 15;
export const SUMMON_ENERGY = 9;

/** Zabití v řadě: kolik sekund smí uplynout mezi dvěma zabitími. */
export const COMBO_WINDOW = 2;
export const COMBO_STEPS = [100, 200, 400, 800, 1600];

export type UpgradeId = 'squad' | 'damage' | 'rate' | 'coins';
export type Upgrades = Record<UpgradeId, number>;

export const UPGRADES: Record<UpgradeId, { name: string; effect: (lvl: number) => string; base: number; growth: number; max: number }> = {
  squad: { name: 'Posily', effect: (l) => `${1 + l} na startu`, base: 60, growth: 1.42, max: 24 },
  damage: { name: 'Munice', effect: (l) => `+${l * 8} % poškození`, base: 50, growth: 1.22, max: 200 },
  rate: { name: 'Kadence', effect: (l) => `+${l * 5} % střelba`, base: 60, growth: 1.3, max: 40 },
  coins: { name: 'Kořist', effect: (l) => `+${l * 10} % mincí`, base: 80, growth: 1.35, max: 50 },
};

export const NO_UPGRADES: Upgrades = { squad: 0, damage: 0, rate: 0, coins: 0 };

export function upgradeCost(id: UpgradeId, level: number): number {
  const u = UPGRADES[id];
  return Math.round((u.base * Math.pow(u.growth, level)) / 5) * 5;
}
