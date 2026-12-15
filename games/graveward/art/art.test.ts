import { Renderer } from '@thunderclap-engine/engine/render';
import { countAllocs, createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import { ENEMY_KINDS } from '../rules/types';
import { VIEW } from '../rules/view';
import { mapX, mapZ, YARD_DISTRICTS, YARD_OBSTACLES, yardDepth } from '../rules/yard';
import { deadKinds } from './dead-bodies';
import { createHorde, emptyRunView } from './horde';
import {
  ART_POINT_LIGHTS,
  createWorldArtFor,
  FX_POINT_LIGHTS,
  KIND_HEIGHT,
  KIND_RADIUS,
} from './index';
import { bakeGround, MAX_FIRES, pathAt } from './yard';
import { bakeIndex, PATH_SEGMENTS } from './yard-ground';

/**
 * The most draws a frame of art may make: the ground, the fires, the mist, the Warden's three,
 * five kinds of dead, and the cells of the yard the camera sees. The engine budget is 40.
 */
const DRAW_CAP = 24;

function setup() {
  const fake = createFakeDevice();
  const renderer = new Renderer(fakeRendererGpu(fake));
  const art = createWorldArtFor(renderer);
  aim(renderer, 0, 0);
  return { fake, renderer, art };
}

/** Point the renderer's camera at (x, z) the way the night scene does. */
function aim(renderer: Renderer, x: number, z: number): void {
  renderer.camera.setPerspective(VIEW.fov, VIEW.aspect, 0.5, 160);
  const flat = Math.cos(VIEW.pitch) * VIEW.dist;
  renderer.camera.lookAt(
    [
      x - Math.sin(VIEW.yaw) * flat,
      Math.sin(VIEW.pitch) * VIEW.dist,
      z + Math.cos(VIEW.yaw) * flat,
    ],
    [x, 0, z],
  );
}

describe('body sizes for fx', () => {
  it('exports a height and a radius for every kind, matching the bodies drawn', () => {
    const bodies = deadKinds();
    expect(KIND_HEIGHT.length).toBe(ENEMY_KINDS.length);
    expect(KIND_RADIUS.length).toBe(ENEMY_KINDS.length);
    for (let k = 0; k < ENEMY_KINDS.length; k++) {
      expect(bodies[k].name).toBe(ENEMY_KINDS[k]);
      expect(bodies[k].height).toBe(KIND_HEIGHT[k]);
      expect(KIND_RADIUS[k]).toBeGreaterThan(0);
      expect(KIND_RADIUS[k]).toBeLessThan(KIND_HEIGHT[k]);
    }
  });
});

describe('createWorldArt', () => {
  it('builds and draws an empty night with no validation errors', () => {
    const { fake, renderer, art } = setup();
    const view = emptyRunView();
    for (let i = 0; i < 3; i++) {
      const frame = renderer.beginFrame(i / 60, 1 / 60);
      art.draw(frame, renderer.camera, view, 1, i / 60);
      renderer.endFrame();
    }
    expect(fake.errors).toEqual([]);
    expect(art.yard.headstones).toBeGreaterThan(40);
    expect(art.yard.braziers.length).toBe(
      YARD_OBSTACLES.filter((o) => o.kind === 'brazier').length,
    );
    art.dispose();
  });

  it('keeps the horde within the draw budget', () => {
    const { fake, renderer, art } = setup();
    const horde = createHorde(400);
    for (let i = 0; i < 240; i++) horde.step(1 / 60);
    expect(horde.view.enemies.count).toBe(300);
    let frame = renderer.beginFrame(0, 1 / 60);
    art.draw(frame, renderer.camera, horde.view, 1, 0);
    renderer.endFrame();
    frame = renderer.beginFrame(1 / 60, 1 / 60);
    art.draw(frame, renderer.camera, horde.view, 1, 1 / 60);
    renderer.endFrame();
    expect(fake.errors).toEqual([]);
    expect(art.crowd.drawn).toBe(300);
    expect(renderer.stats.drawCalls).toBeLessThanOrEqual(DRAW_CAP);
    art.dispose();
  });

  it('leaves fx its point lights', () => {
    const { renderer, art } = setup();
    const horde = createHorde(400);
    for (let i = 0; i < 600; i++) horde.step(1 / 60);
    const frame = renderer.beginFrame(0, 1 / 60);
    art.draw(frame, renderer.camera, horde.view, 1, 0);
    expect(frame.lights).toBe(art.night.lights);
    expect(art.night.lights.points.length).toBeLessThanOrEqual(ART_POINT_LIGHTS);
    expect(ART_POINT_LIGHTS + FX_POINT_LIGHTS).toBeLessThanOrEqual(16);
    renderer.endFrame();
  });

  it('does not allocate per frame', () => {
    const { renderer, art } = setup();
    const horde = createHorde(400);
    for (let i = 0; i < 300; i++) horde.step(1 / 60);
    let t = 0;
    for (let i = 0; i < 5; i++) {
      t += 1 / 60;
      const frame = renderer.beginFrame(t, 1 / 60);
      art.draw(frame, renderer.camera, horde.view, 1, t);
      renderer.endFrame();
    }
    t += 1 / 60;
    const frame = renderer.beginFrame(t, 1 / 60);
    const counts = countAllocs(() => art.draw(frame, renderer.camera, horde.view, 1, t));
    renderer.endFrame();
    // The fake device makes one byte view per `writeBuffer` (each changed instance list uploads
    // once: flames, mist, the Warden's three lists and five kinds; and the pocket row of the four
    // kinds it thins while the press round him is thick; the cells of the crowd the yard thins
    // over, and the hero's ghost as the press deepens: wave 13). Art itself allocates nothing.
    expect(counts.typedArrays).toBeLessThanOrEqual(10 + 4 + 2);
    expect(counts.arrayBuffers).toBe(0);
    art.dispose();
  });

  it('turns the Bell-Eater to rage and the night to dawn without allocating', () => {
    const { fake, renderer, art } = setup();
    const horde = createHorde(200);
    for (let i = 0; i < 300; i++) horde.step(1 / 60);
    horde.view.bossPhase = 2;
    horde.view.tier = 1;
    const night0 = art.night.lights.ambient[0];
    let t = 0;
    let worst = 0;
    for (let i = 0; i < 40; i++) {
      t += 1 / 30;
      const frame = renderer.beginFrame(t, 1 / 30);
      const counts = countAllocs(() => art.draw(frame, renderer.camera, horde.view, 1, t));
      renderer.endFrame();
      // The first frames build pipelines; after that only uploads make byte views. One more
      // than a calm frame: the Bell-Eater's blended rig, while it turns.
      if (i < 5) continue;
      expect(counts.arrayBuffers).toBe(0);
      worst = Math.max(worst, counts.typedArrays);
    }
    // As above, with the pocket row of the four kinds it thins (dead.ts) while the press is thick.
    // And the crowd's cells and the ghost's press (wave 13).
    expect(worst).toBeLessThanOrEqual(11 + 4 + 2);
    expect(fake.errors).toEqual([]);
    expect(art.crowd.rage).toBeGreaterThan(0.5);
    expect(art.dawn).toBeGreaterThan(0.3);
    expect(art.night.lights.ambient[0]).toBeGreaterThan(night0);
    expect(art.night.lights.points.length).toBeLessThanOrEqual(ART_POINT_LIGHTS);
    expect(renderer.stats.drawCalls).toBeLessThanOrEqual(DRAW_CAP);
    art.dispose();
  });
});

describe('the wide yard', () => {
  it('draws only what is round the Warden, wherever he stands', () => {
    const { fake, renderer, art } = setup();
    const view = emptyRunView();
    const spots: [number, number][] = [];
    for (const d of YARD_DISTRICTS) {
      spots.push([d.x, d.z]);
      for (const o of YARD_DISTRICTS) if (o !== d) spots.push([(d.x + o.x) / 2, (d.z + o.z) / 2]);
    }
    let worst = 0;
    let t = 0;
    for (const [x, z] of spots) {
      view.hero.x = x;
      view.hero.z = z;
      aim(renderer, x, z);
      t += 1 / 60;
      const frame = renderer.beginFrame(t, 1 / 60);
      art.draw(frame, renderer.camera, view, 1, t);
      renderer.endFrame();
      worst = Math.max(worst, renderer.stats.drawCalls);
      expect(art.yard.litCount).toBeLessThanOrEqual(MAX_FIRES);
      expect(art.night.lights.points.length).toBeLessThanOrEqual(ART_POINT_LIGHTS);
    }
    expect(fake.errors).toEqual([]);
    // The yard is some dozens of cells; a frame may draw the few the camera sees, plus the
    // ground, the fires, the mist and the Warden's three.
    expect(art.yard.chunks).toBeGreaterThan(20);
    expect(worst).toBeLessThanOrEqual(DRAW_CAP - 5);
    art.dispose();
  });

  it('lays no path through a solid thing or over the fence', () => {
    for (const [ax, az, bx, bz] of PATH_SEGMENTS) {
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az));
      for (let i = 0; i <= steps; i++) {
        const x = ax + ((bx - ax) * i) / steps;
        const z = az + ((bz - az) * i) / steps;
        // The avenue alone runs on, out through the gate.
        if ((x - z) * Math.SQRT1_2 > 100) continue;
        expect(yardDepth(x, z), `path at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeGreaterThan(0.5);
        for (const o of YARD_OBSTACLES) {
          // One walk ends at the crypt's door.
          if (o.kind === 'crypt') continue;
          expect(
            Math.hypot(x - o.x, z - o.z),
            `path at ${x.toFixed(1)}, ${z.toFixed(1)} and a ${o.kind}`,
          ).toBeGreaterThan(o.r + 0.3);
        }
      }
    }
  });
});

describe('the ground bake', () => {
  it('holds the paths the rules of the yard describe, and dark earth round solid things', () => {
    const data = bakeGround([10, 10, 0]);
    const size = Math.sqrt(data.length / 4);
    expect(Number.isInteger(size)).toBe(true);
    const at = (x: number, z: number, ch: number) => data[bakeIndex(x, z) + ch];
    // On the avenue and well off any path.
    const ax = mapX(0, 30);
    const az = mapZ(0, 30);
    expect(pathAt(ax, az)).toBeGreaterThan(0.9);
    expect(at(ax, az, 2)).toBeGreaterThan(200);
    expect(pathAt(17, 1)).toBe(0);
    expect(at(17, 1, 2)).toBeLessThan(20);
    // Dug earth at the grave, scorched earth at a brazier, clean ground elsewhere.
    expect(at(10, 10, 3)).toBeLessThan(200);
    const brazier = YARD_OBSTACLES.find((o) => o.kind === 'brazier');
    if (!brazier) throw new Error('no brazier');
    expect(at(brazier.x, brazier.z, 3)).toBeLessThan(160);
    expect(at(17, 1, 3)).toBe(255);
  });
});

describe('the Bell-Eater', () => {
  it('has a second outline for its rage, on the same joints', () => {
    const boss = deadKinds()[4];
    expect(boss.chargedJoints?.length).toBe(boss.joints.length);
    expect(boss.look.chargeGlow).toBeGreaterThan(0);
  });
});
