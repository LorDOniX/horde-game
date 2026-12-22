import './ui/style.css';
import { Game } from './core/Game';
import { loadSave } from './core/save';
import { SKINS } from './core/skins';
import { loadAssets } from './render/assets';
import { View } from './render/View';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const root = document.querySelector<HTMLElement>('#ui')!;

const splash = document.createElement('div');
splash.className = 'loading';
splash.innerHTML = '<div class="logo">Horde<span>Assault</span></div><div class="bar"><i></i></div>';
root.append(splash);

async function boot(): Promise<void> {
  const bar = splash.querySelector<HTMLElement>('i')!;
  const save = loadSave();
  const [assets] = await Promise.all([
    loadAssets(SKINS[save.skin].body, (done) => (bar.style.width = `${Math.round(done * 100)}%`)),
    document.fonts.load("40px 'Titan One'", 'Aěř0'),
  ]);
  const view = new View(canvas, assets);
  await view.init('survival/barrel', 5.3);
  const game = new Game(view, canvas, root, save);
  await game.start();
  splash.remove();
  if (import.meta.env.DEV) Object.assign(window, { game, view });
}

boot().catch((error: unknown) => {
  console.error(error);
  splash.innerHTML = '<p style="max-width:300px;text-align:center">Hru se nepodařilo načíst. Zkontroluj připojení a obnov stránku.</p>';
});
