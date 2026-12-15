/**
 * The codex: the book (`ui/codex.ts`) over a small still room of its own. On the page of the
 * dead the room shows through the book's window: one of the dead, built by the same crowd the
 * night draws (`createCrowd`), stands on a stone plinth and turns slowly under a pale key light.
 * One you have not met is unlit: a dark shape against the lit wall.
 *
 * The camera's lens is shifted so the plinth sits in the middle of the window wherever the
 * layout puts it (wide, a phone on its side, a phone upright).
 *
 * Opaque: nothing under it is drawn. From the title the flow owns it; over a paused night the
 * shell pushes it on top of the pause menu (`fromNight`), and it puts the night's lens and look
 * back when it leaves. It changes no save and no rule.
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import { box, cylinder, lathe } from '@thunderclap-engine/engine/geom';
import { PostStack } from '@thunderclap-engine/engine/post';
import {
  type Camera,
  createStandardMaterial,
  type Frame,
  Lights,
  type Material,
  type Mesh,
  type PointLight,
  Transform,
} from '@thunderclap-engine/engine/render';
import { KIND_HEIGHT, KIND_RADIUS } from '../art';
import { type Crowd, createCrowd } from '../art/dead';
import { Parts, trs } from '../art/geo';
import { lin, mul, SURFACE } from '../art/palette';
import type { CodexSection } from '../content/codex';
import type { CodexSave } from '../game/codex-save';
import type { GwCtx } from '../game/ctx';
import { applyNightLook } from '../game/post';
import type { BestNight } from '../game/save';
import { ENEMY_KINDS, type EnemyKind, type EnemyView } from '../rules/types';
import { showPanel } from '../ui';
import { bindCodexKeys, type CodexView, codexPanel } from '../ui/codex';

export const CODEX_SCENE = 'codex';

const FOV = (22 * Math.PI) / 180;
/** Radians a second the plinth turns. */
const TURN = 0.42;
/** Metres a second the dead walk on the spot (a slow shuffle, so the rig is alive). */
const SHUFFLE = [0.42, 0.5, 0.36, 0.4, 0.34] as const;
/** Radians of turn per CSS pixel dragged across the window. */
const DRAG = 0.011;
/** Layer bit of the wall and floor: the wall light reaches these and not the model. */
const ROOM_LAYER = 4;
/** How far the room slides before it steps back (the crowd reads a jump that far as no stride). */
const TRACK = 400;

const PAD_B = 1;
const PAD_LB = 4;
const PAD_RB = 5;

const KEY_COLOR = [1.9, 1.74, 1.5] as const;
const RIM_COLOR = [2.6, 2.6, 2.7] as const;
const FILL = [0.085, 0.085, 0.09] as const;
const WALL_COLOR = [1.5, 1.42, 1.3] as const;

export interface CodexSceneOptions {
  best: BestNight;
  codex: CodexSave;
  /** Leave the codex (the flow goes to the title; over a night the shell pops this scene). */
  onBack(): void;
  /** Opened over a paused night. */
  fromNight?: boolean;
  section?: CodexSection;
}

/**
 * An id whose own lean and tint (the crowd gives every body some) are as near none as it gets,
 * so the plinth shows the kind and not one crooked example of it.
 */
function plainId(): number {
  let best = 1;
  let err = 9;
  for (let id = 1; id < 4000; id++) {
    const e =
      Math.abs(((id * 0.618034) % 1) - 0.5) +
      Math.abs(((id * 0.414214) % 1) - 0.5) +
      Math.abs(((id * 0.732051) % 1) - 0.5);
    if (e < err) {
      err = e;
      best = id;
    }
  }
  return best;
}

/** The plinth under a body of this height and girth. */
function plinthRadius(h: number, r: number): number {
  return Math.max(r * 1.55, h * 0.3) + 0.15;
}

function padHeld(button: number): boolean {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return false;
  const pads = navigator.getGamepads();
  for (let i = 0; i < pads.length; i++) {
    if (pads[i]?.buttons[button]?.pressed) return true;
  }
  return false;
}

