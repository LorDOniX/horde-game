import {
  ABILITIES,
  COMBO_STEPS,
  COMBO_WINDOW,
  DESPAWN_Z,
  ENEMIES,
  FLAMER_POWER,
  FLAMER_RANGE,
  HORDE_ENERGY,
  LANE_WIDTH,
  LEFT_LANE_X,
  MAX_BULLETS,
  MAX_COLUMNS,
  MAX_ENEMIES,
  MAX_SOLDIERS,
  MEDIC_EVERY,
  NO_TRAINING,
  POWERS,
  RIGHT_LANE_X,
  ROAD_HALF,
  SNIPER_EVERY,
  SNIPER_POWER,
  SOLDIER_SPACING,
  SPAWN_Z,
  SUMMON_ENERGY,
  UNITS,
  UNIT_ORDER,
  unitBoost,
  WEAPONS,
  type AbilityId,
  type BossSkill,
  type EnemyId,
  type GateKind,
  type ObstacleKind,
  type PowerId,
  type UnitId,
  type UnitLevels,
  type Upgrades,
  type WeaponId,
  weaponDps,
} from './config';
import { ENDLESS_CYCLE } from './levels';
import type { GateSpec, LevelConfig, LevelEvent, Reward } from './levels';
import { Rng } from './rng';

export interface Enemy {
  id: number;
  type: EnemyId;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  radius: number;
  speed: number;
  /** Boční rychlost z odstrkování a navádění. */
  vx: number;
  /** Čas posledního zásahu, pro bliknutí. */
  hitAt: number;
  phase: number;
  /** Horda, se kterou nepřítel přišel. */
  horde: number;
  /** Kolik energie dá hráči jeho smrt. */
  energy: number;
}

export interface Horde {
  id: number;
  count: number;
  /** Střed napříč silnicí a zadní okraj hordy. */
  x: number;
  back: number;
}

export interface Boss extends Enemy {
  type: 'miniboss' | 'boss';
  name: string;
  minionHpScale: number;
  /** 'rush' je závěrečný pochod na četu, když souboj trvá moc dlouho. */
  mode: 'enter' | 'hold' | 'rush';
  attackIn: number;
  skills: BossSkill[];
  skillIn: number;
  skillIndex: number;
  /** Čas posledního útoku, pro animaci. */
  attackedAt: number;
  /** Ledový štít pohlcuje poškození, dokud ho hráč nerozstřílí. */
  shield: number;
  maxShield: number;
  shieldLeft: number;
  /** Výpad: míření, úprk k četě a návrat na místo. */
  dash: { phase: 'aim' | 'out' | 'back'; left: number; x: number; homeZ: number } | null;
  beams: number;
  beamIn: number;
  summonIn: number;
  age: number;
}

export interface Bullet {
  x: number;
  z: number;
  vx: number;
  vz: number;
  damage: number;
  left: number;
  pierce: number;
  splash: number;
  weapon: WeaponId;
  /** Už zasažení nepřátelé (jen průrazné střely). */
  hits: number[];
}

export interface Gate {
  id: number;
  group: number;
  x: number;
  z: number;
  width: number;
  kind: GateKind;
  value: number;
  step: number;
  max: number;
  stepCost: number;
  charge: number;
  hitAt: number;
  extra?: { kind: GateKind; value: number };
  hidden?: boolean;
  sway: number;
  baseX: number;
}

export interface Crate {
  id: number;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  reward: Reward;
  hitAt: number;
}

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  /** Střed napříč silnicí a hrana, která k četě dorazí první. */
  x: number;
  z: number;
  size: number;
  length: number;
  warned: boolean;
}

export type HazardKind = 'rock' | 'ice' | 'charge' | 'quake' | 'beam' | 'poison';

/** Ohlášený zásah do silnice: kruh, nebo pruh přes celou její délku. */
export interface Hazard {
  id: number;
  kind: HazardKind;
  shape: 'circle' | 'strip';
  x: number;
  z: number;
  /** Poloměr kruhu nebo polovina šířky pruhu. */
  size: number;
  /** Zbývá do zásahu. */
  left: number;
  total: number;
  /** Jak dlouho zásah ještě zůstane na silnici (jed, dosvit paprsku). */
  linger: number;
  /** Největší podíl čety, který smí jeden zásah vzít. */
  cap: number;
  tick: number;
}

export type SimEvent =
  | { t: 'shot'; x: number; z: number; weapon: WeaponId }
  | { t: 'hit'; x: number; z: number; big: boolean }
  | { t: 'kill'; enemy: EnemyId; x: number; z: number; phase: number; byPlayer: boolean }
  | { t: 'explosion'; x: number; z: number; radius: number }
  | { t: 'soldierLost'; x: number; z: number; count: number }
  | { t: 'soldiersGained'; count: number }
  | { t: 'gate'; kind: GateKind; value: number; extra?: { kind: GateKind; value: number }; hidden: boolean; good: boolean; x: number }
  | { t: 'gateStep'; x: number; z: number }
  | { t: 'crate'; reward: Reward; x: number; z: number }
  | { t: 'crush'; x: number; z: number }
  | { t: 'warn'; kind: ObstacleKind }
  | { t: 'mine'; x: number; z: number }
  | { t: 'boss'; name: string }
  | { t: 'summon' }
  | { t: 'skill'; skill: BossSkill }
  | { t: 'shieldBroken'; x: number; z: number }
  | { t: 'strike'; kind: HazardKind; shape: 'circle' | 'strip'; x: number; z: number; size: number }
  | { t: 'heal'; x: number; z: number }
  | { t: 'snipe'; x: number; z: number; tx: number; tz: number }
  | { t: 'ability'; ability: AbilityId }
  | { t: 'combo'; count: number }
  | { t: 'finalWave' }
  | { t: 'end'; won: boolean };

const CELL = 1.2;
const GRID_X = Math.ceil((ROAD_HALF * 2 + 4) / CELL);
const GRID_Z = Math.ceil((DESPAWN_Z - SPAWN_Z + 26) / CELL);
const GRID_MIN_X = -ROAD_HALF - 2;
const GRID_MIN_Z = SPAWN_Z - 24;
/** Nad tuto kadenci celé čety se střely slučují do silnějších, aby byl na obrazovce přehled. */
const MAX_SHOTS_PER_SECOND: Record<WeaponId, number> = { pistol: 300, smg: 340, rifle: 300, shotgun: 420, minigun: 380, rocket: 42, laser: 150 };

/** Úleva po opakovaných prohrách na stejném levelu. */
export function easeAfter(fails: number): number {
  return Math.max(0.6, 1 - Math.max(0, fails - 1) * 0.08);
}

/** Čím se četa liší od základní kromě vylepšení. */
export interface SquadOptions {
  /** Pod 1 ubírá nepřátelům výdrž, když se hráči level opakovaně nedaří. */
  ease?: number;
  training?: UnitLevels;
  /** Specialista, který jde s četou od začátku. */
  starter?: UnitId | null;
}

