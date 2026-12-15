/**
 * Censer (Candle, swing). A censer swings round you on its chain without pause. It strikes what
 * it passes and trails smoke; the dead in the smoke move at half speed (heavier kinds resist as
 * they resist a pin).
 * Uses Candlelight: the smoke catches fire in candlelight and burns the dead inside it
 * ("Smoke and flame").
 *
 * Ranks (content/skills.ts): 2 +40% damage · 3 a second censer swings opposite the first ·
 * 4 +40% damage, and the smoke hangs twice as long · 5 the chain lets out: the censers swing
 * 50% wider.
 * Oath, Ashes to Ashes: anything that dies in the smoke bursts into a cloud of it.
 * Awakened Oath, Live Coals (Whetstone): each turn, the censer flings a coal into the thickest
 * crowd within `coalReach`; it strikes all there and bursts into a cloud of smoke.
 *
 * Actors: 'censer' (x,y,z = the bowl, yaw = the way it flies, t = 0..1 round the circle,
 * scale = the chain's length in metres); 'smoke' and 'smoke-lit' (a puff or cloud: x,z, t = 0..1
 * of its life, scale = its radius; '-lit' when it is burning in candlelight).
 */
import { F_BOSS, KIND_STATS, PHASE_DYING } from '../enemies';
import { litAt } from '../ground';
import type { OwnedSkill } from '../types';
import { STATE_BIT } from '../types';
import type { World } from '../world';
import { endlessOf, harder, oathOf, rankOf, type SkillRuntime } from './common';

export const CENSER = {
  damage: 16,
  /** The chain's length: the circle's radius. */
  orbit: 2.6,
  /** Rank 5. */
  wide: 1.5,
  /** Radians per second: once round in about 2.2 s. */
  spin: 2.9,
  /** The bowl strikes the dead within this of it, each at most once in `again` seconds. */
  strike: 0.8,
  again: 0.7,
  height: 1.1,
  puffEvery: 0.16,
  puffLife: 1.8,
  /** Rank 4. */
  puffLifeMul: 2,
  puffRadius: 0.95,
  /** The share of their speed the dead in the smoke lose. */
  slow: 0.5,
  /** Smoke and flame: damage each `burnEvery` seconds to the lit dead in the smoke. */
  burn: 6,
  burnEvery: 0.4,
  /** Ashes to Ashes. */
  cloudRadius: 1.7,
  cloudLife: 2.6,
  cloudsPerStep: 3,
  /** Live Coals: how far the coal is flung, and its blow as a share of the bowl's. */
  coalReach: 8,
  coalMul: 3,
  max: 2,
} as const;

const RANK_DAMAGE = [
  [2, 1.4],
  [4, 1.4],
] as const;

const TAU = Math.PI * 2;
const SMOKE = 96;
const RECENT = 48;
/** `markB` on a dying enemy once its death has been counted. */
const COUNTED = 0xffffffff;

