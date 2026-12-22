import {
  DESPAWN_Z,
  ENEMIES,
  LANE_WIDTH,
  LEFT_LANE_X,
  MAX_BULLETS,
  MAX_COLUMNS,
  MAX_ENEMIES,
  MAX_SOLDIERS,
  POWERS,
  RIGHT_LANE_X,
  ROAD_HALF,
  SOLDIER_SPACING,
  SPAWN_Z,
  WEAPONS,
  type EnemyId,
  type GateKind,
  type PowerId,
  type Upgrades,
  type WeaponId,
} from './config';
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
}

export interface Boss extends Enemy {
  type: 'miniboss' | 'boss';
  name: string;
  minionHpScale: number;
  mode: 'enter' | 'hold' | 'charge';
  attackIn: number;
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

export interface Slam {
  id: number;
  x: number;
  z: number;
  radius: number;
  /** Zbývá do dopadu. */
  left: number;
  total: number;
}

export type SimEvent =
  | { t: 'shot'; x: number; z: number; weapon: WeaponId }
  | { t: 'hit'; x: number; z: number; big: boolean }
  | { t: 'kill'; enemy: EnemyId; x: number; z: number; phase: number }
  | { t: 'explosion'; x: number; z: number; radius: number }
  | { t: 'soldierLost'; x: number; z: number; count: number }
  | { t: 'soldiersGained'; count: number }
  | { t: 'gate'; kind: GateKind; value: number; good: boolean; x: number }
  | { t: 'gateStep'; x: number; z: number }
  | { t: 'crate'; reward: Reward; x: number; z: number }
  | { t: 'crush'; x: number; z: number }
  | { t: 'boss'; name: string }
  | { t: 'summon' }
  | { t: 'slam'; x: number; z: number; radius: number }
  | { t: 'finalWave' }
  | { t: 'end'; won: boolean };

const CELL = 1.2;
const GRID_X = Math.ceil((ROAD_HALF * 2 + 4) / CELL);
const GRID_Z = Math.ceil((DESPAWN_Z - SPAWN_Z + 26) / CELL);
const GRID_MIN_X = -ROAD_HALF - 2;
const GRID_MIN_Z = SPAWN_Z - 24;
/** Nad tuto kadenci celé čety se střely slučují do silnějších, aby byl na obrazovce přehled. */
const MAX_SHOTS_PER_SECOND: Record<WeaponId, number> = { pistol: 300, smg: 340, rifle: 300, shotgun: 420, minigun: 380, rocket: 42, laser: 150 };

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
  kills = 0;
  readonly powers: Record<PowerId, number> = { airstrike: 0, freeze: 0, shield: 0, rage: 0 };

  enemies: Enemy[] = [];
  boss: Boss | null = null;
  bullets: Bullet[] = [];
  gates: Gate[] = [];
  crates: Crate[] = [];
  slams: Slam[] = [];
  events: SimEvent[] = [];

  private readonly rng: Rng;
  private readonly bulletPool: Bullet[] = [];
  private readonly gridHead = new Int32Array(GRID_X * GRID_Z);
  private gridNext = new Int32Array(MAX_ENEMIES + 8);
  private nextEvent = 0;
  private readonly timeline: { spawnAt: number; event: LevelEvent }[];
  private fireAcc = 0;
  private fireIndex = 0;
  private ids = 1;
  private sorted: number[] = [];

  constructor(level: LevelConfig, upgrades: Upgrades) {
    this.level = level;
    this.upgrades = upgrades;
    this.rng = new Rng(level.id * 104729 + 3);
    this.soldiers = 1 + upgrades.squad;
    this.peakSoldiers = this.soldiers;
    this.weapon = level.startWeapon;
    const travel = -SPAWN_Z / level.scrollSpeed;
    this.timeline = level.events
      .map((event) => ({ event, spawnAt: event.type === 'gates' || event.type === 'crate' ? event.at - travel : event.at }))
      .sort((a, b) => a.spawnAt - b.spawnAt);
    this.spawnDue();
  }

  /** 0–1: jak daleko je hráč v levelu (bez bosse). */
  get progress(): number {
    return Math.min(1, this.time / this.level.duration);
  }

  get columns(): number {
    return Math.max(1, Math.min(MAX_COLUMNS, Math.ceil(Math.sqrt(this.soldiers * 1.15))));
  }

  get halfWidth(): number {
    return ((this.columns - 1) * SOLDIER_SPACING) / 2;
  }

