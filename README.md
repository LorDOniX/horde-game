# Horde Assault

3D střílečka na mobil i do prohlížeče: vlevo jdou hordy nepřátel, vpravo přijíždějí bonusy
a modifikátory, občas přijde boss. Three.js, Vite, TypeScript.

## Spuštění

```bash
npm install
npm run dev      # vývoj, adresu ze sítě jde otevřít i na telefonu
npm test         # testy herní logiky
npm run build    # produkční verze do dist/
```

## Kde co je

- `src/sim/config.ts`: zbraně, nepřátelé, vylepšení a ostatní čísla pro vyvažování
- `src/sim/levels.ts`: generátor levelů, level číslo N vznikne vždy stejně
- `src/sim/Simulation.ts`: herní logika bez vykreslování (60 kroků za sekundu)
- `src/render/`: vykreslování ve Three.js
- `src/ui/`: menu a herní rozhraní

## Modely a zvuky

Vše od [Kenneyho](https://kenney.nl) pod licencí CC0, vybrané kusy jsou v `public/models` a `public/sounds`.
Kdo co představuje, je v `src/render/assets.ts`; rekvizity jednotlivých prostředí jsou v `src/render/themes.ts`.
