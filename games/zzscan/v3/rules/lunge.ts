/**
 * The wraith's lunge: late in the night a wraith that has you in reach stops, shows the lane it
 * will take (a `charge` telegraph, the same warning the Bell-Eater's charge gives), then goes
 * down it far faster than you can run. It aims where you are walking to, so a straight line away
 * is the one path that does not work: turn, or step out of the lane. (Early in the night it aims
 * at where you stand: see `LUNGE.lead`.)
 *
 * Only a few lunge at once (`NightStage.lunge`), a pinned or stunned wraith cannot, and the
 * windup leaves the same room every telegraph does (`REACTION` in elites.ts, held by a test).
 */
import { K_WRAITH, KIND_STATS, PHASE_ACTIVE } from './enemies';
import { segDist } from './skills/common';
import type { Telegraph } from './types';
import { HERO, type World } from './world';

export const LUNGE = {
  /** It starts from this far off: no nearer, no farther. */
  near: 3,
  far: 8,
  windup: 0.9,
  len: 9,
  halfWidth: 0.7,
  speed: 16,
  /** It hits this many times as hard as a wraith's touch. */
  damage: 2.6,
  /**
   * Early in the night it only goes for a warden who is standing (slower than `still` metres a
   * second), and aims at where they stand. From `leadFrom` seconds it goes for anyone and
   * starts to aim ahead of your walk; by `leadFull` it aims this many seconds ahead: then a
   * straight line is the path that fails.
   */
  still: 1.5,
  /** Once they go for anyone, a lunge that lands keeps the next from landing for this long. */
  mercy: 2,
  lead: 0.75,
  leadFrom: 360,
  leadFull: 510,
  /** Seconds between one wraith starting and the next, divided among those allowed. */
  every: 2.4,
  /** The most that ever lunge at once, and how many of the dead are looked at each step. */
  slots: 12,
  look: 24,
} as const;

interface Slot {
  enemyId: number;
  /** 0 free, 1 winding up, 2 going. */
  mode: number;
  t: number;
  tel: Telegraph | null;
  dirX: number;
  dirZ: number;
  travelled: number;
  hit: boolean;
  speed: number;
  hint: number;
}

export class Lunges {
  private readonly slots: Slot[] = [];
  private wait = 0;
  private mercy = 0;
  private scan = 0;
  private lastX = 0;
  private lastZ = 0;
  private velX = 0;
  private velZ = 0;

  constructor(private readonly w: World) {
    for (let k = 0; k < LUNGE.slots; k++) {
      this.slots.push({
        enemyId: 0,
        mode: 0,
        t: 0,
        tel: null,
        dirX: 0,
        dirZ: 0,
        travelled: 0,
        hit: false,
        speed: 0,
        hint: -1,
      });
    }
  }

  /**
   * `allowed`: how many may be lunging at once right now. `dmgScale`: the night's damage ramp,
   * without the soft start the first of the dead get (a lunge is the same from its first night).
   */
  step(dt: number, allowed: number, dmgScale: number): void {
    const w = this.w;
    const en = w.en;
    const v = en.view;
    const h = w.hero;
    if (dt > 0) {
      this.velX = (h.x - this.lastX) / dt;
      this.velZ = (h.z - this.lastZ) / dt;
    }
    this.lastX = h.x;
    this.lastZ = h.z;
    if (this.mercy > 0) this.mercy -= dt;
    let busy = 0;
    for (const s of this.slots) {
      if (s.mode === 0) continue;
      const i = en.find(s.enemyId, s.hint);
      if (i < 0 || v.phase[i] !== PHASE_ACTIVE) {
        this.free(s, -1);
        continue;
      }
      s.hint = i;
      // Held fast, it cannot go: the warning goes with it.
      if (en.pinT[i]! > 0 || en.stunT[i]! > 0) {
        this.free(s, i);
        continue;
      }
      busy++;
      const tel = s.tel!;
      en.speed[i] = 0;
      v.yaw[i] = tel.yaw;
      if (s.mode === 1) {
        tel.x = v.x[i]!;
        tel.z = v.z[i]!;
        s.t += dt;
        tel.t = Math.min(1, s.t / LUNGE.windup);
        if (s.t >= LUNGE.windup) s.mode = 2;
        continue;
      }
      en.px[i]! += s.dirX * LUNGE.speed;
      en.pz[i]! += s.dirZ * LUNGE.speed;
      s.travelled += LUNGE.speed * dt;
      if (!s.hit && this.mercy <= 0) {
        const ex = tel.x + s.dirX * LUNGE.len;
        const ez = tel.z + s.dirZ * LUNGE.len;
        const lane = segDist(h.x, h.z, tel.x, tel.z, ex, ez);
        const near = Math.hypot(h.x - v.x[i]!, h.z - v.z[i]!);
        if (lane <= LUNGE.halfWidth + HERO.r && near <= en.r[i]! + HERO.r + 0.6) {
          s.hit = true;
          if (w.time >= LUNGE.leadFrom) this.mercy = LUNGE.mercy;
          w.hurt(
            KIND_STATS[K_WRAITH]!.dmg * LUNGE.damage * dmgScale,
            v.x[i]!,
            v.z[i]!,
            0,
            i,
            'charge',
          );
        }
      }
      if (s.travelled >= LUNGE.len) this.free(s, i);
    }
    this.wait -= dt;
    if (busy >= allowed || this.wait > 0 || v.count === 0) return;
    // Before `leadFrom` a wraith only goes for someone standing: walk and it never starts.
    if (
      w.time < LUNGE.leadFrom &&
      this.velX * this.velX + this.velZ * this.velZ > LUNGE.still * LUNGE.still
    ) {
      return;
    }
    for (let k = 0; k < LUNGE.look; k++) {
      const i = this.scan++ % v.count;
      if (v.kind[i] !== K_WRAITH || v.phase[i] !== PHASE_ACTIVE) continue;
      if (en.pinT[i]! > 0 || en.stunT[i]! > 0 || en.speed[i] === 0) continue;
      const d = Math.hypot(h.x - v.x[i]!, h.z - v.z[i]!);
      if (d < LUNGE.near || d > LUNGE.far) continue;
      const s = this.freeSlot();
      if (!s) break;
      // Where you will be if you keep walking as you are.
      const lead =
        LUNGE.lead *
        Math.max(0, Math.min(1, (w.time - LUNGE.leadFrom) / (LUNGE.leadFull - LUNGE.leadFrom)));
      const ax = h.x + this.velX * lead - v.x[i]!;
      const az = h.z + this.velZ * lead - v.z[i]!;
      const yaw = Math.atan2(ax, az);
      s.enemyId = v.id[i]!;
      s.hint = i;
      s.mode = 1;
      s.t = 0;
      s.travelled = 0;
      s.hit = false;
      s.speed = en.speed[i]!;
      s.dirX = Math.sin(yaw);
      s.dirZ = Math.cos(yaw);
      const tel = w.addTelegraph(s.enemyId, 'charge', v.x[i]!, v.z[i]!, yaw);
      tel.r = LUNGE.halfWidth;
      tel.len = LUNGE.len;
      s.tel = tel;
      this.wait = LUNGE.every / allowed;
      break;
    }
    if (this.scan >= v.count) this.scan %= v.count;
  }

  private freeSlot(): Slot | null {
    for (const s of this.slots) if (s.mode === 0) return s;
    return null;
  }

  private free(s: Slot, i: number): void {
    if (s.tel) this.w.removeTelegraph(s.tel);
    s.tel = null;
    s.mode = 0;
    if (i >= 0) this.w.en.speed[i] = s.speed;
  }
}
