import * as THREE from 'three';

export const FONT = "'Titan One', 'Arial Black', sans-serif";

/** Plátno s textem jako textura; překreslí se jen při změně obsahu. */
export class Label {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas = document.createElement('canvas');
  private key = '';

  constructor(width: number, height: number) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  draw(key: string, paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): void {
    if (key === this.key) return;
    this.key = key;
    const ctx = this.canvas.getContext('2d')!;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    paint(ctx, this.canvas.width, this.canvas.height);
    this.texture.needsUpdate = true;
  }
}

export function outlined(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, maxWidth: number, fill = '#fff', stroke = '#16213d'): void {
  ctx.font = `${size}px ${FONT}`;
  const width = ctx.measureText(text).width;
  if (width > maxWidth) ctx.font = `${Math.floor((size * maxWidth) / width)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.16;
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** Jednoduché piktogramy posil, kreslené v poli 100 × 100 se středem v nule. */
export function drawPowerIcon(ctx: CanvasRenderingContext2D, power: string): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  ctx.beginPath();
  if (power === 'freeze') {
    ctx.lineWidth = 9;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      ctx.moveTo(-c * 38, -s * 38);
      ctx.lineTo(c * 38, s * 38);
      for (const d of [-1, 1]) {
        const [bx, by] = [c * 24 * d, s * 24 * d];
        for (const e of [-0.7, 0.7]) {
          const b = a + (d < 0 ? Math.PI : 0) + e;
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.cos(b) * 15, by + Math.sin(b) * 15);
        }
      }
    }
    ctx.stroke();
  } else if (power === 'shield') {
    ctx.moveTo(0, -40);
    ctx.quadraticCurveTo(18, -27, 34, -27);
    ctx.quadraticCurveTo(36, 20, 0, 42);
    ctx.quadraticCurveTo(-36, 20, -34, -27);
    ctx.quadraticCurveTo(-18, -27, 0, -40);
    ctx.fill();
  } else if (power === 'rage') {
    ctx.moveTo(8, -44);
    ctx.lineTo(-26, 8);
    ctx.lineTo(-3, 8);
    ctx.lineTo(-10, 44);
    ctx.lineTo(27, -12);
    ctx.lineTo(4, -12);
    ctx.closePath();
    ctx.fill();
  } else {
    // Nálet: padající puma.
    ctx.ellipse(0, 8, 17, 30, 0, 0, Math.PI * 2);
    ctx.moveTo(-20, -40);
    ctx.lineTo(20, -40);
    ctx.lineTo(9, -14);
    ctx.lineTo(-9, -14);
    ctx.closePath();
    ctx.fill();
  }
}
