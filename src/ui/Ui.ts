import { ABILITIES, OBSTACLE_HINTS, POWERS, SKILL_HINTS, UNITS, UNIT_MAX_LEVEL, UNIT_ORDER, UPGRADES, WEAPONS, unitCost, unitEffect, upgradeCost, type AbilityId, type GateKind, type PowerId, type UnitId, type UpgradeId } from '../sim/config';
import { ENVIRONMENT_NAMES, bossFor, environmentFor } from '../sim/levels';
import type { SimEvent, Simulation } from '../sim/Simulation';
import { canVibrate } from '../core/haptics';
import { achievements, questReward, questText, waiting, type Metric, type Quest } from '../core/quests';
import { ENDLESS_FROM, STAR_SHARE, dailyState, starsOf, type Outcome } from '../core/progress';
import type { SaveData, Volume } from '../core/save';
import { SKINS, SKIN_ORDER, type SkinId } from '../core/skins';
import { UNIT_LOOKS } from '../render/assets';
import { gateValue } from '../render/items';
import { drawPowerIcon } from '../render/labels';

const STAR = 'M12 1.8l3.1 6.5 7.1.9-5.2 4.9 1.3 7.1L12 17.8l-6.3 3.4L7 14.1 1.8 9.2l7.1-.9z';

const ICON = {
  star: `<svg viewBox="0 0 24 24"><path d="${STAR}"/></svg>`,
  endless: '<svg viewBox="0 0 32 24" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round"><path d="M16 12c-3-5-5-6.5-8-6.5a6.5 6.5 0 000 13c3 0 5-1.5 8-6.5s5-6.5 8-6.5a6.5 6.5 0 010 13c-3 0-5-1.5-8-6.5z"/></svg>',
  shirt: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8.5 2.5L1.5 6l2.300 5.300 2.700-1V21.5h11V10.300l2.700 1L22.5 6l-7-3.5a3.600 3.600 0 01-7 0z"/></svg>',
  medal: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 1.500h6l2 5 2-5h6l-4.500 8.500h-7z"/><path fill-rule="evenodd" d="M12 8.500a7 7 0 100 14 7 7 0 000-14zm0 3l1.300 2.600 2.900.4-2.100 2 .5 2.900-2.600-1.400-2.600 1.400.5-2.900-2.100-2 2.900-.4z"/></svg>',
  gift: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M2 7h20v5H2zM3.5 13.5h7.300V22H3.5zM13.200 13.5h7.300V22h-7.300z"/><path d="M12 7C9 7 5.5 6 5.5 3.800 5.5 1 10.5 1.5 12 7zm0 0c3 0 6.5-1 6.5-3.200C18.5 1 13.5 1.5 12 7z" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"><path d="M4.500 12.500l5 5 10-11"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="5" height="16" rx="1.5"/><rect x="14" y="4" width="5" height="16" rx="1.5"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16.5 9a4 4 0 010 6M19 6.5a8 8 0 010 11"/></svg>',
  mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M17 9.5l5 5M22 9.5l-5 5"/></svg>',
  skull: '<svg class="flag" viewBox="0 0 24 24"><path d="M12 2a9 9 0 00-5 16.4V21h10v-2.6A9 9 0 0012 2z" fill="#fff" stroke="#16213d" stroke-width="2"/><circle cx="8.7" cy="11.5" r="2.2" fill="#16213d"/><circle cx="15.3" cy="11.5" r="2.2" fill="#16213d"/></svg>',
  flag: '<svg class="flag" viewBox="0 0 24 24"><path d="M6 22V3h13l-3 4.5 3 4.5H8" fill="#ffc533" stroke="#16213d" stroke-width="2" stroke-linejoin="round"/></svg>',
};

const POWER_COLORS: Record<PowerId, string> = { airstrike: '#c9480a', freeze: '#0f76b3', shield: '#2560d8', rage: '#c4281f' };

