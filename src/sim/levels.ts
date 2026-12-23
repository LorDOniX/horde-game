import {
  BOSS_NAMES,
  BOSS_SKILLS,
  ENEMIES,
  MAX_SOLDIERS,
  OBSTACLE_FROM,
  ROAD_HALF,
  UNITS,
  WEAPON_ORDER,
  weaponDps,
  type BossSkill,
  type EnemyId,
  type GateKind,
  type ObstacleKind,
  type PowerId,
  type UnitId,
  type WeaponId,
} from './config';
import { Rng } from './rng';

export type EnvironmentId = 'bridge' | 'city' | 'desert' | 'snow' | 'space' | 'jungle';
export const ENVIRONMENTS: EnvironmentId[] = ['bridge', 'city', 'desert', 'snow', 'space', 'jungle'];
export const ENVIRONMENT_NAMES: Record<EnvironmentId, string> = {
  bridge: 'Most přes moře',
  city: 'Opuštěné město',
  desert: 'Pouštní dálnice',
  snow: 'Zasněžená základna',
  space: 'Vesmírná stanice',
  jungle: 'Džungle',
};

export interface GateSpec {
  kind: GateKind;
  /** Vojáci: počet. Násobení: násobitel. Poškození a kadence: procenta. */
  value: number;
  /** O kolik se hodnota zvedne za jeden „krok“ střelby. 0 = pevná brána. */
  step: number;
  max: number;
  /** Druhý účinek riskantní brány. */
  extra?: { kind: GateKind; value: number };
  /** Obsah brány se hráči ukáže až po průchodu. */
  hidden?: boolean;
  /** O kolik metrů brána jezdí do stran. */
  sway?: number;
}

export type Reward = { type: 'weapon'; weapon: WeaponId } | { type: 'power'; power: PowerId } | { type: 'soldiers'; count: number } | { type: 'unit'; unit: UnitId };

export type LevelEvent =
  /** `power` je palebná síla, se kterou generátor v tu chvíli počítá. Simulace podle ní výdrž jemně doladí. */
  | { type: 'wave'; at: number; groups: { enemy: EnemyId; count: number }[]; hpScale: number; lane: 'left' | 'right' | 'both'; power: number }
  /** `at` u bran a sudů je čas, kdy dorazí k četě. */
  | { type: 'gates'; at: number; gates: GateSpec[]; stepCost: number }
  | { type: 'crate'; at: number; hp: number; reward: Reward }
  /** Překážka na silnici; `size` je polovina šířky, `length` délka po směru jízdy. */
  | { type: 'obstacle'; at: number; kind: ObstacleKind; x: number; size: number; length: number }
  | { type: 'boss'; at: number; enemy: 'miniboss' | 'boss'; hp: number; name: string; minionHpScale: number; skills: BossSkill[]; power: number; seconds: number };

export interface LevelConfig {
  id: number;
  environment: EnvironmentId;
  scrollSpeed: number;
  /** Čas, kdy končí pravidelné vlny (poté už jen boss nebo poslední horda). */
  duration: number;
  startWeapon: WeaponId;
  boss: 'miniboss' | 'boss' | null;
  /** Nekonečný režim: hraje se na vzdálenost, bossové chodí pravidelně. */
  endless: boolean;
  events: LevelEvent[];
}

/** Level 3, 6, 9… velký boss, level 2, 5, 8… menší boss, ostatní končí velkou hordou. */
export function bossFor(level: number): 'miniboss' | 'boss' | null {
  if (level % 3 === 0) return 'boss';
  if (level % 3 === 2) return 'miniboss';
  return null;
}

export function environmentFor(level: number): EnvironmentId {
  return ENVIRONMENTS[Math.floor((level - 1) / 3) % ENVIRONMENTS.length];
}

/** Boss má útok svého prostředí; po projetí všech prostředí si přibere druhý. */
export function bossSkills(level: number, boss: 'miniboss' | 'boss'): BossSkill[] {
  const env = Math.floor((level - 1) / 3);
  const own = BOSS_SKILLS[env % BOSS_SKILLS.length];
  if (boss === 'boss') return env < BOSS_SKILLS.length ? [own] : [own, BOSS_SKILLS[(env + 1 + Math.floor(env / BOSS_SKILLS.length)) % BOSS_SKILLS.length]];
  return level < 5 ? [] : [env % 2 ? 'charge' : 'swarm'];
}