export class Simulation {
  readonly level: LevelConfig;
  readonly upgrades: Upgrades;
  time = 0;
  state: 'running' | 'won' | 'lost' = 'running';

  x = 0;
  targetX = 0;
  soldiers: number;
  peakSoldiers: number;
  weapon: WeaponId;
  damageMod = 1;
  rateMod = 1;
  pierceBonus = 0;
  multishot = 1;
  coins = 0;
  energy = 0;
  /** Zabití v řadě; ztráta vojáka nebo delší pauza řadu ukončí. */
  combo = 0;
  bestCombo = 0;
  kills = 0;
  readonly powers: Record<PowerId, number> = { airstrike: 0, freeze: 0, shield: 0, rage: 0 };

  /** Speciální vojáci v četě. */
  readonly units: Record<UnitId, number> = { medic: 0, sniper: 0, flamer: 0 };
  /** Kdo padl a dá se ještě zachránit medikem. */
  wounded = 0;

  enemies: Enemy[] = [];
  boss: Boss | null = null;
  bullets: Bullet[] = [];
  gates: Gate[] = [];
  crates: Crate[] = [];
  obstacles: Obstacle[] = [];
  hazards: Hazard[] = [];
  events: SimEvent[] = [];

  private readonly rng: Rng;
  private readonly bulletPool: Bullet[] = [];
  private readonly gridHead = new Int32Array(GRID_X * GRID_Z);
  private gridNext = new Int32Array(MAX_ENEMIES + 8);
  private nextEvent = 0;
  private readonly timeline: { spawnAt: number; event: LevelEvent }[];
  private fireAcc = 0;
  private fireIndex = 0;
  private healAcc = 0;
  private snipeAcc = 0;
  private flameAcc = 0;
  private readonly warned = new Set<ObstacleKind>();
  private comboLeft = 0;
  private horde = 0;
  private ids = 1;
  private sorted: number[] = [];

  private readonly ease: number;
  private readonly training: UnitLevels;

  constructor(level: LevelConfig, upgrades: Upgrades, { ease = 1, training = NO_TRAINING, starter = null }: SquadOptions = {}) {
    this.ease = ease;
    this.training = training;
    this.level = level;
    this.upgrades = upgrades;
    this.rng = new Rng(level.id * 104729 + 3);
    this.soldiers = 1 + upgrades.squad;
    if (starter && training[starter] > 0) {
      this.units[starter] = 1;
      this.soldiers++;
    }
    this.peakSoldiers = this.soldiers;
    this.weapon = level.startWeapon;
    const travel = -SPAWN_Z / level.scrollSpeed;
    this.timeline = level.events
      .map((event) => ({ event, spawnAt: event.type === 'gates' || event.type === 'crate' || event.type === 'obstacle' ? event.at - travel : event.at }))
      .sort((a, b) => a.spawnAt - b.spawnAt);
    this.gridHead.fill(-1);
    this.spawnDue();
  }

  /** 0–1: jak daleko je hráč v levelu (bez bosse). */
  get progress(): number {
    if (this.level.endless) return Math.min(1, (this.time % ENDLESS_CYCLE) / (ENDLESS_CYCLE - 5));
    return Math.min(1, this.time / this.level.duration);
  }

  get meters(): number {
    return Math.floor(this.time * this.level.scrollSpeed);
  }

  get unitCount(): number {
    return Math.min(this.soldiers, this.units.medic + this.units.sniper + this.units.flamer);
  }

  /** Běžní vojáci stojí v obdélníku, specialisté v řadě před nimi. */
  private get regulars(): number {
    return this.soldiers - this.unitCount;
  }

  private get unitSpacing(): number {
    return Math.min(0.72, ((MAX_COLUMNS - 1) * SOLDIER_SPACING) / Math.max(1, this.unitCount - 1));
  }

  get columns(): number {
    return Math.max(1, Math.min(MAX_COLUMNS, Math.ceil(Math.sqrt(this.regulars * 1.15))));
  }

  get halfWidth(): number {
    return Math.max((this.columns - 1) * SOLDIER_SPACING, (this.unitCount - 1) * this.unitSpacing) / 2;
  }

  get rows(): number {
    return Math.max(1, Math.ceil(this.regulars / this.columns));
  }

  get damageMultiplier(): number {
    return this.damageMod * (1 + this.upgrades.damage * 0.08) * (this.powers.rage > 0 ? 2 : 1);
  }

  get rateMultiplier(): number {
    return this.rateMod * (1 + this.upgrades.rate * 0.05);
  }

  /** Pozice vojáka ve formaci relativně ke středu čety. */
  slot(index: number, out: { x: number; z: number }): { x: number; z: number } {
    const units = this.unitCount;
    if (index < units) {
      out.x = (index - (units - 1) / 2) * this.unitSpacing;
      out.z = -0.72;
      return out;
    }
    const cols = this.columns;
    const i = index - units;
    const row = Math.floor(i / cols);
    const inRow = row === this.rows - 1 ? this.regulars - row * cols : cols;
    out.x = (i - row * cols - (inRow - 1) / 2) * SOLDIER_SPACING + (row % 2 ? 0.08 : -0.08);
    out.z = row * SOLDIER_SPACING;
    return out;
  }

