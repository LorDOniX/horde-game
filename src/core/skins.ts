/** Převleky čety. Mění jen vzhled, sílu ne. */
export const SKINS = {
  soldier: { name: 'Voják', body: 'mini/character-soldier', cost: 0 },
  worker: { name: 'Stavbař', body: 'mini/character-worker', cost: 400 },
  police: { name: 'Policista', body: 'mini/character-male-c', cost: 800 },
  ranger: { name: 'Rangerka', body: 'mini/character-female-f', cost: 1300 },
  raider: { name: 'Zbojník', body: 'mini/character-raider', cost: 2000 },
  agent: { name: 'Agent', body: 'mini/character-male-d', cost: 3000 },
  ninja: { name: 'Nindža', body: 'blocky/character-r', cost: 4500 },
  cyborg: { name: 'Kyborg', body: 'blocky/character-h', cost: 7000 },
} as const;

export type SkinId = keyof typeof SKINS;
export const SKIN_ORDER = Object.keys(SKINS) as SkinId[];
