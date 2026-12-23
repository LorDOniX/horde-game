import { describe, expect, it } from 'vitest';
import { ABILITIES, BOSS_SKILLS, MAX_SOLDIERS, NO_TRAINING, NO_UPGRADES, unitBoost, type BossSkill, type UnitLevels, type Upgrades } from '../src/sim/config';
import { bossFor, createEndless, createLevel, type GateSpec } from '../src/sim/levels';
import { Simulation } from '../src/sim/Simulation';
import { botTarget } from '../src/sim/bot';

const DT = 1 / 60;

/** Odehraje level. `reaction` = kolik snímků hráč nechá mezi rozhodnutími. */
function play(level: number, upgrades: Upgrades, reaction = 8): Simulation {
  const sim = new Simulation(createLevel(level), upgrades);
  for (let i = 0; sim.state === 'running' && sim.time < 240; i++) {
    if (i % reaction === 0) sim.targetX = botTarget(sim);
    sim.step(DT);
    sim.events.length = 0;
  }
  return sim;
}

describe('generátor levelů', () => {
  it('vytvoří platný level pro libovolné číslo', () => {
    for (const n of [1, 2, 3, 7, 25, 100, 1000]) {
      const level = createLevel(n);
      expect(level.events.length).toBeGreaterThan(15);
      expect(level.events.some((e) => e.type === 'boss')).toBe(bossFor(n) !== null);
      for (const e of level.events) {
        if (e.type === 'wave') {
          expect(Number.isFinite(e.hpScale)).toBe(true);
          expect(e.groups.every((g) => g.count > 0)).toBe(true);
        }
        if (e.type === 'crate' || e.type === 'boss') expect(e.hp).toBeGreaterThan(0);
      }
    }
  });

  it('je deterministický', () => {
    expect(createLevel(12)).toEqual(createLevel(12));
  });
});

describe('simulace', () => {
  it('první level zvládne i pomalý hráč bez vylepšení', () => {
    expect(play(1, NO_UPGRADES, 26).state).toBe('won');
  });

  it.each([2, 3, 6, 10])('level %i jde vyhrát s běžnými vylepšeními', (n) => {
    const l = Math.log(1 + (n - 1) / 2.5);
    const upgrades = { damage: Math.round(7 * l), rate: Math.round(5 * l), squad: Math.round(3.5 * l), coins: 0 };
    expect(play(n, upgrades).state).toBe('won');
  });

  it('nečinný hráč na středu silnice pozdější level prohraje', () => {
    const sim = new Simulation(createLevel(9), NO_UPGRADES);
    while (sim.state === 'running' && sim.time < 240) sim.step(DT);
    expect(sim.state).toBe('lost');
  });

  it('nepřekročí limit vojáků a neztratí je pod nulu', () => {
    const sim = play(4, { squad: 24, damage: 30, rate: 20, coins: 0 });
    expect(sim.peakSoldiers).toBeLessThanOrEqual(MAX_SOLDIERS);
    expect(sim.soldiers).toBeGreaterThanOrEqual(0);
  });
});

/** Prázdná silnice s četou o dané velikosti, na kterou test postaví jednu věc. */
function stage(soldiers: number, events: ReturnType<typeof createLevel>['events']): Simulation {
  const level = { ...createLevel(4), events: [...events, { type: 'wave' as const, at: 500, groups: [], hpScale: 1, lane: 'left' as const, power: 1 }] };
  const sim = new Simulation(level, NO_UPGRADES);
  sim.soldiers = sim.peakSoldiers = soldiers;
  return sim;
}

const run = (sim: Simulation, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds * 60 && sim.state === 'running'; i++) {
    each?.();
    sim.step(DT);
  }
};

describe('brány', () => {
  const through = (gate: GateSpec, soldiers = 20) => {
    const sim = stage(soldiers, [{ type: 'gates', at: 1, gates: [gate], stepCost: 1e9 }]);
    sim.targetX = 3.1;
    run(sim, 3);
    return sim;
  };

  it('riskantní brána dá zisk i cenu', () => {
    const sim = through({ kind: 'soldiers', value: 12, step: 0, max: 0, extra: { kind: 'damage', value: -18 } });
    expect(sim.soldiers).toBe(32);
    expect(sim.damageMod).toBeCloseTo(0.82);
  });

  it('násobič jde střelbou vytáhnout nejvýš na dvojnásobek', () => {
    const sim = stage(20, [{ type: 'gates', at: 9, gates: [{ kind: 'multiply', value: 1.2, step: 0.1, max: 2 }], stepCost: 1 }]);
    sim.targetX = 3.1;
    run(sim, 11);
    expect(sim.soldiers).toBe(40);
  });
});

