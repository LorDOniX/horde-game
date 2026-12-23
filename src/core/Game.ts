import { UNIT_MAX_LEVEL, unitCost, upgradeCost, type AbilityId, type UnitId, type UpgradeId } from '../sim/config';
import { createEndless, createLevel } from '../sim/levels';
import { Simulation, easeAfter } from '../sim/Simulation';
import { botAbility, botTarget } from '../sim/bot';
import type { View } from '../render/View';
import { Ui } from '../ui/Ui';
import { GameAudio } from './audio';
import { Input } from './input';
import { claimDaily, settle, type Outcome } from './progress';
import { RunTracker, claimAchievement, claimQuest, refreshQuests, type Metric } from './quests';
import { vibrateFor } from './haptics';
import { writeSave, type SaveData, type Volume } from './save';
import { SKINS, type SkinId } from './skins';
import { UNIT_LOOKS, loadSquad } from '../render/assets';
import { portraits } from '../render/portraits';

type Mode = 'menu' | 'playing' | 'paused' | 'ending' | 'result';

const STEP = 1 / 60;

export class Game {
  sim: Simulation;
  readonly ui: Ui;
  private mode: Mode = 'menu';
  private readonly audio: GameAudio;
  private readonly input: Input;
  private last = 0;
  private endTimer = 0;
  private botTick = 0;
  private width = 1;
  private height = 1;
  private quality = 0;
  /** Zbývající čas zpomaleného záběru po smrti bosse. */
  private slowLeft = 0;
  private slowFrames = 0;
  private busy = false;
  private outcome: Outcome | null = null;
  private tracker: RunTracker | null = null;
  /** Převlek, který má četa právě na sobě. */
  private worn: SkinId;

