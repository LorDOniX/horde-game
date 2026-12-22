import * as THREE from 'three';
import type { GateKind } from '../sim/config';
import type { Crate, Gate } from '../sim/Simulation';
import type { Assets } from './assets';
import { Crowd } from './vat';
import { Label, drawPowerIcon, outlined } from './labels';

const GATE_TEXT: Record<GateKind, string> = {
  soldiers: 'VOJÁCI',
  multiply: 'VOJÁCI',
  damage: 'POŠKOZENÍ',
  rate: 'KADENCE',
  pierce: 'PRŮRAZ',
  multishot: 'STŘELY NAVÍC',
};

export function gateValue(kind: GateKind, value: number): string {
  if (kind === 'multiply') return `×${String(value).replace('.', ',')}`;
  const sign = value >= 0 ? '+' : '−';
  return `${sign}${Math.abs(value)}${kind === 'damage' || kind === 'rate' ? ' %' : ''}`;
}

const GOOD: Record<GateKind, number> = {
  soldiers: 0x2f8bff,
  multiply: 0xffb21e,
  damage: 0x24b36b,
  rate: 0x24b36b,
  pierce: 0x9a5cf0,
  multishot: 0x9a5cf0,
};
const BAD = 0xe8413a;
const MYSTERY = 0x7a4df0;
const RISK = 0xff8a1f;

const post = new THREE.CylinderGeometry(0.1, 0.12, 3, 8).translate(0, 1.5, 0);
const cap = new THREE.SphereGeometry(0.17, 10, 8);
const plane = new THREE.PlaneGeometry(1, 1);

export class GateView {
  readonly group = new THREE.Group();
  private readonly label: Label;
  private readonly panel: THREE.MeshBasicMaterial;
  private readonly frame: THREE.MeshLambertMaterial;
  private readonly text: THREE.MeshBasicMaterial;
  private readonly textMesh: THREE.Mesh;

  constructor(gate: Gate) {
    this.label = new Label(512, gate.extra ? 540 : 384);
    this.panel = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
    this.frame = new THREE.MeshLambertMaterial();
    this.text = new THREE.MeshBasicMaterial({ map: this.label.texture, transparent: true, depthWrite: false, toneMapped: false });
    const w = gate.width - 0.16;
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(post, this.frame);
      p.position.x = (s * w) / 2;
      p.castShadow = true;
      const c = new THREE.Mesh(cap, this.frame);
      c.position.set((s * w) / 2, 3.05, 0);
      this.group.add(p, c);
    }
    const panel = new THREE.Mesh(plane, this.panel);
    panel.scale.set(w, 2.5, 1);
    panel.position.y = 1.65;
    panel.renderOrder = 4;
    this.textMesh = new THREE.Mesh(plane, this.text);
    this.textMesh.position.set(0, 1.65, 0.12);
    this.group.rotation.x = -0.22;
    this.textMesh.renderOrder = 5;
    this.group.add(panel, this.textMesh);
  }

  update(gate: Gate, time: number): void {
    this.group.position.set(gate.x, 0, gate.z);
    const color = gate.hidden ? MYSTERY : gate.extra ? RISK : gate.value >= 0 ? GOOD[gate.kind] : BAD;
    this.panel.color.setHex(color);
    this.frame.color.setHex(color).lerp(new THREE.Color(0xffffff), 0.25);
    const hit = Math.max(0, 1 - (time - gate.hitAt) / 0.12);
    this.panel.opacity = (gate.hidden || gate.extra ? 0.62 : 0.48) + hit * 0.25;
    const size = Math.min(gate.width - 0.12, 3.5) * (1 + (gate.step ? hit * 0.05 : 0));
    this.textMesh.scale.set(size, size * (gate.extra ? 540 / 512 : 0.75), 1);
    this.label.draw(`${gate.kind}${gate.value}`, (ctx, w, h) => {
      if (gate.hidden) {
        outlined(ctx, '?', w / 2, h * 0.5, 300, w);
      } else if (gate.extra) {
        // Zisk nahoře, cena dole.
        outlined(ctx, gateValue(gate.kind, gate.value), w / 2, h * 0.17, 170, w * 0.96);
        outlined(ctx, GATE_TEXT[gate.kind], w / 2, h * 0.41, 84, w * 0.96);
        outlined(ctx, gateValue(gate.extra.kind, gate.extra.value), w / 2, h * 0.66, 140, w * 0.96, '#ffc9c2');
        outlined(ctx, GATE_TEXT[gate.extra.kind], w / 2, h * 0.88, 84, w * 0.96, '#ffc9c2');
      } else {
        outlined(ctx, gateValue(gate.kind, gate.value), w / 2, h * 0.38, 200, w * 0.92);
        outlined(ctx, GATE_TEXT[gate.kind], w / 2, h * 0.79, 80, w * 0.94);
      }
    });
  }

  dispose(): void {
    this.label.texture.dispose();
    this.panel.dispose();
    this.frame.dispose();
    this.text.dispose();
  }
}

