/**
 * The night. It feeds input, steps the run, and hands the run's view, HUD and events to art,
 * fx, hud and sound; it holds no rules. It also owns the camera: an isometric follow that leads
 * the warden a little in the way they walk, eases after them, pulls back a little while the
 * Bell-Eater is up, and shakes on a hit, an elite rising and the Bell-Eater rising or enraging
 * (Settings > Screen shake scales that down to nothing; Fewer flashes halves it).
 *
 * Draw order: art (which owns the lights), then fx (which adds its few point lights to art's),
 * then the HUD. The sound is the session's (`game/shell.ts`); the night only feeds it, and
 * calls `setIntensity` only on a tick the run stepped, so a held run holds the music's clock.
 *
 * Choices (level-up, reliquary, rite, dawn) go to the hud's `openChoice`; the run does not
 * advance while one is open. When the run ends (death, or leaving at dawn) the scene hands the
 * result to the flow through `onEnd`, once.
 *
 * Dev only (main.ts passes these): `bot` walks with the rules bot (`'full'` also takes its
 * choices without panels; `'walk'` leaves them to the panels); `speed` runs that many fixed
 * steps per tick.
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import { markDev } from '../art/hero-mark';
import type { Sound } from '../audio';
import { CLASSES } from '../content/classes';
import { createFx } from '../fx';
import type { GwCtx } from '../game/ctx';
import type { NightProbe } from '../game/dev';
import { CAM_YAW, screenToWorld } from '../game/input';
import { warmPaint } from '../game/paintwarm';
import { type Perf, SEC } from '../game/perf';
import { applyNightLook, setDawnLook, warmPostPasses } from '../game/post';
import { createSmooth } from '../game/smooth';
import { botChoice, botInput } from '../rules/bot';
import { createRun, nightCodex } from '../rules/run';
import type {
  Choice,
  ClassId,
  Pending,
  RiteId,
  RunEvent,
  RunHud,
  RunInput,
  RunOptions,
  RunResult,
  RunUnlocks,
} from '../rules/types';
import { createHud, openChoice, type UiConfig } from '../ui';
import { bandsFor } from '../ui/bands';
import { shared } from '../ui/shared';
import { createThreatMarks } from '../ui/threat-mark';
import { createWarnArrow } from '../ui/warn-arrow';
import {
  type BarFrame,
  clearOfBar,
  framePull,
  frameWarning,
  heroLift,
  NIGHT_FOV,
  WARN_BODY,
  type WarnFrame,
} from './framing';
import { worldArt } from './world';

/** Isometric camera: 45 degrees round, looking down ~52 degrees, this far from its focus. */
const CAM_DIST = 22;
/** Further back while the Bell-Eater is up: it is big, and so are its rings. */
const CAM_DIST_BOSS = 27;
/**
 * When the Bell-Eater rises the camera turns to it: for `BOSS_LOOK_S` seconds the focus swings
 * toward it (never more than `BOSS_LOOK_M` metres off the warden, who stays in frame) and the
 * camera pulls back further. After that the focus keeps a small lean toward it, so the greatest
 * threat is on screen more often than not, and is moved just enough to keep it out from under
 * the skill bar and the boss plate (`clearOfBar`, framing.ts).
 */
const BOSS_LOOK_S = 4.5;
const BOSS_LOOK_M = 7;
const BOSS_LEAN = 0.18;
const BOSS_LEAN_M = 3.5;
const CAM_DIST_RISE = 28;
/** The rise may pull back this many times further to fit a far Bell-Eater. */
const RISE_REACH = 1.3;
/** How much of the free band the framed pair may fill, and the room kept under their feet (m). */
const FRAME_FILL = 0.86;
const FRAME_FEET = 0.7;
/** Heights framed (m): the Bell-Eater to the tips of its horns, the warden to his plume. */
const BELL_TALL = 7;
const WARDEN_TALL = 2.4;
const TAN_HALF_FOV = Math.tan((20 * Math.PI) / 180);
const BELL_KIND = 4;
/** How fast the camera moves between the two distances (1/s). */
const ZOOM_EASE = 1.2;
const CAM_PITCH = (52 * Math.PI) / 180;
/**
 * While the Bell-Eater winds up on an upright phone the camera frames its warning
 * (`frameWarning`, framing.ts): in fast once the windup starts (1/s), out slowly after it lands,
 * and the zoom keeps up with a 1 s windup.
 */
