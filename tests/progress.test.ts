import { describe, expect, it, vi } from 'vitest';
import { claimDaily, dailyState, settle } from '../src/core/progress';
import { RunTracker, claimAchievement, claimQuest, refreshQuests } from '../src/core/quests';
import { loadSave } from '../src/core/save';
import { NO_UPGRADES } from '../src/sim/config';
import { createLevel } from '../src/sim/levels';
import { Simulation, type SimEvent } from '../src/sim/Simulation';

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

describe('úkoly a úspěchy', () => {
  const fresh = () => ({ ...loadSave(), unlocked: 9 });
  const kill = (count: number): SimEvent[] => Array.from({ length: count }, () => ({ t: 'kill', enemy: 'runner', x: 0, z: 0, phase: 0, byPlayer: true }));

  it('každý den jsou tři různé a rozdělané zůstanou', () => {
    const save = fresh();
    const day = new Date(2026, 11, 23);
    const list = refreshQuests(save, day);
    expect(new Set(list.map((q) => q.metric)).size).toBe(3);
    list[0].progress = 1;
    expect(refreshQuests(save, day)[0].progress).toBe(1);
    expect(refreshQuests(save, new Date(2026, 11, 24))[0].progress).toBe(0);
    expect(refreshQuests(fresh(), day).map((q) => q.metric)).toEqual(list.map((q) => q.metric));
  });

  it('nabídne jen úkoly, které jde na začátku hry splnit', () => {
    for (let d = 1; d < 29; d++) for (const q of refreshQuests({ ...fresh(), unlocked: 1 }, new Date(2026, 5, d))) expect(['kills', 'crates', 'wins', 'abilities']).toContain(q.metric);
  });

  it('odměna se dá vyzvednout právě jednou', () => {
    const save = fresh();
    save.quests = { day: '9999-12-31', list: [{ metric: 'runners', target: 3, progress: 0, claimed: false }] };
    const sim = new Simulation(createLevel(1), NO_UPGRADES);
    const tracker = new RunTracker(save);
    expect(tracker.handle(kill(2), sim)).toEqual([]);
    expect(claimQuest(save, 0)).toBe(0);
    expect(tracker.handle(kill(5), sim)).toEqual(['Zabij 3 běžců']);
    const coins = save.coins;
    const got = claimQuest(save, 0);
    expect(got).toBeGreaterThan(0);
    expect(claimQuest(save, 0)).toBe(0);
    expect(save.coins).toBe(coins + got);
  });

  it('úspěch postupuje po stupních', () => {
    const save = fresh();
    save.stats.kills = 6000;
    expect(claimAchievement(save, 'kills')).toBe(100);
    expect(claimAchievement(save, 'kills')).toBe(300);
    expect(claimAchievement(save, 'kills')).toBe(0);
  });

  it('poraženého bosse bez ztráty pozná', () => {
    const save = fresh();
    const sim = new Simulation(createLevel(3), NO_UPGRADES);
    const tracker = new RunTracker(save);
    const boss: SimEvent[] = [{ t: 'boss', name: 'x' }];
    const down: SimEvent[] = [{ t: 'kill', enemy: 'boss', x: 0, z: 0, phase: 0, byPlayer: true }];
    tracker.handle([...boss, { t: 'soldierLost', x: 0, z: 0, count: 1 }, ...down], sim);
    expect(save.stats.cleanBosses ?? 0).toBe(0);
    tracker.handle([...boss, ...down], sim);
    expect(save.stats.cleanBosses).toBe(1);
    expect(save.stats.bosses).toBe(2);
  });
});
