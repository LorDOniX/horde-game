import type { Simulation } from '../sim/Simulation';

/** Dotyk a tažení myší posouvá četu relativně, šipky nebo A/D jedou plynule. */
export class Input {
  private readonly keys = new Set<string>();
  private pointer: number | null = null;
  private lastX = 0;
  private drag = 0;

  /** `metersPerPixel` převádí tah prstu na posun po silnici. */
  constructor(element: HTMLElement, private readonly metersPerPixel: () => number) {
    element.addEventListener('pointerdown', (e) => {
      this.pointer = e.pointerId;
      this.lastX = e.clientX;
      element.setPointerCapture(e.pointerId);
    });
    element.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.pointer) return;
      this.drag += e.clientX - this.lastX;
      this.lastX = e.clientX;
    });
    const release = (e: PointerEvent) => {
      if (e.pointerId === this.pointer) this.pointer = null;
    };
    element.addEventListener('pointerup', release);
    element.addEventListener('pointercancel', release);
    element.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.keys.add(e.code));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  apply(sim: Simulation, dt: number): void {
    const left = this.keys.has('ArrowLeft') || this.keys.has('KeyA');
    const right = this.keys.has('ArrowRight') || this.keys.has('KeyD');
    let x = sim.targetX + this.drag * this.metersPerPixel() * 1.35;
    this.drag = 0;
    if (left !== right) x += (left ? -1 : 1) * 11 * dt;
    const limit = Math.max(0.4, 5.65 - sim.halfWidth);
    sim.targetX = Math.max(-limit, Math.min(limit, x));
  }

  reset(): void {
    this.drag = 0;
    this.pointer = null;
  }
}
