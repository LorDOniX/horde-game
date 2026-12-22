import * as THREE from 'three';

const MAX = 2600;

/** Jeden fond částic pro celou hru (záblesky, úlomky, kouř, konfety, počasí). */
export class Particles {
  readonly points: THREE.Points;
  private readonly pos = new Float32Array(MAX * 3);
  private readonly col = new Float32Array(MAX * 4);
  private readonly size = new Float32Array(MAX);
  private readonly vel = new Float32Array(MAX * 3);
  private readonly life = new Float32Array(MAX);
  private readonly total = new Float32Array(MAX);
  private readonly baseSize = new Float32Array(MAX);
  private readonly grow = new Float32Array(MAX);
  private readonly gravity = new Float32Array(MAX);
  private readonly glow = new Float32Array(MAX);
  private readonly rgb = new Float32Array(MAX * 3);
  private readonly material: THREE.ShaderMaterial;
  private readonly color = new THREE.Color();
  private cursor = 0;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 aColor; attribute float aSize; uniform float uScale; varying vec4 vColor;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uScale / -mv.z;
        }`,
      // Přednásobená alfa: a = 0 znamená aditivní záři, a > 0 neprůhledný kousek.
      fragmentShader: /* glsl */ `
        varying vec4 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float m = 1.0 - smoothstep(0.55, 1.0, d);
          if (m <= 0.0) discard;
          gl_FragColor = vec4(vColor.rgb * m, vColor.a * m);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }

  setViewport(heightPx: number, fov: number): void {
    this.material.uniforms.uScale.value = heightPx / (2 * Math.tan((fov * Math.PI) / 360));
  }

  spawn(o: { x: number; y: number; z: number; vx?: number; vy?: number; vz?: number; color: number; size: number; life: number; gravity?: number; glow?: boolean; grow?: number }): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX;
    this.pos.set([o.x, o.y, o.z], i * 3);
    this.vel.set([o.vx ?? 0, o.vy ?? 0, o.vz ?? 0], i * 3);
    this.color.set(o.color);
    this.rgb.set([this.color.r, this.color.g, this.color.b], i * 3);
    this.life[i] = this.total[i] = o.life;
    this.baseSize[i] = o.size;
    this.grow[i] = o.grow ?? -0.6;
    this.gravity[i] = o.gravity ?? 0;
    this.glow[i] = o.glow ? 1 : 0;
  }

  burst(x: number, y: number, z: number, n: number, o: { color: number | number[]; speed: number; size: number; life: number; gravity?: number; glow?: boolean; up?: number; grow?: number }): void {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random();
      const s = o.speed * (0.35 + Math.random() * 0.65);
      const color = Array.isArray(o.color) ? o.color[k % o.color.length] : o.color;
      this.spawn({
        x, y, z, color,
        vx: Math.cos(a) * s * e, vz: Math.sin(a) * s * e, vy: (o.up ?? 0.7) * s * (0.4 + Math.random() * 0.8),
        size: o.size * (0.6 + Math.random() * 0.8), life: o.life * (0.6 + Math.random() * 0.6),
        gravity: o.gravity, glow: o.glow, grow: o.grow,
      });
    }
  }

  update(dt: number, scroll: number): void {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) {
        this.size[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const t = Math.max(0, this.life[i] / this.total[i]);
      const j = i * 3;
      this.vel[j + 1] -= this.gravity[i] * dt;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += (this.vel[j + 2] + scroll) * dt;
      if (this.gravity[i] > 0 && this.pos[j + 1] < 0.06 && this.vel[j + 1] < 0) {
        this.pos[j + 1] = 0.06;
        this.vel[j + 1] *= -0.35;
        this.vel[j] *= 0.6;
        this.vel[j + 2] *= 0.6;
      }
      this.size[i] = this.baseSize[i] * (1 + this.grow[i] * (1 - t));
      const a = Math.min(1, t * 2.2);
      this.col[i * 4] = this.rgb[j] * a;
      this.col[i * 4 + 1] = this.rgb[j + 1] * a;
      this.col[i * 4 + 2] = this.rgb[j + 2] * a;
      this.col[i * 4 + 3] = this.glow[i] ? 0 : a;
    }
    const g = this.points.geometry;
    g.getAttribute('position').needsUpdate = true;
    g.getAttribute('aColor').needsUpdate = true;
    g.getAttribute('aSize').needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
  }
}
