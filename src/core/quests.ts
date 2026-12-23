import type { SimEvent, Simulation } from '../sim/Simulation';
import { Rng } from '../sim/rng';
import { dayKey, dayScale, starsFor } from './progress';
import type { SaveData } from './save';

/** Co se hráči počítá. `best` drží nejlepší výkon z jedné hry, ostatní se sčítají. */
export type Metric = 'kills' | 'runners' | 'armored' | 'exploders' | 'giants' | 'bosses' | 'cleanBosses' | 'crates' | 'abilities' | 'wins' | 'perfect' | 'combo' | 'squad' | 'meters';

const BEST: ReadonlySet<Metric> = new Set<Metric>(['combo', 'squad', 'meters']);

const n = (value: number) => value.toLocaleString('cs');
/** Tvar podstatného jména podle počtu: 1 / 2–4 / 5 a víc. */
const form = (value: number, one: string, few: string, many: string) => (value === 1 ? one : `${n(value)} ${value < 5 ? few : many}`);

const TEXT: Record<Metric, (target: number) => string> = {
  kills: (t) => `Zabij ${n(t)} nepřátel`,
  runners: (t) => `Zabij ${n(t)} běžců`,
  armored: (t) => `Zabij ${n(t)} obrněnců`,
  exploders: (t) => `Odpal ${n(t)} výbušníků`,
  giants: (t) => `Slož ${form(t, 'tank nebo mutanta', 'tanky nebo mutanty', 'tanků nebo mutantů')}`,
  bosses: (t) => `Poraz ${form(t, 'bosse', 'bosse', 'bossů')}`,
  cleanBosses: (t) => `Poraz ${form(t, 'bosse', 'bosse', 'bossů')} bez ztráty vojáka`,
  crates: (t) => `Rozstřel ${form(t, 'sud', 'sudy', 'sudů')}`,
  abilities: (t) => `Použij schopnost ${n(t)}×`,
  wins: (t) => `Vyhraj ${form(t, 'level', 'levely', 'levelů')}`,
  perfect: (t) => `Projdi ${form(t, 'level', 'levely', 'levelů')} na tři hvězdy`,
  combo: (t) => `Zabij ${n(t)} nepřátel v řadě`,
  squad: (t) => `Měj četu o ${n(t)} vojácích`,
  meters: (t) => `Ujdi ${n(t)} m v nekonečném režimu`,
};

export function questText(metric: Metric, target: number): string {
  return TEXT[metric](target);
}

export interface Quest {
  metric: Metric;
  target: number;
  progress: number;
  claimed: boolean;
}

export interface QuestState {
  day: string;
  list: Quest[];
}

/** Zásobník denních úkolů; `from` je level, od kterého se dá úkol rozumně splnit. */
const POOL: { metric: Metric; targets: number[]; from: number }[] = [
  { metric: 'kills', targets: [300, 500, 800], from: 1 },
  { metric: 'crates', targets: [6, 10], from: 1 },
  { metric: 'wins', targets: [2, 3], from: 1 },
  { metric: 'abilities', targets: [4, 6], from: 1 },
  { metric: 'bosses', targets: [1, 2], from: 2 },
  { metric: 'runners', targets: [100, 200], from: 4 },
  { metric: 'armored', targets: [40, 80], from: 5 },
  { metric: 'exploders', targets: [15, 30], from: 6 },
  { metric: 'giants', targets: [5, 10], from: 8 },
  { metric: 'perfect', targets: [1, 2], from: 3 },
  { metric: 'combo', targets: [150, 300], from: 4 },
  { metric: 'meters', targets: [400, 700], from: 5 },
  { metric: 'cleanBosses', targets: [1], from: 6 },
];

export const QUEST_REWARD = 70;

/** Připraví trojici úkolů na dnešek. Rozdělané úkoly toho samého dne nechá být. */
export function refreshQuests(save: SaveData, now = new Date()): Quest[] {
  const today = dayKey(now);
  if (save.quests.day < today) {
    const rng = new Rng([...today].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7));
    const pool = POOL.filter((q) => save.unlocked >= q.from);
    const list: Quest[] = [];
    while (list.length < 3 && pool.length) {
      const [q] = pool.splice(Math.floor(rng.next() * pool.length), 1);
      list.push({ metric: q.metric, target: rng.pick(q.targets), progress: 0, claimed: false });
    }
    save.quests = { day: today, list };
  }
  return save.quests.list;
}

export function questReward(save: SaveData): number {
  return Math.round((QUEST_REWARD * dayScale(save)) / 10) * 10;
}

