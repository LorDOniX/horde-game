import type { EnvironmentId } from '../sim/levels';

/** Rozmístění rekvizit podél silnice. Vzdálenosti jsou v metrech od středu silnice. */
export interface Scatter {
  models: string[];
  /** Počet kusů na 24 m silnice a jednu stranu. */
  count: number;
  from: number;
  to: number;
  scale: number;
  jitter?: number;
  /** 'free' náhodné otočení, 'road' čelem k silnici, 'along' podél silnice. */
  turn?: 'free' | 'road' | 'along';
  /** Rovnoměrné rozestupy místo náhodných. */
  even?: boolean;
  y?: number;
  tint?: number;
}

export interface Theme {
  sky: number;
  fogNear: number;
  fogFar: number;
  sun: number;
  sunPower: number;
  hemiSky: number;
  hemiGround: number;
  hemiPower: number;
  road: string;
  roadLine: string;
  curb: number;
  ground: { kind: 'solid' | 'water' | 'space'; color: number };
  scatter: Scatter[];
  weather?: 'snow' | 'dust' | 'stars' | 'leaves';
}

const g = (names: string) => names.split(' ').map((n) => `graveyard/${n}`);

export const THEMES: Record<EnvironmentId, Theme> = {
  bridge: {
    sky: 0x9fdcf5, fogNear: 46, fogFar: 92, sun: 0xfff1d6, sunPower: 2.7, hemiSky: 0xd8f1ff, hemiGround: 0x6f86b5, hemiPower: 1.7,
    road: '#8d93ab', roadLine: '#f6f3e6', curb: 0xc9cde2, ground: { kind: 'water', color: 0x2f9fd6 },
    scatter: [{ models: g('column-large'), count: 2, from: 7.2, to: 7.2, scale: 2.6, even: true }, { models: g('lightpost-single'), count: 2, from: 6.7, to: 6.7, scale: 3, turn: 'road' }],
  },
  city: {
    sky: 0xf3c7a0, fogNear: 40, fogFar: 84, sun: 0xffdcae, sunPower: 2.8, hemiSky: 0xffe6cf, hemiGround: 0x7a6a86, hemiPower: 1.5,
    road: '#6a6d85', roadLine: '#ffd66b', curb: 0xb9b6c9, ground: { kind: 'solid', color: 0x9b8f9f },
    scatter: [{ models: g('crypt-small crypt-large'), count: 2, from: 12, to: 14, scale: 4, turn: 'road', even: true }, { models: g('lightpost-single'), count: 2, from: 7.6, to: 7.6, scale: 3, turn: 'road', even: true }, { models: g('debris gravestone-broken rocks'), count: 4, from: 8, to: 11, scale: 2 }],
  },
  desert: {
    sky: 0xffe2b0, fogNear: 44, fogFar: 90, sun: 0xfff0c9, sunPower: 3, hemiSky: 0xfff3d8, hemiGround: 0xc98d55, hemiPower: 1.5,
    road: '#7c7480', roadLine: '#ffe08a', curb: 0xe2bd86, ground: { kind: 'solid', color: 0xe8bd7c },
    scatter: [{ models: g('rocks rocks-tall'), count: 5, from: 8.5, to: 24, scale: 3.4, jitter: 0.4, tint: 0xffc68a }, { models: g('trunk trunk-long'), count: 1, from: 8.5, to: 14, scale: 2.4 }], weather: 'dust',
  },
  snow: {
    sky: 0xdbeaf7, fogNear: 38, fogFar: 82, sun: 0xffffff, sunPower: 2.2, hemiSky: 0xf0f7ff, hemiGround: 0x9fb4d8, hemiPower: 1.9,
    road: '#8c97b0', roadLine: '#ffffff', curb: 0xf2f7ff, ground: { kind: 'solid', color: 0xf0f5fd },
    scatter: [{ models: g('pine pine-crooked'), count: 5, from: 9, to: 26, scale: 3.2, jitter: 0.3 }], weather: 'snow',
  },
  space: {
    sky: 0x14122e, fogNear: 48, fogFar: 96, sun: 0xcfd6ff, sunPower: 2.4, hemiSky: 0x8f9bff, hemiGround: 0x4a2f7a, hemiPower: 1.6,
    road: '#5a5f86', roadLine: '#7df0ff', curb: 0x9aa3d6, ground: { kind: 'space', color: 0x14122e },
    scatter: [{ models: g('column-large'), count: 3, from: 7.6, to: 7.6, scale: 3, even: true }], weather: 'stars',
  },
  jungle: {
    sky: 0xbfe8b8, fogNear: 34, fogFar: 78, sun: 0xfff4c4, sunPower: 2.6, hemiSky: 0xe4ffd9, hemiGround: 0x4d7a4a, hemiPower: 1.5,
    road: '#a58a6c', roadLine: '#e6d2a8', curb: 0x7fae5a, ground: { kind: 'solid', color: 0x6fb457 },
    scatter: [{ models: g('pine pine-crooked'), count: 9, from: 9, to: 24, scale: 3.4, jitter: 0.35 }, { models: g('rocks trunk'), count: 3, from: 8, to: 12, scale: 2.4 }], weather: 'leaves',
  },
};
