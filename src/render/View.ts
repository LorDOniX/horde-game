import * as THREE from 'three';
import { ENEMIES, MAX_ENEMIES, MAX_SOLDIERS, FLAMER_RANGE, ROAD_HALF, type EnemyId, type UnitId, type WeaponId } from '../sim/config';
import { ENVIRONMENTS, type EnvironmentId } from '../sim/levels';
import type { Hazard, HazardKind, SimEvent, Simulation } from '../sim/Simulation';
import { loadGltf, type Assets } from './assets';
import { Environment } from './environment';
import { CrateView, GateView } from './items';
import { ObstacleView, loadObstacles, type ObstacleModels } from './obstacles';
import { THEMES } from './themes';
import { Particles } from './particles';
import { Crowd } from './vat';

type MobId = Exclude<EnemyId, 'boss' | 'miniboss'>;

const BULLET_LOOK: Record<WeaponId, { color: number; width: number; length: number }> = {
  pistol: { color: 0xffe27a, width: 0.075, length: 0.6 },
  smg: { color: 0xffe27a, width: 0.065, length: 0.6 },
  rifle: { color: 0xffc04a, width: 0.075, length: 0.95 },
  shotgun: { color: 0xff9d3c, width: 0.085, length: 0.4 },
  minigun: { color: 0xffd23c, width: 0.07, length: 1.1 },
  rocket: { color: 0xffffff, width: 0.19, length: 0.9 },
  laser: { color: 0x5ff2ff, width: 0.085, length: 2.6 },
};

const GORE: Record<MobId, number[]> = {
  zombie: [0x59c98a, 0x2f9b73],
  runner: [0xe9e3d4, 0xc4bccb],
  armored: [0xb9b8e0, 0x8583b8],
  exploder: [0xff9a4a, 0xffd36b],
  tank: [0xd98a55, 0x57b07d],
  mutant: [0xa45cf2, 0xe9d8ff],
};

const HAZARD_COLOR: Record<HazardKind, number> = { rock: 0xff2d2d, charge: 0xff2d2d, quake: 0xff7a1f, beam: 0xd23cff, ice: 0x35b4f5, poison: 0x7ddc1f };

/** Zóna na silnici: obrys, výplň narůstající do zásahu a případně letící balvan. */
interface HazardView {
  circle: THREE.Group;
  strip: THREE.Group;
  materials: { edge: THREE.MeshBasicMaterial; fill: THREE.MeshBasicMaterial };
  circleFill: THREE.Mesh;
  stripFill: THREE.Mesh;
  edges: THREE.Mesh[];
  rock: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
}

export const UNIT_COLOR: Record<UnitId, number> = { medic: 0x3ddc7f, sniper: 0xffc533, flamer: 0xff6a2a };

const STRIP_FROM = -24;
const STRIP_TO = 8;

/** Základní zvětšení modelů: postavy od Kenneyho mají výšku kolem 0,7. */
const UNIT = 1.42;

interface Corpse {
  type: MobId | 'soldier';
  x: number;
  z: number;
  vx: number;
  vz: number;
  age: number;
  phase: number;
}

interface Ring {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  age: number;
  life: number;
  radius: number;
}