/** Odhad úrovně trvalých vylepšení. Cena roste exponenciálně, takže počet nákupů roste logaritmicky. */
function expectedUpgrades(level: number): { damage: number; rate: number; squad: number } {
  const g = Math.log(1 + (level - 1) / 2.5);
  return { damage: 7.5 * g, rate: 5.5 * g, squad: 4 * g };
}

/** Podíl teoretické palebné síly, který musí hráč opravdu využít. */
export function difficulty(level: number): number {
  return 0.26 + 0.7 * (1 - Math.exp(-(level - 1) / 14));
}

function waveGroups(rng: Rng, level: number, budget: number, progress: number): { groups: { enemy: EnemyId; count: number }[]; hpScale: number } {
  const unlocked = (['runner', 'armored', 'exploder', 'tank', 'mutant'] as EnemyId[]).filter(
    (id) => level >= ENEMIES[id].fromLevel && progress > 0.02 && budget > ENEMIES[id].hp * 3,
  );
  const mix = new Map<EnemyId, number>([['zombie', 1]]);
  if (unlocked.length && rng.chance(0.35 + progress * 0.4)) {
    const special = rng.pick(unlocked);
    mix.set('zombie', special === 'runner' && rng.chance(0.4) ? 0 : 0.6);
    mix.set(special, 0.4);
    if (level >= 6 && progress > 0.5 && rng.chance(0.5)) mix.set(rng.pick(unlocked), 0.3);
  }
  let total = 0;
  mix.forEach((w) => (total += w));

  const cap = Math.round(46 + 70 * progress);
  const groups: { enemy: EnemyId; count: number }[] = [];
  let hp = 0;
  mix.forEach((w, enemy) => {
    if (w <= 0) return;
    const wanted = (budget * w) / total / ENEMIES[enemy].hp;
    const limit = enemy === 'tank' ? 5 : enemy === 'mutant' ? 3 : enemy === 'exploder' ? 14 : cap;
    const count = Math.max(1, Math.min(limit, Math.round(wanted)));
    groups.push({ enemy, count });
    hp += count * ENEMIES[enemy].hp;
  });
  return { groups, hpScale: Math.max(0.6, budget / hp) };
}

/**
 * Vygeneruje level s libovolným číslem. Generátor si během skládání vede odhad,
 * jak silná bude četa, a podle něj dávkuje výdrž nepřátel, sudů a bran.
 */
export function createLevel(level: number): LevelConfig {
  return build(level, null);
}

/** Vzdálenost bossů v nekonečném režimu, v sekundách. */
export const ENDLESS_CYCLE = 80;

/** Nekonečný běh na úrovni daného levelu; `seed` rozhodne o prostředí i pořadí událostí. */
export function createEndless(level: number, seed: number): LevelConfig {
  return build(level, seed);
}

/** Každé prostředí má jiné překážky častěji. */
const OBSTACLE_MIX: Record<EnvironmentId, Record<ObstacleKind, number>> = {
  bridge: { wreck: 2, mine: 0, narrow: 2 },
  city: { wreck: 3, mine: 1, narrow: 2 },
  desert: { wreck: 1, mine: 4, narrow: 1 },
  snow: { wreck: 3, mine: 2, narrow: 1 },
  space: { wreck: 1, mine: 3, narrow: 2 },
  jungle: { wreck: 2, mine: 1, narrow: 3 },
};

