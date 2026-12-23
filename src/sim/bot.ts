import { SOLDIER_SPACING, type AbilityId, type GateKind } from './config';
import type { Simulation } from './Simulation';

/** Upraví cíl tak, aby četa nestála v zásahu ani v cestě překážce a neprojížděla skrz ni. */
function avoid(sim: Simulation, wanted: number): number {
  const depth = sim.rows * SOLDIER_SPACING;
  const danger: { x: number; size: number; near: boolean }[] = sim.hazards
    .filter((h) => (h.kind === 'poison' ? h.z > -7 && h.z < 3 : h.left > 0 && h.left < 1.3))
    .map((h) => ({ x: h.x, size: h.size, near: false }));
  for (const o of sim.obstacles) if (o.kind !== 'narrow' && o.z > -8 && o.z - o.length < depth) danger.push({ x: o.x, size: o.size, near: o.z > -3 });
  if (!danger.length) return wanted;
  const [min, max] = sim.bounds();
  const room = sim.halfWidth + 0.25;
  let best = sim.x;
  let bestCost = Infinity;
  for (let x = min; x <= max; x += 0.2) {
    let cost = Math.abs(x - wanted) + Math.abs(x - sim.x) * 0.5;
    for (const d of danger) {
      cost += Math.max(0, d.size + room - Math.abs(d.x - x)) * 20;
      if (d.near && (d.x - x) * (d.x - sim.x) < 0) cost += 30;
    }
    if (cost < bestCost) [best, bestCost] = [x, cost];
  }
  return best;
}

/** Jednoduchý hráč: hraje ukázku v menu a v testech hlídá, že jde levely projít. */
export function botTarget(sim: Simulation): number {
  return avoid(sim, wantedTarget(sim));
}

function wantedTarget(sim: Simulation): number {
  const arrival = (z: number) => -z / sim.level.scrollSpeed;

  let threat = null as { x: number; z: number } | null;
  let near = 0;
  for (const e of sim.enemies) {
    if (e.z > -26 && e.z < 0) near++;
    if (e.z < 0 && (!threat || e.z > threat.z)) threat = e;
  }

  // 1. Brána těsně před četou: projít nejlepší, nebo se vyhnout.
  const next = sim.gates.filter((g) => g.z < 0).sort((a, b) => b.z - a.z);
  if (next.length) {
    const pair = next.filter((g) => g.group === next[0].group);
    const worth = (kind: GateKind, value: number) =>
      kind === 'soldiers' ? value * 2 : kind === 'multiply' ? sim.soldiers * (value - 0.8) * 2 : kind === 'pierce' || kind === 'multishot' ? 30 : value;
    const score = (g: (typeof pair)[number]) => (g.hidden ? 12 : worth(g.kind, g.value) + (g.extra ? worth(g.extra.kind, g.extra.value) : 0));
    const best = pair.reduce((a, b) => (score(b) > score(a) ? b : a));
    const t = arrival(best.z);
    if (t < 0.9) return score(best) > 0 ? best.x : -2;
    if (t < 4 && (!threat || threat.z < -17 || near < 4)) return best.x;
  }

  // 2. Sud, dokud se dá stihnout.
  const crate = sim.crates.filter((c) => c.z < -1.5).sort((a, b) => b.z - a.z)[0];
  if (crate && arrival(crate.z) < 5.5 && arrival(crate.z) > 0.7 && (!threat || threat.z < -15 || near < 4)) return crate.x;

  // 3. Jinak střílet do hordy.
  if (threat && threat.z > -42) return threat.x;
  if (sim.boss) return sim.boss.x;
  return next[0]?.x ?? crate?.x ?? -2.5;
}

/** Kdy bot sáhne po schopnosti: nálet na velkou hordu nebo bosse, zmrazení v nouzi. */
export function botAbility(sim: Simulation): AbilityId | null {
  let close = 0;
  let inRange = 0;
  for (const e of sim.enemies) {
    if (e.z > -11 && e.z < 0) close++;
    if (e.z > -40) inRange++;
  }
  if (sim.canUse('airstrike') && (inRange > 45 || sim.boss?.mode === 'hold')) return 'airstrike';
  if (sim.canUse('freeze') && close > Math.max(4, sim.soldiers * 0.25)) return 'freeze';
  return null;
}