export interface UiActions {
  play(level: number): void;
  endless(): void;
  ability(id: AbilityId): void;
  train(id: UnitId): void;
  starter(id: UnitId | null): void;
  skin(id: SkinId): Promise<void>;
  portraits(): Promise<Map<string, string>>;
  claim(): void;
  claimQuest(index: number): void;
  claimAchievement(metric: Metric): void;
  /** Dnešní úkoly; po půlnoci připraví nové. */
  quests(): Quest[];
  pause(): void;
  resume(): void;
  menu(): void;
  buy(id: UpgradeId): void;
  /** `done` přijde až po puštění posuvníku. */
  vibration(on: boolean): void;
  volume(kind: keyof Volume, value: number, done: boolean): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (html) e.innerHTML = html;
  return e;
}

function starRow(count: number, className = ''): HTMLElement {
  const row = el('div', `stars ${className}`, ICON.star.repeat(3));
  row.setAttribute('role', 'img');
  row.setAttribute('aria-label', `Hvězdy: ${count} ze 3`);
  [...row.children].forEach((s, i) => s.classList.toggle('on', i < count));
  return row;
}

const EMPTY_PICTURE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

const number = (n: number) => n.toLocaleString('cs');

function soldiersText(n: number): string {
  return n === 1 ? '1 voják' : n >= 2 && n <= 4 ? `${n} vojáci` : `${n} vojáků`;
}

function gateText(kind: GateKind, value: number): string {
  if (kind === 'soldiers') return `${value < 0 ? '−' : '+'}${soldiersText(Math.abs(value))}`;
  const what = { multiply: 'vojáků', damage: 'poškození', rate: 'kadence', pierce: 'průraz', multishot: 'střela navíc' }[kind];
  return `${gateValue(kind, value)} ${what}`;
}

export class Ui {
  private readonly hud = el('div', 'hud');
  private readonly levelChip = el('span', 'chip');
  private readonly progress = el('i');
  private readonly goal = el('span');
  private readonly bossBox = el('div', 'boss');
  private readonly bossName = el('b');
  private readonly bossBar = el('i');
  private readonly bossShield = el('i', 'ice');
  private readonly status = el('div', 'status');
  private readonly weapon = el('span', 'chip');
  private readonly count = el('div', 'count');
  /** Počty nepřátel nad hordami, podle čísla hordy. */
  private readonly hordes = new Map<number, HTMLElement>();
  /** Oznámení o splněných úkolech, vlevo dole nad zbraní. */
  private readonly news = el('div', 'news');
  private readonly danger = el('div', 'danger');
  private readonly hint = el('div', 'hint', 'Táhni prstem doleva a doprava.<br>Vlevo střílej hordu, vpravo sbírej bonusy.');
  private readonly powers = new Map<PowerId, HTMLElement>();
  private readonly units = new Map<UnitId, HTMLElement>();
  private readonly abilities = new Map<AbilityId, HTMLButtonElement>();
  private readonly combo = el('div', 'combo', '<b></b><span>v řadě</span>');
  private comboShown = 0;
  private screen: HTMLElement | null = null;
  private shownCount = -1;
  private toastEl: HTMLElement | null = null;