export function createCenser(): SkillRuntime {
  // Smoke: a ring buffer of puffs and clouds.
  const sid = new Uint32Array(SMOKE);
  const sx = new Float32Array(SMOKE);
  const sz = new Float32Array(SMOKE);
  const sr = new Float32Array(SMOKE);
  const sttl = new Float32Array(SMOKE);
  const slife = new Float32Array(SMOKE);
  const slit = new Uint8Array(SMOKE);
  let head = 0;
  // Whom each censer struck lately (enemy id, and the time it may be struck again).
  const rid = new Uint32Array(RECENT * CENSER.max);
  const rat = new Float32Array(RECENT * CENSER.max);
  const rhead = new Uint8Array(CENSER.max);
  const cid = new Uint32Array(CENSER.max);
  let angle = 0;
  let puffT = 0;
  let burnT = 0;
  let pass = 0;
  let started = false;

  const addSmoke = (w: World, x: number, z: number, r: number, life: number) => {
    const k = head;
    head = (head + 1) % SMOKE;
    sid[k] = w.uid();
    sx[k] = x;
    sz[k] = z;
    sr[k] = r;
    sttl[k] = life;
    slife[k] = life;
    slit[k] = litAt(w, x, z, 0) ? 1 : 0;
  };

  /** The bowl at (x, z) strikes what it touches; censer `c` remembers whom. */
  const strike = (w: World, c: number, x: number, z: number, dmg: number) => {
    const v = w.en.view;
    const n = w.grid.query(w.en, x, z, CENSER.strike, w.q0);
    const base = c * RECENT;
    for (let q = 0; q < n; q++) {
      const i = w.q0[q]!;
      const eid = v.id[i]!;
      let seen = false;
      for (let k = 0; k < RECENT; k++) {
        if (rid[base + k] === eid && rat[base + k]! > w.time) {
          seen = true;
          break;
        }
      }
      if (seen) continue;
      const k = rhead[c]!;
      rhead[c] = (k + 1) % RECENT;
      rid[base + k] = eid;
      rat[base + k] = w.time + CENSER.again;
      w.hit(i, dmg, 'censer');
    }
  };

  const rt: SkillRuntime = {
    id: 'censer',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const oath = oathOf(s) === 'oath';
      const h = w.hero;
      const en = w.en;
      const v = en.view;
      const censers = rank >= 3 ? 2 : 1;
      const radius = CENSER.orbit * (rank >= 5 ? CENSER.wide : 1);
      const dmg = CENSER.damage * harder(s, RANK_DAMAGE) * w.power(['swing'], endlessOf(s));
      const life = CENSER.puffLife * (rank >= 4 ? CENSER.puffLifeMul : 1);
      const spin = CENSER.spin / Math.max(0.4, w.cdMul);
      if (!started) {
        started = true;
        for (let c = 0; c < CENSER.max; c++) cid[c] = w.uid();
      }
      angle += spin * dt;
      if (angle >= TAU) {
        // Once round: the swing is the cast (its sound, and what the Ossuary Choir repeats).
        angle -= TAU;
        w.cast('censer', h.x, h.z, h.yaw);
        w.noteCandleCast('censer', h.x, h.z, h.yaw);
        if (oathOf(s) === 'awakened') {
          // Live Coals: a coal into the thickest of the dead, bursting into smoke where it lands.
          const t = w.densest(h.x, h.z, CENSER.coalReach);
          if (t >= 0) {
            const cx = v.x[t]!;
            const cz = v.z[t]!;
            const n = w.grid.query(en, cx, cz, CENSER.cloudRadius, w.q0);
            for (let q = 0; q < n; q++) w.hit(w.q0[q]!, dmg * CENSER.coalMul, 'censer');
            addSmoke(w, cx, cz, CENSER.cloudRadius, life);
          }
        }
      }
      rt.cooldown01 = 1 - angle / TAU;
      puffT -= dt;
      const puff = puffT <= 0;
      if (puff) puffT += CENSER.puffEvery;
      for (let c = 0; c < censers; c++) {
        const a = angle + c * Math.PI;
        const x = h.x + Math.sin(a) * radius;
        const z = h.z + Math.cos(a) * radius;
        strike(w, c, x, z, dmg);
        if (puff) addSmoke(w, x, z, CENSER.puffRadius, life);
        w.actors.put(
          cid[c]!,
          'censer',
          'censer',
          x,
          CENSER.height,
          z,
          a + Math.PI / 2,
          angle / TAU,
          radius,
        );
      }

      // The smoke: it slows the dead inside it, and in candlelight it burns them.
      burnT -= dt;
      const burning = burnT <= 0;
      if (burning) burnT += CENSER.burnEvery;
      const burn = CENSER.burn * harder(s, RANK_DAMAGE) * w.power(['swing'], endlessOf(s));
      pass = pass >= 0xfffffff0 ? 1 : pass + 1;
      let clouds = 0;
      for (let k = 0; k < SMOKE; k++) {
        if (sttl[k]! <= 0) continue;
        sttl[k]! -= dt;
        if (sttl[k]! <= 0) continue;
        const x = sx[k]!;
        const z = sz[k]!;
        const r = sr[k]!;
        if (burning) slit[k] = litAt(w, x, z, 0) ? 1 : 0;
        const n = w.grid.query(en, x, z, r, w.q0, true);
        for (let q = 0; q < n; q++) {
          const i = w.q0[q]!;
          if (v.phase[i] === PHASE_DYING) {
            // Ashes to Ashes: it died in the smoke (counted once, as it falls).
            if (en.markB[i] === COUNTED) continue;
            en.markB[i] = COUNTED;
            if (oath && v.phaseT[i]! < 0.12 && clouds < CENSER.cloudsPerStep) {
              clouds++;
              addSmoke(w, v.x[i]!, v.z[i]!, CENSER.cloudRadius, CENSER.cloudLife);
            }
            continue;
          }
          if (en.markB[i] === pass) continue;
          en.markB[i] = pass;
          if (burning && v.states[i]! & STATE_BIT.candlelight) {
            w.chain('smoke-and-flame', 'vigil-candles', 'censer', v.x[i]!, v.z[i]!, h.x, h.z);
            if (w.hit(i, burn, 'censer')) {
              en.markB[i] = COUNTED;
              if (oath && clouds < CENSER.cloudsPerStep) {
                clouds++;
                addSmoke(w, v.x[i]!, v.z[i]!, CENSER.cloudRadius, CENSER.cloudLife);
              }
              continue;
            }
          }
          if (en.flags[i]! & F_BOSS || en.pinT[i]! > 0 || en.stunT[i]! > 0) continue;
          // Slowed: a push against the way it walks (it walks at you), spent by the next step.
          const dx = h.x - v.x[i]!;
          const dz = h.z - v.z[i]!;
          const d = Math.hypot(dx, dz);
          if (d < 0.6) continue;
          const lost = en.speed[i]! * CENSER.slow * Math.min(1, KIND_STATS[v.kind[i]!]!.pinMul);
          en.px[i]! -= (dx / d) * lost;
          en.pz[i]! -= (dz / d) * lost;
        }
        w.actors.put(
          sid[k]!,
          'censer',
          slit[k] ? 'smoke-lit' : 'smoke',
          x,
          0,
          z,
          0,
          1 - sttl[k]! / slife[k]!,
          r,
        );
      }
    },
    echo(w: World, s: OwnedSkill, x: number, z: number, _yaw: number, strength: number) {
      // A chorister swings a censer of its own, once: a strike and a cloud where it stands.
      const dmg =
        CENSER.damage * harder(s, RANK_DAMAGE) * w.power(['swing'], endlessOf(s)) * strength;
      const n = w.grid.query(w.en, x, z, CENSER.cloudRadius, w.q0);
      for (let q = 0; q < n; q++) w.hit(w.q0[q]!, dmg, 'censer');
      addSmoke(w, x, z, CENSER.cloudRadius, CENSER.puffLife);
    },
    dispose() {
      for (let k = 0; k < SMOKE; k++) sttl[k] = 0;
    },
  };
  return rt;
}
