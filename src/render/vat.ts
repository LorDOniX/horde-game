import * as THREE from 'three';

/**
 * Animace davu na GPU. Při startu se z animovaného modelu (kosti i obyčejné uzly)
 * přečtou pozice vrcholů v několika snímcích a uloží do textury. Shader si z ní
 * pak pro každou instanci vezme svůj snímek, takže celá horda je jeden draw call.
 */

export interface BakedClip {
  start: number;
  frames: number;
  duration: number;
}

export interface BakedModel {
  geometry: THREE.BufferGeometry;
  map: THREE.Texture | null;
  data: THREE.DataTexture;
  clips: Record<string, BakedClip>;
  /** Výška modelu v klidu. */
  height: number;
}

export interface ClipRequest {
  name: string;
  clip: THREE.AnimationClip;
  frames: number;
}

const TEX_WIDTH = 1024;

function packNormal(n: THREE.Vector3): number {
  // Oktaedrické kódování do 2 × 12 bitů, vejde se přesně do float32.
  const s = Math.abs(n.x) + Math.abs(n.y) + Math.abs(n.z) || 1;
  let x = n.x / s;
  let y = n.y / s;
  if (n.z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
    y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
  }
  const u = Math.round((x * 0.5 + 0.5) * 4095);
  const v = Math.round((y * 0.5 + 0.5) * 4095);
  return u * 4096 + v;
}