  constructor(private readonly view: View, canvas: HTMLCanvasElement, uiRoot: HTMLElement, private readonly save: SaveData) {
    this.worn = save.skin;
    this.audio = new GameAudio(save.volume);
    this.sim = this.demo();
    this.ui = new Ui(uiRoot, save, this.actions());
    this.input = new Input(canvas, () => 12 / Math.min(this.width, this.height * 0.62));
    const unlock = () => this.audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', (e) => {
      unlock();
      if (e.code === 'Digit1' || e.code === 'KeyQ') this.useAbility('freeze');
      if (e.code === 'Digit2' || e.code === 'KeyE') this.useAbility('airstrike');
      if (e.code === 'Escape' || e.code === 'KeyP') this.mode === 'playing' ? this.pause() : this.mode === 'paused' && this.resume();
    });
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.mode === 'playing') this.pause();
        this.audio.suspend();
      } else this.audio.resume();
    });
    this.resize();
  }

  private actions() {
    return {
      play: (level: number) => void this.play(level),
      endless: () => void this.play(null),
      ability: (id: AbilityId) => this.useAbility(id),
      pause: () => this.pause(),
      resume: () => this.resume(),
      menu: () => void this.menu(),
      vibration: (on: boolean) => {
        this.save.vibration = on;
        writeSave(this.save);
        if (on) navigator.vibrate?.(40);
      },
      buy: (id: UpgradeId) => this.buy(id),
      train: (id: UnitId) => this.train(id),
      starter: (id: UnitId | null) => {
        this.save.starter = id;
        writeSave(this.save);
        this.audio.click();
      },
      skin: (id: SkinId) => this.pickSkin(id),
      portraits: () => portraits([...Object.values(SKINS).map((s) => s.body), ...Object.values(UNIT_LOOKS).map((u) => u.body)]),
      claim: () => this.collect(claimDaily(this.save)),
      claimQuest: (index: number) => this.collect(claimQuest(this.save, index)),
      claimAchievement: (metric: Metric) => this.collect(claimAchievement(this.save, metric)),
      quests: () => refreshQuests(this.save),
      volume: (kind: keyof Volume, value: number, done: boolean) => {
        this.save.volume[kind] = value;
        this.audio.setVolume(this.save.volume);
        if (!done) return;
        writeSave(this.save);
        // Ukázka nové hlasitosti; hudba v menu ani v pauze nehraje.
        if (kind === 'sound') this.audio.buy();
        else this.audio.previewMusic();
      },
    };
  }

  /** Ukázka na pozadí menu, hraje ji bot. */
  private demo(): Simulation {
    return new Simulation(createLevel(this.save.unlocked), { squad: 9, damage: 12, rate: 8, coins: 0 });
  }

  async start(): Promise<void> {
    await this.view.setEnvironment(this.sim.level.environment);
    this.view.begin();
    this.ui.showMenu();
    this.last = performance.now();
    this.view.renderer.setAnimationLoop((now) => this.tick(now));
  }

  /** `level` null spustí nekonečný režim. */
  private async play(level: number | null): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.audio.click();
    const { fails, unlocked, upgrades, starter } = this.save;
    const training = { ...this.save.training };
    const sim = level === null
      ? new Simulation(createEndless(unlocked, Math.floor(Math.random() * 1e9)), { ...upgrades }, { training, starter })
      : new Simulation(createLevel(level), { ...upgrades }, { training, starter, ease: easeAfter(fails.level === level ? fails.count : 0) });
    await this.view.setEnvironment(sim.level.environment);
    this.sim = sim;
    this.tracker = new RunTracker(this.save);
    this.slowLeft = 0;
    this.view.begin();
    this.input.reset();
    this.ui.showHud(sim);
    this.audio.startMusic();
    this.mode = 'playing';
    this.busy = false;
  }

  private async menu(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.audio.stopMusic();
    // I z nedohrané hry se úkoly počítají.
    writeSave(this.save);
    const sim = this.demo();
    await this.view.setEnvironment(sim.level.environment);
    this.sim = sim;
    this.view.begin();
    this.mode = 'menu';
    this.ui.showMenu();
    this.busy = false;
  }

  /** Uloží právě připsanou odměnu a cinkne. */
  private collect(coins: number): void {
    if (!coins) return;
    writeSave(this.save);
    this.audio.buy();
  }

  private useAbility(id: AbilityId): void {
    if (this.mode === 'playing') this.sim.useAbility(id);
  }

  private pause(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.audio.stopMusic();
    this.ui.showPause();
  }

  private resume(): void {
    this.mode = 'playing';
    this.input.reset();
    this.audio.startMusic();
    this.ui.closeScreen();
  }

  private buy(id: UpgradeId): void {
    const cost = upgradeCost(id, this.save.upgrades[id]);
    if (this.save.coins < cost) return;
    this.save.coins -= cost;
    this.save.upgrades[id]++;
    writeSave(this.save);
    this.audio.buy();
  }

  /** Najme specialistu, nebo ho posune o úroveň výš. První najatý jde rovnou s četou. */
  private train(id: UnitId): void {
    const { save } = this;
    const cost = unitCost(id, save.training[id]);
    if (save.training[id] >= UNIT_MAX_LEVEL || save.coins < cost) return;
    save.coins -= cost;
    save.training[id]++;
    save.starter ??= id;
    writeSave(save);
    this.audio.buy();
  }

  /** Koupí převlek, pokud ho hráč ještě nemá, a obleče ho četě. */
  private async pickSkin(id: SkinId): Promise<void> {
    const { save } = this;
    if (!save.skins.includes(id)) {
      if (save.coins < SKINS[id].cost) return;
      save.coins -= SKINS[id].cost;
      save.skins.push(id);
      this.audio.buy();
    } else this.audio.click();
    save.skin = id;
    writeSave(save);
    const models = await loadSquad(SKINS[id].body);
    // Mezitím mohl hráč vybrat jiný převlek.
    if (save.skin !== id || this.worn === id) return;
    this.worn = id;
    this.view.setSquad(models);
  }

  private resize(): void {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, [2, 1.5, 1.1][this.quality]);
    this.view.resize(this.width, this.height, ratio);
  }

  /** Když zařízení nestíhá, ubereme nejdřív rozlišení a pak stíny. */
  private watchSpeed(dt: number): void {
    if (this.quality >= 2 || this.mode !== 'playing' || document.hidden) return;
    this.slowFrames = dt > 1 / 38 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 0.5);
    if (this.slowFrames < 50) return;
    this.slowFrames = 0;
    this.quality++;
    if (this.quality === 2) this.view.setShadows(false);
    this.resize();
  }

  private tick(now: number): void {
    const real = (now - this.last) / 1000;
    this.last = now;
    const dt = Math.min(real, 0.05);
    this.watchSpeed(real);
    this.audio.update();
    this.advance(this.mode === 'paused' ? 0 : dt);
  }

  /** Posune hru o `dt` sekund a vykreslí snímek. */
  advance(dt: number): void {
    const { sim } = this;
    if (this.mode === 'menu') {
      if (this.botTick++ % 8 === 0) {
        sim.targetX = botTarget(sim);
        const ability = botAbility(sim);
        if (ability) sim.useAbility(ability);
      }
    } else if (this.mode === 'playing') this.input.apply(sim, dt);

    // Zpomalení se plynule vrací do normální rychlosti.
    this.slowLeft = Math.max(0, this.slowLeft - dt);
    if (this.slowLeft > 0) dt *= 0.22 + 0.78 * Math.max(0, 1 - this.slowLeft / 0.5);
    let left = dt;
    while (left > 1e-6) {
      const step = Math.min(STEP, left);
      sim.step(step);
      left -= step;
    }
    const events = sim.events;
    sim.events = [];
    this.view.handle(events, sim);
    if (events.some((e) => e.t === 'kill' && (e.enemy === 'boss' || e.enemy === 'miniboss'))) this.slowLeft = 1.3;
    if (this.mode === 'playing') {
      this.audio.handle(events, sim.weapon);
      this.audio.intensity = sim.boss ? 1 : 0;
      this.ui.handle(events);
      for (const text of this.tracker!.handle(events, sim)) this.ui.completed(text);
      if (this.save.vibration) vibrateFor(events);
    }
    this.view.frame(sim, dt, sim.state !== 'lost' && dt > 0);

    if (this.mode === 'playing') {
      this.ui.updateHud(sim, (x, y, z) => this.view.project(x, y, z, this.width, this.height));
      if (sim.state !== 'running') this.finish();
    } else if (this.mode === 'ending') {
      this.endTimer -= dt;
      if (this.endTimer <= 0) {
        this.mode = 'result';
        this.ui.showResult(sim, this.outcome!, this.tracker!.completed);
      }
    } else if (this.mode === 'menu' && sim.state !== 'running') {
      this.sim = this.demo();
      this.view.begin();
    }
  }

  private finish(): void {
    this.audio.stopMusic();
    const { sim, save } = this;
    this.outcome = settle(save, sim);
    writeSave(save);
    this.mode = 'ending';
    this.endTimer = sim.state === 'won' ? 1.9 : 1.2;
  }
}
