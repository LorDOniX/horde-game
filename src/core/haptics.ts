import type { SimEvent } from '../sim/Simulation';

/** Vibrace umí jen některé telefony (Android), jinde se nabídka vůbec neukáže. */
export const canVibrate = 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches;

let quietUntil = 0;

export function vibrateFor(events: SimEvent[]): void {
  if (!canVibrate) return;
  let length = 0;
  for (const e of events) {
    if (e.t === 'kill' && (e.enemy === 'boss' || e.enemy === 'miniboss')) length = 260;
    else if (e.t === 'ability') length = Math.max(length, 90);
    else if (e.t === 'crush' || e.t === 'mine' || e.t === 'shieldBroken') length = Math.max(length, 70);
    else if (e.t === 'soldierLost') length = Math.max(length, Math.min(60, 18 + e.count * 4));
  }
  const now = performance.now();
  if (!length || (now < quietUntil && length < 90)) return;
  quietUntil = now + 140;
  navigator.vibrate(length);
}