/** Rozmístí překážky do mezer mezi bonusy, aby žádný nezakryly. */
function addObstacles(events: LevelEvent[], rng: Rng, level: number, environment: EnvironmentId, until: number, scrollSpeed: number): void {
  const mix = OBSTACLE_MIX[environment];
  const kinds = (Object.keys(mix) as ObstacleKind[]).filter((k) => level >= OBSTACLE_FROM[k] && mix[k] > 0);
  if (!kinds.length) return;
  const items = events.filter((e) => e.type === 'gates' || e.type === 'crate').map((e) => e.at).sort((a, b) => a - b);
  const bosses = events.filter((e) => e.type === 'boss').map((e) => e.at);
  const chance = 0.32 + Math.min(0.24, level * 0.015);
  let last: ObstacleKind | null = null;
  for (let i = 1; i < items.length; i++) {
    const [from, to] = [items[i - 1], items[i]];
    // Souboj s bossem má vlastní nástrahy.
    if (from < 9 || to > until || bosses.some((b) => to > b - 2 && from < b + 30)) continue;
    if (!rng.chance(chance)) continue;
    const options = kinds.filter((k) => k !== last || kinds.length === 1);
    let roll = rng.next() * options.reduce((sum, k) => sum + mix[k], 0);
    const kind = options.find((k) => (roll -= mix[k]) < 0) ?? options[0];
    last = kind;
    const at = (from + to) / 2;
    const side = rng.chance(0.5) ? 1 : -1;
    if (kind === 'narrow') {
      const length = 9;
      events.push({ type: 'obstacle', kind, at: at - length / scrollSpeed / 2, x: side * (ROAD_HALF - 1.6), size: 1.6, length });
    } else if (kind === 'mine') {
      const count = level >= 10 ? 4 : 3;
      // Vedle řady min se vždycky vejde i nejširší četa.
      const center = side * rng.range(((count - 1) / 2) * 1.45 + 0.4, 3.5);
      for (let k = 0; k < count; k++) events.push({ type: 'obstacle', kind, at: at + rng.range(-0.18, 0.18), x: center + (k - (count - 1) / 2) * 1.45, size: 0.42, length: 0.84 });
    } else {
      // Dvojice stojí u krajů a projíždí se mezi nimi středem.
      const pair = level >= 8 && rng.chance(0.35);
      events.push({ type: 'obstacle', kind, at, x: side * (pair ? 4.7 : rng.range(1.3, 4.4)), size: 1.15, length: 2 });
      if (pair) events.push({ type: 'obstacle', kind, at: at + 0.2, x: -side * 4.7, size: 1.15, length: 2 });
    }
  }
}