  get rows(): number {
    return Math.ceil(this.soldiers / this.columns);
  }

  get damageMultiplier(): number {
    return this.damageMod * (1 + this.upgrades.damage * 0.08) * (this.powers.rage > 0 ? 2 : 1);
  }

  get rateMultiplier(): number {
    return this.rateMod * (1 + this.upgrades.rate * 0.05);
  }

  /** Pozice vojáka ve formaci relativně ke středu čety. */
  slot(index: number, out: { x: number; z: number }): { x: number; z: number } {
    const cols = this.columns;
    const row = Math.floor(index / cols);
    const inRow = row === this.rows - 1 ? this.soldiers - row * cols : cols;
    const col = index - row * cols;
    out.x = (col - (inRow - 1) / 2) * SOLDIER_SPACING + (row % 2 ? 0.08 : -0.08);
    out.z = row * SOLDIER_SPACING;
    return out;
  }

  step(dt: number): void {
    if (this.state !== 'running') return;
    this.time += dt;
    for (const id of Object.keys(this.powers) as PowerId[]) this.powers[id] = Math.max(0, this.powers[id] - dt);

    this.spawnDue();
    this.moveSquad(dt);
    this.moveItems(dt);
    this.moveEnemies(dt);
    this.updateBoss(dt);
    this.updateSlams(dt);
    this.buildGrid();
    this.fire(dt);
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
        case 'boss':
          this.boss = {
            ...this.makeEnemy(event.enemy, LEFT_LANE_X * 0.6, SPAWN_Z, 1),
            type: event.enemy, hp: event.hp, maxHp: event.hp, name: event.name, minionHpScale: event.minionHpScale,
            mode: 'enter', attackIn: 2.5, summonIn: 5, age: 0,
          };
          this.events.push({ t: 'boss', name: event.name });
          break;
      }
    }
  }

  private spawnGates(specs: GateSpec[], stepCost: number, z: number): void {
    const group = this.ids++;
    const width = specs.length === 1 ? LANE_WIDTH - 0.8 : LANE_WIDTH / 2 - 0.1;
    specs.forEach((spec, i) => {
      const x = specs.length === 1 ? RIGHT_LANE_X : RIGHT_LANE_X + (i - 0.5) * (LANE_WIDTH / 2);
      this.gates.push({ ...spec, id: this.ids++, group, x, z, width, stepCost, charge: 0, hitAt: -9 });
    });
  }

  private makeEnemy(type: EnemyId, x: number, z: number, hpScale: number): Enemy {
    const def = ENEMIES[type];
    const hp = def.hp * hpScale;
    return {
      id: this.ids++, type, x, z, hp, maxHp: hp, radius: def.radius,
      speed: def.speed * this.rng.range(0.85, 1.15), vx: 0, hitAt: -9, phase: this.rng.next() * Math.PI * 2,
    };
  }

  private spawnWave(event: Extract<LevelEvent, { type: 'wave' }>, head: number): void {
    const center = event.lane === 'left' ? LEFT_LANE_X : event.lane === 'right' ? RIGHT_LANE_X : 0;
    const width = event.lane === 'both' ? ROAD_HALF * 2 - 1.2 : LANE_WIDTH;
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
        this.enemies.push(this.makeEnemy(group.enemy, x, Math.min(z, -24), event.hpScale));
      }
    }
  }

  // ---------- Pohyb ----------

  private moveSquad(dt: number): void {
    const limit = Math.max(0.4, ROAD_HALF - 0.35 - this.halfWidth);
    const goal = Math.max(-limit, Math.min(limit, this.targetX));
    const max = 15 * dt;
    this.x += Math.max(-max, Math.min(max, (goal - this.x) * Math.min(1, dt * 18)));
  }

  private moveItems(dt: number): void {
    const dz = this.level.scrollSpeed * dt;
    const usedGroups = new Set<number>();
    for (const gate of this.gates) {
      gate.z += dz;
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
    if (boss.mode === 'hold') {
      boss.x += (Math.sin(boss.age * 0.55) * 3.4 - 1 - boss.x) * Math.min(1, dt * 0.9) * frozen;
      boss.z += 0.12 * dt * frozen;
      if (boss.age > (big ? 48 : 40)) boss.mode = 'charge';
    } else {
      boss.z += 2.4 * dt * frozen;
      boss.x += Math.max(-2 * dt, Math.min(2 * dt, this.x - boss.x)) * frozen;
      if (boss.z > -boss.radius) this.loseSoldiers(MAX_SOLDIERS, this.x, 0, true);
      return;
    }

    boss.attackIn -= dt * frozen;
    if (boss.attackIn <= 0) {
      boss.attackIn = big ? 3.2 : 3.8;
      const hits = big && boss.hp < boss.maxHp * 0.5 ? 2 : 1;
      for (let i = 0; i < hits; i++) {
        const x = Math.max(-4.8, Math.min(4.8, i === 0 ? this.x : this.x + (this.x > 0 ? -4 : 4)));
        const total = 1.35 + i * 0.25;
        this.slams.push({ id: this.ids++, x, z: 0.8, radius: big ? 2.1 : 1.8, left: total, total });
      }
    }
    boss.summonIn -= dt * frozen;
    if (boss.summonIn <= 0) {
      boss.summonIn = big ? 7.5 : 9;
      const count = big ? 12 : 8;
      for (let i = 0; i < count && this.enemies.length < MAX_ENEMIES; i++) {
        const type: EnemyId = i % 4 === 0 ? 'zombie' : 'runner';
        const e = this.makeEnemy(type, boss.x + this.rng.range(-2.4, 2.4), boss.z - 5 - this.rng.range(0, 4), boss.minionHpScale);
        e.speed = Math.min(e.speed, 1.5);
        this.enemies.push(e);
      }
      this.events.push({ t: 'summon' });
    }
  }

  private updateSlams(dt: number): void {
    for (const slam of this.slams) {
      slam.left -= dt;
      if (slam.left > 0) continue;
      this.events.push({ t: 'slam', x: slam.x, z: slam.z, radius: slam.radius });
      const p = { x: 0, z: 0 };
      let hit = 0;
      for (let i = 0; i < this.soldiers; i++) {
        this.slot(i, p);
        if (Math.hypot(p.x + this.x - slam.x, p.z - slam.z) < slam.radius) hit++;
      }
      // Velká četa přijde nejvýš o třetinu, aby jedna rána nerozhodla celý level.
      if (hit) this.loseSoldiers(Math.min(hit, Math.max(3, Math.ceil(this.soldiers * 0.34))), slam.x, slam.z);
      if (this.state !== 'running') return;
    }
    this.slams = this.slams.filter((s) => s.left > 0);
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
      const x = this.x + p.x + 0.1;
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
    for (const gate of this.gates) {
      if (Math.abs(b.z - gate.z) > half + 0.2 || Math.abs(b.x - gate.x) > gate.width / 2) continue;
      gate.hitAt = this.time;
      if (gate.step > 0 && gate.value < gate.max) {
        gate.charge += b.damage;
        while (gate.charge >= gate.stepCost && gate.value < gate.max) {
          gate.charge -= gate.stepCost;
          gate.value = Math.min(gate.max, gate.value + gate.step);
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
    e.hp -= amount;
    e.hitAt = this.time;
    if (bullet) this.events.push({ t: 'hit', x: bullet.x, z: e.z + e.radius * 0.7, big: e.radius > 0.7 });
    if (e.hp <= 0) this.kill(e, true);
  }

  private kill(e: Enemy, byPlayer: boolean): void {
    this.events.push({ t: 'kill', enemy: e.type, x: e.x, z: e.z, phase: e.phase });
    if (!byPlayer) return;
    this.kills++;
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
    if (this.boss && this.boss.hp <= 0) {
      this.boss = null;
      this.slams = [];
      // S bossem padne i zbytek jeho hordy.
      for (const e of this.enemies) this.kill(e, true);
      this.enemies.length = 0;
    }
  }

  // ---------- Bonusy ----------

  private applyGate(gate: Gate): void {
    const v = gate.value;
    switch (gate.kind) {
      case 'soldiers':
        if (v >= 0) this.addSoldiers(v);
        else this.loseSoldiers(Math.min(-v, this.soldiers - 1), gate.x, 0, true);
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
    this.events.push({ t: 'gate', kind: gate.kind, value: v, good: v >= 0, x: gate.x });
  }

  private openCrate(crate: Crate): void {
    this.applyReward(crate.reward);
    this.events.push({ t: 'crate', reward: crate.reward, x: crate.x, z: crate.z });
  }

  private applyReward(reward: Reward): void {
    if (reward.type === 'soldiers') {
      this.addSoldiers(reward.count);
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
    if (won) this.coins += (30 + this.level.id * 12) * (1 + this.upgrades.coins * 0.1);
    this.coins = Math.round(this.coins);
    this.events.push({ t: 'end', won });
  }
}
