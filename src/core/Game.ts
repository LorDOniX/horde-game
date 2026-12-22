import { upgradeCost, type UpgradeId } from '../sim/config';
import { createLevel } from '../sim/levels';
import { Simulation } from '../sim/Simulation';
import { botTarget } from '../sim/bot';
import type { View } from '../render/View';
import { Ui } from '../ui/Ui';
import { GameAudio } from './audio';
import { Input } from './input';
import { writeSave, type SaveData } from './save';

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
  private slowFrames = 0;
  private busy = false;

  constructor(private readonly view: View, canvas: HTMLCanvasElement, uiRoot: HTMLElement, private readonly save: SaveData) {
    this.audio = new GameAudio(save.muted);
    this.sim = this.demo();
    this.ui = new Ui(uiRoot, save, this.actions());
    this.input = new Input(canvas, () => 12 / Math.min(this.width, this.height * 0.62));
    const unlock = () => this.audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', (e) => {
      unlock();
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
      pause: () => this.pause(),
      resume: () => this.resume(),
      menu: () => void this.menu(),
      buy: (id: UpgradeId) => this.buy(id),
      toggleSound: () => {
        this.save.muted = !this.save.muted;
        this.audio.setMuted(this.save.muted);
        writeSave(this.save);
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

  private async play(level: number): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.audio.click();
    const sim = new Simulation(createLevel(level), this.save.upgrades);
    await this.view.setEnvironment(sim.level.environment);
    this.sim = sim;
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
    const sim = this.demo();
    await this.view.setEnvironment(sim.level.environment);
    this.sim = sim;
    this.view.begin();
    this.mode = 'menu';
    this.ui.showMenu();
    this.busy = false;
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
      if (this.botTick++ % 8 === 0) sim.targetX = botTarget(sim);
    } else if (this.mode === 'playing') this.input.apply(sim, dt);

    let left = dt;
    while (left > 1e-6) {
      const step = Math.min(STEP, left);
      sim.step(step);
      left -= step;
    }
    const events = sim.events;
    sim.events = [];
    this.view.handle(events, sim);
    if (this.mode === 'playing') {
      this.audio.handle(events, sim.weapon);
      this.audio.intensity = sim.boss ? 1 : 0;
      this.ui.handle(events);
    }
    this.view.frame(sim, dt, sim.state !== 'lost' && dt > 0);

    if (this.mode === 'playing') {
      this.ui.updateHud(sim, (x, y, z) => this.view.project(x, y, z, this.width, this.height));
      if (sim.state !== 'running') this.finish();
    } else if (this.mode === 'ending') {
      this.endTimer -= dt;
      if (this.endTimer <= 0) {
        this.mode = 'result';
        this.ui.showResult(sim);
      }
    } else if (this.mode === 'menu' && sim.state !== 'running') {
      this.sim = this.demo();
      this.view.begin();
    }
  }

  private finish(): void {
    this.audio.stopMusic();
    const { sim, save } = this;
    save.coins += sim.coins;
    if (sim.state === 'won') save.unlocked = Math.max(save.unlocked, sim.level.id + 1);
    writeSave(save);
    this.mode = 'ending';
    this.endTimer = sim.state === 'won' ? 1.9 : 1.2;
  }
}