const POWER_COLOR: Record<string, string> = { airstrike: '#ff7a2e', freeze: '#35b4f5', shield: '#3f7dff', rage: '#f0443a' };

export class CrateView {
  readonly group = new THREE.Group();
  private readonly hp = new Label(256, 128);
  private readonly icon: Label | null = null;
  private readonly recruit: Crowd | null = null;
  private readonly body: THREE.Object3D;
  private readonly prize: THREE.Object3D;
  private readonly materials: THREE.Material[] = [];

  constructor(crate: Crate, barrel: THREE.Object3D, assets: Assets) {
    this.body = barrel.clone(true);
    this.group.add(this.body);

    const hpMaterial = new THREE.SpriteMaterial({ map: this.hp.texture, depthTest: false, toneMapped: false });
    const hp = new THREE.Sprite(hpMaterial);
    hp.scale.set(2, 1, 1);
    hp.position.set(0, 0.75, 1);
    hp.renderOrder = 6;
    this.group.add(hp);
    this.materials.push(hpMaterial);

    const reward = crate.reward;
    if (reward.type === 'weapon') {
      const gun = assets.guns[reward.weapon].clone(true);
      const box = new THREE.Box3().setFromObject(gun);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      gun.position.sub(center);
      this.prize = new THREE.Group().add(gun);
      this.prize.scale.setScalar(1.7 / Math.max(size.x, size.y, size.z));
    } else if (reward.type === 'unit') {
      // Na sudu stojí přímo ten, kdo se přidá.
      this.recruit = new Crowd(assets.units[reward.unit], 1);
      this.prize = this.recruit.mesh;
    } else {
      this.icon = new Label(192, 192);
      const color = reward.type === 'power' ? POWER_COLOR[reward.power] : '#2f8bff';
      this.icon.draw('i', (ctx, w) => {
        ctx.fillStyle = color;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(w / 2, w / 2, w * 0.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (reward.type === 'power') {
          ctx.translate(w / 2, w / 2);
          drawPowerIcon(ctx, reward.power);
        } else {
          outlined(ctx, `+${reward.count}`, w / 2, w * 0.54, 84, w * 0.8);
        }
      });
      const m = new THREE.SpriteMaterial({ map: this.icon.texture, toneMapped: false });
      this.materials.push(m);
      this.prize = new THREE.Sprite(m);
      this.prize.scale.setScalar(1.25);
    }
    this.group.add(this.prize);
  }

  update(crate: Crate, time: number): void {
    this.group.position.set(crate.x, 0, crate.z);
    const hit = Math.max(0, 1 - (time - crate.hitAt) / 0.1);
    this.body.scale.set(1 + hit * 0.07, 1 - hit * 0.05, 1 + hit * 0.07);
    if (this.recruit) {
      this.recruit.begin();
      this.recruit.add(0, 1.8, 0, Math.sin(time * 1.4) * 0.5, 1.5, 'run', time * 0.5);
      this.recruit.end();
    } else this.prize.position.y = 2.35 + Math.sin(time * 3) * 0.12;
    if (crate.reward.type === 'weapon') this.prize.rotation.set(0.25, time * 1.8, 0);
    const n = Math.max(1, Math.ceil(crate.hp));
    const text = n >= 10000 ? `${Math.round(n / 1000)}k` : String(n);
    this.hp.draw(text, (ctx, w, h) => outlined(ctx, text, w / 2, h / 2, 92, w * 0.9));
  }

  dispose(): void {
    this.hp.texture.dispose();
    this.icon?.texture.dispose();
    this.recruit?.dispose();
    for (const m of this.materials) m.dispose();
  }
}