/** Spojí textury a barvy všech materiálů do jednoho atlasu a vrátí posun UV pro každý materiál. */
export function buildAtlas(materials: THREE.Material[]): { map: THREE.Texture; uv: (m: THREE.Material, u: number, v: number) => [number, number] } {
  const cell = 512;
  const unique = [...new Set(materials)];
  const grid = Math.ceil(Math.sqrt(unique.length));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = grid * cell;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  let flipY = false;
  unique.forEach((m, i) => {
    const std = m as THREE.MeshStandardMaterial;
    const x = (i % grid) * cell;
    const y = Math.floor(i / grid) * cell;
    if (std.map?.image) {
      flipY = std.map.flipY;
      ctx.drawImage(std.map.image as CanvasImageSource, x, y, cell, cell);
      if (std.color && std.color.getHex() !== 0xffffff) {
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = `#${std.color.getHexString()}`;
        ctx.fillRect(x, y, cell, cell);
        ctx.globalCompositeOperation = 'source-over';
      }
    } else {
      ctx.fillStyle = `#${(std.color ?? new THREE.Color(1, 1, 1)).getHexString()}`;
      ctx.fillRect(x, y, cell, cell);
    }
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = false;
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  const wrap = (t: number) => Math.min(0.998, Math.max(0.002, t - Math.floor(t)));
  return {
    map,
    uv: (m, u, v) => {
      const i = unique.indexOf(m);
      const vv = flipY ? 1 - wrap(v) : wrap(v);
      return [((i % grid) + wrap(u)) / grid, (Math.floor(i / grid) + vv) / grid];
    },
  };
}

export function bakeModel(root: THREE.Object3D, requests: ClipRequest[]): BakedModel {
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverseVisible((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  const atlas = buildAtlas(meshes.map((m) => m.material as THREE.Material));

  // Neindexovaná topologie by zbytečně zvětšila texturu, indexy proto zachováváme.
  let vertices = 0;
  for (const m of meshes) vertices += m.geometry.getAttribute('position').count;
  const uv = new Float32Array(vertices * 2);
  const vid = new Float32Array(vertices);
  const index: number[] = [];
  let base = 0;
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    const uvs = m.geometry.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const [u, v] = atlas.uv(m.material as THREE.Material, uvs ? uvs.getX(i) : 0.5, uvs ? uvs.getY(i) : 0.5);
      uv[(base + i) * 2] = u;
      uv[(base + i) * 2 + 1] = v;
      vid[base + i] = base + i;
    }
    const idx = m.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i++) index.push(base + (idx ? idx.getX(i) : i));
    base += pos.count;
  }

  const totalFrames = requests.reduce((s, r) => s + r.frames, 0) || 1;
  const height = Math.ceil((vertices * totalFrames) / TEX_WIDTH);
  const data = new Float32Array(TEX_WIDTH * height * 4);
  const firstPosition = new Float32Array(vertices * 3);
  const firstNormal = new Float32Array(vertices * 3);
  const clips: Record<string, BakedClip> = {};
  const mixer = new THREE.AnimationMixer(root);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const world = new Float32Array(vertices * 3);
  const normals = new Float32Array(vertices * 3);
  let frame = 0;

  const capture = () => {
    root.updateMatrixWorld(true);
    let k = 0;
    for (const m of meshes) {
      const count = m.geometry.getAttribute('position').count;
      for (let i = 0; i < count; i++, k++) {
        m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld);
        world[k * 3] = p.x;
        world[k * 3 + 1] = p.y;
        world[k * 3 + 2] = p.z;
      }
    }
    // Normály dopočítáme z trojúhelníků; vrcholy na ostrých hranách jsou v modelu zdvojené.
    normals.fill(0);
    for (let i = 0; i < index.length; i += 3) {
      const [i0, i1, i2] = [index[i], index[i + 1], index[i + 2]];
      p.fromArray(world, i0 * 3);
      a.fromArray(world, i1 * 3).sub(p);
      b.fromArray(world, i2 * 3).sub(p);
      n.crossVectors(a, b);
      for (const j of [i0, i1, i2]) {
        normals[j * 3] += n.x;
        normals[j * 3 + 1] += n.y;
        normals[j * 3 + 2] += n.z;
      }
    }
    for (let i = 0; i < vertices; i++) {
      n.fromArray(normals, i * 3).normalize();
      const o = (frame * vertices + i) * 4;
      data[o] = world[i * 3];
      data[o + 1] = world[i * 3 + 1];
      data[o + 2] = world[i * 3 + 2];
      data[o + 3] = packNormal(n);
      if (frame === 0) {
        firstPosition.set([world[i * 3], world[i * 3 + 1], world[i * 3 + 2]], i * 3);
        firstNormal.set([n.x, n.y, n.z], i * 3);
      }
    }
    frame++;
  };

  if (!requests.length) capture();
  for (const r of requests) {
    clips[r.name] = { start: frame, frames: r.frames, duration: r.clip.duration };
    mixer.stopAllAction();
    const action = mixer.clipAction(r.clip);
    action.reset().play();
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    for (let i = 0; i < r.frames; i++) {
      action.time = (i / Math.max(1, r.frames - (r.name === 'die' ? 1 : 0))) * r.clip.duration;
      mixer.update(0);
      capture();
    }
    action.stop();
    mixer.uncacheClip(r.clip);
  }

  const texture = new THREE.DataTexture(data, TEX_WIDTH, height, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(firstPosition, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(firstNormal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute('aVid', new THREE.BufferAttribute(vid, 1));
  geometry.setIndex(index);
  geometry.computeBoundingBox();
  geometry.userData.vertices = vertices;
  return { geometry, map: atlas.map, data: texture, clips, height: geometry.boundingBox!.max.y };
}

const VERTEX_HEAD = /* glsl */ `
attribute float aVid;
attribute vec4 aAnim; // snímek A, snímek B, prolnutí, bliknutí
uniform highp sampler2D uVat;
uniform float uVerts;
varying float vFlash;
vec4 vatFetch(float frame) {
  int i = int(frame * uVerts + aVid + 0.5);
  return texelFetch(uVat, ivec2(i % ${TEX_WIDTH}, i / ${TEX_WIDTH}), 0);
}
vec3 vatNormal(float packed) {
  float u = floor(packed / 4096.0);
  float v = packed - u * 4096.0;
  vec2 e = vec2(u, v) / 4095.0 * 2.0 - 1.0;
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  return normalize(n);
}
`;

function patchVertex(shader: { vertexShader: string; uniforms: Record<string, THREE.IUniform> }, model: BakedModel): void {
  shader.uniforms.uVat = { value: model.data };
  shader.uniforms.uVerts = { value: model.geometry.userData.vertices as number };
  shader.vertexShader = VERTEX_HEAD + shader.vertexShader
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vatNormal(vatFetch(aAnim.z < 0.5 ? aAnim.x : aAnim.y).w);')
    .replace('#include <begin_vertex>', 'vec3 transformed = mix(vatFetch(aAnim.x).xyz, vatFetch(aAnim.y).xyz, aAnim.z);\nvFlash = aAnim.w;');
}

/** Dav stejných postav: jedna geometrie, jeden materiál, až `capacity` instancí. */
export class Crowd {
  readonly mesh: THREE.InstancedMesh;
  readonly model: BakedModel;
  private readonly anim: THREE.InstancedBufferAttribute;
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private count = 0;

  constructor(model: BakedModel, capacity: number, options: { emissive?: number } = {}) {
    this.model = model;
    const geometry = model.geometry.clone();
    geometry.userData = model.geometry.userData;
    this.anim = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.anim.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aAnim', this.anim);

    const material = new THREE.MeshLambertMaterial({ map: model.map, emissive: options.emissive ?? 0 });
    material.onBeforeCompile = (shader) => {
      patchVertex(shader, model);
      shader.fragmentShader = 'varying float vFlash;\n' + shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float rim = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
        outgoingLight += diffuseColor.rgb * rim * 0.55;
        outgoingLight = mix(outgoingLight, vec3(1.0, 0.95, 0.88), clamp(vFlash, 0.0, 1.0) * 0.7);
        #include <opaque_fragment>`,
      );
    };
    const depth = new THREE.MeshDepthMaterial();
    depth.onBeforeCompile = (shader) => patchVertex(shader, model);

    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.color.set(0xffffff));
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.mesh.customDepthMaterial = depth;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.count = 0;
  }

  begin(): void {
    this.count = 0;
  }

  /** Uvolní jen vlastní kopii; zapečený model sdílí i ostatní davy. */
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.customDepthMaterial?.dispose();
    this.mesh.dispose();
  }

  add(x: number, y: number, z: number, yaw: number, scale: number, clip: string, time: number, flash = 0, tint = 0xffffff, pitch = 0): void {
    if (this.count >= this.mesh.instanceMatrix.count) return;
    const i = this.count++;
    this.matrix.compose(this.pos.set(x, y, z), this.quat.setFromEuler(this.euler.set(pitch, yaw, 0, 'YXZ')), this.scl.setScalar(scale));
    this.mesh.setMatrixAt(i, this.matrix);
    this.mesh.setColorAt(i, this.color.set(tint));
    const c = this.model.clips[clip] ?? { start: 0, frames: 1, duration: 1 };
    const loop = clip !== 'die';
    const f = loop ? ((((time / c.duration) % 1) + 1) % 1) * c.frames : Math.min(0.999, time / c.duration) * (c.frames - 1);
    const f0 = Math.floor(f);
    const f1 = loop ? (f0 + 1) % c.frames : Math.min(c.frames - 1, f0 + 1);
    this.anim.setXYZW(i, c.start + f0, c.start + f1, f - f0, flash);
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    for (const attr of [this.mesh.instanceMatrix, this.mesh.instanceColor!, this.anim]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.count * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}