const WARN_IN = 8;
const WARN_OUT = 1.2;
const WARN_ZOOM = 4;
/** Ground kept round a warning's edge (m). */
const WARN_EDGE = 0.5;
/** How fast the camera closes on its target (1/s): about a fifth of a second behind. */
const FOLLOW = 7;
/** Metres the camera leads the warden per metre-a-second of their walk. */
const LOOK_AHEAD = 0.45;
/** How fast the lead follows a change of direction (1/s). */
const LEAD_EASE = 3;

export interface NightOptions {
  seed: number;
  /** Who walks the night (the class choice). Default: the Warden. */
  classId?: ClassId;
  /** What the Ossuary sends into the night (rules/ossuary.ts `unlocksFor`). */
  unlocks?: RunUnlocks;
  /** The session's sound. */
  sound: Sound;
  onEnd(result: RunResult): void;
  /** Fields the tests read (game/dev.ts). */
  probe?: NightProbe;
  /** Dev: the frame meter (game/perf.ts). */
  perf?: Perf;
  bot?: 'full' | 'walk' | null;
  speed?: number;
  /** The mode's options for the run (practice yard, daily rule). Left out: the plain night. */
  run?: Partial<RunOptions>;
  /** Practice yard with "can't die": a blow would have ended you (called once per fall). */
  onFall?(falls: number): void;
  /** The night's first step, the Rite sworn (called once; Stormwatch, docs/stormwatch.md). */
  onBegun?(rite: RiteId | undefined): void;
}

export interface NightScene extends Scene<unknown, Frame, Camera> {
  /** The night as it stands, ended by the player (pause > Give up). */
  giveUpResult(): RunResult;
  /** The HUD model as it stands (the run's own object: read it, do not keep it). */
  hud(): RunHud;
  /** Settings changed: pass them to the HUD at once. */
  configure(config: UiConfig): void;
  /** Dev: fixed steps per tick from now on (1..64). */
  setSpeed(n: number): void;
  /** Dev: answer the open choice as if picked in its panel. False when none is open. */
  choose(choice: Choice): boolean;
  /** Dev: what the rules bot would pick for the open choice, or null. */
  botPick(): Choice | null;
}

