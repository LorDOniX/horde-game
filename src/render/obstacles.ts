import * as THREE from 'three';
import type { Obstacle } from '../sim/Simulation';
import { loadGltf } from './assets';
import type { Theme } from './themes';

export interface ObstacleModels {
  wrecks: THREE.Object3D[];
  fence: THREE.Object3D;
}

/** Zvětší model tak, aby se vešel do dané šířky a výšky, a postaví ho na zem do středu. */
async function fitted(path: string, width: number, height: number, tint?: number): Promise<THREE.Object3D> {
  const source = (await loadGltf(path)).scene.clone(true);
  const box = new THREE.Box3().setFromObject(source);
  const size = box.getSize(new THREE.Vector3());
  // Delší strana modelu míří napříč silnicí.
  const turned = size.z > size.x;
  const scale = Math.min(width / Math.max(size.x, size.z), height / size.y);
  const center = box.getCenter(new THREE.Vector3());
  source.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
  source.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    if (tint === undefined) return;
    const material = (mesh.material as THREE.MeshLambertMaterial).clone();
    material.color.multiply(new THREE.Color(tint));
    mesh.material = material;
  });
  const spin = new THREE.Group().add(source);
  spin.rotation.y = turned ? Math.PI / 2 : 0;
  spin.scale.setScalar(scale);
  return new THREE.Group().add(spin);
}

export async function loadObstacles(theme: Theme): Promise<ObstacleModels> {
  const { wrecks, fence, tint } = theme.obstacles;
  return {
    wrecks: await Promise.all(wrecks.map((path) => fitted(path, 2.7, 1.9, tint))),
    fence: await fitted(fence, 1.55, 1.15),
  };
}

function stripes(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffc533';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#2a2140';
  for (const x of [-64, 0, 64]) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 64, 0);
    ctx.lineTo(x + 96, 0);
    ctx.lineTo(x + 32, 64);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const flat = (geometry: THREE.BufferGeometry) => geometry.rotateX(-Math.PI / 2);
const square = flat(new THREE.PlaneGeometry(1, 1));
const warnRing = flat(new THREE.RingGeometry(0.86, 1, 40));
const mineBase = new THREE.CylinderGeometry(0.36, 0.44, 0.16, 18).translate(0, 0.08, 0);
const mineDome = new THREE.SphereGeometry(0.24, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.15, 0);
const mineSteel = new THREE.MeshLambertMaterial({ color: 0x3b3654 });
const lit = new THREE.MeshBasicMaterial({ color: 0xff3b30, toneMapped: false });
const dark = new THREE.MeshBasicMaterial({ color: 0x7d1620, toneMapped: false });
const warn = new THREE.MeshBasicMaterial({ color: 0xff4a3d, transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false });
let hatch: THREE.MeshBasicMaterial | null = null;

/** Zátaras, mina nebo zavřený kus silnice. */
export class ObstacleView {
  readonly group = new THREE.Group();
  private readonly dome: THREE.Mesh | null = null;
  private readonly ground: THREE.BufferGeometry | null = null;

  constructor(o: Obstacle, models: ObstacleModels) {
    if (o.kind === 'mine') {
      const base = new THREE.Mesh(mineBase, mineSteel);
      base.castShadow = true;
      this.dome = new THREE.Mesh(mineDome, lit);
      const ring = new THREE.Mesh(warnRing, warn);
      ring.position.y = 0.04;
      ring.scale.setScalar(0.68);
      for (const m of [base, this.dome, ring]) m.position.z = -o.size;
      this.group.add(base, this.dome, ring);
    } else if (o.kind === 'wreck') {
      const body = models.wrecks[o.id % models.wrecks.length].clone(true);
      body.position.z = -o.length / 2;
      body.rotation.y = ((o.id * 37) % 7) * 0.09 - 0.27;
      this.group.add(body);
    } else this.ground = this.close(o, models.fence);
  }

  /** Šrafovaná plocha ohrazená zábranami z čela a podél volné strany. */
  private close(o: Obstacle, fence: THREE.Object3D): THREE.BufferGeometry {
    hatch ??= new THREE.MeshBasicMaterial({ map: stripes(), transparent: true, opacity: 0.62, depthWrite: false });
    const geometry = square.clone().scale(o.size * 2, 1, o.length);
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * o.size * 1.1, (uv.getY(i) * o.length) / 1.8);
    const area = new THREE.Mesh(geometry, hatch);
    area.position.set(0, 0.035, -o.length / 2);
    area.renderOrder = 1;
    this.group.add(area);
    const inner = -Math.sign(o.x) * o.size;
    const put = (x: number, z: number, turn: number) => {
      const piece = fence.clone(true);
      piece.position.set(x, 0, z);
      piece.rotation.y = turn;
      this.group.add(piece);
    };
    for (const x of [-0.5, 0.5]) put(x * o.size, -0.2, 0);
    const count = Math.round(o.length / 1.7);
    for (let i = 0; i < count; i++) put(inner, -((i + 0.5) / count) * o.length, Math.PI / 2);
    return geometry;
  }

  update(o: Obstacle, time: number): void {
    this.group.position.set(o.x, 0, o.z);
    if (this.dome) this.dome.material = (time * 2.6 + o.id * 0.37) % 1 < 0.5 ? lit : dark;
  }

  dispose(): void {
    this.ground?.dispose();
  }
}
