import { POWERS, SKILL_HINTS, UNITS, UNIT_ORDER, UPGRADES, WEAPONS, upgradeCost, type GateKind, type PowerId, type UnitId, type UpgradeId } from '../sim/config';
import { ENVIRONMENT_NAMES, bossFor, environmentFor } from '../sim/levels';
import type { SimEvent, Simulation } from '../sim/Simulation';
import type { SaveData } from '../core/save';
import { gateValue } from '../render/items';

const ICON = {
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
  pause(): void;
  resume(): void;
  menu(): void;
  buy(id: UpgradeId): void;
  toggleSound(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (html) e.innerHTML = html;
  return e;
}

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
  private readonly danger = el('div', 'danger');
  private readonly hint = el('div', 'hint', 'Táhni prstem doleva a doprava.<br>Vlevo střílej hordu, vpravo sbírej bonusy.');
  private readonly powers = new Map<PowerId, HTMLElement>();
  private readonly units = new Map<UnitId, HTMLElement>();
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
    this.hud.append(this.danger, top, this.bossBox, this.hint, this.count, this.status);
    this.hud.hidden = true;
    root.append(this.hud);
  }

  // ---------- Hra ----------

  showHud(sim: Simulation): void {
    this.closeScreen();
    this.hud.hidden = false;
    this.levelChip.textContent = `Level ${sim.level.id}`;
    this.goal.innerHTML = sim.level.boss ? ICON.skull : ICON.flag;
    this.hint.hidden = sim.level.id > 2;
    this.shownCount = -1;
    this.toastEl?.remove();
    this.count.className = 'count';
  }

  updateHud(sim: Simulation, project: (x: number, y: number, z: number) => { x: number; y: number }): void {
    this.progress.style.width = `${sim.progress * 100}%`;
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
    const p = project(sim.x, 1.75, -0.4);
    this.count.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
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
      else if (e.t === 'skill') this.toast(SKILL_HINTS[e.skill], 'bad');
      else if (e.t === 'finalWave') this.toast('Poslední horda!', 'bad');
      else if (e.t === 'soldierLost') {
        this.danger.classList.remove('on');
        void this.danger.offsetWidth;
        this.danger.classList.add('on');
      }
    }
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
    coins.append(String(this.save.coins));
    const sound = el('button', 'icon-btn', this.save.muted ? ICON.mute : ICON.sound);
    sound.setAttribute('aria-label', this.save.muted ? 'Zapnout zvuk' : 'Vypnout zvuk');
    sound.addEventListener('click', () => {
      this.actions.toggleSound();
      top.replaceWith(this.topRow());
    });
    top.append(coins, sound);
    return top;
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
      if (!max) price.append(String(cost));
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
      picker.append(prev, info, next);
      card.append(picker, this.button('Hrát', 'btn', () => this.actions.play(level)), this.upgradeGrid(render));
      const logo = el('h1', 'logo', 'Horde<span>Assault</span>');
      const head = el('div');
      head.append(this.topRow(), logo);
      logo.style.marginTop = '18px';
      screen.replaceChildren(head, card);
    };
    render();
    this.open(screen);
  }

  showPause(): void {
    const screen = el('div', 'screen dim');
    const card = el('div', 'card result', '<h2>Pauza</h2>');
    const list = el('div');
    list.style.cssText = 'display:grid;gap:14px;margin-top:16px';
    list.append(this.button('Pokračovat', 'btn', () => this.actions.resume()), this.button('Do menu', 'btn second', () => this.actions.menu()));
    card.append(list);
    screen.append(this.topRow(), card);
    this.open(screen);
  }

  showResult(sim: Simulation): void {
    this.hud.hidden = true;
    const won = sim.state === 'won';
    const screen = el('div', 'screen dim');
    const render = () => {
      const card = el('div', `card result ${won ? 'won' : 'lost'}`);
      card.innerHTML = `<h2>${won ? 'Vítězství!' : 'Četa padla'}</h2><p>${won ? `Level ${sim.level.id} je za tebou.` : `Dostal ses na ${Math.round(sim.progress * 100)} % levelu ${sim.level.id}.`}</p>
        <div class="stats"><div><b>${sim.kills}</b><span>zabito</span></div><div><b>${sim.peakSoldiers}</b><span>největší četa</span></div><div><b>+${sim.coins}</b><span>mincí</span></div></div>`;
      const next = won ? sim.level.id + 1 : sim.level.id;
      const row = el('div', 'row');
      const menu = this.button('Menu', 'btn second', () => this.actions.menu());
      menu.style.cssText = 'width:auto;padding-inline:22px;min-height:60px';
      row.append(menu, this.button(won ? 'Další level' : 'Zkusit znovu', 'btn', () => this.actions.play(next)));
      card.append(row, this.upgradeGrid(render));
      screen.replaceChildren(this.topRow(), card);
    };
    render();
    this.open(screen);
  }
}