function build(level: number, seed: number | null): LevelConfig {
  const endless = seed !== null;
  const rng = new Rng(endless ? seed : level * 7919 + 17);
  const environment = endless ? rng.pick(ENVIRONMENTS) : environmentFor(level);
  // V nekonečném režimu obtížnost roste s časem, dokud četa nepadne.
  const diffAt = (at: number) => (endless ? 0.2 + difficulty(level) * 0.2 + Math.max(0, at) / 230 + Math.pow(Math.max(0, at) / 200, 3) : difficulty(level));
  const duration = endless ? 1200 : Math.min(52 + level * 3, 95);
  const climax = endless ? 110 : duration;
  const boss = endless ? null : bossFor(level);
  const scrollSpeed = Math.min(5 + level * 0.06, 6.4);
  const startTier = level < 4 ? 0 : level < 10 ? 1 : 2;
  const events: LevelEvent[] = [];

  const meta = expectedUpgrades(level);
  let soldiers = 1 + meta.squad;
  let tier = startTier;
  let mods = (1 + 0.08 * meta.damage) * (1 + 0.05 * meta.rate);
  const power = () => soldiers * weaponDps(WEAPON_ORDER[tier]) * mods;

  let itemAt = 4.5;
  let waveAt = -4;
  let itemIndex = 0;
  let multiplies = 0;
  let lastPower: PowerId | null = null;
  const recruits = (Object.keys(UNITS) as UnitId[]).filter((id) => level >= UNITS[id].fromLevel);
  // Nový typ jednotky se v levelu, kde se odemkne, ukáže určitě.
  let nextUnit: UnitId | null = recruits.find((id) => level === UNITS[id].fromLevel) ?? null;
  const itemEnd = duration + (boss ? 32 : 4);

  const addItem = (at: number) => {
    const progress = Math.min(1, at / climax);
    const gain = Math.round(2 + progress * 3 + Math.min(5, level * 0.25));
    const slot = itemIndex++;
    // Každá třetí věc na pravé straně je sud, zbytek jsou brány.
    if (slot % 3 === 2) {
      const canUpgrade = tier < WEAPON_ORDER.length - 1 && tier - startTier < 2 + Math.ceil(level / 5);
      let reward: Reward;
      if (at <= duration && canUpgrade && slot % 6 === 2) {
        reward = { type: 'weapon', weapon: WEAPON_ORDER[tier + 1] };
      } else if (recruits.length && (nextUnit || rng.chance(0.42))) {
        reward = { type: 'unit', unit: nextUnit ?? rng.pick(recruits) };
        nextUnit = null;
        soldiers += 1.5;
      } else {
        const options = (['airstrike', 'freeze', 'shield', 'rage'] as PowerId[]).filter((p) => p !== lastPower);
        lastPower = rng.pick(options);
        reward = rng.chance(0.25) ? { type: 'soldiers', count: gain + 2 } : { type: 'power', power: lastPower };
      }
      events.push({ type: 'crate', at, hp: Math.round(power() * rng.range(1.0, 1.5)), reward });
      if (reward.type === 'weapon') tier++;
      if (reward.type === 'soldiers') soldiers += reward.count * 0.6;
    } else {
      const stepCost = Math.max(8, power() * 0.42);
      const plus = (value: number): GateSpec => ({ kind: 'soldiers', value, step: 1, max: value + 5 });
      const bonus = (): GateSpec => {
        const r = rng.next();
        if (r < 0.42) return { kind: 'damage', value: 10, step: 2, max: 30 };
        if (r < 0.8) return { kind: 'rate', value: 8, step: 2, max: 24 };
        if (r < 0.92) return { kind: 'pierce', value: 1, step: 0, max: 1 };
        return { kind: 'multishot', value: 1, step: 0, max: 1 };
      };
      const r = rng.next();
      let gates: GateSpec[];
      let cost = stepCost;
      let added = 0;
      if (slot < 2) {
        gates = [plus(gain)];
        added = gain * 0.75;
      } else if (progress > 0.3 && multiplies < 2 && r < 0.2) {
        // Násobič začíná nízko a střelbou se dá vytáhnout až na ×2.
        multiplies++;
        gates = [{ kind: 'multiply', value: 1.2, step: 0.1, max: 2 }, plus(Math.max(2, gain - 2))];
        cost = Math.max(stepCost * 0.8, power() * 0.3);
        added = soldiers * 0.4;
      } else if (r < 0.34) {
        gates = [{ ...plus(gain + 1), sway: level >= 4 && rng.chance(0.6) ? 1.3 : 0 }];
        added = gain * 0.75;
      } else if (r < 0.52) {
        gates = [plus(gain), bonus()];
        added = gain * 0.75;
      } else if (r < 0.64) {
        // Záporná brána: buď ji hráč včas přestřílí do plusu, nebo se jí vyhne.
        gates = [{ kind: 'soldiers', value: -gain, step: 1, max: gain + 3 }];
        added = -gain * 0.25;
      } else if (r < 0.75 || level < 3) {
        const bad: GateSpec = rng.chance(0.5)
          ? { kind: 'rate', value: -15, step: 3, max: 9 }
          : { kind: 'damage', value: -15, step: 3, max: 9 };
        gates = [bonus(), bad];
      } else if (r < 0.9) {
        // Riskantní volba: velký zisk něco stojí, vedle je menší jistota.
        const risky = rng.pick<GateSpec>([
          { kind: 'soldiers', value: gain * 2 + 3, step: 0, max: 0, extra: { kind: 'damage', value: -18 } },
          { kind: 'soldiers', value: gain * 2 + 3, step: 0, max: 0, extra: { kind: 'rate', value: -15 } },
          { kind: 'damage', value: 45, step: 0, max: 0, extra: { kind: 'soldiers', value: -(gain + 2) } },
          { kind: 'rate', value: 35, step: 0, max: 0, extra: { kind: 'soldiers', value: -(gain + 2) } },
        ]);
        gates = [risky, plus(Math.max(2, gain - 2))];
        added = gain * 0.7;
      } else {
        const surprise = rng.pick<Pick<GateSpec, 'kind' | 'value'>>([
          { kind: 'soldiers', value: gain * 2 + 4 },
          { kind: 'soldiers', value: gain * 2 + 4 },
          { kind: 'damage', value: 35 },
          { kind: 'multishot', value: 1 },
          { kind: 'soldiers', value: -gain },
          { kind: 'rate', value: -12 },
        ]);
        gates = [{ ...surprise, step: 0, max: 0, hidden: true }, plus(Math.max(2, gain - 2))];
        added = gain * 0.7;
      }
      if (gates.length === 2 && rng.chance(0.5)) gates.reverse();
      events.push({ type: 'gates', at, gates, stepCost: cost });
      if (added) soldiers += added;
      else mods *= 1.07;
    }
    soldiers = Math.max(1, Math.min(MAX_SOLDIERS * 0.8, soldiers));
  };

  const addWave = (at: number, strength: number) => {
    const progress = Math.max(0, Math.min(1, at / climax));
    // Rozjezd je mírný, tlak roste ke konci levelu.
    const ramp = Math.min(1, 0.45 + Math.max(0, at) / 22) * (0.6 + 0.9 * progress);
    const roll = rng.next();
    const lane = level >= 4 && progress > 0.3 && roll < 0.14 ? 'both' : level >= 6 && progress > 0.4 && roll < 0.24 ? 'right' : 'left';
    // Přes celou šířku se střelba rozptýlí a vpravo se kryje s bonusy, proto jsou takové vlny slabší.
    const budget = Math.max(90, power() * 6 * diffAt(at) * strength * ramp * (lane === 'both' ? 0.45 : lane === 'right' ? 0.75 : 1));
    const { groups, hpScale } = waveGroups(rng, level, budget, progress);
    events.push({ type: 'wave', at, groups, hpScale, lane, power: power() });
  };

  const addBoss = (at: number, enemy: 'miniboss' | 'boss', skills: BossSkill[]) => {
    const diff = diffAt(at);
    events.push({
      type: 'boss',
      at,
      enemy,
      hp: Math.round(power() * (enemy === 'boss' ? 21 : 13) * (diff * 0.8 + 0.12)),
      name: enemy === 'boss' ? BOSS_NAMES[ENVIRONMENTS.indexOf(environment)] : ENEMIES.miniboss.name,
      minionHpScale: Math.max(1, (power() * 1.6 * diff) / (10 * ENEMIES.runner.hp)),
      skills,
      power: power(),
      seconds: (enemy === 'boss' ? 12 : 10) + Math.min(1, diff) * 6,
    });
  };
  let bossAt = endless ? ENDLESS_CYCLE - 5 : Infinity;

  while (itemAt < itemEnd || waveAt < duration) {
    // Vlna se objeví zhruba 10 s před střetem, proto ji poměřujeme s dřívější silou čety.
    if (itemAt < waveAt + 8 || waveAt >= duration) {
      if (itemAt < itemEnd) addItem(itemAt);
      itemAt += rng.range(4.6, 5.8);
    } else if (waveAt > bossAt - 4) {
      // Během souboje s bossem nechodí další vlny.
      const round = Math.round((bossAt + 5) / ENDLESS_CYCLE);
      addBoss(bossAt, round % 2 ? 'miniboss' : 'boss', [rng.pick(BOSS_SKILLS)]);
      waveAt = bossAt + 24;
      bossAt += ENDLESS_CYCLE;
    } else {
      addWave(waveAt, rng.range(0.85, 1.2));
      waveAt += rng.range(4.6, 6.2);
    }
    if (itemAt >= itemEnd && waveAt >= duration) break;
  }

  if (!boss && !endless) {
    addWave(duration + 1, 1.8);
    addWave(duration + 3, 1.8);
  } else if (boss) addBoss(duration + 3, boss, bossSkills(level, boss));

  // Vlastní generátor, aby překážky nezměnily bonusy ani hordy v levelu.
  addObstacles(events, new Rng(level * 6151 + (seed ?? 0) + 5), level, environment, duration, scrollSpeed);
  events.sort((a, b) => a.at - b.at);
  return { id: level, environment, endless, scrollSpeed, duration, startWeapon: WEAPON_ORDER[startTier], boss, events };
}
