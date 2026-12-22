import type { Simulation } from './Simulation';

/** Jednoduchý hráč: hraje ukázku v menu a v testech hlídá, že jde levely projít. */
export function botTarget(sim: Simulation): number {
  // 1. Uhnout ráně bosse.
  for (const slam of sim.slams) {
    if (slam.left < 1.1 && Math.abs(slam.x - sim.x) < slam.radius + sim.halfWidth) return slam.x > 0 ? slam.x - 5.5 : slam.x + 5.5;
  }
  const arrival = (z: number) => -z / sim.level.scrollSpeed;

  let threat = null as { x: number; z: number } | null;
  let near = 0;
  for (const e of sim.enemies) {
    if (e.z > -26 && e.z < 0) near++;
    if (e.z < 0 && (!threat || e.z > threat.z)) threat = e;
  }

  // 2. Brána těsně před četou: projít nejlepší, nebo se vyhnout.
  const next = sim.gates.filter((g) => g.z < 0).sort((a, b) => b.z - a.z);
  if (next.length) {
    const pair = next.filter((g) => g.group === next[0].group);
    const score = (g: (typeof pair)[number]) =>
      g.kind === 'soldiers' ? g.value * 2 : g.kind === 'multiply' ? sim.soldiers * 2 : g.kind === 'pierce' || g.kind === 'multishot' ? 30 : g.value;
    const best = pair.reduce((a, b) => (score(b) > score(a) ? b : a));
    const t = arrival(best.z);
    if (t < 0.9) return score(best) > 0 ? best.x : -2;
    if (t < 4 && (!threat || threat.z < -17 || near < 4)) return best.x;
  }

  // 3. Sud, dokud se dá stihnout.
  const crate = sim.crates.filter((c) => c.z < -1.5).sort((a, b) => b.z - a.z)[0];
  if (crate && arrival(crate.z) < 5.5 && arrival(crate.z) > 0.7 && (!threat || threat.z < -15 || near < 4)) return crate.x;

  // 4. Jinak střílet do hordy.
  if (threat && threat.z > -42) return threat.x;
  if (sim.boss) return sim.boss.x;
  return next[0]?.x ?? crate?.x ?? -2.5;
}