/** Úspěchy mají stupně, každý další je těžší a cennější. */
export const ACHIEVEMENTS: { metric: Metric; name: string; tiers: number[] }[] = [
  { metric: 'kills', name: 'Čistič', tiers: [1000, 5000, 20000, 100000] },
  { metric: 'bosses', name: 'Lovec bossů', tiers: [3, 15, 50, 150] },
  { metric: 'cleanBosses', name: 'Nedotknutelný', tiers: [1, 5, 20] },
  { metric: 'perfect', name: 'Hvězdář', tiers: [3, 10, 25, 50] },
  { metric: 'combo', name: 'V rytmu', tiers: [100, 400, 1000] },
  { metric: 'squad', name: 'Velitel', tiers: [30, 60, 100] },
  { metric: 'meters', name: 'Maratonec', tiers: [500, 1500, 3000] },
  { metric: 'abilities', name: 'Pohotovost', tiers: [10, 50, 200] },
];
const TIER_REWARD = [100, 300, 800, 2000];

export interface AchievementState {
  metric: Metric;
  name: string;
  /** Kolik stupňů už si hráč vyzvedl. */
  tier: number;
  tiers: number;
  /** null = všechno splněno. */
  target: number | null;
  progress: number;
  reward: number;
  ready: boolean;
}

export function achievements(save: SaveData): AchievementState[] {
  return ACHIEVEMENTS.map(({ metric, name, tiers }) => {
    const tier = save.claimed[metric] ?? 0;
    const target = tiers[tier] ?? null;
    const progress = save.stats[metric] ?? 0;
    return { metric, name, tier, tiers: tiers.length, target, progress, reward: TIER_REWARD[tier] ?? 0, ready: target !== null && progress >= target };
  });
}

export function claimQuest(save: SaveData, index: number): number {
  const q = save.quests.list[index];
  if (!q || q.claimed || q.progress < q.target) return 0;
  q.claimed = true;
  const coins = questReward(save);
  save.coins += coins;
  return coins;
}

export function claimAchievement(save: SaveData, metric: Metric): number {
  const a = achievements(save).find((x) => x.metric === metric);
  if (!a?.ready) return 0;
  save.claimed[metric] = a.tier + 1;
  save.coins += a.reward;
  return a.reward;
}

/** Kolik odměn za úkoly a úspěchy čeká na vyzvednutí. */
export function waiting(save: SaveData): number {
  return save.quests.list.filter((q) => !q.claimed && q.progress >= q.target).length + achievements(save).filter((a) => a.ready).length;
}

/** Sleduje jednu hru a připisuje ji úkolům i celkovým statistikám. */
export class RunTracker {
  /** Texty právě splněných úkolů a úspěchů. */
  readonly completed: string[] = [];
  private clean = false;

  constructor(private readonly save: SaveData) {
    refreshQuests(save);
  }

  /** Vrátí, co hráč těmito událostmi splnil. */
  handle(events: SimEvent[], sim: Simulation): string[] {
    const before = this.completed.length;
    for (const e of events) {
      if (e.t === 'kill' && e.byPlayer) {
        this.add('kills', 1);
        if (e.enemy === 'runner') this.add('runners', 1);
        else if (e.enemy === 'armored') this.add('armored', 1);
        else if (e.enemy === 'exploder') this.add('exploders', 1);
        else if (e.enemy === 'tank' || e.enemy === 'mutant') this.add('giants', 1);
        else if (e.enemy === 'boss' || e.enemy === 'miniboss') {
          this.add('bosses', 1);
          if (this.clean) this.add('cleanBosses', 1);
        }
      } else if (e.t === 'boss') this.clean = true;
      else if (e.t === 'soldierLost') this.clean = false;
      else if (e.t === 'crate') this.add('crates', 1);
      else if (e.t === 'ability') this.add('abilities', 1);
      else if (e.t === 'end') {
        if (sim.level.endless) this.add('meters', sim.meters);
        else if (e.won) {
          this.add('wins', 1);
          if (starsFor(sim) === 3) this.add('perfect', 1);
        }
      }
    }
    this.add('combo', sim.bestCombo);
    this.add('squad', sim.peakSoldiers);
    return this.completed.slice(before);
  }

  private add(metric: Metric, amount: number): void {
    const { stats, quests } = this.save;
    const old = stats[metric] ?? 0;
    const next = BEST.has(metric) ? Math.max(old, amount) : old + amount;
    if (next !== old) {
      stats[metric] = next;
      for (const a of ACHIEVEMENTS) {
        if (a.metric !== metric) continue;
        for (const t of a.tiers) if (old < t && next >= t) this.completed.push(`${a.name}: ${questText(metric, t).toLowerCase()}`);
      }
    }
    for (const q of quests.list) {
      if (q.metric !== metric || q.progress >= q.target) continue;
      q.progress = Math.min(q.target, BEST.has(metric) ? Math.max(q.progress, amount) : q.progress + amount);
      if (q.progress >= q.target) this.completed.push(questText(metric, q.target));
    }
  }
}