export function createCodexScene(
  ctx: GwCtx,
  opts: CodexSceneOptions,
): Scene<unknown, Frame, Camera> {
  let crowd: Crowd | null = null;
  let roomMesh: Mesh | null = null;
  let wallMesh: Mesh | null = null;
  let plinthMesh: Mesh | null = null;
  let stoneMat: Material | null = null;
  let view: CodexView | null = null;
  let closePanel: (() => void) | null = null;
  let unKeys: (() => void) | null = null;
  let unResize: (() => void) | null = null;
  const savedProj = new Float32Array(16);
  let hasSaved = false;

  // One body on the plinth.
  const enemies: EnemyView = {
    count: 1,
    id: new Uint32Array([plainId()]),
    kind: new Uint8Array(1),
    x: new Float32Array(1),
    z: new Float32Array(1),
    yaw: new Float32Array(1),
    hp01: new Float32Array([1]),
    states: new Uint8Array(1),
    phase: new Uint8Array([1]),
    phaseT: new Float32Array([99]),
    hitT: new Float32Array([99]),
  };

  const lights = new Lights();
  const rim: PointLight = { position: new Float32Array(3), color: new Float32Array(3), radius: 10 };
  const wall: PointLight = {
    position: new Float32Array(3),
    color: new Float32Array(3),
    radius: 10,
    layers: ROOM_LAYER,
  };
  lights.points.push(rim, wall);
  lights.sun.shadow = { size: 1024, extent: 14, bias: 0.002 };
  const sunDir = lights.sun.direction as Float32Array;
  const sunColor = lights.sun.color as Float32Array;

  const roomT = new Transform();
  const plinthT = new Transform();
  const ROOM_DRAW = { castShadow: false, layers: ROOM_LAYER } as const;
  // The wall takes no shadow: the model's, thrown that far at a slant, only aliases into stripes.
  const WALL_DRAW = { castShadow: false, receiveShadow: false, layers: ROOM_LAYER } as const;
  const PLINTH_DRAW = { castShadow: false, layers: 1 } as const;

  const eye = new Float32Array(3);
  const at = new Float32Array(3);
  const proj = new Float32Array(16);

  let kind = 0;
  let known = false;
  let showing = false;
  /** 0 unlit .. 1 lit, eased, so a met entry comes up out of the dark. */
  let lit = 0;
  let time = 0;
  let track = 0;
  let turn = 0.5;
  let spin = 0;
  let dragHold = 0;
  // The window's place on screen, as fractions of the canvas.
  let stageX = 0.5;
  let stageY = 0.5;
  let stageW = 0.4;
  let stageH = 0.8;
  let measureT = 0;
  let stretched = '';
  let padB = true;
  let padL = true;
  let padR = true;

  const measure = () => {
    if (!view) return;
    const canvas = ctx.surface.canvas as HTMLCanvasElement;
    const c = canvas.getBoundingClientRect();
    const s = view.stage.getBoundingClientRect();
    if (c.width <= 0 || c.height <= 0 || s.width <= 0 || s.height <= 0) return;
    // A letterboxed canvas (a phone held upright) does not reach the whole window: stretch the
    // stage down to the picture's foot and fit the model into the part the two share.
    const short = s.top < c.top - 1 || s.bottom > c.bottom + 1;
    const want = short && c.bottom - s.top > 80 ? `${Math.round(c.bottom - s.top)}px` : '';
    if (want !== stretched) {
      stretched = want;
      if (want) view.element.style.setProperty('--gw-cx-stage-h', want);
      else view.element.style.removeProperty('--gw-cx-stage-h');
    }
    const top = Math.max(s.top, c.top);
    const bottom = Math.min(s.bottom, c.bottom);
    const left = Math.max(s.left, c.left);
    const right = Math.min(s.right, c.right);
    if (bottom - top < 8 || right - left < 8) return;
    stageX = ((left + right) / 2 - c.left) / c.width;
    stageY = ((top + bottom) / 2 - c.top) / c.height;
    stageW = (right - left) / c.width;
    stageH = (bottom - top) / c.height;
  };

  const select = () => {
    if (!view) return;
    const e = view.selected();
    showing = view.section() === 'dead' && e.kind === 'dead';
    if (showing) {
      const k = ENEMY_KINDS.indexOf(e.id as EnemyKind);
      if (k !== kind || e.known !== known) {
        lit = 0;
        turn = 0.5;
      }
      kind = Math.max(0, k);
      known = e.known;
    }
    measureT = 0;
  };

  const lens = (camera: Camera) => {
    const { width, height } = ctx.surface.backbuffer;
    const aspect = width / Math.max(1, height);
    const h = KIND_HEIGHT[kind] ?? 2;
    const r = KIND_RADIUS[kind] ?? 0.5;
    const tan = Math.tan(FOV / 2);
    // Far enough that the body (and the plinth under it) fits the window both ways.
    // The great ones fill the window; the common dead leave room over their heads.
    const big = Math.min(1, Math.max(0, (h - 1.7) / 3.7));
    const pr = plinthRadius(h, r);
    const tall = h * 1.04 + 0.5;
    const wide = pr * 2.2;
    const d = Math.max(
      tall / (2 * tan * Math.max(0.05, stageH * (0.62 + 0.2 * big))),
      wide / (2 * tan * aspect * Math.max(0.05, stageW * 0.9)),
    );
    const mid = h * 0.5 - 0.18;
    at[0] = track;
    at[1] = mid;
    at[2] = 0;
    eye[0] = track;
    eye[1] = mid + d * 0.1;
    eye[2] = d;
    camera.setPerspective(FOV, aspect, Math.max(0.5, d - 12), d + 40);
    camera.lookAt(eye, at);
    // Shift the lens: the point looked at lands in the middle of the window, not of the screen.
    proj.set(camera.projection);
    proj[8] = -(stageX * 2 - 1);
    proj[9] = -(1 - stageY * 2);
    camera.setProjection(proj);
  };

  const scene: Scene<unknown, Frame, Camera> = {
    name: CODEX_SCENE,
    transparent: false,
    enter() {
      const renderer = ctx.renderer;
      if (!crowd) {
        crowd = createCrowd(renderer);
        const stone = lin(SURFACE.stoneDark);
        const dark = mul(stone, 0.17);
        // The room: a floor and a back wall of dark stone, far enough back to take the light.
        const room = new Parts();
        room.add(box({ size: [90, 0.4, 90] }), mul(stone, 0.13), trs(0, -0.75, 0));
        addFlags(room, stone);
        roomMesh = renderer.createMesh({ ...room.build(), label: 'gw-codex-room' });
        const wallParts = new Parts();
        wallParts.add(box({ size: [90, 40, 0.6] }), dark, trs(0, 12, -5.5));
        addAshlar(wallParts, stone);
        wallMesh = renderer.createMesh({ ...wallParts.build(), label: 'gw-codex-wall' });
        // The plinth: a turned stone drum of unit radius with a lip and a foot; its top is y = 0.
        const plinth = new Parts();
        plinth.add(
          lathe(
            [
              1.08, -0.56, 1.08, -0.46, 0.95, -0.4, 0.95, -0.13, 1.03, -0.09, 1.03, -0.03, 1, 0, 0,
              0,
            ],
            { segments: 48 },
          ),
          mul(stone, 0.5),
        );
        plinth.add(cylinder({ radius: 1.08, height: 0.02 }), mul(stone, 0.5), trs(0, -0.55, 0));
        plinthMesh = renderer.createMesh({ ...plinth.build(), label: 'gw-codex-plinth' });
        stoneMat = createStandardMaterial(renderer, {
          label: 'gw-codex-stone',
          roughness: 0.92,
          metallic: 0,
        });
      }
      hasSaved = !!opts.fromNight;
      if (hasSaved) savedProj.set(ctx.camera.projection);
      const post = renderer.post;
      if (post instanceof PostStack) {
        post.set({
          mist: { enabled: false },
          godRays: { enabled: false },
          vignette: { intensity: 0.18 },
          grade: { exposure: 1.05, saturation: 0.92, contrast: 1.04 },
        });
      }
      const doc = ctx.ui.layers.panels.ownerDocument;
      if (opts.fromNight) doc.documentElement.dataset.gwCodex = '';
      view = codexPanel({
        best: opts.best,
        codex: opts.codex,
        fromNight: opts.fromNight,
        section: opts.section,
        onBack: () => opts.onBack(),
        onSelect: select,
        onSpin: (dx) => {
          spin += dx * DRAG;
          dragHold = 2.5;
        },
        doc,
      });
      const v = view;
      closePanel = showPanel(ctx, v, { label: 'Codex' });
      unKeys = bindCodexKeys(doc, v, () => {
        const top = ctx.ui.stack.top;
        return !!top && top.element.contains(v.element);
      });
      unResize = ctx.surface.onResize(() => {
        // The night under us has just set its own lens for the new size: that is the one to put back.
        if (hasSaved) savedProj.set(ctx.camera.projection);
        measureT = 0;
      });
      padB = true;
      padL = true;
      padR = true;
      select();
      measure();
    },
    exit() {
      unKeys?.();
      unKeys = null;
      unResize?.();
      unResize = null;
      closePanel?.();
      closePanel = null;
      view = null;
      const doc = ctx.ui.layers.panels.ownerDocument;
      delete doc.documentElement.dataset.gwCodex;
      applyNightLook(ctx);
      if (hasSaved) ctx.camera.setProjection(savedProj);
      crowd?.dispose();
      crowd = null;
      roomMesh?.destroy();
      roomMesh = null;
      wallMesh?.destroy();
      wallMesh = null;
      plinthMesh?.destroy();
      plinthMesh = null;
      stoneMat?.destroy();
      stoneMat = null;
    },
    update(dt) {
      time += dt;
      const step = (SHUFFLE[kind] ?? 0.4) * dt;
      track += step;
      if (track > TRACK) track = 0;
      if (dragHold > 0) dragHold -= dt;
      else turn += TURN * dt;
      lit += ((known ? 1 : 0) - lit) * Math.min(1, dt * 3.2);
      measureT -= dt;
      if (measureT <= 0) {
        measureT = 0.4;
        measure();
      }
      // The pad: B goes back, the bumpers turn the page (the d-pad walks entries by focus).
      const v = view;
      if (!v) return;
      const b = padHeld(PAD_B);
      const l = padHeld(PAD_LB);
      const r = padHeld(PAD_RB);
      const top = ctx.ui.stack.top;
      const mine =
        !!top && top.element.contains(v.element) && v.element.dataset.arming === undefined;
      if (mine) {
        if (b && !padB) {
          padB = b;
          opts.onBack();
          return;
        }
        if (l && !padL) v.turn(-1);
        else if (r && !padR) v.turn(1);
      }
      padB = b;
      padL = l;
      padR = r;
    },
    render(frame, camera) {
      frame.clear(0.012, 0.013, 0.016);
      if (!showing || !crowd || !roomMesh || !wallMesh || !plinthMesh || !stoneMat) return;
      lens(camera);
      const h = KIND_HEIGHT[kind] ?? 2;
      const r = KIND_RADIUS[kind] ?? 0.5;
      const yaw = turn + spin;

      // Light: a pale key from over the left shoulder, a cold-white edge from behind, a low fill.
      sunDir[0] = 0.5;
      sunDir[1] = -0.62;
      sunDir[2] = -0.6;
      sunColor[0] = KEY_COLOR[0] * lit;
      sunColor[1] = KEY_COLOR[1] * lit;
      sunColor[2] = KEY_COLOR[2] * lit;
      lights.ambient[0] = FILL[0] * lit;
      lights.ambient[1] = FILL[1] * lit;
      lights.ambient[2] = FILL[2] * lit;
      const rp = rim.position as Float32Array;
      rp[0] = track + h * 0.75;
      rp[1] = h * 1.05;
      rp[2] = -h * 0.8;
      rim.radius = h * 3.2;
      const rc = rim.color as Float32Array;
      rc[0] = RIM_COLOR[0] * lit;
      rc[1] = RIM_COLOR[1] * lit;
      rc[2] = RIM_COLOR[2] * lit;
      // The wall behind is always lit, so the unmet stand as a black shape against it.
      const wp = wall.position as Float32Array;
      wp[0] = track;
      wp[1] = h * 0.7;
      wp[2] = -3.4;
      wall.radius = 6 + h * 2.2;
      const wc = wall.color as Float32Array;
      const wk = 0.85 + 2.75 * (1 - lit);
      wc[0] = WALL_COLOR[0] * wk;
      wc[1] = WALL_COLOR[1] * wk;
      wc[2] = WALL_COLOR[2] * wk;
      frame.lights = lights;

      roomT.setPosition(track, 0, 0);
      frame.mesh(roomMesh, stoneMat, roomT, ROOM_DRAW);
      frame.mesh(wallMesh, stoneMat, roomT, WALL_DRAW);
      const pr = plinthRadius(h, r);
      plinthT.setPosition(track, 0, 0);
      plinthT.setScale(pr, 1, pr);
      frame.mesh(plinthMesh, stoneMat, plinthT, PLINTH_DRAW);

      enemies.kind[0] = kind;
      enemies.x[0] = track;
      enemies.z[0] = 0;
      enemies.yaw[0] = yaw;
      // Now and then it reaches for whoever is reading.
      const beat = (time + 3) % 11;
      const reach = known && beat > 8.6;
      const hx = reach ? track + Math.sin(yaw) * 0.9 : track + 1e4;
      const hz = reach ? Math.cos(yaw) * 0.9 : 0;
      // One not met is a black shape: no eyes, no lit bell to give it away.
      crowd.silhouette = 1 - lit;
      crowd.draw(frame, enemies, hx, hz, 1 / 60, time, 1);
    },
  };
  return scene;
}

