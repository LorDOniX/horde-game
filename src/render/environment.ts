import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF } from '../sim/config';
import type { EnvironmentId } from '../sim/levels';
import { Rng } from '../sim/rng';
import { loadGltf } from './assets';
import type { Particles } from './particles';
import { THEMES, type Theme } from './themes';

const CHUNK = 24;
const CHUNKS = 6;
const VARIANTS = 3;
const FRONT = 22;

function roadTexture(theme: Theme): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = theme.road;
  ctx.fillRect(0, 0, 512, 512);
  const rng = new Rng(5);
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(255,255,255,0.028)' : 'rgba(30,20,60,0.032)';
    const s = rng.range(4, 26);
    ctx.fillRect(rng.range(0, 512), rng.range(0, 512), s, s * rng.range(0.4, 1));
  }
  // Pravý jízdní pruh je o odstín světlejší, aby bylo jasné, kde jezdí bonusy.
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fillRect(256, 0, 256, 512);
  ctx.fillStyle = theme.roadLine;
  ctx.fillRect(250, 60, 12, 250);
  ctx.globalAlpha = 0.65;
  ctx.fillRect(12, 0, 8, 512);
  ctx.fillRect(492, 0, 8, 512);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.repeat.set(1, 130 / 12);
  return t;
}

const WATER_FRAGMENT = /* glsl */ `
  uniform vec3 uColor; uniform float uTime; uniform float uScroll; varying vec3 vWorld;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    vec2 p = vec2(vWorld.x, vWorld.z - uScroll) * 0.42;
    float w = sin(p.x * 1.7 + uTime * 0.9 + sin(p.y * 1.3)) + sin(p.y * 2.3 - uTime * 1.1 + sin(p.x * 1.9 + uTime * 0.3));
    float foam = smoothstep(1.55, 1.62, w);
    vec3 c = uColor * (0.9 + 0.07 * w);
    c = mix(c, vec3(0.93, 0.99, 1.0), foam * 0.75);
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

/** Silnice, okolí, světla a počasí jednoho prostředí. Svět se posouvá, četa stojí. */
export class Environment {
  readonly group = new THREE.Group();
  readonly theme: Theme;
  private readonly road: THREE.CanvasTexture;
  private readonly water: THREE.ShaderMaterial | null = null;
  private readonly chunks: THREE.Group[] = [];
  private readonly disposables: { dispose(): void }[] = [];
  private scroll = 0;
  private weatherAcc = 0;

  private constructor(theme: Theme) {
    this.theme = theme;
    this.road = roadTexture(theme);
    const roadMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_HALF * 2 + 0.6, 130).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ map: this.road }),
    );
    roadMesh.position.z = -43;
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);

    const curbMaterial = new THREE.MeshLambertMaterial({ color: theme.curb });
    const curb = new THREE.BoxGeometry(0.7, 0.5, 130);
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(curb, curbMaterial);
      m.position.set(s * (ROAD_HALF + 0.6), 0.05, -43);
      m.receiveShadow = true;
      this.group.add(m);
    }

    if (theme.ground.kind === 'water') {
      this.water = new THREE.ShaderMaterial({
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uColor: { value: new THREE.Color(theme.ground.color) }, uTime: { value: 0 }, uScroll: { value: 0 } },
        vertexShader: `varying vec3 vWorld;
          #include <fog_pars_vertex>
          void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
          }`,
        fragmentShader: WATER_FRAGMENT,
        fog: true,
      });
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(260, 220).rotateX(-Math.PI / 2), this.water);
      sea.position.set(0, -5, -60);
      this.group.add(sea);
    } else if (theme.ground.kind === 'solid') {
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(260, 220).rotateX(-Math.PI / 2),
        new THREE.MeshLambertMaterial({ color: theme.ground.color }),
      );
      ground.position.set(0, -0.12, -60);
      ground.receiveShadow = true;
      this.group.add(ground);
    }
  }

  static async create(id: EnvironmentId): Promise<Environment> {
    const env = new Environment(THEMES[id]);
    await env.buildChunks();
    return env;
  }

  private async buildChunks(): Promise<void> {
    const paths = [...new Set(this.theme.scatter.flatMap((s) => s.models))];
    const models = new Map<string, THREE.Object3D>();
    await Promise.all(paths.map(async (p) => models.set(p, (await loadGltf(p)).scene)));

    const variants: { geometry: THREE.BufferGeometry; material: THREE.Material }[][] = [];
    for (let v = 0; v < VARIANTS; v++) {
      const rng = new Rng(101 + v * 37);
      const buckets = new Map<string, { material: THREE.MeshLambertMaterial; parts: THREE.BufferGeometry[] }>();
      const place = (path: string, matrix: THREE.Matrix4, tint: number) => {
        const root = models.get(path)!;
        root.updateMatrixWorld(true);
        root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const material = mesh.material as THREE.MeshLambertMaterial;
          // Modely bez textury (Nature Kit) mají desítky barev; ty jdou do vrcholů, ať stačí jeden materiál.
          const kit = material.map ? path.split('/')[0] : 'colors';
          let bucket = buckets.get(kit);
          if (!bucket) {
            const m = material.clone();
            m.color.set(0xffffff);
            m.vertexColors = true;
            buckets.set(kit, (bucket = { material: m, parts: [] }));
          }
          const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
          for (const name of Object.keys(geometry.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geometry.deleteAttribute(name);
          const count = geometry.getAttribute('position').count;
          if (!geometry.getAttribute('uv')) geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
          const color = new THREE.Color(tint);
          color.multiply(material.color);
          const colors = new Float32Array(count * 3);
          for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
          geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
          geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(matrix, mesh.matrixWorld));
          bucket.parts.push(geometry);
        });
      };

      for (const s of this.theme.scatter) {
        for (const side of [-1, 1]) {
          for (let i = 0; i < s.count; i++) {
            if (s.chance !== undefined && !rng.chance(s.chance)) continue;
            const z = s.even ? ((i + 0.5) / s.count - 0.5) * CHUNK : rng.range(-CHUNK / 2, CHUNK / 2);
            const x = side * rng.range(s.from, s.to);
            const turn = s.turn ?? 'free';
            const yaw = turn === 'free' ? rng.range(0, Math.PI * 2) : turn === 'road' ? -side * (Math.PI / 2) : side > 0 ? 0 : Math.PI;
            const k = s.scale * (1 + rng.range(-1, 1) * (s.jitter ?? 0));
            const matrix = new THREE.Matrix4().compose(
              new THREE.Vector3(x, s.y ?? 0, z),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
              new THREE.Vector3(k, k, k),
            );
            place(rng.pick(s.models), matrix, s.tint ?? 0xffffff);
          }
        }
      }
      variants.push([...buckets.values()].map((b) => {
        const geometry = mergeGeometries(b.parts)!;
        this.disposables.push(geometry, b.material);
        return { geometry, material: b.material };
      }));
    }

    for (let i = 0; i < CHUNKS; i++) {
      const chunk = new THREE.Group();
      for (const { geometry, material } of variants[i % VARIANTS]) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        chunk.add(mesh);
      }
      this.chunks.push(chunk);
      this.group.add(chunk);
    }
    this.placeChunks();
  }

  private placeChunks(): void {
    const total = CHUNK * CHUNKS;
    this.chunks.forEach((c, i) => {
      c.position.z = FRONT - (((i * CHUNK - this.scroll) % total) + total) % total;
    });
  }

  update(dt: number, speed: number, time: number, particles: Particles): void {
    this.scroll += speed * dt;
    this.road.offset.y = (this.scroll / 12) % 1;
    if (this.water) {
      this.water.uniforms.uTime.value = time;
      this.water.uniforms.uScroll.value = this.scroll;
    }
    this.placeChunks();

    const w = this.theme.weather;
    if (!w) return;
    this.weatherAcc += dt * (w === 'snow' ? 46 : w === 'stars' ? 14 : 9);
    while (this.weatherAcc >= 1) {
      this.weatherAcc--;
      const x = (Math.random() - 0.5) * 34;
      const z = -48 + Math.random() * 50;
      if (w === 'snow') particles.spawn({ x, y: 11, z, vx: -0.8, vy: -3.2, color: 0xffffff, size: 0.16, life: 3.4, grow: 0 });
      else if (w === 'dust') particles.spawn({ x, y: 0.4 + Math.random() * 2, z, vx: 3.5, vy: 0.2, color: 0xf3d09a, size: 0.2, life: 2.6, grow: 0.5 });
      else if (w === 'leaves') particles.spawn({ x, y: 8, z, vx: -1.2, vy: -1.6, color: Math.random() < 0.5 ? 0x8fd05a : 0xd7e36a, size: 0.17, life: 4.5, grow: 0 });
      else particles.spawn({ x: Math.sign(x) * (8 + Math.abs(x)), y: -4 - Math.random() * 10, z: z - 14, color: 0xc9d4ff, size: 0.22, life: 4, glow: true, grow: 0 });
    }
  }

  dispose(): void {
    this.road.dispose();
    this.water?.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
