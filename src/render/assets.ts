import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { EnemyId, WeaponId } from '../sim/config';
import { bakeModel, type BakedModel, type ClipRequest } from './vat';

/** Všechny modely jsou od Kenneyho (kenney.nl, licence CC0). */
const BASE = `${import.meta.env.BASE_URL}models/`;

const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF>>();

export function loadGltf(path: string): Promise<GLTF> {
  let hit = cache.get(path);
  if (!hit) {
    hit = loader.loadAsync(`${BASE}${path}.glb`).then((gltf) => {
      gltf.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const src = m.material as THREE.MeshStandardMaterial;
        // Lambert je na mobilech levnější a stylizovaným modelům stačí.
        m.material = new THREE.MeshLambertMaterial({ map: src.map, color: src.color });
        if (src.map) applyTextureTransform(m, src.map);
      });
      return gltf;
    });
    cache.set(path, hit);
  }
  return hit;
}

/** KHR_texture_transform zapečeme přímo do UV, aby šly textury slučovat do atlasu. */
function applyTextureTransform(mesh: THREE.Mesh, map: THREE.Texture): void {
  const uv = mesh.geometry.getAttribute('uv');
  if (!uv || mesh.geometry.userData.uvBaked) return;
  mesh.geometry.userData.uvBaked = true;
  if (map.offset.x || map.offset.y || map.repeat.x !== 1 || map.repeat.y !== 1 || map.rotation) {
    map.updateMatrix();
    const v = new THREE.Vector2();
    const out = new Float32Array(uv.count * 2);
    for (let i = 0; i < uv.count; i++) {
      v.set(uv.getX(i), uv.getY(i)).applyMatrix3(map.matrix);
      out[i * 2] = v.x;
      out[i * 2 + 1] = v.y;
    }
    mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(out, 2));
    map.offset.set(0, 0);
    map.repeat.set(1, 1);
    map.rotation = 0;
    map.updateMatrix();
  }
}

function findClip(gltf: GLTF, name: string): THREE.AnimationClip {
  const clip = gltf.animations.find((c) => c.name === name);
  if (!clip) throw new Error(`Animace ${name} chybí`);
  return clip;
}

/** Nohy a trup z jedné animace, ruce z druhé. */
function mixArms(body: THREE.AnimationClip, arms: THREE.AnimationClip, name: string): THREE.AnimationClip {
  const isArm = (t: THREE.KeyframeTrack) => t.name.includes('arm-');
  return new THREE.AnimationClip(name, body.duration, [
    ...body.tracks.filter((t) => !isArm(t)),
    ...arms.tracks.filter(isArm),
  ]);
}

export const GUN_MODELS: Record<WeaponId, { path: string; scale: number }> = {
  pistol: { path: 'blaster/blaster-b', scale: 0.62 },
  smg: { path: 'blaster/blaster-n', scale: 0.6 },
  rifle: { path: 'blaster/blaster-d', scale: 0.6 },
  shotgun: { path: 'blaster/blaster-g', scale: 0.72 },
  minigun: { path: 'blaster/blaster-p', scale: 0.74 },
  rocket: { path: 'blaster/blaster-h', scale: 0.95 },
  laser: { path: 'blaster/blaster-f', scale: 0.56 },
};

interface EnemyLook {
  path: string;
  run: 'walk' | 'sprint';
  arms: string | null;
  tint: number;
}

const ENEMY_LOOKS: Record<Exclude<EnemyId, 'boss' | 'miniboss'>, EnemyLook> = {
  zombie: { path: 'mini/character-zombie', run: 'walk', arms: 'holding-both', tint: 0xffffff },
  runner: { path: 'graveyard/character-skeleton', run: 'sprint', arms: null, tint: 0xffffff },
  armored: { path: 'mini/character-knight', run: 'walk', arms: null, tint: 0xffffff },
  exploder: { path: 'mini/character-robot', run: 'sprint', arms: null, tint: 0xff8a5c },
  tank: { path: 'blocky/character-o', run: 'walk', arms: null, tint: 0xffffff },
  mutant: { path: 'mini/character-alien', run: 'walk', arms: 'holding-both', tint: 0xffffff },
};