describe('bossové', () => {
  const fight = (skill: BossSkill, dodge: boolean) => {
    const sim = stage(40, [{ type: 'boss', at: 0, enemy: 'boss', hp: 1e9, name: 'Test', minionHpScale: 1, skills: [skill], power: 1, seconds: 1e7 }]);
    const kinds = new Set<string>();
    let i = 0;
    run(sim, 24, () => {
      if (dodge && i++ % 6 === 0) sim.targetX = botTarget(sim);
      for (const h of sim.hazards) kinds.add(h.kind);
    });
    return { sim, kinds };
  };

  it.each(BOSS_SKILLS)('útoku %s se dá uhýbat', (skill) => {
    const still = fight(skill, false);
    const moving = fight(skill, true);
    expect(moving.sim.soldiers).toBeGreaterThan(still.sim.soldiers);
    expect(moving.sim.soldiers).toBeGreaterThan(10);
    const kind = { swarm: 'rock', charge: 'charge', quake: 'quake', shield: 'rock', beams: 'beam', poison: 'poison' }[skill];
    expect(moving.kinds.has(kind)).toBe(true);
  });
});

describe('speciální jednotky', () => {
  it('medik vrací padlé, ale jen dokud je koho', () => {
    const sim = stage(20, []);
    sim.units.medic = 2;
    sim.wounded = 3;
    run(sim, 20);
    expect(sim.soldiers).toBe(23);
  });

  it('specialistů není nikdy víc než vojáků', () => {
    const sim = stage(12, [{ type: 'wave', at: 0, groups: [{ enemy: 'zombie', count: 60 }], hpScale: 50, lane: 'both', power: 1 }]);
    Object.assign(sim.units, { medic: 2, sniper: 3, flamer: 3 });
    run(sim, 30, () => {
      const { medic, sniper, flamer } = sim.units;
      expect(medic + sniper + flamer).toBeLessThanOrEqual(sim.soldiers);
    });
    expect(sim.state).toBe('lost');
  });
});

describe('hordy', () => {
  it('počítá zbývající nepřátele v každé hordě zvlášť', () => {
    const wave = (at: number, count: number) => ({ type: 'wave' as const, at, groups: [{ enemy: 'zombie' as const, count }], hpScale: 1, lane: 'left' as const, power: 26 });
    const sim = stage(1, [wave(0, 30), wave(3, 12)]);
    sim.targetX = -3.1;
    run(sim, 3.1);
    expect(sim.hordes().map((h) => h.count)).toEqual([30 - sim.kills, 12]);
    run(sim, 5);
    expect(sim.kills).toBeGreaterThan(0);
    expect(sim.hordes().reduce((n, h) => n + h.count, 0)).toBe(sim.enemies.length);
  });
});

describe('nekonečný režim', () => {
  it('pošle bosse a nakonec četu porazí', () => {
    const sim = new Simulation(createEndless(7, 8), { squad: 5, damage: 9, rate: 7, coins: 0 });
    let bosses = 0;
    for (let i = 0; sim.state === 'running' && sim.time < 1250; i++) {
      if (i % 10 === 0) sim.targetX = botTarget(sim);
      sim.step(DT);
      bosses += sim.events.filter((e) => e.t === 'boss').length;
      sim.events.length = 0;
    }
    expect(sim.state).toBe('lost');
    expect(bosses).toBeGreaterThan(0);
    expect(sim.meters).toBeGreaterThan(300);
  });
});

describe('schopnosti a série', () => {
  it('energie se nabíjí zabíjením a schopnost ji utratí', () => {
    const sim = new Simulation(createLevel(3), NO_UPGRADES);
    expect(sim.useAbility('freeze')).toBe(false);
    while (sim.energy < ABILITIES.freeze.cost && sim.state === 'running') {
      sim.soldiers = Math.max(sim.soldiers, 40);
      sim.targetX = botTarget(sim);
      sim.step(1 / 60);
    }
    const before = sim.energy;
    expect(sim.useAbility('freeze')).toBe(true);
    expect(sim.energy).toBeCloseTo(before - ABILITIES.freeze.cost);
    expect(sim.powers.freeze).toBeGreaterThan(0);
    expect(sim.bestCombo).toBeGreaterThan(1);
  });
});

describe('specialista od začátku', () => {
  it('jde s četou jen najatý a vylepšený pálí víc', () => {
    const team = (training: UnitLevels) => new Simulation(createLevel(5), NO_UPGRADES, { training, starter: 'sniper' });
    expect(team(NO_TRAINING).units.sniper).toBe(0);
    const sim = team({ ...NO_TRAINING, sniper: 1 });
    expect(sim.units.sniper).toBe(1);
    expect(sim.soldiers).toBe(2);
    expect(unitBoost('sniper', 4)).toBeGreaterThan(unitBoost('sniper', 1));
  });
});
