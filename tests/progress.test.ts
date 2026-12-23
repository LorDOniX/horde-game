import { describe, expect, it, vi } from 'vitest';
import { claimDaily, dailyState, settle } from '../src/core/progress';
import { loadSave } from '../src/core/save';
import { NO_UPGRADES } from '../src/sim/config';
import { createLevel } from '../src/sim/levels';
import { Simulation } from '../src/sim/Simulation';

function finished(state: 'won' | 'lost', soldiers: number, level = 5): Simulation {
  const sim = new Simulation(createLevel(level), NO_UPGRADES);
  Object.assign(sim, { state, soldiers, peakSoldiers: 100, coins: 50 });
  return sim;
}

describe('hvězdy', () => {
  it('odmění jen hvězdy, které hráč ještě nemá', () => {
    const save = loadSave();
    expect(settle(save, finished('won', 45))).toMatchObject({ stars: 2, starBonus: 90 });
    expect(settle(save, finished('won', 80))).toMatchObject({ stars: 3, starBonus: 45 });
    expect(settle(save, finished('won', 10))).toMatchObject({ stars: 1, starBonus: 0 });
    expect(save.stars[5]).toBe(3);
    expect(save.unlocked).toBe(6);
  });

  it('počítá prohry v řadě na stejném levelu', () => {
    const save = loadSave();
    settle(save, finished('lost', 0));
    settle(save, finished('lost', 0));
    expect(save.fails).toEqual({ level: 5, count: 2 });
    settle(save, finished('won', 100));
    expect(save.fails.count).toBe(0);
  });
});

describe('denní odměna', () => {
  const day = (d: number) => new Date(2026, 11, d, 22, 30);

  it('jde vyzvednout jednou denně a po vynechání začne znovu', () => {
    const save = loadSave();
    expect(claimDaily(save, day(29))).toBe(60);
    expect(claimDaily(save, day(29))).toBe(0);
    expect(claimDaily(save, day(30))).toBe(90);
    // Přechod přes konec roku.
    expect(claimDaily(save, day(31))).toBe(130);
    expect(claimDaily(save, day(32))).toBe(180);
    expect(dailyState(save, day(32))).toMatchObject({ ready: false, day: 3 });
    expect(claimDaily(save, day(35))).toBe(60);
  });

  it('po sedmi dnech jede řada od začátku', () => {
    const save = loadSave();
    const got = Array.from({ length: 8 }, (_, i) => claimDaily(save, day(1 + i)));
    expect(got).toEqual([60, 90, 130, 180, 240, 320, 500, 60]);
  });
});

describe('hlasitost', () => {
  const load = (saved: object) => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(saved) });
    const { volume } = loadSave();
    vi.unstubAllGlobals();
    return volume;
  };

  it('převezme vypnutý zvuk ze starší verze a jinak drží uložené hodnoty', () => {
    expect(load({ muted: true })).toEqual({ sound: 0, music: 0 });
    expect(load({ muted: false })).toEqual({ sound: 0.7, music: 0.7 });
    expect(load({ volume: { sound: 0.4, music: 0 } })).toEqual({ sound: 0.4, music: 0 });
  });
});