export function createNightScene(ctx: GwCtx, opts: NightOptions): NightScene {
  const classId = opts.classId ?? 'warden';
  const run = createRun({
    ...opts.run,
    seed: opts.seed,
    classId,
    unlocks: opts.unlocks,
  });
  let falls = 0;
  // The session's one yard (scenes/world.ts), built behind the title: not rebuilt per night.
  const art = worldArt(ctx);
  art.heroClass = classId;
  applyNightLook(ctx);
  const fx = createFx(ctx);
  const hud = createHud(ctx);
  /** Points at a boss charge or toll wound up off screen (ui/warn-arrow.ts). */
  const warnArrow = hud.root ? createWarnArrow(hud.root.ownerDocument) : null;
  /** Names the Grave Knights and the Bell-Eater over their heads, or points at them (ui/threat-mark.ts). */
  const threats = hud.root ? createThreatMarks(hud.root.ownerDocument) : null;
  // Under the rest of the HUD: a banner or a note that lands on a mark is read over it.
  if (threats) hud.root?.prepend(threats.root);
  if (warnArrow) hud.root?.append(warnArrow.root);
  // The lantern is told once a session, the first time one of the dead walks into its ring:
  // the line names what the faint ring on the ground is, while it is doing it.
  const share = shared(ctx);
  const lanternReach = CLASSES[classId].lantern?.reach ?? 0;
  const tellLantern = (view: typeof run.view) => {
    const h = view.hero;
    const e = view.enemies;
    const r2 = lanternReach * lanternReach;
    for (let i = 0; i < e.count; i++) {
      const dx = (e.x[i] ?? 0) - h.x;
      const dz = (e.z[i] ?? 0) - h.z;
      if (dx * dx + dz * dz > r2) continue;
      if (
        hud.tell(
          'Lantern',
          'The dead inside your ring walk slower',
          'Candlelight you stand in mends you',
        )
      ) {
        share.lanternTold = true;
      }
      return;
    }
  };
  // The Gravekeeper likewise, the first time a fresh grave opens inside his ring.
  const keepReach = CLASSES[classId].gravekeeper?.reach ?? 0;
  const tellKeeper = (view: typeof run.view) => {
    const h = view.hero;
    const r2 = keepReach * keepReach;
    const gs = view.ground;
    for (let i = 0; i < gs.length; i++) {
      const g = gs[i]!;
      if (g.kind !== 'grave' || g.ttl < g.life - 0.5) continue;
      const dx = g.x - h.x;
      const dz = g.z - h.z;
      if (dx * dx + dz * dz > r2) continue;
      if (
        hud.tell(
          'Gravekeeper',
          'The dead in your ring leave graves',
          'Stand on a fresh grave to mend',
        )
      ) {
        share.keeperTold = true;
      }
      return;
    }
  };
  const sound = opts.sound;
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const events: RunEvent[] = [];
  const chains = new Set<string>();
  /** Chain events seen, for a night given up (a finished night has the rules' own count). */
  const eye = new Float32Array(3);
  const at = new Float32Array(3);
  const clampSpeed = (n: number) => Math.max(1, Math.min(64, Math.floor(n) || 1));
  let speed = clampSpeed(opts.speed ?? 1);
  const botWalks = opts.bot === 'full' || opts.bot === 'walk';
  const botPicks = opts.bot === 'full';
  const probe = opts.probe;
  const perf = opts.perf;
  let time = 0;
  let choosing = false;
  let closeChoice: (() => void) | null = null;
  let lastPending: Pending | null = null;
  /** The run has stepped since the last pending choice was noted. */
  let stepped = true;
  // Drawing between steps (game/smooth.ts). `blendTick` is the loop tick whose step the blend
  // leads up to: on any other tick (a choice is open, the pause menu is up) nothing is blended,
  // or the picture would swing between two stale steps.
  const smooth = createSmooth();
  let blendTick = -1;
  /** Length of the last step (s): the art's clock runs `1 - alpha` of it behind, as the view does. */
  let blendDt = 0;
  let ended = false;
  /**
   * Dusk: the run opens holding the rite choice. It is shown as its own step before the night,
   * with the HUD away, and the HUD comes up when the run is free to move.
   */
  let dusk = run.pending?.kind === 'rite';
  /** The night has taken its first step (after dusk): `onBegun` has been called. */
  let begun = false;
  let unResize: (() => void) | null = null;

  // Camera focus (XZ), the step before and now, for interpolation; the warden's last position
  // and smoothed lead.
  const h0 = run.view.hero;
  let camX = h0.x;
  let camZ = h0.z;
  let prevCamX = camX;
  let prevCamZ = camZ;
  let lastX = h0.x;
  let lastZ = h0.z;
  let leadX = 0;
  let leadZ = 0;
  let camDist = CAM_DIST;
  let prevCamDist = CAM_DIST;
  /** Seconds since the Bell-Eater was first seen this night; below 0 it has not been. */
  let bossT = -1;
  let bossX = 0;
  let bossZ = 0;
  /** The Bell-Eater is up this step, and the warning it is winding up ('' for none). */
  let bossSeen = false;
  let warnKind = '';
  /** How much the camera is framing a warning now (0..1), and the discs it frames (scratch:
   * (across, up, radius) from the warden, held after the warning ends while the camera eases). */
  let warnW = 0;
  let warnN = 0;
  const warnPts = new Float64Array(9);
  const warnFrame: WarnFrame = { side: 0, pull: 1, fits: true };

  /**
   * Dev builds only: where the warden and the camera's focus are, for the scripts that measure
   * how much of him is in view (`window.__gwCam`), and the window shape the rules were last told
   * (`shape`). Nothing reads it in a production build.
   */
  const devCam = import.meta.env.DEV
    ? {
        x: 0,
        z: 0,
        fx: 0,
        fz: 0,
        dist: CAM_DIST,
        warden: art.warden,
        shape: { aspect: 16 / 9, pull: 1 },
        /** The Bell-Eater's warning being wound up ('' for none), and where the boss stands on
         * screen (0..1 from the left and the top; outside 0..1 is off screen). */
        warn: '',
        bossSx: -1,
        bossSy: -1,
        /** The run's view as drawn (scripts steer into the press with it). */
        get view() {
          return run.view;
        },
        /** Before-and-after levers: the crowd's pocket, the mark's key colour, the lift. */
        crowd(o: {
          pocket?: boolean;
          key?: boolean;
          dead?: boolean;
          lift?: boolean;
          press?: number;
        }) {
          if (o.pocket !== undefined) art.crowd.pocketOn = o.pocket;
          if (o.dead !== undefined) art.crowd.keyed = o.dead;
          if (o.key !== undefined) markDev.key = o.key;
          if (o.lift !== undefined) liftOn = o.lift;
          if (o.press !== undefined) markDev.press = o.press;
          const c = art.crowd;
          return { pocket: c.pocket, deep: c.deep, strikers: c.strikers, drawn: c.drawn };
        },
      }
    : null;
  if (devCam) (window as unknown as { __gwCam?: typeof devCam }).__gwCam = devCam;

  let viewH = 0;
  let aspectNow = 16 / 9;
  /** Dev: false centres the camera on the warden as before the lift (before-and-after shots). */
  let liftOn = true;
  /** Where the camera keeps the Bell-Eater clear of the skill bar (scratch, `clearOfBar`). */
  const barFrame: BarFrame = { up: 0, pull: 1 };
  /** How much further back the window's shape puts the camera (an upright phone; framing.ts). */
  let pull = 1;
  /** False until the first step: the camera starts at its distance, not easing out to it. */
  let framed = false;
  const resize = () => {
    const { width, height } = ctx.surface.backbuffer;
    viewH = typeof window === 'undefined' ? 0 : window.innerHeight;
    const aspect = width / Math.max(1, height);
    aspectNow = aspect;
    pull = framePull(aspect, CAM_DIST);
    // The rules raise the dead just past the edge of this window, not of a 16:9 one.
    run.setView?.({ aspect, pull });
    if (devCam) devCam.shape = { aspect, pull };
    // Far enough for the pulled-back camera to see the far fence on an upright phone.
    ctx.camera.setPerspective(NIGHT_FOV, aspect, 0.5, 160 * pull);
    if (!framed) {
      camDist = CAM_DIST * pull;
      prevCamDist = camDist;
    }
  };

  const showPending = () => {
    const p = run.pending;
    if (!p || choosing) return;
    choosing = true;
    // The panel reads the HUD model (level, rerolls left, `canReroll`): make it this step's,
    // not the last frame's, before the panel is built.
    hud.update(run.hud(), ctx.camera, run.view);
    closeChoice = openChoice(ctx, p, (choice) => {
      sound.ui(choice.kind === 'reroll' || choice.kind === 'banish' ? choice.kind : 'pick');
      run.choose(choice);
      choosing = false;
      closeChoice?.();
      closeChoice = null;
      showPending();
    });
  };

  /** A new pending choice: count it once. Returns true while the run is held by it. */
  const notePending = (p: Pending) => {
    if (p === lastPending) return;
    // A reroll or a banish deals the same level-up again: one choice, not two.
    const redeal = p.kind === 'level-up' && lastPending?.kind === 'level-up' && !stepped;
    lastPending = p;
    stepped = false;
    if (p.kind === 'level-up') {
      if (probe && !redeal) probe.levelUps++;
    } else if (p.kind === 'reliquary') {
      if (probe) probe.reliquaries++;
    } else if (p.kind === 'rite') {
      if (probe) probe.rites++;
    }
    if (probe) probe.pending = p.kind;
  };

  const onEvents = (n: number) => {
    for (let i = 0; i < n; i++) {
      const e = events[i];
      if (!e) continue;
      // Shake and hit-stop are fx's (`fx.feel`, fx/weight.ts): sized there, event by event.
      if (e.type === 'cast') art.heroCast();
      else if (e.type === 'elite-rise') {
        if (probe) probe.elites++;
      } else if (e.type === 'chain') {
        chains.add(e.chainId);
        if (probe) probe.chains++;
      }
    }
    perf?.begin();
    fx.onEvents(events, n);
    hud.onEvents(events, n, ctx.camera);
    sound.onEvents(events, n);
    perf?.end(SEC.events);
  };

  const followCamera = (dt: number) => {
    const h = run.view.hero;
    const inv = dt > 0 ? 1 / dt : 0;
    const vx = (h.x - lastX) * inv;
    const vz = (h.z - lastZ) * inv;
    lastX = h.x;
    lastZ = h.z;
    const ke = 1 - Math.exp(-LEAD_EASE * dt);
    leadX += (vx * LOOK_AHEAD - leadX) * ke;
    leadZ += (vz * LOOK_AHEAD - leadZ) * ke;
    prevCamX = camX;
    prevCamZ = camZ;
    // The Bell-Eater: where it is, and how long it has been up.
    let bossUp = false;
    let bossId = -1;
    if (run.view.bossPhase > 0) {
      const e = run.view.enemies;
      for (let i = 0; i < e.count; i++) {
        if (e.kind[i] === BELL_KIND && e.phase[i] !== 2) {
          bossX = e.x[i];
          bossZ = e.z[i];
          bossId = e.id[i] ?? 0;
          bossUp = true;
          break;
        }
      }
    }
    if (bossUp) bossT = bossT < 0 ? 0 : bossT + dt;
    else bossT = -1;
    bossSeen = bossUp;
    warnKind = '';
    if (bossUp) {
      const tl = run.view.telegraphs;
      for (let k = 0; k < tl.length; k++) {
        const t = tl[k];
        if (t && t.enemyId === bossId) {
          warnKind = t.kind;
          // What the camera must show, from the warden: the Bell-Eater, and the ground it warns.
          const S = Math.SQRT1_2;
          const bx = bossX - h.x;
          const bz = bossZ - h.z;
          warnPts[0] = (bx + bz) * S;
          warnPts[1] = (bx - bz) * S;
          warnPts[2] = WARN_BODY;
          warnN = 1;
          const tx = t.x - h.x;
          const tz = t.z - h.z;
          if (t.kind === 'charge') {
            const ex = tx + Math.sin(t.yaw) * t.len;
            const ez = tz + Math.cos(t.yaw) * t.len;
            warnPts[3] = (ex + ez) * S;
            warnPts[4] = (ex - ez) * S;
            warnPts[5] = t.r + WARN_EDGE;
            warnN = 2;
          } else {
            warnPts[3] = (tx + tz) * S;
            warnPts[4] = (tx - tz) * S;
            warnPts[5] = t.r + WARN_EDGE;
            warnN = 2;
          }
          break;
        }
      }
    }
    if (!bossUp) warnN = 0;
    warnW += ((warnKind ? 1 : 0) - warnW) * (1 - Math.exp(-(warnKind ? WARN_IN : WARN_OUT) * dt));
    let offX = 0;
    let offZ = 0;
    let rise = 0;
    let riseDist = CAM_DIST_RISE;
    if (bossUp) {
      // The turn to it: in over the first second, held, and out over the last.
      const u = bossT / BOSS_LOOK_S;
      rise = u < 1 ? Math.min(1, u * 4.5) * Math.min(1, (1 - u) * 3) : 0;
      const dx = bossX - h.x;
      const dz = bossZ - h.z;
      const d = Math.hypot(dx, dz);
      // The lean it keeps afterwards.
      const lean = d > 1e-3 ? Math.min(d * BOSS_LEAN, BOSS_LEAN_M) / d : 0;
      // The rise frames the pair: the whole Bell-Eater, crown to feet, and the warden, both in
      // the part of the frame the HUD leaves free (under the banner, over the skill bar). Up the
      // screen is world (+x, -z); heights are measured on the view plane.
      const up = (dx - dz) * Math.SQRT1_2;
      const right = (dx + dz) * Math.SQRT1_2;
      const sinP = Math.sin(CAM_PITCH);
      const cosP = Math.cos(CAM_PITCH);
      const top = Math.max(WARDEN_TALL * cosP, up * sinP + BELL_TALL * cosP);
      const bottom = Math.min(0, up * sinP) - FRAME_FEET;
      const b = bandsFor(viewH);
      const free = b.bottom - b.bannerBottom;
      // Half the frame's height in metres at the focus, so the pair fills most of the free band.
      const halfMin = CAM_DIST_RISE * TAN_HALF_FOV;
      const half = Math.min(
        Math.max((top - bottom) / (2 * free * FRAME_FILL), halfMin),
        halfMin * RISE_REACH,
      );
      riseDist = half / TAN_HALF_FOV;
      // The free band's middle sits this far under the frame's.
      const drop = (b.bannerBottom + b.bottom - 1) * half;
      let fu = ((top + bottom) * 0.5 + drop) / sinP;
      // The warden never leaves the free band, whatever the Bell-Eater does.
      const reach = (free * half - WARDEN_TALL * cosP * 0.5 - FRAME_FEET) / sinP;
      const mid = drop / sinP;
      fu = Math.min(Math.max(fu, mid - reach), mid + reach);
      const fr = Math.min(Math.max(right * 0.5, -BOSS_LOOK_M), BOSS_LOOK_M);
      const lookX = (fu + fr) * Math.SQRT1_2;
      const lookZ = (fr - fu) * Math.SQRT1_2;
      offX = dx * lean + (lookX - dx * lean) * rise;
      offZ = dz * lean + (lookZ - dz * lean) * rise;
    }
    // The warden stands above the skill bar, at the middle of the play the HUD leaves (framing.ts).
    if (liftOn) {
      const down = heroLift(camDist, CAM_PITCH, bandsFor(viewH), pull) * (1 - rise);
      offX -= down * Math.SQRT1_2;
      offZ += down * Math.SQRT1_2;
    }
    // After the rise, keep the Bell-Eater out from under the skill bar.
    let barPull = 1;
    if (bossUp && rise < 1) {
      const ox = leadX * (1 - rise) + offX;
      const oz = leadZ * (1 - rise) + offZ;
      const up0 = (ox - oz) * Math.SQRT1_2;
      const dx = bossX - h.x;
      const dz = bossZ - h.z;
      const side = (dx + dz - ox - oz) * Math.SQRT1_2;
      clearOfBar(
        barFrame,
        up0,
        (dx - dz) * Math.SQRT1_2,
        side,
        camDist,
        CAM_PITCH,
        aspectNow,
        bandsFor(viewH),
      );
      const keep = 1 - rise;
      const du = (barFrame.up - up0) * keep;
      offX += du * Math.SQRT1_2;
      offZ -= du * Math.SQRT1_2;
      barPull = 1 + (barFrame.pull - 1) * keep;
    }
    // On an upright phone, keep a boss warning on screen across its narrow width.
    let warnPull = 1;
    let warnEase = 0;
    if (bossUp && pull > 1 && warnN > 0 && warnW > 1e-3) {
      const ox = leadX * (1 - rise) + offX;
      const oz = leadZ * (1 - rise) + offZ;
      const side0 = (ox + oz) * Math.SQRT1_2;
      const base = CAM_DIST_BOSS * pull * barPull;
      frameWarning(
        warnFrame,
        warnPts,
        warnN,
        side0,
        (ox - oz) * Math.SQRT1_2,
        base,
        CAM_PITCH,
        aspectNow,
      );
      const w = warnW * (1 - rise);
      const ds = (warnFrame.side - side0) * w;
      offX += ds * Math.SQRT1_2;
      offZ += ds * Math.SQRT1_2;
      warnPull = 1 + (warnFrame.pull - 1) * w;
      warnEase = WARN_ZOOM * w;
    }
    const kf = 1 - Math.exp(-FOLLOW * dt);
    camX += (h.x + leadX * (1 - rise) + offX - camX) * kf;
    camZ += (h.z + leadZ * (1 - rise) + offZ - camZ) * kf;
    prevCamDist = camDist;
    framed = true;
    const base = run.view.bossPhase > 0 ? CAM_DIST_BOSS : CAM_DIST;
    const want = (base + (riseDist - base) * rise) * pull * barPull * warnPull;
    const ease = Math.max(ZOOM_EASE * (1 + rise), warnEase);
    camDist += (want - camDist) * (1 - Math.exp(-ease * dt));
  };

  const scene: NightScene = {
    name: 'night',
    giveUpResult() {
      // The rules' own result carries the night's numbers for the report.
      const full = run.result?.();
      if (full) return full;
      const hd = run.hud();
      return {
        won: false,
        time: hd.time,
        level: hd.level,
        kills: hd.kills,
        build: run.build,
        chainsSeen: [...chains],
        chainsFired: hd.chainsFired,
        dawnAt: hd.dawnAt,
        codex: nightCodex(run),
      };
    },
    hud: () => run.hud(),
    configure(config) {
      hud.configure?.(config);
    },
    setSpeed(n) {
      speed = clampSpeed(n);
    },
    enter() {
      unResize = ctx.surface.onResize(resize);
      resize();
      if (dusk) hud.hide();
      else hud.show();
      // Paint every look the HUD and panels can take while the screen is still. The title does
      // this first, so here it does nothing unless the night was entered without a title.
      warmPaint(document);
      warmPostPasses(ctx);
      sound.setMood('night');
      if (probe) {
        probe.seed = opts.seed;
        probe.time = 0;
        probe.level = 1;
        probe.kills = 0;
        probe.hp = 1;
        probe.pending = null;
        probe.levelUps = 0;
        probe.reliquaries = 0;
        probe.rites = 0;
        probe.chains = 0;
        probe.elites = 0;
        probe.boss = 0;
        probe.death = null;
        probe.heroClass = classId;
        probe.startSkill = run.build.skills[0]?.id ?? '';
      }
    },
    choose(choice) {
      const p = run.pending;
      if (!p || p.kind === 'ended') return false;
      closeChoice?.();
      closeChoice = null;
      choosing = false;
      run.choose(choice);
      return true;
    },
    botPick() {
      const p = run.pending;
      return p && p.kind !== 'ended' ? botChoice(run) : null;
    },
    exit() {
      unResize?.();
      unResize = null;
      closeChoice?.();
      closeChoice = null;
      if (devCam) (window as unknown as { __gwCam?: typeof devCam }).__gwCam = undefined;
      // The world art is the session's (scenes/world.ts): kept for the end and the next night.
      fx.dispose();
      hud.dispose();
    },
    update(dt) {
      if (ended) return;
      perf?.tick();
      // Hit-stop: fx asks for a few frames of stillness on a blow that matters. The night is not
      // stepped while it lasts (never at a dev speed above 1).
      if (speed === 1 && !choosing && fx.feel.hold(dt)) return;
      for (let k = 0; k < speed; k++) {
        const p = run.pending;
        if (p) {
          notePending(p);
          if (p.kind === 'ended') {
            ended = true;
            if (probe) {
              // The last step's numbers: the per-frame mirror below is skipped on this return.
              probe.death = p.result.death?.text ?? null;
              probe.time = p.result.time;
              probe.level = p.result.level;
              probe.kills = p.result.kills;
            }
            opts.onEnd(p.result);
            return;
          }
          if (botPicks) {
            const c = botChoice(run);
            if (c) run.choose(c);
            if (run.pending) return;
          } else {
            showPending();
            return;
          }
        }
        if (probe) probe.pending = null;
        if (dusk) {
          dusk = false;
          hud.show();
        }
        if (!begun) {
          begun = true;
          opts.onBegun?.(run.build.rites[0]);
        }
        perf?.begin();
        if (botWalks) {
          botInput(run, input);
          // Dev: a held key steers the bot's warden, so a script can walk him away from the
          // Bell-Eater and watch what the camera does with a far windup.
          const i = ctx.input;
          const ax = i.axis('left', 'right');
          const ay = i.axis('up', 'down');
          if (import.meta.env.DEV && (ax !== 0 || ay !== 0)) screenToWorld(ax, ay, CAM_YAW, input);
        } else {
          const i = ctx.input;
          screenToWorld(i.axis('left', 'right'), i.axis('up', 'down'), CAM_YAW, input);
        }
        smooth.capture(run.view);
        run.step(input, dt);
        stepped = true;
        blendTick = ctx.loop.time.tick;
        blendDt = dt;
        time += dt;
        const drained = run.drainEvents(events);
        perf?.end(SEC.sim);
        onEvents(drained);
        sound.watch(run.view);
        perf?.begin();
        fx.update(dt);
        perf?.end(SEC.fxUpdate);
        followCamera(dt);
      }
      const hd = run.hud();
      const h = run.view.hero;
      if (hd.falls !== undefined && hd.falls > falls) {
        falls = hd.falls;
        opts.onFall?.(falls);
      }
      sound.setIntensity(hd.time / hd.dawnAt, h.hp / Math.max(1, h.hpMax));
      if (probe) {
        probe.time = hd.time;
        probe.level = hd.level;
        probe.kills = hd.kills;
        probe.hp = hd.hp01;
        probe.boss = run.view.bossPhase;
      }
    },
    render(frame, camera, stepAlpha) {
      frame.clear(0.03, 0.035, 0.05);
      // A held night is drawn at its last step, not replayed from the one before.
      const alpha = fx.feel.holding ? 1 : blendTick === ctx.loop.time.tick ? stepAlpha : 1;
      const view = smooth.present(run.view, alpha);
      const fx0 = prevCamX + (camX - prevCamX) * alpha;
      const fz0 = prevCamZ + (camZ - prevCamZ) * alpha;
      // The camera kick (already scaled by the shake setting).
      at[0] = fx0 + fx.feel.x;
      at[1] = 0;
      at[2] = fz0 + fx.feel.z;
      const dist = prevCamDist + (camDist - prevCamDist) * alpha;
      const flat = dist * Math.cos(CAM_PITCH);
      eye[0] = at[0] - flat * Math.sin(CAM_YAW);
      eye[1] = dist * Math.sin(CAM_PITCH);
      eye[2] = at[2] + flat * Math.cos(CAM_YAW);
      camera.lookAt(eye, at);
      if (devCam) {
        devCam.x = run.view.hero.x;
        devCam.z = run.view.hero.z;
        devCam.fx = at[0];
        devCam.fz = at[2];
        devCam.dist = dist;
        devCam.warn = warnKind;
        devCam.bossSx = -1;
        devCam.bossSy = -1;
        if (bossSeen) {
          const m = camera.viewProjection;
          const w = (m[3] ?? 0) * bossX + (m[11] ?? 0) * bossZ + (m[15] ?? 0);
          if (w > 1e-6) {
            devCam.bossSx =
              (((m[0] ?? 0) * bossX + (m[8] ?? 0) * bossZ + (m[12] ?? 0)) / w) * 0.5 + 0.5;
            devCam.bossSy =
              0.5 - (((m[1] ?? 0) * bossX + (m[9] ?? 0) * bossZ + (m[13] ?? 0)) / w) * 0.5;
          }
        }
      }
      perf?.begin();
      // The art reads speeds off how far the blended view moved since its last frame, so its
      // clock is blended the same way: a walk cycle keeps its pace on any refresh rate.
      art.draw(frame, camera, view, alpha, time - (1 - alpha) * blendDt);
      // The haze is set for a camera 22 m off; one pulled back for an upright phone moves it back
      // with it, so the yard round the warden is as clear as on a wide screen (art sets it anew
      // every frame).
      if (pull > 1 && frame.lights) {
        const back = dist - dist / pull;
        frame.lights.fog.near += back;
        frame.lights.fog.far += back;
      }
      setDawnLook(ctx, art.dawn);
      perf?.end(SEC.art);
      perf?.begin();
      fx.draw(frame, camera, view, alpha);
      perf?.end(SEC.fx);
      perf?.begin();
      hud.update(run.hud(), camera, run.view);
      warnArrow?.update(
        bossSeen ? warnKind : '',
        camera.viewProjection,
        run.view.hero.x,
        run.view.hero.z,
        bossX,
        bossZ,
        bandsFor(viewH),
      );
      threats?.update(
        view.enemies,
        view.hero.x,
        view.hero.z,
        camera.viewProjection,
        bandsFor(viewH),
        warnArrow ? !warnArrow.root.hidden : false,
        hud.pointerBox,
      );
      if (lanternReach > 0 && !share.lanternTold) tellLantern(view);
      if (keepReach > 0 && !share.keeperTold) tellKeeper(view);
      perf?.end(SEC.ui);
      if (perf) {
        const e = view.enemies;
        perf.dead(e.count);
        const some = e.count > 0;
        const mid = e.count >> 1;
        perf.drawn(
          alpha,
          view.hero.x,
          view.hero.z,
          at[0] - fx.feel.x,
          at[2] - fx.feel.z,
          dist,
          some ? e.id[mid] : -1,
          some ? e.x[mid] : 0,
          some ? e.z[mid] : 0,
          ctx.loop.time.tick,
        );
      }
    },
  };
  return scene;
}