  constructor(private readonly root: HTMLElement, private readonly save: SaveData, private readonly actions: UiActions) {
    const pause = el('button', 'icon-btn', ICON.pause);
    pause.setAttribute('aria-label', 'Pauza');
    pause.addEventListener('click', () => actions.pause());
    const track = el('div', 'track');
    const bar = el('div', 'bar');
    bar.append(this.progress);
    track.append(bar, this.goal);
    const top = el('div', 'hud-top');
    top.append(this.levelChip, track, pause);
    const bossTrack = el('div', 'bar');
    bossTrack.append(this.bossBar, this.bossShield);
    this.bossBox.append(this.bossName, bossTrack);
    for (const id of ['freeze', 'shield', 'rage'] as PowerId[]) {
      const p = el('div', 'power', `<span>${POWERS[id].name}</span><i></i>`);
      p.style.setProperty('--c', POWER_COLORS[id]);
      p.hidden = true;
      this.powers.set(id, p);
      this.status.append(p);
    }
    const squad = el('div', 'squad');
    squad.append(this.weapon);
    for (const id of UNIT_ORDER) {
      const chip = el('span', `chip unit ${id}`);
      chip.setAttribute('aria-label', UNITS[id].name);
      chip.hidden = true;
      this.units.set(id, chip);
      squad.append(chip);
    }
    this.status.append(squad);
    this.status.prepend(this.news);
    const buttons = el('div', 'abilities');
    for (const id of ['freeze', 'airstrike'] as AbilityId[]) {
      const b = el('button', `ability ${id}`);
      const icon = el('canvas');
      icon.width = icon.height = 100;
      const ctx = icon.getContext('2d')!;
      ctx.translate(50, 50);
      drawPowerIcon(ctx, id);
      b.append(icon);
      b.setAttribute('aria-label', POWERS[id].name);
      // pointerdown reaguje hned a nečeká na zvednutí prstu.
      b.addEventListener('pointerdown', () => actions.ability(id));
      b.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && actions.ability(id));
      this.abilities.set(id, b);
      buttons.append(b);
    }
    this.combo.hidden = true;
    this.hud.append(this.danger, top, this.bossBox, this.hint, this.count, this.combo, this.status, buttons);
    this.hud.hidden = true;
    root.append(this.hud);
  }

  // ---------- Hra ----------

  showHud(sim: Simulation): void {
    this.closeScreen();
    this.hud.hidden = false;
    this.levelChip.textContent = sim.level.endless ? '0 m' : `Level ${sim.level.id}`;
    this.goal.innerHTML = sim.level.boss || sim.level.endless ? ICON.skull : ICON.flag;
    this.hint.hidden = sim.level.id > 2 || sim.level.endless;
    this.shownCount = -1;
    this.toastEl?.remove();
    this.news.replaceChildren();
    for (const node of this.hordes.values()) node.remove();
    this.hordes.clear();
    this.count.className = 'count';
  }

  updateHud(sim: Simulation, project: (x: number, y: number, z: number) => { x: number; y: number }): void {
    this.progress.style.width = `${sim.progress * 100}%`;
    if (sim.level.endless) this.levelChip.textContent = `${number(sim.meters)} m`;
    this.bossBox.hidden = !sim.boss;
    if (sim.boss) {
      this.bossName.textContent = sim.boss.name;
      this.bossBar.style.width = `${Math.max(0, (sim.boss.hp / sim.boss.maxHp) * 100)}%`;
      this.bossShield.style.width = `${sim.boss.shield > 0 ? (sim.boss.shield / sim.boss.maxShield) * 100 : 0}%`;
    }
    this.weapon.textContent = WEAPONS[sim.weapon].name;
    for (const [id, node] of this.units) {
      const n = sim.units[id];
      node.hidden = n === 0;
      if (node.textContent !== String(n)) node.textContent = String(n);
    }
    for (const [id, node] of this.powers) {
      const left = sim.powers[id];
      node.hidden = left <= 0;
      if (left > 0) node.style.setProperty('--t', String(left / POWERS[id].duration));
    }
    if (sim.time > 7) this.hint.hidden = true;
    if (sim.soldiers !== this.shownCount) {
      if (this.shownCount >= 0) {
        this.count.className = 'count';
        void this.count.offsetWidth;
        this.count.className = `count ${sim.soldiers > this.shownCount ? 'up' : 'down'}`;
      }
      this.shownCount = sim.soldiers;
      this.count.textContent = String(sim.soldiers);
    }
    this.updateHordes(sim, project);
    for (const [id, node] of this.abilities) {
      const fill = Math.min(1, sim.energy / ABILITIES[id].cost);
      node.style.setProperty('--fill', `${Math.floor(fill * 100)}%`);
      node.classList.toggle('ready', fill >= 1);
      node.setAttribute('aria-disabled', String(fill < 1));
    }
    this.combo.hidden = sim.combo < 10;
    if (sim.combo !== this.comboShown) {
      this.comboShown = sim.combo;
      this.combo.firstElementChild!.textContent = String(sim.combo);
      this.combo.style.setProperty('--heat', String(Math.min(1, sim.combo / 200)));
    }
    const p = project(sim.x, 1.75, -0.4);
    this.count.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
  }

  private updateHordes(sim: Simulation, project: (x: number, y: number, z: number) => { x: number; y: number }): void {
    const alive = new Set<number>();
    for (const h of sim.hordes()) {
      alive.add(h.id);
      let node = this.hordes.get(h.id);
      if (!node) {
        node = el('div', 'count horde');
        this.hordes.set(h.id, node);
        this.hud.prepend(node);
      }
      const text = String(h.count);
      if (node.textContent !== text) node.textContent = text;
      const p = project(h.x, 1.5, h.back);
      // Úplně vzadu by se číslo krylo s horní lištou.
      node.hidden = p.y < 80;
      // Velikost klesá se vzdáleností stejně jako všechno ostatní ve scéně.
      const unit = project(h.x + 1, 1.5, h.back).x - p.x;
      node.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%) scale(${Math.max(0.55, Math.min(1, unit / 30))})`;
    }
    for (const [id, node] of this.hordes) {
      if (alive.has(id)) continue;
      node.remove();
      this.hordes.delete(id);
    }
  }

  handle(events: SimEvent[]): void {
    for (const e of events) {
      if (e.t === 'gate') {
        const text = gateText(e.kind, e.value);
        this.toast(e.extra ? `${text}, ${gateText(e.extra.kind, e.extra.value)}` : text, !e.good ? 'bad' : e.hidden || e.extra ? 'gold' : '', !!e.extra);
      } else if (e.t === 'crate') {
        const r = e.reward;
        this.toast(r.type === 'weapon' ? `${WEAPONS[r.weapon].name}!` : r.type === 'power' ? `${POWERS[r.power].name}!` : r.type === 'unit' ? `${UNITS[r.unit].name} ${UNITS[r.unit].about}` : `+${soldiersText(r.count)}`, 'gold', r.type === 'unit');
      } else if (e.t === 'boss') this.toast(e.name, 'bad');
      else if (e.t === 'warn') this.toast(OBSTACLE_HINTS[e.kind], 'bad');
      else if (e.t === 'skill') this.toast(SKILL_HINTS[e.skill], 'bad');
      else if (e.t === 'ability') this.toast(`${POWERS[e.ability].name}!`, 'gold');
      else if (e.t === 'combo') this.toast(`${e.count} v řadě!`, 'gold');
      else if (e.t === 'finalWave') this.toast('Poslední horda!', 'bad');
      else if (e.t === 'soldierLost') {
        this.danger.classList.remove('on');
        void this.danger.offsetWidth;
        this.danger.classList.add('on');
      }
    }
  }

  completed(text: string): void {
    const note = el('div', 'done', ICON.check);
    note.append(text);
    note.addEventListener('animationend', () => note.remove());
    // Víc najednou by zakrývalo četu, všechny hráč uvidí ve výsledku.
    this.news.replaceChildren(note);
  }

  private toast(text: string, kind: string, small = false): void {
    this.toastEl?.remove();
    this.toastEl = el('div', `toast ${kind}${small ? ' small' : ''}`);
    this.toastEl.textContent = text;
    this.toastEl.addEventListener('animationend', (e) => (e.target as HTMLElement).remove());
    this.hud.append(this.toastEl);
  }

  // ---------- Obrazovky ----------

  private open(screen: HTMLElement): void {
    this.closeScreen();
    this.screen = screen;
    this.root.append(screen);
  }

  closeScreen(): void {
    this.screen?.remove();
    this.screen = null;
  }

  private button(label: string, className: string, onClick: () => void): HTMLButtonElement {
    const b = el('button', className);
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  private topRow(): HTMLElement {
    const top = el('div', 'menu-top');
    const coins = el('span', 'chip', '<i class="coin"></i>');
    coins.append(number(this.save.coins));
    const silent = () => this.save.volume.sound === 0 && this.save.volume.music === 0;
    const sound = el('button', 'icon-btn', silent() ? ICON.mute : ICON.sound);
    sound.setAttribute('aria-label', 'Hlasitost');
    sound.setAttribute('aria-expanded', 'false');
    let panel: HTMLElement | null = null;
    sound.addEventListener('click', () => {
      if (panel) {
        panel.remove();
        panel = null;
      } else {
        panel = this.volumePanel(() => (sound.innerHTML = silent() ? ICON.mute : ICON.sound));
        panel.classList.add('popover');
        top.append(panel);
      }
      sound.setAttribute('aria-expanded', String(!!panel));
    });
    top.append(coins, sound);
    return top;
  }

  private volumePanel(onChange: () => void = () => undefined): HTMLElement {
    const panel = el('div', 'volume');
    for (const [kind, label] of [['sound', 'Zvuky'], ['music', 'Hudba']] as const) {
      const row = el('label', '', `<span>${label}</span>`);
      const range = el('input');
      const value = el('output');
      Object.assign(range, { type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(this.save.volume[kind] * 100)) });
      const show = () => {
        value.textContent = range.value === '0' ? 'vyp.' : `${range.value} %`;
        range.style.setProperty('--v', `${range.value}%`);
      };
      const send = (done: boolean) => {
        this.actions.volume(kind, Number(range.value) / 100, done);
        show();
        onChange();
      };
      range.addEventListener('input', () => send(false));
      range.addEventListener('change', () => send(true));
      show();
      row.append(range, value);
      panel.append(row);
    }
    if (canVibrate) {
      const row = el('label', 'switch', '<span>Vibrace</span>');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = this.save.vibration;
      box.addEventListener('change', () => this.actions.vibration(box.checked));
      row.append(box);
      panel.append(row);
    }
    return panel;
  }

  private upgradeGrid(refresh: () => void): HTMLElement {
    const grid = el('div', 'upgrades');
    for (const id of Object.keys(UPGRADES) as UpgradeId[]) {
      const level = this.save.upgrades[id];
      const def = UPGRADES[id];
      const cost = upgradeCost(id, level);
      const max = level >= def.max;
      const b = el('button', 'upgrade');
      const name = el('b');
      name.textContent = def.name;
      const effect = el('small');
      effect.textContent = def.effect(level + (max ? 0 : 1));
      const price = el('span', 'cost', max ? 'max' : '<i class="coin"></i>');
      if (!max) price.append(number(cost));
      b.append(name, price, effect);
      b.disabled = max || this.save.coins < cost;
      b.addEventListener('click', () => {
        this.actions.buy(id);
        refresh();
      });
      grid.append(b);
    }
    return grid;
  }

  showMenu(selected = this.save.unlocked): void {
    this.hud.hidden = true;
    let level = selected;
    const screen = el('div', 'screen');
    const render = () => {
      const card = el('div', 'card');
      const picker = el('div', 'level');
      const prev = el('button', 'arrow', ICON.left);
      prev.setAttribute('aria-label', 'Předchozí level');
      prev.disabled = level <= 1;
      prev.addEventListener('click', () => { level--; render(); });
      const next = el('button', 'arrow', ICON.right);
      next.setAttribute('aria-label', 'Další level');
      next.disabled = level >= this.save.unlocked;
      next.addEventListener('click', () => { level++; render(); });
      const boss = bossFor(level);
      const info = el('div', '', `<h2>Level ${level}</h2><p>${ENVIRONMENT_NAMES[environmentFor(level)]}</p>${boss ? `<p class="tag">${boss === 'boss' ? 'Velký boss' : 'Malý boss'}</p>` : '<p>Hordy</p>'}`);
      info.querySelector('h2')!.after(starRow(starsOf(this.save, level)));
      picker.append(prev, info, next);
      card.append(picker, this.button('Hrát', 'btn', () => this.actions.play(level)), this.modes(level), this.upgradeGrid(render));
      const logo = el('h1', 'logo', 'Horde<span>Assault</span>');
      const head = el('div');
      head.append(this.topRow(), logo);
      logo.style.marginTop = '18px';
      screen.replaceChildren(head, card);
    };
    render();
    this.open(screen);
  }

  /** Tlačítka pod „Hrát“: nekonečný režim, postavy a denní odměna. */
  private modes(level: number): HTMLElement {
    const row = el('div', 'modes');
    const tile = (icon: string, title: string, note: string, onClick: () => void) => {
      const b = el('button', 'mode', icon);
      const name = el('b');
      name.textContent = title;
      const small = el('small');
      small.textContent = note;
      b.append(name, small);
      b.addEventListener('click', onClick);
      row.append(b);
      return b;
    };
    const open = this.save.unlocked >= ENDLESS_FROM;
    const endless = tile(ICON.endless, 'Nekonečno', !open ? `od levelu ${ENDLESS_FROM}` : this.save.best ? `${number(this.save.best)} m` : 'nový režim', () => this.actions.endless());
    endless.disabled = !open;
    tile(ICON.shirt, 'Postavy', `${this.save.skins.length} z ${SKIN_ORDER.length}`, () => this.showSkins(level));
    const starter = this.save.starter;
    tile(ICON.medal, 'Specialisté', starter ? UNITS[starter].name : 'vyber si', () => this.showUnits(level));
    const quests = this.actions.quests();
    const ready = waiting(this.save) + (dailyState(this.save).ready ? 1 : 0);
    const done = quests.filter((q) => q.claimed).length;
    tile(ICON.gift, 'Odměny', ready ? `${number(ready)} k vyzvednutí` : `úkoly ${done} z ${quests.length}`, () => this.showRewards(level)).classList.toggle('ready', ready > 0);
    return row;
  }

  private showSkins(level: number): void {
    const screen = el('div', 'screen dim');
    let pictures: Map<string, string> | null = null;
    const render = () => {
      const card = el('div', 'card', '<h2 class="title">Postavy</h2>');
      const grid = el('div', 'skins');
      for (const id of SKIN_ORDER) {
        const skin = SKINS[id];
        const owned = this.save.skins.includes(id);
        const on = this.save.skin === id;
        const b = el('button', `skin${on ? ' on' : ''}`);
        const img = el('img');
        img.alt = '';
        img.src = pictures?.get(skin.body) ?? EMPTY_PICTURE;
        const name = el('b');
        name.textContent = skin.name;
        const state = el('span', owned ? 'state' : 'cost', owned ? '' : '<i class="coin"></i>');
        state.append(on ? 'vybráno' : owned ? 'vybrat' : number(skin.cost));
        b.append(img, name, state);
        b.disabled = !owned && this.save.coins < skin.cost;
        b.setAttribute('aria-pressed', String(on));
        b.addEventListener('click', () => {
          void this.actions.skin(id);
          render();
        });
        grid.append(b);
      }
      const back = this.button('Zpět', 'btn second', () => this.showMenu(level));
      card.append(grid, back);
      screen.replaceChildren(this.topRow(), card);
    };
    render();
    this.open(screen);
    void this.actions.portraits().then((p) => {
      pictures = p;
      if (this.screen === screen) render();
    });
  }

  private showUnits(level: number): void {
    const screen = el('div', 'screen dim');
    let pictures: Map<string, string> | null = null;
    const render = () => {
      const { save } = this;
      const card = el('div', 'card', '<h2 class="title">Specialisté</h2><p class="lead">Vylepšení platí i pro ty ze sudů. Jednoho najatého si vezmeš s sebou od začátku.</p>');
      const list = el('div', 'team');
      for (const id of [...UNIT_ORDER].reverse()) {
        const rank = save.training[id];
        const locked = save.unlocked < UNITS[id].fromLevel;
        const max = rank >= UNIT_MAX_LEVEL;
        const cost = unitCost(id, rank);
        const row = el('div', `member${save.starter === id ? ' on' : ''}`);
        const img = el('img');
        img.alt = '';
        img.src = pictures?.get(UNIT_LOOKS[id].body) ?? EMPTY_PICTURE;
        const info = el('div', 'info', `<b>${UNITS[id].name}</b><small>${rank ? `úroveň ${rank}, ${unitEffect(id, rank)}` : UNITS[id].about}</small>`);
        const buy = el('button', 'cost', locked ? `od levelu ${UNITS[id].fromLevel}` : max ? 'max' : '<i class="coin"></i>');
        if (!locked && !max) buy.append(number(cost));
        buy.setAttribute('aria-label', `${rank ? 'Vylepšit' : 'Najmout'}: ${UNITS[id].name}`);
        buy.disabled = locked || max || save.coins < cost;
        buy.addEventListener('click', () => {
          this.actions.train(id);
          render();
        });
        row.append(img, info, buy);
        if (rank && !max) info.append(el('small', 'next', `další: ${unitEffect(id, rank + 1)}`));
        if (rank) {
          const on = save.starter === id;
          const take = this.button(on ? 'Jde s tebou' : 'Vzít s sebou', 'take', () => {
            this.actions.starter(on ? null : id);
            render();
          });
          take.setAttribute('aria-pressed', String(on));
          row.append(take);
        }
        list.append(row);
      }
      card.append(list, this.button('Zpět', 'btn second', () => this.showMenu(level)));
      screen.replaceChildren(this.topRow(), card);
    };
    render();
    this.open(screen);
    void this.actions.portraits().then((p) => {
      pictures = p;
      if (this.screen === screen) render();
    });
  }

  private showRewards(level: number): void {
    const screen = el('div', 'screen dim');
    let tab: 'daily' | 'awards' = 'daily';
    const render = () => {
      const card = el('div', 'card', '<h2 class="title">Odměny</h2>');
      const tabs = el('div', 'tabs');
      for (const [id, label] of [['daily', 'Dnes'], ['awards', 'Úspěchy']] as const) {
        const b = this.button(label, '', () => {
          tab = id;
          render();
        });
        b.setAttribute('aria-pressed', String(tab === id));
        const count = id === 'awards' ? achievements(this.save).filter((a) => a.ready).length : 0;
        if (count) b.append(el('i', 'dot', String(count)));
        tabs.append(b);
      }
      card.append(tabs, tab === 'daily' ? this.dailyTab(render) : this.awardsTab(render), this.button('Zpět', 'btn second', () => this.showMenu(level)));
      const scroll = screen.scrollTop;
      screen.replaceChildren(this.topRow(), card);
      screen.scrollTop = scroll;
    };
    render();
    this.open(screen);
  }

  /** Řádek úkolu nebo úspěchu: text, ukazatel a tlačítko s odměnou. */
  private task(title: string, note: string, progress: number, target: number, reward: number, state: 'open' | 'ready' | 'done', claim: () => void): HTMLElement {
    const row = el('div', `task ${state}`);
    const name = el('b');
    name.textContent = title;
    const info = el('div');
    info.append(name);
    if (note) info.append(Object.assign(el('small'), { textContent: note }));
    if (state !== 'done') {
      const bar = el('div', 'meter', `<i style="width:${Math.min(100, (progress / target) * 100)}%"></i><span>${number(Math.min(progress, target))} / ${number(target)}</span>`);
      info.append(bar);
    }
    const b = el('button', 'cost', state === 'done' ? ICON.check : '<i class="coin"></i>');
    if (state !== 'done') b.append(number(reward));
    b.setAttribute('aria-label', state === 'done' ? 'Vyzvednuto' : `Vyzvednout ${number(reward)} mincí`);
    b.disabled = state !== 'ready';
    b.addEventListener('click', claim);
    row.append(info, b);
    return row;
  }

  private dailyTab(refresh: () => void): HTMLElement {
    const box = el('div', 'tasks');
    const { ready, day, rewards } = dailyState(this.save);
    const grid = el('div', 'days');
    rewards.forEach((coins, i) => {
      const taken = i < day || (i === day && !ready);
      const cell = el('div', `day${taken ? ' taken' : ''}${i === day && ready ? ' today' : ''}`, `<small>${i + 1}. den</small><i class="coin"></i>`);
      const b = el('b');
      b.textContent = taken ? 'máš' : number(coins);
      cell.append(b);
      grid.append(cell);
    });
    box.append(grid);
    if (ready) box.append(this.button(`Vyzvednout ${number(rewards[day])}`, 'btn', () => {
      this.actions.claim();
      refresh();
    }));
    box.append(el('h3', '', 'Dnešní úkoly'));
    this.actions.quests().forEach((q, i) => {
      box.append(this.task(questText(q.metric, q.target), '', q.progress, q.target, questReward(this.save), q.claimed ? 'done' : q.progress >= q.target ? 'ready' : 'open', () => {
        this.actions.claimQuest(i);
        refresh();
      }));
    });
    box.append(el('p', 'lead', 'Zítra dostaneš tři nové.'));
    return box;
  }

  private awardsTab(refresh: () => void): HTMLElement {
    const box = el('div', 'tasks');
    // Co se dá vyzvednout, je nahoře, hotové úspěchy dole.
    const rank = (a: { ready: boolean; target: number | null }) => (a.ready ? 0 : a.target === null ? 2 : 1);
    for (const a of achievements(this.save).sort((x, y) => rank(x) - rank(y))) {
      const title = `${a.name} ${a.target === null ? a.tiers : a.tier + 1}/${a.tiers}`;
      box.append(this.task(title, a.target === null ? 'Všechno splněno' : questText(a.metric, a.target), a.progress, a.target ?? 1, a.reward, a.target === null ? 'done' : a.ready ? 'ready' : 'open', () => {
        this.actions.claimAchievement(a.metric);
        refresh();
      }));
    }
    return box;
  }

  showPause(): void {
    const screen = el('div', 'screen dim');
    const card = el('div', 'card result', '<h2>Pauza</h2>');
    const list = el('div');
    list.style.cssText = 'display:grid;gap:14px;margin-top:16px';
    list.append(this.volumePanel(), this.button('Pokračovat', 'btn', () => this.actions.resume()), this.button('Do menu', 'btn second', () => this.actions.menu()));
    card.append(list);
    screen.append(card);
    this.open(screen);
  }

  showResult(sim: Simulation, outcome: Outcome, completed: string[]): void {
    this.hud.hidden = true;
    const won = sim.state === 'won';
    let animated = false;
    const screen = el('div', 'screen dim');
    const render = () => {
      const { endless, id } = sim.level;
      const card = el('div', `card result ${won || outcome.record ? 'won' : 'lost'}`);
      const share = Math.round((sim.soldiers / sim.peakSoldiers) * 100);
      const title = endless ? `${number(outcome.meters)} m` : won ? 'Vítězství!' : 'Četa padla';
      const note = endless
        ? outcome.record ? 'Nový rekord!' : `Tvůj rekord je ${number(this.save.best)} m.`
        : won ? `Do cíle došlo ${share} % čety.${outcome.stars < 3 ? ` Na ${outcome.stars + 1}. hvězdu je potřeba ${Math.round(STAR_SHARE[outcome.stars] * 100)} %.` : ''}`
          : `Dostal ses na ${Math.round(sim.progress * 100)} % levelu ${id}.`;
      card.innerHTML = `<h2>${title}</h2><p>${note}</p>
        <div class="stats"><div><b>${number(sim.kills)}</b><span>zabito</span></div><div><b>${sim.peakSoldiers}</b><span>největší četa</span></div><div><b>+${number(sim.coins + outcome.starBonus)}</b><span>mincí</span></div></div>`;
      if (won && !endless) card.querySelector('h2')!.after(starRow(outcome.stars, animated ? 'big' : 'big pop'));
      animated = true;
      if (completed.length) {
        const list = el('div', 'finished', `<b>Splněno, odměna čeká v menu</b>`);
        for (const text of completed.slice(0, 3)) list.append(Object.assign(el('span'), { textContent: text }));
        if (completed.length > 3) list.append(Object.assign(el('span'), { textContent: `a další: ${completed.length - 3}` }));
        card.append(list);
      }
      const next = won ? id + 1 : id;
      const row = el('div', 'row');
      const menu = this.button('Menu', 'btn second', () => this.actions.menu());
      menu.style.cssText = 'width:auto;padding-inline:22px;min-height:60px';
      row.append(menu, this.button(endless ? 'Hrát znovu' : won ? 'Další level' : 'Zkusit znovu', 'btn', () => (endless ? this.actions.endless() : this.actions.play(next))));
      card.append(row, this.upgradeGrid(render));
      screen.replaceChildren(this.topRow(), card);
    };
    render();
    this.open(screen);
  }
}