/** Boss podle prostředí, ve stejném pořadí jako ENVIRONMENTS. */
const BOSS_PATHS = [
  'graveyard/character-vampire',
  'blocky/character-l',
  'graveyard/character-skeleton',
  'graveyard/character-ghost',
  'blocky/character-g',
  'graveyard/character-keeper',
];

export interface Assets {
  soldiers: Record<WeaponId, BakedModel>;
  guns: Record<WeaponId, THREE.Object3D>;
  enemies: Record<Exclude<EnemyId, 'boss' | 'miniboss'>, { model: BakedModel; tint: number }>;
  bosses: BakedModel[];
  miniboss: BakedModel;
}

/** Kopie modelu srovnaná na stejnou výšku, sady mají různá měřítka. */
function standard(gltf: GLTF): THREE.Object3D {
  const root = cloneSkinned(gltf.scene);
  const height = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()).y;
  if (height > 0.9) root.scale.multiplyScalar(0.76 / height);
  return root;
}

async function bakeEnemy(look: EnemyLook): Promise<BakedModel> {
  const gltf = await loadGltf(look.path);
  const run = findClip(gltf, look.run);
  const clips: ClipRequest[] = [
    { name: 'run', clip: look.arms ? mixArms(run, findClip(gltf, look.arms), 'run') : run, frames: 14 },
    { name: 'die', clip: findClip(gltf, 'die'), frames: 10 },
  ];
  return bakeModel(standard(gltf), clips);
}

async function bakeBoss(path: string): Promise<BakedModel> {
  const gltf = await loadGltf(path);
  return bakeModel(standard(gltf), [
    { name: 'run', clip: findClip(gltf, 'walk'), frames: 18 },
    { name: 'attack', clip: findClip(gltf, 'attack-melee-right'), frames: 16 },
    { name: 'die', clip: findClip(gltf, 'die'), frames: 14 },
  ]);
}

async function bakeSoldier(weapon: WeaponId): Promise<BakedModel> {
  const gltf = await loadGltf('mini/character-soldier');
  const root = cloneSkinned(gltf.scene);
  const gun = (await loadGltf(GUN_MODELS[weapon].path)).scene.clone(true);
  // Zbraň je záměrně větší a u pravého boku, aby byla vidět i zezadu shora.
  gun.scale.setScalar(GUN_MODELS[weapon].scale * 1.25);
  gun.position.set(-0.19, 0.14, 0.34);
  gun.rotation.y = Math.PI;
  root.getObjectByName('torso')!.add(gun);
  const run = findClip(gltf, 'sprint');
  return bakeModel(root, [
    { name: 'run', clip: mixArms(run, findClip(gltf, 'holding-both'), 'run'), frames: 14 },
    { name: 'die', clip: findClip(gltf, 'die'), frames: 10 },
  ]);
}

export async function loadAssets(onProgress: (done: number) => void): Promise<Assets> {
  const jobs: Promise<unknown>[] = [];
  const track = <T>(p: Promise<T>): Promise<T> => {
    jobs.push(p);
    void p.then(() => onProgress(++done / jobs.length));
    return p;
  };
  let done = 0;
  const weapons = Object.keys(GUN_MODELS) as WeaponId[];
  const soldiers = Object.fromEntries(weapons.map((w) => [w, track(bakeSoldier(w))]));
  const guns = Object.fromEntries(weapons.map((w) => [w, track(loadGltf(GUN_MODELS[w].path))]));
  const enemies = Object.entries(ENEMY_LOOKS).map(([id, look]) => [id, look, track(bakeEnemy(look))] as const);
  const bosses = BOSS_PATHS.map((p) => track(bakeBoss(p)));
  const miniboss = track(bakeBoss('blocky/character-d'));

  const out = {
    soldiers: {} as Assets['soldiers'],
    guns: {} as Assets['guns'],
    enemies: {} as Assets['enemies'],
    bosses: await Promise.all(bosses),
    miniboss: await miniboss,
  };
  for (const w of weapons) {
    out.soldiers[w] = await soldiers[w];
    out.guns[w] = (await guns[w]).scene;
  }
  for (const [id, look, model] of enemies) out.enemies[id as keyof Assets['enemies']] = { model: await model, tint: look.tint };
  return out;
}