/** Převádí stav simulace na obraz. Herní pravidla tu žádná nejsou. */
export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.5, 200);
  readonly particles = new Particles();

  private readonly assets: Assets;
  private readonly sun = new THREE.DirectionalLight(0xffffff, 2.5);
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.5);
  private soldiers!: Record<WeaponId, Crowd>;
  private readonly units: Record<UnitId, Crowd>;
  /** Barevný kroužek pod specialistou. */
  private readonly marks: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly tracers: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; age: number }[] = [];
  private readonly mobs: Record<MobId, Crowd>;
  private readonly bosses: Crowd[];
  private readonly miniboss: Crowd;
  private readonly bullets: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly blobs: THREE.InstancedMesh;
  private readonly hazards: HazardView[] = [];
  private readonly beam: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly bossShield: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly rings: Ring[] = [];
  private readonly shield: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private barrel: THREE.Object3D = new THREE.Group();

  private environment: Environment | null = null;
  private readonly environments = new Map<EnvironmentId, Environment>();
  private readonly gates = new Map<number, GateView>();
  private readonly crates = new Map<number, CrateView>();
  private readonly obstacles = new Map<number, ObstacleView>();
  private readonly obstacleModels = new Map<EnvironmentId, ObstacleModels>();
  private corpses: Corpse[] = [];
  private readonly soldierPos: { x: number; z: number }[] = [];
  private shown = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly tint = new THREE.Color();
  private readonly cameraBase = new THREE.Vector3();
  private readonly lookAt = new THREE.Vector3();
  private shake = 0;
  private recoil = 0;
  private bossDying: { x: number; z: number; age: number; crowd: Crowd; scale: number } | null = null;
  private time = 0;

  constructor(canvas: HTMLCanvasElement, assets: Assets) {
    this.assets = assets;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.sun.position.set(-11, 24, 8);
    this.sun.target.position.set(0, 0, -13);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = -24;
    cam.right = 24;
    cam.top = 34;
    cam.bottom = -26;
    cam.near = 1;
    cam.far = 90;
    this.sun.shadow.bias = -0.0012;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target, this.hemi, this.particles.points);
    this.scene.fog = new THREE.Fog(0xffffff, 40, 90);

    const crowd = (model: Assets['miniboss'], n: number, emissive?: number) => {
      const c = new Crowd(model, n, { emissive });
      this.scene.add(c.mesh);
      return c;
    };
    this.setSquad(assets.soldiers);
    this.units = Object.fromEntries(Object.entries(assets.units).map(([u, m]) => [u, crowd(m, 8)])) as Record<UnitId, Crowd>;
    this.mobs = Object.fromEntries(
      Object.entries(assets.enemies).map(([id, e]) => [id, crowd(e.model, id === 'zombie' || id === 'runner' ? MAX_ENEMIES + 160 : 200)]),
    ) as Record<MobId, Crowd>;
    this.bosses = assets.bosses.map((m) => crowd(m, 1));
    this.miniboss = crowd(assets.miniboss, 1);

    this.bullets = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(1, 1, 2, 6).rotateX(Math.PI / 2).scale(1, 1, 0.34),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
      2000,
    );
    this.bullets.frustumCulled = false;
    this.bullets.count = 0;
    this.scene.add(this.bullets);

    // Kruhový stín pod nohama, když jsou skutečné stíny vypnuté.
    this.blobs = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x1b1533, transparent: true, opacity: 0.28, depthWrite: false }),
      MAX_ENEMIES + MAX_SOLDIERS + 4,
    );
    this.blobs.frustumCulled = false;
    this.blobs.visible = false;
    this.scene.add(this.blobs);

    this.marks = new THREE.InstancedMesh(new THREE.RingGeometry(0.25, 0.37, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ toneMapped: false }), 16);
    this.marks.setColorAt(0, new THREE.Color());
    this.marks.frustumCulled = false;
    this.marks.count = 0;
    this.scene.add(this.marks);
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.09, 1).translate(0, 0, 0.5),
        new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, depthWrite: false, toneMapped: false }),
      );
      mesh.visible = false;
      this.scene.add(mesh);
      this.tracers.push({ mesh, age: 1 });
    }

    this.beam = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      new THREE.MeshBasicMaterial({ color: 0xf3b8ff, transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }),
      8,
    );
    this.beam.frustumCulled = false;
    this.beam.renderOrder = 6;
    this.beam.count = 0;
    this.scene.add(this.beam);

    for (let i = 0; i < 14; i++) {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.72, 1, 40).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }),
      );
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      this.rings.push({ mesh, age: 1, life: 1, radius: 1 });
    }

    const dome = (color: string) => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: { uAlpha: { value: 0 }, uColor: { value: new THREE.Color(color).convertLinearToSRGB() } },
          vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
          fragmentShader: 'uniform float uAlpha; uniform vec3 uColor; varying vec3 vN; varying vec3 vV; void main(){ float r = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0); gl_FragColor = vec4(uColor, (0.13 + r * 0.8) * uAlpha); }',
        }),
      );
      mesh.renderOrder = 7;
      mesh.visible = false;
      this.scene.add(mesh);
      return mesh;
    };
    this.shield = dome('#59adff');
    this.bossShield = dome('#a8ecff');
  }

  private hazardView(index: number): HazardView {
    let view = this.hazards[index];
    if (view) return view;
    const material = (opacity: number) => new THREE.MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, toneMapped: false });
    const materials = { edge: material(0.95), fill: material(0.35) };
    const flat = (geometry: THREE.BufferGeometry, m: THREE.Material, order: number) => {
      const mesh = new THREE.Mesh(geometry.rotateX(-Math.PI / 2), m);
      mesh.renderOrder = order;
      return mesh;
    };
    const circle = new THREE.Group();
    const circleFill = flat(new THREE.CircleGeometry(1, 40), materials.fill, 1);
    circle.add(circleFill, flat(new THREE.RingGeometry(0.88, 1, 48), materials.edge, 2));
    const strip = new THREE.Group();
    const stripFill = flat(new THREE.PlaneGeometry(1, STRIP_TO - STRIP_FROM), materials.fill, 1);
    const edges = [0, 1].map(() => flat(new THREE.PlaneGeometry(0.16, STRIP_TO - STRIP_FROM), materials.edge, 2));
    strip.add(stripFill, ...edges);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ flatShading: true }));
    rock.castShadow = true;
    this.scene.add(circle, strip, rock);
    view = this.hazards[index] = { circle, strip, materials, circleFill, stripFill, edges, rock };
    return view;
  }

  async init(barrelPath: string, barrelScale: number): Promise<void> {
    const source = (await loadGltf(barrelPath)).scene.clone(true);
    source.scale.setScalar(barrelScale);
    source.traverse((o) => (o.castShadow = true));
    this.barrel = new THREE.Group().add(source);
  }

  /** Vymění vzhled celé čety. */
  setSquad(models: Assets['soldiers']): void {
    for (const c of Object.values(this.soldiers ?? {})) {
      this.scene.remove(c.mesh);
      c.dispose();
    }
    this.soldiers = Object.fromEntries(Object.entries(models).map(([w, m]) => {
      const c = new Crowd(m, MAX_SOLDIERS + 60);
      this.scene.add(c.mesh);
      return [w, c];
    })) as Record<WeaponId, Crowd>;
  }

  setShadows(on: boolean): void {
    this.sun.castShadow = on;
    this.blobs.visible = !on;
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1 ? 48 : 36;
    const pitch = THREE.MathUtils.degToRad(aspect < 0.8 ? 41 : aspect < 1.2 ? 40 : 37);
    // Najdeme nejmenší vzdálenost, ze které je u čety vidět celá šířka silnice.
    const target = this.lookAt;
    let lo = 8;
    let hi = 90;
    for (let i = 0; i < 24; i++) {
      const d = (lo + hi) / 2;
      this.frameAt(d, pitch);
      const side = this.v.set(ROAD_HALF + 0.75, 0, 1).project(this.camera).x;
      const near = this.v.set(0, 0, 6.3).project(this.camera).y;
      if (side > 0.98 || near < -1 || (aspect > 1 && d < 27)) lo = d;
      else hi = d;
    }
    this.frameAt(hi, pitch);
    this.cameraBase.copy(this.camera.position);
    this.camera.lookAt(target);
    this.particles.setViewport(height * pixelRatio, this.camera.fov);
  }

  private frameAt(distance: number, pitch: number): void {
    this.lookAt.set(0, 0, -distance * 0.24);
    this.camera.position.set(0, Math.sin(pitch) * distance, this.lookAt.z + Math.cos(pitch) * distance);
    this.camera.lookAt(this.lookAt);
    this.camera.updateMatrixWorld();
    this.camera.updateProjectionMatrix();
  }

  async setEnvironment(id: EnvironmentId): Promise<void> {
    let env = this.environments.get(id);
    if (!env) {
      const [created, models] = await Promise.all([Environment.create(id), loadObstacles(THEMES[id])]);
      env = created;
      this.environments.set(id, env);
      this.obstacleModels.set(id, models);
    }
    if (this.environment) this.scene.remove(this.environment.group);
    this.environment = env;
    this.scene.add(env.group);
    const t = env.theme;
    this.scene.background = new THREE.Color(t.sky);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(t.sky);
    fog.near = t.fogNear;
    fog.far = t.fogFar;
    this.sun.color.set(t.sun);
    this.sun.intensity = t.sunPower;
    this.hemi.color.set(t.hemiSky);
    this.hemi.groundColor.set(t.hemiGround);
    this.hemi.intensity = t.hemiPower;
  }

  begin(): void {
    for (const g of this.gates.values()) this.removeView(g);
    for (const c of this.crates.values()) this.removeView(c);
    for (const o of this.obstacles.values()) this.removeView(o);
    this.obstacles.clear();
    this.gates.clear();
    this.crates.clear();
    this.corpses = [];
    this.soldierPos.length = 0;
    this.shown = 0;
    this.bossDying = null;
    this.shake = 0;
    this.particles.clear();
    for (const r of this.rings) r.age = r.life;
  }

  private removeView(v: GateView | CrateView | ObstacleView): void {
    this.scene.remove(v.group);
    v.dispose();
  }

  // ---------- Události ----------

  handle(events: SimEvent[], sim: Simulation): void {
    let hits = 0;
    let flashes = 0;
    let booms = 0;
    for (const e of events) {
      switch (e.t) {
        case 'shot':
          this.recoil = 1;
          if (flashes++ < 5) this.particles.spawn({ x: e.x, y: 0.62, z: e.z - 0.25, color: BULLET_LOOK[e.weapon].color, size: 0.34, life: 0.05, glow: true, grow: 0.4 });
          break;
        case 'hit':
          if (hits++ < 7) this.particles.burst(e.x, 0.75, e.z, 2, { color: 0xffe9a8, speed: 3.4, size: 0.16, life: 0.2, glow: true });
          break;
        case 'kill':
          this.onKill(e.enemy, e.x, e.z, e.phase, sim);
          break;
        case 'explosion':
          if (booms++ < 8) this.explosion(e.x, e.z, e.radius);
          break;
        case 'soldierLost':
          this.shake = Math.max(this.shake, 0.22);
          for (let i = 0; i < Math.min(6, e.count); i++) {
            this.corpses.push({ type: 'soldier', x: e.x + (Math.random() - 0.5) * 0.9, z: e.z + Math.random() * 0.8, vx: (Math.random() - 0.5) * 4, vz: 2, age: 0, phase: 0 });
          }
          this.particles.burst(e.x, 0.6, e.z, 8, { color: [0xff5a4f, 0xffb3a8], speed: 4.5, size: 0.2, life: 0.5, gravity: 11 });
          break;
        case 'gate':
          this.ring(sim.x, 0.4, sim.halfWidth + 2.6, e.good ? 0x7ee0ff : 0xff5a4f, 0.5);
          this.particles.burst(sim.x, 0.6, 0.5, 26, { color: e.good ? [0x8fe3ff, 0xffffff, 0xffe27a] : [0xff5a4f, 0x8e2a44], speed: 6, size: 0.24, life: 0.7, gravity: 6, up: 1.3 });
          break;
        case 'gateStep':
          this.particles.burst(e.x, 1.5, e.z, 4, { color: 0xffffff, speed: 3.2, size: 0.2, life: 0.3, glow: true });
          break;
        case 'crate':
          this.shake = Math.max(this.shake, 0.25);
          this.particles.burst(e.x, 0.8, e.z, 26, { color: [0xe08a4e, 0xb85c3a, 0xffd36b], speed: 7, size: 0.32, life: 0.8, gravity: 14, up: 1.2 });
          this.ring(e.x, e.z, 2.4, 0xffd36b, 0.4);
          break;
        case 'crush':
          this.shake = 0.5;
          this.particles.burst(e.x, 0.7, e.z, 22, { color: [0xe08a4e, 0xb85c3a], speed: 6, size: 0.32, life: 0.7, gravity: 14 });
          break;
        case 'ability':
          this.shake = Math.max(this.shake, 0.6);
          this.ring(0, -14, 15, e.ability === 'freeze' ? 0x9fe4ff : 0xffa64a, 0.6);
          if (e.ability === 'freeze') for (let i = 0; i < 40; i++) this.particles.spawn({ x: (Math.random() - 0.5) * 12, y: Math.random() * 2, z: -Math.random() * 34, vy: 1.5, color: 0xd6f6ff, size: 0.4, life: 0.8, glow: true });
          break;
        case 'heal':
          this.ring(e.x, e.z, 1.1, UNIT_COLOR.medic, 0.5);
          this.particles.burst(e.x, 1.3, e.z, 8, { color: [0x3ddc7f, 0xffffff], speed: 1.6, size: 0.24, life: 0.7, up: 1.6 });
          break;
        case 'snipe': {
          const tracer = this.tracers.reduce((a, b) => (b.age > a.age ? b : a));
          tracer.age = 0;
          tracer.mesh.position.set(e.x, 0.75, e.z);
          tracer.mesh.scale.z = Math.hypot(e.tx - e.x, e.tz - e.z);
          tracer.mesh.rotation.y = Math.atan2(e.tx - e.x, e.tz - e.z);
          this.particles.burst(e.tx, 1, e.tz, 9, { color: [0xfff0b0, 0xffc533], speed: 5, size: 0.26, life: 0.3, glow: true });
          break;
        }
        case 'strike':
          this.onStrike(e.kind, e.shape, e.x, e.z, e.size);
          break;
        case 'skill':
          this.shake = Math.max(this.shake, 0.4);
          if (sim.boss) this.ring(sim.boss.x, sim.boss.z, 5, e.skill === 'poison' ? HAZARD_COLOR.poison : e.skill === 'shield' ? 0xa8ecff : 0xffd36b, 0.5);
          break;
        case 'shieldBroken':
          this.shake = Math.max(this.shake, 0.4);
          this.particles.burst(e.x, 2.4, e.z, 40, { color: [0xa8ecff, 0xffffff, 0x5cc4f2], speed: 9, size: 0.4, life: 0.8, gravity: 12, up: 1 });
          break;
        case 'mine':
          this.shake = Math.max(this.shake, 0.55);
          this.particles.burst(e.x, 0.2, e.z, 18, { color: [0x5d5470, 0x837a96, 0xffa63c], speed: 7, size: 0.4, life: 0.7, gravity: 13, up: 1.6 });
          break;
        case 'boss':
          this.shake = 0.6;
          break;
        case 'end':
          if (e.won) this.confetti();
          break;
      }
    }
  }

  private onKill(type: EnemyId, x: number, z: number, phase: number, sim: Simulation): void {
    if (type === 'boss' || type === 'miniboss') {
      this.shake = 1.1;
      this.bossDying = { x, z, age: 0, crowd: type === 'boss' ? this.bossCrowd(sim) : this.miniboss, scale: ENEMIES[type].scale };
      for (let i = 0; i < 5; i++) this.explosion(x + (Math.random() - 0.5) * 4, z + (Math.random() - 0.5) * 3, 2.6);
      return;
    }
    if (this.corpses.length < 150) this.corpses.push({ type, x, z, vx: (Math.random() - 0.5) * 2.4, vz: -3.5 - Math.random() * 3, age: 0, phase });
    const big = ENEMIES[type].scale > 1.5;
    this.particles.burst(x, 0.7, z, big ? 20 : 6, { color: GORE[type], speed: big ? 6 : 4, size: big ? 0.34 : 0.22, life: 0.5, gravity: 12 });
    if (big) this.shake = Math.max(this.shake, 0.3);
  }

  private onStrike(kind: HazardKind, shape: 'circle' | 'strip', x: number, z: number, size: number): void {
    const dust = { rock: [0x8a7fa8, 0x5f567d, 0xd9d2ea], ice: [0xa8ecff, 0xffffff, 0x5cc4f2], charge: [0xd9d2ea, 0x8a7fa8], quake: [0xffb067, 0xc9722f, 0x6b5a72], beam: [0xf3b8ff, 0xd23cff], poison: [0xb5f04a, 0x5fae1c] }[kind];
    this.shake = Math.max(this.shake, kind === 'beam' ? 0.3 : kind === 'poison' ? 0.2 : 0.75);
    if (shape === 'circle') {
      if (kind !== 'poison') this.ring(x, z, size * 1.7, kind === 'ice' ? 0xa8ecff : 0xffc27a, 0.45);
      this.particles.burst(x, 0.3, z, kind === 'poison' ? 14 : 30, { color: dust, speed: kind === 'poison' ? 4 : 7.5, size: 0.38, life: 0.7, gravity: 13, up: 1.1 });
      return;
    }
    const steps = kind === 'beam' ? 7 : 12;
    for (let i = 0; i < steps; i++) {
      const along = 4 - (i / steps) * 20;
      this.particles.burst(x + (Math.random() - 0.5) * size * 1.6, 0.2, along, Math.ceil(2 + size), { color: dust, speed: 5, size: 0.42, life: 0.6, gravity: kind === 'beam' ? 0 : 13, up: 1.5, glow: kind === 'beam' });
    }
  }

  private explosion(x: number, z: number, radius: number): void {
    this.shake = Math.max(this.shake, 0.14 * radius);
    this.ring(x, z, radius * 1.15, 0xffc76b, 0.32);
    this.particles.spawn({ x, y: 0.8, z, color: 0xffa63c, size: radius * 2, life: 0.16, glow: true, grow: 0.5 });
    this.particles.burst(x, 0.6, z, 12, { color: [0xffe08a, 0xff9a3c, 0xff5a2e], speed: radius * 3.4, size: 0.5, life: 0.34, glow: true });
    this.particles.burst(x, 0.6, z, 5, { color: [0x5d5470, 0x837a96], speed: radius * 1.2, size: 0.65, life: 0.7, up: 1.6, grow: 0.9 });
  }

  private ring(x: number, z: number, radius: number, color: number, life: number): void {
    const r = this.rings.reduce((a, b) => (b.age / b.life > a.age / a.life ? b : a));
    r.age = 0;
    r.life = life;
    r.radius = radius;
    r.mesh.position.set(x, 0.09, z);
    r.mesh.material.color.setHex(color);
  }

  private confetti(): void {
    for (let i = 0; i < 160; i++) {
      this.particles.spawn({
        x: (Math.random() - 0.5) * 13, y: 5 + Math.random() * 7, z: -9 + Math.random() * 13,
        vx: (Math.random() - 0.5) * 3, vy: -0.5 - Math.random() * 2, vz: 0,
        color: [0xffc533, 0x2f8bff, 0xf0443a, 0x3ccf6e, 0xffffff][i % 5], size: 0.32, life: 2.4 + Math.random(), gravity: 1.6, grow: 0,
      });
    }
  }

  private bossCrowd(sim: Simulation): Crowd {
    return this.bosses[ENVIRONMENTS.indexOf(sim.level.environment) % this.bosses.length];
  }

  // ---------- Snímek ----------

  frame(sim: Simulation, dt: number, scrolling: boolean): void {
    this.time += dt;
    const speed = scrolling ? sim.level.scrollSpeed : 0;
    this.environment?.update(dt, speed, this.time, this.particles);
    this.drawSquad(sim, dt, scrolling);
    this.drawEnemies(sim, dt, speed);
    this.drawBullets(sim);
    this.drawItems(sim);
    this.drawHazards(sim);
    this.drawBlobs(sim);

    for (const r of this.rings) {
      r.age += dt;
      const t = r.age / r.life;
      r.mesh.visible = t < 1;
      if (t >= 1) continue;
      r.mesh.scale.setScalar(r.radius * (0.25 + 0.75 * (1 - (1 - t) * (1 - t))));
      r.mesh.material.opacity = 1 - t;
      r.mesh.position.z += speed * dt;
    }
    this.particles.update(dt, speed);

    this.shake = Math.max(0, this.shake - dt * 1.9);
    const k = this.shake * this.shake * 0.7;
    this.camera.position.set(
      this.cameraBase.x + Math.sin(this.time * 61) * k + sim.x * 0.1,
      this.cameraBase.y + Math.sin(this.time * 47 + 1) * k,
      this.cameraBase.z + Math.cos(this.time * 53) * k,
    );
    this.camera.lookAt(this.lookAt.x + sim.x * 0.1, 0, this.lookAt.z);
    this.renderer.render(this.scene, this.camera);
  }

  private drawSquad(sim: Simulation, dt: number, running: boolean): void {
    for (const c of [...Object.values(this.soldiers), ...Object.values(this.units)]) c.begin();
    let marks = 0;
    const crowd = this.soldiers[sim.weapon];
    this.recoil = Math.max(0, this.recoil - dt * 10);
    const p = { x: 0, z: 0 };
    const follow = Math.min(1, dt * 11);
    for (let i = 0; i < sim.soldiers; i++) {
      sim.slot(i, p);
      let pos = this.soldierPos[i];
      if (!pos || i >= this.shown) {
        // Nový voják přiběhne zezadu.
        pos = this.soldierPos[i] = { x: sim.x + p.x, z: this.shown ? p.z + 2.5 : p.z };
      }
      pos.x += (sim.x + p.x - pos.x) * Math.min(1, follow * 1.9);
      pos.z += (p.z - pos.z) * follow;
      const lean = (sim.x + p.x - pos.x) * 0.5;
      const flash = sim.powers.rage > 0 ? 0.18 + 0.12 * Math.sin(this.time * 14) : 0;
      const unit = sim.unitAt(i);
      if (unit) {
        this.m.makeTranslation(pos.x, 0.05, pos.z);
        this.marks.setMatrixAt(marks, this.m);
        this.marks.setColorAt(marks++, this.tint.setHex(UNIT_COLOR[unit]));
        if (unit === 'flamer' && running) this.flame(sim, pos.x, pos.z);
      }
      (unit ? this.units[unit] : crowd).add(pos.x, 0, pos.z + this.recoil * 0.04, Math.PI - lean, UNIT * 0.86, 'run', running ? this.time + i * 0.137 : i * 0.01, flash, sim.powers.rage > 0 ? 0xffc9b0 : 0xffffff);
    }
    this.shown = sim.soldiers;
    this.marks.count = marks;
    this.marks.instanceMatrix.needsUpdate = true;
    this.marks.instanceColor!.needsUpdate = true;
    for (const tracer of this.tracers) {
      tracer.age += dt;
      tracer.mesh.visible = tracer.age < 0.16;
      tracer.mesh.material.opacity = 1 - tracer.age / 0.16;
    }

    this.corpses = this.corpses.filter((c) => c.age < 0.95);
    for (const c of this.corpses) {
      if (c.type !== 'soldier') continue;
      this.advanceCorpse(c, dt, running ? sim.level.scrollSpeed : 0);
      crowd.add(c.x, c.age > 0.6 ? -(c.age - 0.6) * 2.2 : 0, c.z, Math.PI, UNIT * 0.86, 'die', c.age * 1.4, c.age < 0.12 ? 0.8 : 0, 0xff9a92);
    }
    for (const c of [...Object.values(this.soldiers), ...Object.values(this.units)]) c.end();

    const shield = sim.powers.shield;
    this.shield.visible = shield > 0;
    if (shield > 0) {
      const depth = (sim.rows * 0.56) / 2;
      this.shield.position.set(sim.x, 0, depth - 0.2);
      this.shield.scale.set(sim.halfWidth + 1.1, 2.1, depth + 1.1);
      this.shield.material.uniforms.uAlpha.value = shield < 2 ? 0.45 + 0.4 * Math.sin(this.time * 18) : 0.85;
    }
  }

  /** Plamen šlehá jen tehdy, když je před ním co pálit. */
  private flame(sim: Simulation, x: number, z: number): void {
    const near = (e: { x: number; z: number; radius: number }) => e.z > z - FLAMER_RANGE - e.radius && e.z < z && Math.abs(e.x - x) < 2 + e.radius;
    if (!sim.enemies.some(near) && !(sim.boss && near(sim.boss))) return;
    for (let i = 0; i < 2; i++) {
      this.particles.spawn({
        x: x + 0.2, y: 0.7, z: z - 0.8, vx: (Math.random() - 0.5) * 4.2, vy: 0.3 + Math.random() * 0.8, vz: -17 - Math.random() * 5,
        color: [0xffe08a, 0xff9a3c, 0xff5a2e][Math.floor(Math.random() * 3)], size: 0.5, life: 0.4, glow: true, grow: 1.6,
      });
    }
  }

  private advanceCorpse(c: Corpse, dt: number, scroll: number): void {
    c.age += dt;
    c.vx *= 1 - Math.min(1, dt * 5);
    c.vz *= 1 - Math.min(1, dt * 5);
    c.x += c.vx * dt;
    c.z += (c.vz + scroll) * dt;
  }

  private drawEnemies(sim: Simulation, dt: number, scroll: number): void {
    for (const c of Object.values(this.mobs)) c.begin();
    const frozen = sim.powers.freeze > 0;
    for (const e of sim.enemies) {
      const id = e.type as MobId;
      const def = ENEMIES[id];
      const flash = Math.max(0, 1 - (sim.time - e.hitAt) / 0.11);
      const pulse = id === 'exploder' ? Math.max(0, Math.sin(this.time * 9 + e.phase)) * 0.35 : 0;
      const yaw = e.z > -15 ? Math.atan2(sim.x - e.x, Math.max(2, -e.z)) * 0.7 : 0;
      this.mobs[id].add(
        e.x, 0, e.z, yaw, UNIT * def.scale * (1 + flash * 0.06), 'run',
        (frozen ? sim.time * 0.2 : this.time * (0.8 + def.speed * 0.1)) + e.phase, Math.max(flash, pulse),
        frozen ? 0x8fd4ff : this.assets.enemies[id].tint,
      );
    }
    for (const c of this.corpses) {
      if (c.type === 'soldier') continue;
      this.advanceCorpse(c, dt, scroll);
      const def = ENEMIES[c.type];
      const sink = c.age > 0.6 ? (c.age - 0.6) * 2.4 * def.scale : 0;
      this.mobs[c.type].add(c.x, -sink, c.z, 0, UNIT * def.scale, 'die', c.age * 1.5, c.age < 0.1 ? 0.9 : 0, this.assets.enemies[c.type].tint);
    }
    for (const c of Object.values(this.mobs)) c.end();

    for (const c of [...this.bosses, this.miniboss]) c.begin();
    const boss = sim.boss;
    if (boss) {
      const crowd = boss.type === 'boss' ? this.bossCrowd(sim) : this.miniboss;
      const flash = Math.max(0, 1 - (sim.time - boss.hitAt) / 0.08) * 0.4;
      const attack = sim.time - boss.attackedAt;
      const attacking = attack < 0.75 && boss.dash?.phase !== 'out';
      const enraged = boss.mode === 'rush' || !!boss.dash;
      // Před výpadem se boss přikrčí a zatřese.
      const tremble = boss.dash?.phase === 'aim' ? Math.sin(this.time * 55) * 0.12 : 0;
      crowd.add(
        boss.x + tremble, 0, boss.z, Math.atan2(sim.x - boss.x, 18) * 0.8, UNIT * ENEMIES[boss.type].scale,
        attacking ? 'attack' : 'run', attacking ? attack : this.time * (enraged ? 1.8 : 0.75),
        flash + (enraged ? 0.15 : 0), frozen || boss.shield > 0 ? 0x8fd4ff : enraged ? 0xff9a8a : 0xffffff,
      );
    } else if (this.bossDying) {
      const b = this.bossDying;
      b.age += dt;
      b.z += scroll * dt * 0.3;
      if (b.age < 2.2) b.crowd.add(b.x, b.age > 1.4 ? -(b.age - 1.4) * 5 : 0, b.z, 0, UNIT * b.scale, 'die', b.age * 0.9, b.age < 0.2 ? 0.9 : 0);
      else this.bossDying = null;
    }
    for (const c of [...this.bosses, this.miniboss]) c.end();

    this.bossShield.visible = !!boss && boss.shield > 0;
    if (boss && boss.shield > 0) {
      const r = boss.radius * 1.75;
      const hit = Math.max(0, 1 - (sim.time - boss.hitAt) / 0.1);
      this.bossShield.position.set(boss.x, 0, boss.z);
      this.bossShield.scale.set(r, r * 1.9, r);
      this.bossShield.material.uniforms.uAlpha.value = 0.75 + hit * 0.5;
    }
  }

  private drawBullets(sim: Simulation): void {
    const list = sim.bullets;
    const look = BULLET_LOOK[sim.weapon];
    this.bullets.material.color.setHex(look.color);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const l = BULLET_LOOK[b.weapon];
      this.q.setFromAxisAngle(this.up, Math.atan2(-b.vx, -b.vz));
      this.m.compose(this.v.set(b.x, 0.62, b.z), this.q, this.s.set(l.width, l.width, l.length));
      this.bullets.setMatrixAt(i, this.m);
      if (b.weapon === 'rocket' && Math.random() < 0.6) {
        this.particles.spawn({ x: b.x, y: 0.62, z: b.z + 0.3, color: Math.random() < 0.5 ? 0xffb35c : 0xd9d5e6, size: 0.3, life: 0.28, grow: 0.8 });
      }
    }
    this.bullets.count = list.length;
    this.bullets.instanceMatrix.clearUpdateRanges();
    this.bullets.instanceMatrix.addUpdateRange(0, list.length * 16);
    this.bullets.instanceMatrix.needsUpdate = true;
  }

  private drawItems(sim: Simulation): void {
    const alive = new Set<number>();
    for (const g of sim.gates) {
      alive.add(g.id);
      let view = this.gates.get(g.id);
      if (!view) {
        view = new GateView(g);
        this.gates.set(g.id, view);
        this.scene.add(view.group);
      }
      view.update(g, sim.time);
    }
    for (const c of sim.crates) {
      alive.add(c.id);
      let view = this.crates.get(c.id);
      if (!view) {
        view = new CrateView(c, this.barrel, this.assets);
        this.crates.set(c.id, view);
        this.scene.add(view.group);
      }
      view.update(c, sim.time);
    }
    for (const o of sim.obstacles) {
      alive.add(o.id);
      let view = this.obstacles.get(o.id);
      if (!view) {
        view = new ObstacleView(o, this.obstacleModels.get(sim.level.environment)!);
        this.obstacles.set(o.id, view);
        this.scene.add(view.group);
      }
      view.update(o, sim.time);
    }
    for (const map of [this.gates, this.crates, this.obstacles] as Map<number, GateView | CrateView | ObstacleView>[]) {
      for (const [id, view] of map) {
        if (alive.has(id)) continue;
        this.removeView(view);
        map.delete(id);
      }
    }
  }

  private drawHazards(sim: Simulation): void {
    const list = sim.state === 'running' ? sim.hazards : [];
    let beams = 0;
    for (let i = 0; i < Math.max(list.length, this.hazards.length); i++) {
      const view = this.hazardView(i);
      const h: Hazard | undefined = list[i];
      view.circle.visible = h?.shape === 'circle';
      view.strip.visible = h?.shape === 'strip' && h.left > 0;
      view.rock.visible = false;
      if (!h) continue;
      const t = Math.min(1, 1 - h.left / h.total);
      const color = HAZARD_COLOR[h.kind];
      const struck = h.left <= 0;
      view.materials.edge.color.setHex(color);
      view.materials.fill.color.setHex(color);
      view.materials.fill.opacity = struck ? 0.72 : 0.35;
      if (h.shape === 'strip') {
        view.materials.fill.opacity = 0.16 + 0.34 * t + (t > 0.7 ? 0.12 * Math.sin(this.time * 40) : 0);
        const mid = (STRIP_FROM + STRIP_TO) / 2;
        view.strip.position.set(h.x, 0.06, mid);
        view.stripFill.scale.set(h.size * 2 * Math.max(0.05, t), 1, 1);
        view.edges.forEach((e, k) => (e.position.x = (k ? 1 : -1) * (h.size - 0.08)));
        if (struck && h.kind === 'beam' && beams < 8) {
          const fade = Math.max(0, h.linger / 0.3);
          this.m.makeScale(h.size * 2 * (0.35 + 0.65 * fade), 1.7 * fade + 0.1, STRIP_TO - STRIP_FROM).setPosition(h.x, 0.05, mid);
          this.beam.setMatrixAt(beams++, this.m);
        }
        continue;
      }
      const wobble = struck ? 1 + Math.sin(this.time * 5 + h.id) * 0.03 : 1;
      view.circle.position.set(h.x, 0.06 + (h.id % 7) * 0.002, h.z);
      view.circle.scale.setScalar(h.size * wobble);
      view.circleFill.scale.setScalar(struck ? 1 : Math.max(0.01, t));
      if (struck) {
        if (Math.random() < 0.12) this.particles.spawn({ x: h.x + (Math.random() - 0.5) * h.size, y: 0.15, z: h.z + (Math.random() - 0.5) * h.size, vy: 1.4, color: 0xc8f56a, size: 0.26, life: 0.6 });
        continue;
      }
      // Balvan, led i jed letí obloukem od bosse.
      const from = sim.boss ?? { x: 0, z: -18 };
      const f = Math.max(0, (t - 0.35) / 0.65);
      view.rock.visible = f > 0;
      view.rock.material.color.setHex(h.kind === 'rock' ? 0x6d6288 : color);
      view.rock.position.set(from.x + (h.x - from.x) * f, 5 + Math.sin(f * Math.PI) * 5 - f * 4.4, from.z + (h.z - from.z) * f);
      view.rock.rotation.set(f * 9, f * 5, 0);
      view.rock.scale.setScalar(h.size * (h.kind === 'poison' ? 0.32 : 0.5));
    }
    this.beam.count = beams;
    this.beam.instanceMatrix.needsUpdate = true;
  }

  private drawBlobs(sim: Simulation): void {
    if (!this.blobs.visible) return;
    let n = 0;
    const put = (x: number, z: number, r: number) => {
      this.m.makeScale(r, 1, r).setPosition(x, 0.04, z);
      this.blobs.setMatrixAt(n++, this.m);
    };
    for (let i = 0; i < sim.soldiers; i++) put(this.soldierPos[i].x, this.soldierPos[i].z, 0.32);
    for (const e of sim.enemies) put(e.x, e.z, e.radius);
    if (sim.boss) put(sim.boss.x, sim.boss.z, sim.boss.radius);
    this.blobs.count = n;
    this.blobs.instanceMatrix.needsUpdate = true;
  }

  /** Pozice bodu světa v pixelech plátna. */
  project(x: number, y: number, z: number, width: number, height: number): { x: number; y: number } {
    this.v.set(x, y, z).project(this.camera);
    return { x: (this.v.x * 0.5 + 0.5) * width, y: (-this.v.y * 0.5 + 0.5) * height };
  }
}