  /** Přeživší nepřátelé po hordách, od nejstarší. */
  hordes(): Horde[] {
    const found = new Map<number, Horde>();
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const h = found.get(e.horde);
      if (!h) found.set(e.horde, { id: e.horde, count: 1, x: e.x, back: e.z });
      else {
        h.count++;
        h.x += (e.x - h.x) / h.count;
        h.back = Math.min(h.back, e.z);
      }
    }
    return [...found.values()].sort((a, b) => a.id - b.id);
  }

  /** Speciální role vojáka podle pořadí ve formaci (první řada). */
  unitAt(index: number): UnitId | null {
    let from = 0;
    for (const id of UNIT_ORDER) {
      from += this.units[id];
      if (index < from) return id;
    }
    return null;
  }

  canUse(id: AbilityId): boolean {
    return this.state === 'running' && this.energy >= ABILITIES[id].cost;
  }

  useAbility(id: AbilityId): boolean {
    if (!this.canUse(id)) return false;
    this.energy -= ABILITIES[id].cost;
    this.events.push({ t: 'ability', ability: id });
    if (id === 'airstrike') this.airstrike();
    else this.powers.freeze = Math.max(this.powers.freeze, POWERS.freeze.duration);
    return true;
  }

  step(dt: number): void {
    if (this.state !== 'running') return;
    this.time += dt;
    for (const id of Object.keys(this.powers) as PowerId[]) this.powers[id] = Math.max(0, this.powers[id] - dt);

    this.comboLeft -= dt;
    if (this.comboLeft <= 0) this.combo = 0;
    this.spawnDue();
    this.moveSquad(dt);
    this.moveItems(dt);
    this.moveEnemies(dt);
    this.updateBoss(dt);
    this.updateHazards(dt);
    this.buildGrid();
    this.fire(dt);
    this.useUnits(dt);
    this.moveBullets(dt);
    this.removeDead();
    this.checkEnd();
  }

  // ---------- Spawn ----------

  private spawnDue(): void {
    while (this.nextEvent < this.timeline.length && this.timeline[this.nextEvent].spawnAt <= this.time) {
      const { event, spawnAt } = this.timeline[this.nextEvent++];
      const head = this.time - spawnAt;
      switch (event.type) {
        case 'wave':
          this.spawnWave(event, head);
          if (!this.level.boss && event.at > this.level.duration && event.at < this.level.duration + 2) this.events.push({ t: 'finalWave' });
          break;
        case 'gates':
          this.spawnGates(event.gates, event.stepCost, SPAWN_Z + head * this.level.scrollSpeed);
          break;
        case 'crate':
          this.crates.push({
            id: this.ids++, x: RIGHT_LANE_X, z: SPAWN_Z + head * this.level.scrollSpeed,
            hp: event.hp, maxHp: event.hp, reward: event.reward, hitAt: -9,
          });
          break;
        case 'obstacle':
          this.obstacles.push({ id: this.ids++, kind: event.kind, x: event.x, z: SPAWN_Z + head * this.level.scrollSpeed, size: event.size, length: event.length, warned: false });
          break;
        case 'boss': {
          const w = WEAPONS[this.weapon];
          // Skutečná síla proti jednomu cíli drží délku souboje v rozumných mezích.
          const dps = this.soldiers * w.damage * w.rate * w.pellets * this.damageMultiplier * this.rateMultiplier;
          const hp = Math.min(Math.sqrt(event.hp * dps * event.seconds), dps * event.seconds * 1.25) * this.ease;
          this.boss = {
            ...this.makeEnemy(event.enemy, LEFT_LANE_X * 0.6, SPAWN_Z, 1),
            type: event.enemy, hp, maxHp: hp, name: event.name, minionHpScale: event.minionHpScale,
            mode: 'enter', attackIn: 2.2, summonIn: 5.5, age: 0,
            skills: event.skills, skillIn: 4.2, skillIndex: 0, attackedAt: -9,
            shield: 0, maxShield: 0, shieldLeft: 0, dash: null, beams: 0, beamIn: 0,
          };
          this.events.push({ t: 'boss', name: event.name });
          break;
        }
      }
    }
  }

  /**
   * Vyrovnává rozdíl mezi četou, jakou čekal generátor, a tou skutečnou.
   * Silnější hráč má pořád výhodu, slabší dostane šanci se zvednout.
   */
  private tune(planned: number, weak: number, strong: number): number {
    const ratio = Math.max(0.05, (this.soldiers * this.soldierPower) / planned);
    // V nekonečném režimu drží nepřátelé krok s četou úplně, jinak by silná četa nikdy nepadla.
    if (this.level.endless) return ratio;
    return Math.pow(ratio, ratio < 1 ? weak : strong);
  }

  private spawnGates(specs: GateSpec[], stepCost: number, z: number): void {
    const group = this.ids++;
    const width = specs.length > 1 ? LANE_WIDTH / 2 - 0.1 : specs[0].sway ? 2.7 : LANE_WIDTH - 0.8;
    specs.forEach((spec, i) => {
      const x = specs.length === 1 ? RIGHT_LANE_X : RIGHT_LANE_X + (i - 0.5) * (LANE_WIDTH / 2);
      this.gates.push({ ...spec, id: this.ids++, group, x, z, width, stepCost, charge: 0, hitAt: -9, sway: spec.sway ?? 0, baseX: x });
    });
  }

  private makeEnemy(type: EnemyId, x: number, z: number, hpScale: number): Enemy {
    const def = ENEMIES[type];
    const hp = def.hp * hpScale;
    return {
      id: this.ids++, type, x, z, hp, maxHp: hp, radius: def.radius,
      speed: def.speed * this.rng.range(0.85, 1.15), vx: 0, hitAt: -9, phase: this.rng.next() * Math.PI * 2, horde: this.horde, energy: 0,
    };
  }

  private spawnWave(event: Extract<LevelEvent, { type: 'wave' }>, head: number): void {
    this.horde++;
    const center = event.lane === 'left' ? LEFT_LANE_X : event.lane === 'right' ? RIGHT_LANE_X : 0;
    const width = event.lane === 'both' ? ROAD_HALF * 2 - 1.2 : LANE_WIDTH;
    const hpScale = event.hpScale * this.tune(event.power, 0.85, 0.5) * this.ease;
    const energy = HORDE_ENERGY / event.groups.reduce((n, g) => n + g.count, 0);
    // Odolnější typy jdou uprostřed hordy, běžci vepředu.
    for (const group of event.groups) {
      const def = ENEMIES[group.enemy];
      const spacing = def.radius * 2.15;
      const perRow = Math.max(1, Math.floor(width / spacing));
      const back = group.enemy === 'zombie' ? 0 : group.enemy === 'runner' ? 1 : -3;
      for (let i = 0; i < group.count && this.enemies.length < MAX_ENEMIES; i++) {
        const row = Math.floor(i / perRow);
        const inRow = Math.min(perRow, group.count - row * perRow);
        const x = center + ((i % perRow) - (inRow - 1) / 2) * spacing + this.rng.range(-0.18, 0.18);
        const z = SPAWN_Z + back - row * spacing * 0.95 + this.rng.range(-0.3, 0.3) + head * (this.level.scrollSpeed + def.speed);
        const e = this.makeEnemy(group.enemy, x, Math.min(z, -24), hpScale);
        e.energy = energy;
        this.enemies.push(e);
      }
    }
  }

  // ---------- Pohyb ----------

  /** Kam až smí střed čety; zúžení silnice hranici plynule posune. */
  bounds(): [number, number] {
    const edge = { left: -ROAD_HALF, right: ROAD_HALF };
    for (const o of this.obstacles) {
      if (o.kind !== 'narrow' || o.z < -4.5 || o.z - o.length > this.rows * SOLDIER_SPACING) continue;
      const near = Math.min(1, (o.z + 4.5) / 3.8);
      if (o.x > 0) edge.right = Math.min(edge.right, ROAD_HALF + (o.x - o.size - ROAD_HALF) * near);
      else edge.left = Math.max(edge.left, -ROAD_HALF + (o.x + o.size + ROAD_HALF) * near);
    }
    const center = (edge.left + edge.right) / 2;
    const reach = Math.max(0.4, (edge.right - edge.left) / 2 - 0.35 - this.halfWidth);
    return [center - reach, center + reach];
  }

  private moveSquad(dt: number): void {
    const [min, max] = this.bounds();
    const goal = Math.max(min, Math.min(max, this.targetX));
    const step = 15 * dt;
    this.x += Math.max(-step, Math.min(step, (goal - this.x) * Math.min(1, dt * 18)));
  }

  private moveItems(dt: number): void {
    const dz = this.level.scrollSpeed * dt;
    const usedGroups = new Set<number>();
    for (const gate of this.gates) {
      gate.z += dz;
      if (gate.sway) gate.x = gate.baseX + Math.sin(this.time * 1.7 + gate.id) * gate.sway;
      if (gate.z >= 0 && gate.z - dz < 0 && !usedGroups.has(gate.group) && Math.abs(gate.x - this.x) <= gate.width / 2 + 0.12) {
        usedGroups.add(gate.group);
        this.applyGate(gate);
      }
    }
    this.gates = this.gates.filter((g) => g.z < DESPAWN_Z && !usedGroups.has(g.group));

    for (const crate of this.crates) {
      crate.z += dz;
      if (crate.z >= -0.4 && crate.hp > 0 && crate.z < this.rows * SOLDIER_SPACING && Math.abs(crate.x - this.x) < this.halfWidth + 0.75) {
        crate.hp = 0;
        crate.z = DESPAWN_Z + 1;
        this.events.push({ t: 'crush', x: crate.x, z: 0 });
        this.loseSoldiers(2 + Math.ceil(this.soldiers * 0.08), crate.x, 0);
      }
    }
    this.crates = this.crates.filter((c) => c.z < DESPAWN_Z && c.hp > 0);
    this.moveObstacles(dz);
  }

  private moveObstacles(dz: number): void {
    const gone = new Set<number>();
    for (const o of this.obstacles) {
      o.z += dz;
      if (!this.warned.has(o.kind) && o.z > -34) {
        this.warned.add(o.kind);
        this.events.push({ t: 'warn', kind: o.kind });
      }
      if (o.kind === 'narrow') continue;
      if (o.kind === 'mine') {
        if (this.stepsOn(o)) {
          gone.add(o.id);
          this.detonate(o);
        }
      } else if (o.z > -0.4 && o.z - o.length < this.rows * SOLDIER_SPACING) {
        const hit = this.standing((x, z) => Math.abs(x - o.x) < o.size + 0.12 && z < o.z + 0.4 && z > o.z - o.length);
        if (!hit) continue;
        // Náraz zátaras rozbije, ale odnese to každý, kdo stál v cestě.
        gone.add(o.id);
        const inWay = this.standing((x) => Math.abs(x - o.x) < o.size + 0.12);
        this.events.push({ t: 'crush', x: o.x, z: Math.max(0, o.z - 0.5) });
        this.loseSoldiers(Math.min(inWay, Math.max(3, Math.ceil(this.soldiers * 0.28))), Math.max(this.x - this.halfWidth, Math.min(this.x + this.halfWidth, o.x)), 0);
      }
      if (this.state !== 'running') return;
    }
    this.obstacles = this.obstacles.filter((o) => !gone.has(o.id) && o.z - o.length < DESPAWN_Z);
  }

  /** Kolik vojáků stojí na místech, která vyhovují podmínce. */
  private standing(test: (x: number, z: number) => boolean): number {
    const p = { x: 0, z: 0 };
    let count = 0;
    for (let i = 0; i < this.soldiers; i++) {
      this.slot(i, p);
      if (test(this.x + p.x, p.z)) count++;
    }
    return count;
  }

  private stepsOn(mine: Obstacle): boolean {
    const z = mine.z - mine.size;
    if (z > -1.5 && this.standing((sx, sz) => Math.hypot(sx - mine.x, sz - z) < mine.size + 0.12)) return true;
    return z > -40 && this.enemies.some((e) => e.hp > 0 && Math.hypot(e.x - mine.x, e.z - z) < mine.size + e.radius * 0.6);
  }

  /** Mina nerozlišuje: vezme kus čety i kus hordy. */
  private detonate(mine: Obstacle): void {
    const { x } = mine;
    const z = mine.z - mine.size;
    this.events.push({ t: 'mine', x, z }, { t: 'explosion', x, z, radius: 2.3 });
    for (const e of this.enemies) if (e.hp > 0 && Math.hypot(e.x - x, e.z - z) < 2.3 + e.radius) this.damage(e, e.maxHp * (e.radius > 0.7 ? 0.35 : 1.2), null);
    const hit = this.standing((sx, sz) => Math.hypot(sx - x, sz - z) < 1.7);
    this.loseSoldiers(Math.min(hit, Math.max(3, Math.ceil(this.soldiers * 0.2))), x, Math.max(0, z));
  }

  /** Horda se překážkám vyhýbá, jen miny nevidí. */
  private steer(e: Enemy, dt: number): void {
    for (const o of this.obstacles) {
      if (o.kind === 'mine' || e.z > o.z + 0.6 || e.z < o.z - o.length - 2.5) continue;
      const need = o.size + e.radius + 0.1 - Math.abs(e.x - o.x);
      if (need <= 0) continue;
      // U zúžení vede cesta jen ke středu silnice.
      const side = o.kind === 'narrow' ? -Math.sign(o.x) : Math.sign(e.x - o.x) || 1;
      e.x += side * Math.min(need, 7 * dt);
    }
  }

  private moveEnemies(dt: number): void {
    const frozen = this.powers.freeze > 0 ? 0.25 : 1;
    const front = -0.35;
    const list = this.enemies;
    this.separate(dt);
    for (const e of list) {
      e.z += (this.level.scrollSpeed + e.speed) * dt * frozen;
      // Kousek před četou se horda začne stáčet přímo na hráče.
      if (e.z > -15) {
        const reach = this.halfWidth * 0.8;
        const goal = Math.max(this.x - reach, Math.min(this.x + reach, e.x));
        const pull = e.z > -6 ? 7 : 3.6;
        e.x += Math.max(-pull * dt, Math.min(pull * dt, goal - e.x)) * frozen;
      }
      e.x = Math.max(-ROAD_HALF + 0.3, Math.min(ROAD_HALF - 0.3, e.x + e.vx * dt));
      e.vx *= Math.max(0, 1 - dt * 8);
      if (this.obstacles.length) this.steer(e, dt);

      if (e.z + e.radius > front && e.z < this.rows * SOLDIER_SPACING && Math.abs(e.x - this.x) < this.halfWidth + e.radius + 0.25) {
        const def = ENEMIES[e.type];
        e.hp = 0;
        this.kill(e, false);
        this.loseSoldiers(def.bite, e.x, Math.max(0, e.z));
        if (this.state !== 'running') return;
      }
    }
  }

  /** Lehké odstrkování sousedů, aby horda držela tvar davu. */
  private separate(dt: number): void {
    const list = this.enemies;
    const order = this.sorted;
    order.length = list.length;
    for (let i = 0; i < list.length; i++) order[i] = i;
    order.sort((a, b) => list[a].z - list[b].z);
    for (let i = 0; i < order.length; i++) {
      const a = list[order[i]];
      for (let j = i + 1; j < order.length; j++) {
        const b = list[order[j]];
        const dz = b.z - a.z;
        const min = a.radius + b.radius;
        if (dz > min) break;
        const dx = b.x - a.x;
        if (Math.abs(dx) >= min) continue;
        const d = Math.hypot(dx, dz) || 0.01;
        if (d >= min) continue;
        const push = ((min - d) / min) * 26 * dt;
        const side = dx === 0 ? (a.id & 1 ? 1 : -1) : Math.sign(dx);
        a.vx -= side * push;
        b.vx += side * push;
        const pz = ((min - d) * 0.5 * (dz / d)) * Math.min(1, dt * 8);
        a.z -= pz;
        b.z += pz;
      }
    }
  }

  // ---------- Boss ----------

  private updateBoss(dt: number): void {
    const boss = this.boss;
    if (!boss) return;
    const frozen = this.powers.freeze > 0 ? 0.3 : 1;
    const big = boss.type === 'boss';
    boss.age += dt;
    if (boss.mode === 'enter') {
      boss.z += (this.level.scrollSpeed + 5) * dt * frozen;
      if (boss.z >= -19) boss.mode = 'hold';
      return;
    }
    if (boss.mode === 'rush') {
      boss.z += 2.4 * dt * frozen;
      boss.x += Math.max(-2 * dt, Math.min(2 * dt, this.x - boss.x)) * frozen;
      if (boss.z > -boss.radius) this.loseSoldiers(MAX_SOLDIERS, this.x, 0, true);
      return;
    }

    if (boss.dash) this.moveDash(boss, dt * frozen);
    else {
      boss.x += (Math.sin(boss.age * 0.55) * 3.4 - 1 - boss.x) * Math.min(1, dt * 0.9) * frozen;
      boss.z += 0.12 * dt * frozen;
      if (boss.age > (big ? 52 : 42)) {
        boss.mode = 'rush';
        return;
      }
    }

    if (boss.shield > 0) {
      boss.shieldLeft -= dt * frozen;
      if (boss.shieldLeft <= 0) {
        // Nerozstřelený štít se rozletí do ledových střepů.
        boss.shield = 0;
        for (let i = -1; i <= 1; i++) this.addHazard({ kind: 'ice', shape: 'circle', x: this.clampX(this.x + i * 3.1), z: 0.7, size: 1.6, total: 1.3 + Math.abs(i) * 0.2, cap: 0.2 });
      }
    }
    if (boss.beams > 0) {
      boss.beamIn -= dt * frozen;
      if (boss.beamIn <= 0) {
        boss.beams--;
        boss.beamIn = 0.62;
        boss.attackedAt = this.time;
        this.addHazard({ kind: 'beam', shape: 'strip', x: this.clampX(this.x), z: 0, size: 0.95, total: 1.05, linger: 0.3, cap: 0.16 });
      }
    }

    boss.skillIn -= dt * frozen;
    if (boss.skills.length && boss.skillIn <= 0 && !boss.dash && boss.beams === 0) {
      boss.skillIn = big ? 8.5 : 11;
      boss.attackIn = Math.max(boss.attackIn, 3.6);
      this.useSkill(boss, boss.skills[boss.skillIndex++ % boss.skills.length], big);
    }

    boss.attackIn -= dt * frozen;
    if (boss.attackIn <= 0 && !boss.dash) {
      boss.attackIn = big ? 3.4 : 3.8;
      boss.attackedAt = this.time;
      const hits = big && boss.hp < boss.maxHp * 0.5 ? 2 : 1;
      for (let i = 0; i < hits; i++) {
        const x = i === 0 ? this.x : this.x + (this.x > 0 ? -4 : 4);
        this.addHazard({ kind: 'rock', shape: 'circle', x: this.clampX(x), z: 0.8, size: big ? 2.1 : 1.8, total: 1.35 + i * 0.25, cap: 0.34 });
      }
    }

    boss.summonIn -= dt * frozen;
    if (boss.summonIn <= 0) {
      boss.summonIn = big ? 8 : 9;
      this.summon(boss, big ? 11 : 8, 2.4, 1.5);
      this.events.push({ t: 'summon' });
    }
  }

  private clampX(x: number): number {
    return Math.max(-4.8, Math.min(4.8, x));
  }

  private summon(boss: Boss, count: number, spread: number, maxSpeed: number): void {
    this.horde++;
    for (let i = 0; i < count && this.enemies.length < MAX_ENEMIES; i++) {
      const type: EnemyId = i % 4 === 0 ? 'zombie' : 'runner';
      const e = this.makeEnemy(type, boss.x + this.rng.range(-spread, spread), boss.z - 5 - this.rng.range(0, 4), boss.minionHpScale);
      e.x = Math.max(-ROAD_HALF + 0.4, Math.min(ROAD_HALF - 0.4, e.x));
      e.energy = SUMMON_ENERGY / count;
      e.speed = Math.min(e.speed, maxSpeed);
      this.enemies.push(e);
    }
  }

  private useSkill(boss: Boss, skill: BossSkill, big: boolean): void {
    boss.attackedAt = this.time;
    this.events.push({ t: 'skill', skill });
    switch (skill) {
      case 'swarm':
        this.summon(boss, big ? 24 : 14, 6, 2.2);
        break;
      case 'charge': {
        const x = this.clampX(this.x);
        boss.dash = { phase: 'aim', left: 1.05, x, homeZ: boss.z };
        this.addHazard({ kind: 'charge', shape: 'strip', x, z: 0, size: boss.radius + 0.15, total: 1.4, cap: 0.38 });
        break;
      }
      case 'quake': {
        // Bezpečná mezera je vždy o kus širší než četa a nikdy ne přímo pod ní.
        const gap = this.halfWidth + 1;
        const limit = ROAD_HALF - gap;
        let x = this.rng.range(-limit, limit);
        if (Math.abs(x - this.x) < 2) x = this.x > 0 ? Math.max(-limit, this.x - 3.5) : Math.min(limit, this.x + 3.5);
        const edge = ROAD_HALF + 0.4;
        for (const [from, to] of [[-edge, x - gap], [x + gap, edge]]) {
          if (to - from > 0.3) this.addHazard({ kind: 'quake', shape: 'strip', x: (from + to) / 2, z: 0, size: (to - from) / 2, total: 1.9, cap: 0.3 });
        }
        break;
      }
      case 'shield':
        boss.shield = boss.maxShield = boss.maxHp * 0.09;
        boss.shieldLeft = 6;
        break;
      case 'beams':
        boss.beams = big ? 5 : 3;
        boss.beamIn = 0.3;
        break;
      case 'poison': {
        // Louže dopadnou před četu a silnice je přiveze; volná strana se střídá.
        const first = this.x > 0 ? 1 : -1;
        for (let row = 0; row < 3; row++) {
          const side = row % 2 ? -first : first;
          for (const x of [1.55, 4.55]) {
            this.addHazard({ kind: 'poison', shape: 'circle', x: x * side, z: -9 - row * 8.5, size: 1.65, total: 0.7 + row * 0.15, linger: 9, cap: 0.07 });
          }
        }
        break;
      }
    }
  }

  private moveDash(boss: Boss, dt: number): void {
    const d = boss.dash!;
    d.left -= dt;
    if (d.phase === 'aim') {
      boss.x += (d.x - boss.x) * Math.min(1, dt * 6);
      if (d.left <= 0) boss.dash = { ...d, phase: 'out', left: 0.42 };
    } else if (d.phase === 'out') {
      boss.x += (d.x - boss.x) * Math.min(1, dt * 12);
      boss.z += ((2 - d.homeZ) / 0.42) * dt;
      if (d.left <= 0) boss.dash = { ...d, phase: 'back', left: 1.6 };
    } else {
      boss.z = Math.max(d.homeZ, boss.z - ((2 - d.homeZ) / 1.5) * dt);
      if (d.left <= 0 || boss.z <= d.homeZ) {
        boss.z = d.homeZ;
        boss.dash = null;
      }
    }
  }

  private addHazard(h: Omit<Hazard, 'id' | 'left' | 'linger' | 'tick'> & { linger?: number }): void {
    this.hazards.push({ linger: 0, ...h, id: this.ids++, left: h.total, tick: 0 });
  }

  /** Kolik vojáků stojí v zásahu. */
  private caught(h: Hazard): number {
    const p = { x: 0, z: 0 };
    let hit = 0;
    for (let i = 0; i < this.soldiers; i++) {
      this.slot(i, p);
      const dx = p.x + this.x - h.x;
      if (h.shape === 'strip' ? Math.abs(dx) < h.size : Math.hypot(dx, p.z - h.z) < h.size) hit++;
    }
    return hit;
  }

  private updateHazards(dt: number): void {
    for (const h of this.hazards) {
      const waiting = h.left > 0;
      h.left -= dt;
      if (h.kind === 'poison') h.z += this.level.scrollSpeed * dt;
      if (h.left > 0) continue;
      if (waiting) {
        this.events.push({ t: 'strike', kind: h.kind, shape: h.shape, x: h.x, z: h.z, size: h.size });
        if (h.kind === 'poison') continue;
      } else {
        h.linger -= dt;
        if (h.kind !== 'poison') continue;
        h.tick -= dt;
        if (h.tick > 0) continue;
      }
      const hit = this.caught(h);
      // Velká četa přijde jen o část, aby jedna rána nerozhodla celý level.
      if (hit) {
        h.tick = 0.3;
        this.loseSoldiers(Math.min(hit, Math.max(h.kind === 'poison' ? 1 : 3, Math.ceil(this.soldiers * h.cap))), h.shape === 'strip' ? this.x : h.x, Math.max(0, h.z));
      }
      if (this.state !== 'running') return;
    }
    this.hazards = this.hazards.filter((h) => h.left > 0 || (h.linger > 0 && h.z < DESPAWN_Z));
  }

  // ---------- Střelba ----------

  private fire(dt: number): void {
    const w = WEAPONS[this.weapon];
    const wanted = this.soldiers * w.rate * this.rateMultiplier;
    const limit = MAX_SHOTS_PER_SECOND[w.id] / (w.pellets * this.multishot);
    const rate = Math.min(wanted, limit);
    const damage = w.damage * this.damageMultiplier * (wanted / rate);
    this.fireAcc = Math.min(this.fireAcc + rate * dt, 40);
    const p = { x: 0, z: 0 };
    while (this.fireAcc >= 1) {
      this.fireAcc--;
      // Prvočíselný krok rozhodí výstřely po celé četě.
      this.fireIndex = (this.fireIndex + 37) % this.soldiers;
      this.slot(this.fireIndex, p);
      const x = this.x + p.x + 0.2;
      const z = p.z - 0.55;
      const lanes = this.multishot;
      for (let m = 0; m < lanes; m++) {
        const offset = (m - (lanes - 1) / 2) * 0.24;
        for (let k = 0; k < w.pellets; k++) {
          const fan = w.pellets > 1 ? (k / (w.pellets - 1) - 0.5) * 2 * w.spread : 0;
          const angle = fan + (this.rng.next() - 0.5) * 2 * (w.pellets > 1 ? 0.03 : w.spread);
          this.spawnBullet(x + offset, z, angle, w.id, damage * (lanes > 1 ? 0.7 : 1));
        }
      }
      this.events.push({ t: 'shot', x, z, weapon: w.id });
    }
  }

  /** Palebná síla jednoho běžného vojáka se všemi bonusy. */
  private get soldierPower(): number {
    return weaponDps(this.weapon) * this.damageMultiplier * this.rateMultiplier;
  }

  private useUnits(dt: number): void {
    const { medic, sniper, flamer } = this.units;
    const p = { x: 0, z: 0 };

    this.healAcc = medic && this.wounded >= 1 ? this.healAcc + dt * medic * unitBoost('medic', this.training.medic) : 0;
    if (this.healAcc >= MEDIC_EVERY && this.soldiers < MAX_SOLDIERS) {
      this.healAcc -= MEDIC_EVERY;
      this.wounded--;
      this.soldiers++;
      this.slot(flamer + sniper, p);
      this.events.push({ t: 'heal', x: this.x + p.x, z: p.z });
    }

    this.snipeAcc = Math.min(this.snipeAcc + dt * sniper, SNIPER_EVERY * 2);
    if (sniper && this.snipeAcc >= SNIPER_EVERY) {
      let target: Enemy | null = this.boss && this.boss.mode !== 'enter' ? this.boss : null;
      if (!target) for (const e of this.enemies) if (e.hp > 0 && e.z > -46 && e.z < 0 && (!target || e.hp > target.hp || (e.hp === target.hp && e.z > target.z))) target = e;
      if (target) {
        this.snipeAcc -= SNIPER_EVERY;
        this.slot(flamer + (this.fireIndex % sniper), p);
        this.events.push({ t: 'snipe', x: this.x + p.x, z: p.z - 0.6, tx: target.x, tz: target.z });
        this.damage(target, this.soldierPower * SNIPER_POWER * unitBoost('sniper', this.training.sniper), null);
      }
    }

    if (!flamer) return;
    this.flameAcc += dt;
    if (this.flameAcc < 0.12) return;
    const damage = this.soldierPower * FLAMER_POWER * unitBoost('flamer', this.training.flamer) * this.flameAcc;
    this.flameAcc = 0;
    for (let i = 0; i < flamer; i++) {
      this.slot(i, p);
      const x = this.x + p.x;
      const inFlame = (e: Enemy) => {
        const ahead = p.z - e.z;
        return ahead > -0.5 && ahead < FLAMER_RANGE + e.radius && Math.abs(e.x - x) < 0.7 + ahead * 0.14 + e.radius;
      };
      const burning = this.enemies.filter((e) => e.hp > 0 && inFlame(e));
      for (const e of burning) if (e.hp > 0) this.damage(e, damage, null);
      if (this.boss && this.boss.hp > 0 && inFlame(this.boss)) this.damage(this.boss, damage, null);
    }
  }

  private spawnBullet(x: number, z: number, angle: number, weapon: WeaponId, damage: number): void {
    if (this.bullets.length >= MAX_BULLETS) return;
    const w = WEAPONS[weapon];
    const b = this.bulletPool.pop() ?? { x: 0, z: 0, vx: 0, vz: 0, damage: 0, left: 0, pierce: 0, splash: 0, weapon, hits: [] };
    b.x = x;
    b.z = z;
    b.vx = Math.sin(angle) * w.speed;
    b.vz = -Math.cos(angle) * w.speed;
    b.damage = damage;
    b.left = w.range / w.speed;
    b.pierce = w.pierce + this.pierceBonus;
    b.splash = w.splash;
    b.weapon = weapon;
    b.hits.length = 0;
    this.bullets.push(b);
  }

  private buildGrid(): void {
    this.gridHead.fill(-1);
    for (let i = 0; i < this.enemies.length; i++) {
      const c = this.cell(this.enemies[i].x, this.enemies[i].z);
      this.gridNext[i] = this.gridHead[c];
      this.gridHead[c] = i;
    }
  }

  private cell(x: number, z: number): number {
    const cx = Math.max(0, Math.min(GRID_X - 1, Math.floor((x - GRID_MIN_X) / CELL)));
    const cz = Math.max(0, Math.min(GRID_Z - 1, Math.floor((z - GRID_MIN_Z) / CELL)));
    return cz * GRID_X + cx;
  }

  private query(x: number, z: number, radius: number, visit: (e: Enemy) => boolean): void {
    const x0 = Math.max(0, Math.floor((x - radius - GRID_MIN_X) / CELL));
    const x1 = Math.min(GRID_X - 1, Math.floor((x + radius - GRID_MIN_X) / CELL));
    const z0 = Math.max(0, Math.floor((z - radius - GRID_MIN_Z) / CELL));
    const z1 = Math.min(GRID_Z - 1, Math.floor((z + radius - GRID_MIN_Z) / CELL));
    for (let cz = z1; cz >= z0; cz--) {
      for (let cx = x0; cx <= x1; cx++) {
        for (let i = this.gridHead[cz * GRID_X + cx]; i >= 0; i = this.gridNext[i]) {
          if (this.enemies[i].hp > 0 && visit(this.enemies[i])) return;
        }
      }
    }
  }

  private moveBullets(dt: number): void {
    const list = this.bullets;
    let write = 0;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const half = Math.abs(b.vz * dt) / 2;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.left -= dt;
      const alive = b.left > 0 && Math.abs(b.x) < ROAD_HALF + 1 && !this.hitItems(b, half) && !this.hitEnemies(b, half);
      if (alive) list[write++] = b;
      else this.bulletPool.push(b);
    }
    list.length = write;
  }

  private hitItems(b: Bullet, half: number): boolean {
    for (const o of this.obstacles) {
      if (o.kind !== 'wreck' || Math.abs(b.x - o.x) > o.size || Math.abs(b.z - o.z + o.length / 2) > half + o.length / 2) continue;
      this.events.push({ t: 'hit', x: b.x, z: o.z, big: false });
      return true;
    }
    for (const gate of this.gates) {
      if (Math.abs(b.z - gate.z) > half + 0.2 || Math.abs(b.x - gate.x) > gate.width / 2) continue;
      gate.hitAt = this.time;
      if (gate.step > 0 && gate.value < gate.max) {
        gate.charge += b.damage;
        while (gate.charge >= gate.stepCost && gate.value < gate.max) {
          gate.charge -= gate.stepCost;
          gate.value = Math.min(gate.max, Math.round((gate.value + gate.step) * 10) / 10);
          this.events.push({ t: 'gateStep', x: gate.x, z: gate.z });
        }
      }
      return true;
    }
    for (const crate of this.crates) {
      if (crate.hp <= 0 || Math.abs(b.z - crate.z) > half + 0.6 || Math.abs(b.x - crate.x) > 0.95) continue;
      crate.hp -= b.damage;
      crate.hitAt = this.time;
      this.events.push({ t: 'hit', x: b.x, z: crate.z + 0.6, big: true });
      if (crate.hp <= 0) this.openCrate(crate);
      return true;
    }
    return false;
  }

  private hitEnemies(b: Bullet, half: number): boolean {
    const boss = this.boss;
    if (boss && boss.hp > 0 && Math.abs(b.z - boss.z) < half + boss.radius * 0.6 && Math.abs(b.x - boss.x) < boss.radius && !b.hits.includes(boss.id)) {
      if (b.splash > 0) this.explode(b);
      else this.damage(boss, b.damage, b);
      if (b.pierce-- <= 0 || b.splash > 0) return true;
      b.hits.push(boss.id);
    }
    let done = false;
    this.query(b.x, b.z, 1 + half, (e) => {
      if (Math.abs(e.x - b.x) > e.radius + 0.08 || Math.abs(e.z - b.z) > e.radius + half || b.hits.includes(e.id)) return false;
      if (b.splash > 0) {
        this.explode(b);
        done = true;
        return true;
      }
      this.damage(e, b.damage, b);
      if (b.pierce-- <= 0) {
        done = true;
        return true;
      }
      b.hits.push(e.id);
      return false;
    });
    return done;
  }

  private explode(b: Bullet): void {
    this.events.push({ t: 'explosion', x: b.x, z: b.z, radius: b.splash });
    this.areaDamage(b.x, b.z, b.splash, b.damage);
  }

  private areaDamage(x: number, z: number, radius: number, damage: number): void {
    const boss = this.boss;
    if (boss && boss.hp > 0 && Math.hypot(boss.x - x, boss.z - z) < radius + boss.radius) this.damage(boss, damage, null);
    const targets: Enemy[] = [];
    this.query(x, z, radius + 1, (e) => {
      if (Math.hypot(e.x - x, e.z - z) < radius + e.radius) targets.push(e);
      return false;
    });
    for (const e of targets) if (e.hp > 0) this.damage(e, damage, null);
  }

  private damage(e: Enemy, amount: number, bullet: Bullet | null): void {
    e.hitAt = this.time;
    const boss = e === this.boss ? this.boss : null;
    if (boss && boss.shield > 0) {
      boss.shield -= amount;
      if (boss.shield <= 0) {
        boss.shield = 0;
        this.events.push({ t: 'shieldBroken', x: boss.x, z: boss.z });
      }
      if (bullet) this.events.push({ t: 'hit', x: bullet.x, z: e.z + e.radius * 0.7, big: true });
      return;
    }
    e.hp -= amount;
    if (bullet) this.events.push({ t: 'hit', x: bullet.x, z: e.z + e.radius * 0.7, big: e.radius > 0.7 });
    if (e.hp <= 0) this.kill(e, true);
  }

  private kill(e: Enemy, byPlayer: boolean): void {
    this.events.push({ t: 'kill', enemy: e.type, x: e.x, z: e.z, phase: e.phase, byPlayer });
    if (!byPlayer) return;
    this.kills++;
    this.energy = Math.min(100, this.energy + e.energy);
    this.combo++;
    this.comboLeft = COMBO_WINDOW;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    if (COMBO_STEPS.includes(this.combo)) {
      this.coins += this.combo * 0.1 * (1 + this.upgrades.coins * 0.1);
      this.events.push({ t: 'combo', count: this.combo });
    }
    this.coins += ENEMIES[e.type].coins * 0.3 * (1 + this.upgrades.coins * 0.1);
    if (e.type === 'exploder') {
      this.events.push({ t: 'explosion', x: e.x, z: e.z, radius: 2.2 });
      this.areaDamage(e.x, e.z, 2.2, e.maxHp * 1.2);
    }
  }

  private removeDead(): void {
    let write = 0;
    for (const e of this.enemies) if (e.hp > 0 && e.z < DESPAWN_Z) this.enemies[write++] = e;
    this.enemies.length = write;
    // Výbuchy hledají cíle i mimo střelbu, mřížka proto musí odpovídat zbylým nepřátelům.
    this.buildGrid();
    this.settleBoss();
  }

  private settleBoss(): void {
    if (this.boss && this.boss.hp <= 0) {
      this.boss = null;
      this.hazards = [];
      // S bossem padne i zbytek jeho hordy.
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        e.hp = 0;
        this.kill(e, true);
      }
      this.enemies.length = 0;
      this.buildGrid();
    }
  }

  // ---------- Bonusy ----------

  private applyGate(gate: Gate): void {
    // Ztráty až nakonec, aby riskantní brána nejdřív dala, co slibuje.
    this.applyEffect(gate.kind, gate.value, gate.x);
    if (gate.extra) this.applyEffect(gate.extra.kind, gate.extra.value, gate.x);
    this.events.push({ t: 'gate', kind: gate.kind, value: gate.value, extra: gate.extra, hidden: !!gate.hidden, good: gate.value >= 0, x: gate.x });
  }

  private applyEffect(kind: GateKind, v: number, x: number): void {
    switch (kind) {
      case 'soldiers':
        if (v >= 0) this.addSoldiers(v);
        else this.loseSoldiers(Math.min(-v, this.soldiers - 1), x, 0, true);
        break;
      case 'multiply':
        this.addSoldiers(Math.round(this.soldiers * (v - 1)));
        break;
      case 'damage':
        this.damageMod = Math.max(0.4, this.damageMod + v / 100);
        break;
      case 'rate':
        this.rateMod = Math.max(0.4, this.rateMod + v / 100);
        break;
      case 'pierce':
        this.pierceBonus += v;
        break;
      case 'multishot':
        this.multishot = Math.min(3, this.multishot + v);
        break;
    }
  }

  private openCrate(crate: Crate): void {
    this.applyReward(crate.reward);
    this.events.push({ t: 'crate', reward: crate.reward, x: crate.x, z: crate.z });
  }

  private applyReward(reward: Reward): void {
    if (reward.type === 'soldiers') {
      this.addSoldiers(reward.count);
    } else if (reward.type === 'unit') {
      // Když je specialistů dost, přijde místo nich posila.
      if (this.units[reward.unit] < UNITS[reward.unit].max) {
        this.units[reward.unit]++;
        this.addSoldiers(1);
      } else this.addSoldiers(4);
    } else if (reward.type === 'weapon') {
      if (WEAPONS[reward.weapon].tier > WEAPONS[this.weapon].tier) this.weapon = reward.weapon;
      else this.damageMod += 0.2;
    } else if (reward.power === 'airstrike') {
      this.airstrike();
    } else {
      this.powers[reward.power] = POWERS[reward.power].duration;
    }
  }

  private airstrike(): void {
    for (const e of this.enemies) {
      if (e.z < -45 || e.hp <= 0) continue;
      if (this.rng.chance(0.25)) this.events.push({ t: 'explosion', x: e.x, z: e.z, radius: 2.4 });
      this.damage(e, Math.max(e.maxHp * 0.7, 60 * this.damageMultiplier), null);
    }
    if (this.boss && this.boss.mode !== 'enter') {
      this.events.push({ t: 'explosion', x: this.boss.x, z: this.boss.z, radius: 3.5 });
      this.damage(this.boss, this.boss.maxHp * 0.1, null);
    }
  }

  private addSoldiers(count: number): void {
    const before = this.soldiers;
    this.soldiers = Math.min(MAX_SOLDIERS, before + count);
    const over = before + count - this.soldiers;
    // Plná četa: nadbyteční vojáci se promění v poškození.
    if (over > 0) this.damageMod += over * 0.01;
    this.peakSoldiers = Math.max(this.peakSoldiers, this.soldiers);
    if (count > 0) this.events.push({ t: 'soldiersGained', count });
  }

  private loseSoldiers(count: number, x: number, z: number, ignoreShield = false): void {
    if (count <= 0 || (this.powers.shield > 0 && !ignoreShield)) return;
    const lost = Math.min(count, this.soldiers);
    this.soldiers -= lost;
    this.combo = 0;
    this.wounded = Math.min(30, this.wounded + lost * 0.6);
    // Běžní vojáci kryjí specialisty, ti padnou až jako poslední.
    for (const id of UNIT_ORDER) {
      let units = 0;
      for (const u of UNIT_ORDER) units += this.units[u];
      this.units[id] -= Math.min(this.units[id], Math.max(0, units - this.soldiers));
    }
    this.events.push({ t: 'soldierLost', x, z, count: lost });
    if (this.soldiers <= 0) this.finish(false);
  }

  private checkEnd(): void {
    if (this.state !== 'running' || this.boss || this.enemies.length) return;
    if (this.time < this.level.duration) return;
    for (let i = this.nextEvent; i < this.timeline.length; i++) {
      const type = this.timeline[i].event.type;
      if (type === 'wave' || type === 'boss') return;
    }
    this.finish(true);
  }

  private finish(won: boolean): void {
    this.state = won ? 'won' : 'lost';
    if (this.level.endless) this.coins += this.meters * 0.25 * (1 + this.level.id * 0.04) * (1 + this.upgrades.coins * 0.1);
    else if (won) this.coins += (30 + this.level.id * 12) * (1 + this.upgrades.coins * 0.1);
    this.coins = Math.round(this.coins);
    this.events.push({ t: 'end', won });
  }
}
