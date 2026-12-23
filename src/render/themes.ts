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
  /** Pravděpodobnost, že se kus opravdu objeví. */
  chance?: number;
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
  /** Překážky na silnici: čím je zatarasená a čím ohrazená zúžení. */
  obstacles: { wrecks: string[]; fence: string; tint?: number };
  weather?: 'snow' | 'dust' | 'stars' | 'leaves';
}

const kit = (name: string) => (names: string) => names.split(' ').map((n) => `${name}/${n}`);
const grave = kit('graveyard');
const roads = kit('roads');
const industry = kit('industrial');
const nature = kit('nature');
const station = kit('station');
const boats = kit('watercraft');
const camp = kit('survival');

export const THEMES: Record<EnvironmentId, Theme> = {
  bridge: {
    sky: 0x9fdcf5, fogNear: 46, fogFar: 92, sun: 0xfff1d6, sunPower: 2.7, hemiSky: 0xd8f1ff, hemiGround: 0x6f86b5, hemiPower: 1.7,
    road: '#8d93ab', roadLine: '#f6f3e6', curb: 0xc9cde2, ground: { kind: 'water', color: 0x2f9fd6 },
    obstacles: { wrecks: boats('cargo-container-a boat-row-large'), fence: 'roads/construction-barrier' },
    scatter: [
      { models: roads('light-curved'), count: 2, from: 6.75, to: 6.75, scale: 6, turn: 'road', even: true },
      { models: station('rail'), count: 12, from: 6.9, to: 6.9, scale: 2, turn: 'road', even: true, y: 0.25 },
      { models: boats('boat-sail-a boat-speed-a boat-tug-a boat-fishing-small'), count: 2, from: 13, to: 30, scale: 1.1, turn: 'free', y: -5.3 },
      { models: boats('ship-cargo-a ship-large ship-ocean-liner'), count: 1, from: 26, to: 40, scale: 0.95, turn: 'along', y: -5.6, chance: 0.6 },
      { models: boats('buoy buoy-flag'), count: 1, from: 9, to: 14, scale: 1.2, y: -5.2 },
    ],
  },
  city: {
    sky: 0xf3c7a0, fogNear: 40, fogFar: 84, sun: 0xffdcae, sunPower: 2.8, hemiSky: 0xffe6cf, hemiGround: 0x7a6a86, hemiPower: 1.5,
    road: '#6a6d85', roadLine: '#ffd66b', curb: 0xb9b6c9, ground: { kind: 'solid', color: 0x9b8f9f },
    obstacles: { wrecks: [...roads('dumpster'), ...industry('shipping-container-a')], fence: 'roads/construction-barrier' },
    scatter: [
      { models: industry('building-a building-d building-g building-k building-n building-q building-t'), count: 3, from: 15.5, to: 16.5, scale: 5.2, turn: 'road', even: true },
      { models: industry('chimney-large water-tower detail-tank-large'), count: 1, from: 25, to: 32, scale: 5 },
      { models: roads('light-square'), count: 2, from: 7.5, to: 7.5, scale: 7, turn: 'road', even: true },
      { models: roads('dumpster construction-barrier construction-light'), count: 2, from: 8.2, to: 9.4, scale: 4.6 },
      { models: roads('construction-cone'), count: 3, from: 7.6, to: 9.4, scale: 6 },
      { models: roads('traffic-light road-sign-warning'), count: 1, from: 7.7, to: 7.7, scale: 5.5, turn: 'road', chance: 0.7 },
      { models: industry('shipping-container-a shipping-container-b shipping-container-c'), count: 1, from: 10, to: 11, scale: 4, chance: 0.6 },
      { models: camp('barrel barrel barrel-open box box-large box-open'), count: 4, from: 7.8, to: 10.5, scale: 4.2, jitter: 0.1 },
      { models: camp('fence-fortified metal-panel-screws'), count: 2, from: 10.6, to: 11.4, scale: 4.4, turn: 'road', chance: 0.8 },
    ],
  },
  desert: {
    sky: 0xffe2b0, fogNear: 44, fogFar: 90, sun: 0xfff0c9, sunPower: 3, hemiSky: 0xfff3d8, hemiGround: 0xc98d55, hemiPower: 1.5,
    road: '#7c7480', roadLine: '#ffe08a', curb: 0xe2bd86, ground: { kind: 'solid', color: 0xe8bd7c },
    obstacles: { wrecks: camp('rock-sand-a rock-sand-b'), fence: 'survival/fence-fortified', tint: 0xffe2b8 },
    scatter: [
      { models: nature('cactus_tall cactus_short'), count: 6, from: 8.2, to: 24, scale: 3.6, jitter: 0.35 },
      { models: nature('rock_tallA rock_tallD rock_tallH'), count: 2, from: 12, to: 26, scale: 3.6, jitter: 0.45, tint: 0xffe2b8 },
      { models: camp('rock-sand-a rock-sand-b rock-sand-c'), count: 4, from: 9.5, to: 26, scale: 4.2, jitter: 0.45 },
      { models: nature('tree_palm tree_palmBend'), count: 1, from: 9, to: 18, scale: 3.6 },
      { models: roads('sign-highway'), count: 1, from: 8.6, to: 8.6, scale: 4.2, turn: 'along', chance: 0.4 },
      { models: roads('electricity-pole'), count: 1, from: 10.5, to: 10.5, scale: 9, turn: 'along', even: true },
      { models: industry('windmill solar-panel-landscape-group'), count: 1, from: 18, to: 26, scale: 4, chance: 0.6 },
      { models: nature('tent_detailedClosed'), count: 1, from: 13, to: 17, scale: 4, chance: 0.35 },
      { models: camp('structure-canvas tent-canvas tent-canvas-half'), count: 1, from: 10.5, to: 13, scale: 4.6, turn: 'road', chance: 0.7 },
      { models: camp('barrel barrel-open box chest workbench bucket bedroll campfire-pit'), count: 3, from: 8, to: 10.5, scale: 3.8, jitter: 0.1 },
      { models: camp('signpost signpost-single'), count: 1, from: 8, to: 8.6, scale: 5, turn: 'along', chance: 0.6 },
    ], weather: 'dust',
  },
  snow: {
    sky: 0xdbeaf7, fogNear: 38, fogFar: 82, sun: 0xffffff, sunPower: 2.2, hemiSky: 0xf0f7ff, hemiGround: 0x9fb4d8, hemiPower: 1.9,
    road: '#8c97b0', roadLine: '#ffffff', curb: 0xf2f7ff, ground: { kind: 'solid', color: 0xf0f5fd },
    obstacles: { wrecks: [...grave('rocks-tall'), ...industry('shipping-container-b')], fence: 'survival/metal-panel-screws' },
    scatter: [
      { models: grave('pine pine-crooked'), count: 5, from: 10, to: 28, scale: 3.2, jitter: 0.3 },
      { models: industry('building-k building-t building-g'), count: 1, from: 17, to: 19, scale: 4.8, turn: 'road', chance: 0.6 },
      { models: industry('shipping-container-a shipping-container-b shipping-container-c'), count: 2, from: 9.3, to: 12, scale: 4, chance: 0.7 },
      { models: grave('rocks rocks-tall'), count: 3, from: 8.2, to: 16, scale: 2.4, jitter: 0.3 },
      { models: roads('light-square'), count: 2, from: 7.5, to: 7.5, scale: 7, turn: 'road', even: true },
      { models: roads('construction-barrier'), count: 1, from: 7.9, to: 8.4, scale: 5 },
      { models: camp('tree tree-tall'), count: 3, from: 10, to: 26, scale: 3.6, jitter: 0.25 },
      { models: camp('barrel box-large tree-log tree-trunk resource-planks workbench-anvil campfire-pit'), count: 3, from: 8, to: 10.5, scale: 3.8, jitter: 0.1 },
      { models: camp('structure-metal'), count: 1, from: 11, to: 13, scale: 5, turn: 'road', chance: 0.4 },
    ], weather: 'snow',
  },
  space: {
    sky: 0x14122e, fogNear: 48, fogFar: 96, sun: 0xcfd6ff, sunPower: 2.4, hemiSky: 0x8f9bff, hemiGround: 0x4a2f7a, hemiPower: 1.6,
    road: '#5a5f86', roadLine: '#7df0ff', curb: 0x9aa3d6, ground: { kind: 'space', color: 0x14122e },
    obstacles: { wrecks: station('container-wide skip-rocks'), fence: 'station/structure-barrier' },
    scatter: [
      { models: station('wall wall-window wall-pillar wall-banner wall-window'), count: 8, from: 8.6, to: 8.6, scale: 3, turn: 'road', even: true, y: -0.4 },
      { models: station('container container-wide container-flat skip-rocks computer-system'), count: 3, from: 7.65, to: 7.65, scale: 1.4, y: 0.3 },
      { models: station('structure structure-barrier-high'), count: 2, from: 12, to: 16, scale: 3.4, y: -2.5 },
      { models: station('pipe-ring-colored'), count: 2, from: 10.2, to: 10.6, scale: 3, turn: 'along' },
    ], weather: 'stars',
  },
  jungle: {
    sky: 0xbfe8b8, fogNear: 34, fogFar: 78, sun: 0xfff4c4, sunPower: 2.6, hemiSky: 0xe4ffd9, hemiGround: 0x4d7a4a, hemiPower: 1.5,
    road: '#a58a6c', roadLine: '#e6d2a8', curb: 0x7fae5a, ground: { kind: 'solid', color: 0x6fb457 },
    obstacles: { wrecks: nature('log_stackLarge statue_head'), fence: 'nature/log_large' },
    scatter: [
      { models: nature('tree_palmDetailedTall tree_palmDetailedShort tree_palmTall tree_palmBend'), count: 6, from: 9, to: 26, scale: 4.2, jitter: 0.3 },
      { models: nature('tree_default tree_oak tree_fat'), count: 5, from: 11, to: 28, scale: 4.2, jitter: 0.3 },
      { models: nature('plant_bush plant_bushLarge plant_flatTall grass_large'), count: 14, from: 7.7, to: 15, scale: 3.6, jitter: 0.4 },
      { models: nature('rock_tallA rock_largeC statue_head statue_column statue_obelisk'), count: 2, from: 9, to: 15, scale: 3.4 },
      { models: nature('flower_redA mushroom_redGroup log_stackLarge'), count: 3, from: 7.8, to: 11, scale: 3 },
      { models: camp('structure-canvas tent-canvas'), count: 1, from: 10, to: 12, scale: 4.6, turn: 'road', chance: 0.6 },
      { models: camp('chest barrel box campfire-pit bedroll tree-log'), count: 2, from: 8, to: 10, scale: 3.8, jitter: 0.1 },
      { models: camp('fence-fortified'), count: 1, from: 8.4, to: 9, scale: 4.2, turn: 'road', chance: 0.7 },
    ], weather: 'leaves',
  },
};
