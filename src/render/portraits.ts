import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { loadGltf } from './assets';

const done = new Map<string, string>();

/** Vyfotí postavy pro obchod. Vlastní malé plátno se po focení hned zahodí. */
export async function portraits(bodies: string[]): Promise<Map<string, string>> {
  const missing = bodies.filter((b) => !done.has(b));
  if (!missing.length) return done;
  const models = await Promise.all(missing.map((b) => loadGltf(b)));
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(176, 176, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 20);
  models.forEach((gltf, i) => {
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight(0xffffff, 2.6);
    sun.position.set(-1.5, 3, 3);
    scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x9a90c0, 1.9));
    const root = cloneSkinned(gltf.scene);
    const idle = gltf.animations.find((c) => c.name === 'idle');
    if (idle) {
      const mixer = new THREE.AnimationMixer(root);
      mixer.clipAction(idle).play();
      mixer.update(0.01);
    }
    root.updateMatrixWorld(true);
    const height = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()).y;
    root.scale.multiplyScalar(1 / height);
    root.rotation.y = -0.45;
    scene.add(root);
    camera.position.set(0, 0.95, 2.75);
    camera.lookAt(0, 0.49, 0);
    renderer.render(scene, camera);
    done.set(missing[i], renderer.domElement.toDataURL());
  });
  renderer.dispose();
  renderer.forceContextLoss();
  return done;
}
