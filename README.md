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

## Co ve hře je

- levely bez konce (generátor), každý druhý až třetí končí bossem; každý velký boss má vlastní útok
- brány, které jde střelbou vylepšit, násobiče, riskantní volby a překvapení
- specialisté v četě: medik, odstřelovač, plamenometčík
- schopnosti, které si hráč nabíjí zabíjením a spouští tlačítkem (nebo klávesami 1 a 2): zmrazení a nálet
- trénink specialistů za mince, jednoho si jde vzít do levelu od začátku
- překážky na silnici: zátarasy, miny a zúžení, v každém prostředí jiné
- tři denní úkoly a úspěchy s odměnami, počítadlo zabití v řadě
- hvězdy za levely, denní odměna, převleky za mince a nekonečný režim s rekordem

## Kde co je

- `src/sim/config.ts`: zbraně, nepřátelé, vylepšení a ostatní čísla pro vyvažování
- `src/sim/levels.ts`: generátor levelů, level číslo N vznikne vždy stejně
- `src/sim/Simulation.ts`: herní logika bez vykreslování (60 kroků za sekundu)
- `src/core/`: běh hry, uložený postup, hvězdy, úkoly a úspěchy (`quests.ts`), převleky a zvuk
- `src/render/`: vykreslování ve Three.js
- `src/ui/`: menu a herní rozhraní

## Modely a zvuky

Vše od [Kenneyho](https://kenney.nl) pod licencí CC0, vybrané kusy jsou v `public/models` a `public/sounds`.
Kdo co představuje, je v `src/render/assets.ts`; rekvizity jednotlivých prostředí jsou v `src/render/themes.ts`.
