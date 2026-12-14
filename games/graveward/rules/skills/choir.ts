/**
 * Ossuary Choir (vow). Two choristers of bone walk behind you and repeat every Candle skill you
 * cast, a moment later, from where they stand. With no Candle skill to repeat they toll a soft
 * bell of their own.
 */
import type { OwnedSkill, SkillId } from '../types';
import type { World } from '../world';
import type { SkillRuntime } from './common';
import { Rings } from './rings';

export const CHOIR = {
  /** Seconds after your cast that the choir repeats it. */
  delay: 0.6,
  /** Behind you and to each side. */
  back: 1.8,
  side: 1.3,
  /** With nothing to repeat: a toll every n seconds at this damage and width. */
  soloEvery: 5,
  soloDamage: 7,
  soloRadius: 6,
} as const;

const QUEUE = 16;

export function createChoir(): SkillRuntime {
  const ids = [0, 0];
  const cx = [0, 0];
  const cz = [0, 0];
  const qSkill: (SkillId | null)[] = new Array(QUEUE).fill(null);
  const qT = new Float32Array(QUEUE);
  const qYaw = new Float32Array(QUEUE);
  const rings = new Rings('ossuary-choir');
  let solo = CHOIR.soloEvery;
  let singT = 1;
  let next = 0;

  const rt: SkillRuntime = {
    id: 'ossuary-choir',
    cooldown01: 0,
    step(w: World, _s: OwnedSkill, dt: number) {
      const h = w.hero;
      for (let c = 0; c < 2; c++) {
        if (ids[c] === 0) ids[c] = w.uid();
        const side = c === 0 ? CHOIR.side : -CHOIR.side;
        const tx = h.x - Math.sin(h.yaw) * CHOIR.back + Math.cos(h.yaw) * side;
        const tz = h.z - Math.cos(h.yaw) * CHOIR.back - Math.sin(h.yaw) * side;
        const k = 1 - Math.exp(-6 * dt);
        cx[c]! += (tx - cx[c]!) * k;
        cz[c]! += (tz - cz[c]!) * k;
      }
      // Hear this step's Candle casts.
      let heard = false;
      for (const cast of w.candleCasts) {
        if (cast.skill === 'ossuary-choir') continue;
        qSkill[next] = cast.skill;
        qT[next] = CHOIR.delay;
        qYaw[next] = cast.yaw;
        next = (next + 1) % QUEUE;
        heard = true;
      }
      if (heard) solo = CHOIR.soloEvery;
      // Sing what is due.
      for (let q = 0; q < QUEUE; q++) {
        const sk = qSkill[q];
        if (!sk) continue;
        qT[q]! -= dt;
        if (qT[q]! > 0) continue;
        qSkill[q] = null;
        const c = q % 2;
        w.echoCast?.(sk, cx[c]!, cz[c]!, qYaw[q]!);
        w.emit({ type: 'cast', skill: 'ossuary-choir', x: cx[c]!, z: cz[c]!, yaw: qYaw[q]! });
        singT = 0;
      }
      solo -= dt;
      if (solo <= 0) {
        solo = CHOIR.soloEvery;
        const dmg = CHOIR.soloDamage * w.power(['toll']);
        rings.add(w, cx[0]!, cz[0]!, CHOIR.soloRadius, dmg);
        rings.add(w, cx[1]!, cz[1]!, CHOIR.soloRadius, dmg);
        w.emit({ type: 'cast', skill: 'ossuary-choir', x: h.x, z: h.z, yaw: h.yaw });
        singT = 0;
      }
      rings.step(w, dt);
      if (singT < 1) singT += dt / 0.8;
      rt.cooldown01 = solo / CHOIR.soloEvery;
      const t = Math.min(singT, 1);
      for (let c = 0; c < 2; c++) {
        w.actors.put(ids[c]!, 'ossuary-choir', 'chorister', cx[c]!, 0, cz[c]!, h.yaw, t, 1);
      }
    },
    dispose() {
      rings.clear();
      for (let q = 0; q < QUEUE; q++) qSkill[q] = null;
    },
  };
  return rt;
}
