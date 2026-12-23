import { DEFAULT_VOLUME, type Volume } from './save';
import type { WeaponId } from '../sim/config';
import type { SimEvent } from '../sim/Simulation';

/** Skupiny vzorků z balíků Impact Sounds a Sci-fi Sounds (Kenney, CC0). */
const set = (name: string, count: number) => Array.from({ length: count }, (_, i) => `${name}-${i}`);

const SAMPLES: Record<string, string[]> = {
  'shot-pistol': set('laser-small', 4),
  'shot-smg': set('laser-small', 4),
  'shot-rifle': set('laser-retro', 4),
  'shot-shotgun': set('punch-heavy', 3),
  'shot-minigun': set('generic', 4),
  'shot-rocket': set('thruster', 2),
  'shot-laser': set('laser-large', 3),
  hit: set('soft', 4),
  hitMetal: set('metal', 3),
  kill: [...set('punch', 4), ...set('slime', 2)],
  explosion: set('explosion', 4),
  lost: set('punch-heavy', 3),
  step: set('glass', 3),
  crate: [...set('plate', 3), ...set('wood', 3)],
  slam: set('mining', 3),
  boss: set('boom', 2),
  power: set('force', 3),
};

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sound!: GainNode;
  private music!: GainNode;
  private noise!: AudioBuffer;
  private readonly buffers = new Map<string, AudioBuffer[]>();
  private readonly last = new Map<string, number>();
  private beat = 0;
  private nextBeat = 0;
  private playing = false;
  private previewUntil = Infinity;
  intensity = 0;

  constructor(private volume: Volume) {}

  /** Ucho vnímá hlasitost zhruba s druhou mocninou; výchozí poloha posuvníku je základní hlasitost. */
  private level(value: number): number {
    return (value / DEFAULT_VOLUME) ** 2;
  }

  /** Prohlížeče pustí zvuk až po prvním klepnutí. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const ctx = (this.ctx = new AudioContext());
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 8;
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(limiter).connect(ctx.destination);
    this.music = ctx.createGain();
    this.music.gain.value = 0.34 * this.level(this.volume.music);
    this.music.connect(this.master);
    this.sound = ctx.createGain();
    this.sound.gain.value = this.level(this.volume.sound);
    this.sound.connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    for (const [name, files] of Object.entries(SAMPLES)) {
      void Promise.all(files.map(async (f) => ctx.decodeAudioData(await (await fetch(`${import.meta.env.BASE_URL}sounds/${f}.mp3`)).arrayBuffer())))
        .then((b) => this.buffers.set(name, b))
        .catch(() => undefined);
    }
  }

  setVolume(volume: Volume): void {
    this.volume = { ...volume };
    if (!this.ctx) return;
    this.sound.gain.setTargetAtTime(this.level(volume.sound), this.ctx.currentTime, 0.02);
    this.music.gain.setTargetAtTime(0.34 * this.level(volume.music), this.ctx.currentTime, 0.02);
  }

  suspend(): void {
    void this.ctx?.suspend();
  }

  resume(): void {
    void this.ctx?.resume();
  }

  play(name: string, volume = 1, rate = 1, gap = 0.04): void {
    const ctx = this.ctx;
    if (!ctx || this.volume.sound === 0) return;
    if (ctx.currentTime - (this.last.get(name) ?? -9) < gap) return;
    this.last.set(name, ctx.currentTime);
    const list = this.buffers.get(name);
    if (!list?.length) return;
    const src = ctx.createBufferSource();
    src.buffer = list[Math.floor(Math.random() * list.length)];
    src.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
    const g = ctx.createGain();
    g.gain.value = volume;
    src.connect(g).connect(this.sound);
    src.start();
  }

  private tone(freq: number, at: number, length: number, type: OscillatorType, volume: number, out: AudioNode = this.sound, slide = 1): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, at + length);
    g.gain.setValueAtTime(volume, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + length);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + length + 0.02);
  }

  private hiss(at: number, length: number, freq: number, volume: number, out: AudioNode): void {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + length);
    s.connect(f).connect(g).connect(out);
    s.start(at, Math.random() * 0.5, length + 0.02);
  }

  private chord(freqs: number[], step: number, volume = 0.16): void {
    const ctx = this.ctx;
    if (!ctx || this.volume.sound === 0) return;
    freqs.forEach((f, i) => this.tone(f, ctx.currentTime + i * step, 0.28, 'triangle', volume));
  }

  click(): void {
    this.chord([520], 0, 0.12);
  }

  buy(): void {
    this.chord([523, 784, 1047], 0.05);
  }

  handle(events: SimEvent[], weapon: WeaponId): void {
    if (!this.ctx) return;
    for (const e of events) {
      if (e.t === 'shot') this.play(`shot-${weapon}`, 0.2, 1, 0.075);
      else if (e.t === 'hit') this.play(e.big ? 'hitMetal' : 'hit', e.big ? 0.22 : 0.12, 1.1, 0.07);
      else if (e.t === 'kill') this.play('kill', 0.26, 1, 0.06);
      else if (e.t === 'explosion') this.play('explosion', 0.42, 1, 0.09);
      else if (e.t === 'soldierLost') this.play('lost', 0.5, 0.9, 0.12);
      else if (e.t === 'gate') this.chord(e.good ? [523, 659, 784] : [220, 185, 147], 0.06, 0.2);
      else if (e.t === 'gateStep') this.play('step', 0.22, 1.2, 0.05);
      else if (e.t === 'crate') {
        this.play('crate', 0.7);
        this.chord([392, 523, 659, 784], 0.05, 0.2);
        if (e.reward.type === 'power') this.play(e.reward.power === 'airstrike' ? 'boss' : 'power', 0.6);
      } else if (e.t === 'ability') this.play(e.ability === 'airstrike' ? 'boss' : 'power', 0.8);
      else if (e.t === 'combo') this.chord([659, 784, 988, 1319], 0.05, 0.16);
      else if (e.t === 'heal') this.chord([659, 880], 0.06, 0.1);
      else if (e.t === 'snipe') this.play('shot-shotgun', 0.45, 1.5);
      else if (e.t === 'crush') this.play('crate', 0.8, 0.8);
      else if (e.t === 'strike') {
        if (e.kind === 'beam') this.play('shot-laser', 0.6, 0.6);
        else if (e.kind === 'poison') this.play('kill', 0.5, 0.6);
        else this.play('slam', 0.8, e.kind === 'ice' ? 1.3 : 0.8);
      } else if (e.t === 'skill') this.play(e.skill === 'shield' ? 'power' : 'boss', 0.55, 1.2);
      else if (e.t === 'shieldBroken') this.play('step', 0.9, 0.7);
      else if (e.t === 'boss') this.play('boss', 0.9, 0.7);
      else if (e.t === 'summon') this.play('boss', 0.4, 1.1);
      else if (e.t === 'end') this.chord(e.won ? [523, 659, 784, 1047, 1319] : [330, 294, 247, 196], e.won ? 0.11 : 0.18, 0.24);
    }
  }

  startMusic(): void {
    this.playing = true;
    this.previewUntil = Infinity;
    this.nextBeat = this.ctx ? this.ctx.currentTime + 0.1 : 0;
    this.beat = 0;
  }

  /** Pár taktů na vyzkoušení hlasitosti. */
  previewMusic(): void {
    if (this.playing) return;
    this.startMusic();
    this.previewUntil = (this.ctx?.currentTime ?? 0) + 2;
  }

  stopMusic(): void {
    this.playing = false;
  }

  /** Krátká smyčka skládaná za běhu; s bossem přibydou bicí a zrychlí. */
  update(): void {
    const ctx = this.ctx;
    if (!ctx || !this.playing || ctx.state !== 'running') return;
    if (ctx.currentTime > this.previewUntil) return this.stopMusic();
    if (this.nextBeat < ctx.currentTime - 0.5) this.nextBeat = ctx.currentTime + 0.05;
    const step = 60 / (118 + this.intensity * 18) / 4;
    const roots = [55, 55, 65.41, 49];
    while (this.nextBeat < ctx.currentTime + 0.18) {
      const t = this.nextBeat;
      const b = this.beat++;
      const root = roots[Math.floor(b / 16) % 4];
      const s = b % 16;
      if ([0, 3, 6, 10, 12].includes(s)) this.tone(root * (s === 10 ? 1.5 : 1), t, 0.22, 'sawtooth', 0.22, this.music);
      if (s % 8 === 0) this.tone(130, t, 0.16, 'sine', 0.85, this.music, 0.3);
      if (s % 8 === 4) this.hiss(t, 0.13, 1400, 0.4, this.music);
      if (s % 2 === 0) this.hiss(t, 0.035, 7000, 0.16, this.music);
      if (this.intensity > 0.5 && (s === 14 || s === 7)) this.tone(110, t, 0.12, 'sine', 0.7, this.music, 0.4);
      const arp = [1, 1.5, 2, 2.4][(b >> 1) % 4];
      if (s % 2 === 0 && Math.floor(b / 64) % 2 === 1) this.tone(root * 4 * arp, t, 0.12, 'square', 0.05, this.music);
      this.nextBeat += step;
    }
  }
}