/** A fixed hash in [0, 1) for one block, so the wall is the same every time it is built. */
const hash01 = (i: number, j: number): number => {
  const h = Math.imul(i * 374761393 + j * 668265263, 1274126177) >>> 0;
  return ((h ^ (h >>> 13)) % 10007) / 10007;
};

/**
 * Coursed stone behind the plinth: blocks of uneven shade and depth, with dark
 * joints between, so the wall light rakes across an edge and a seam rather than a flat grey. The
 * light's own falloff darkens it toward the corners. Built once, into the room's one mesh.
 */
function addAshlar(room: Parts, stone: readonly [number, number, number]): void {
  const BW = 1.45;
  const BH = 0.62;
  const GAP = 0.05;
  const FACE = -5.2;
  for (let row = 0; row < 20; row++) {
    const y = -0.55 + row * BH + BH / 2;
    const shift = row % 2 ? BW / 2 : 0;
    for (let col = -10; col <= 10; col++) {
      const r = hash01(col, row);
      const r2 = hash01(row + 31, col - 7);
      const w = BW - GAP;
      const x = col * BW + shift;
      const deep = 0.08 + r * 0.05;
      // Darker away from the plinth, as if the lamp only reaches so far: a vignette in the stone.
      const d = Math.hypot(x / 9, (y - 2.6) / 6);
      const fall = Math.max(0.35, 1 - 0.55 * d * d);
      room.add(
        box({ size: [w, BH - GAP, deep + 0.05] }),
        mul(stone, (0.12 + 0.035 * r2 + 0.015 * r) * fall),
        trs(x, y, FACE + deep / 2 - 0.025),
      );
    }
  }
}

/** Flagstones under the plinth, dimmer toward the edges. */
function addFlags(room: Parts, stone: readonly [number, number, number]): void {
  const FW = 1.3;
  for (let i = -6; i <= 6; i++) {
    for (let k = -3; k <= 5; k++) {
      const r = hash01(i + 101, k + 57);
      room.add(
        box({ size: [FW - 0.06, 0.06, FW - 0.06] }),
        mul(stone, (0.09 + 0.05 * r) * Math.max(0.4, 1 - Math.hypot(i, k) * 0.09)),
        trs(i * FW + (k % 2 ? FW / 2 : 0), -0.55 + 0.01 * r, k * FW),
      );
    }
  }
}
