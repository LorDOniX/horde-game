import { describe, expect, it } from 'vitest';
import { MAX_SOLDIERS, NO_UPGRADES, type Upgrades } from '../src/sim/config';
import { bossFor, createLevel } from '../src/sim/levels';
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
