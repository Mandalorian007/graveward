import { Renderer } from '@thunderclap-engine/engine/render';
import { countAllocs, createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import { ENEMY_KINDS } from '../rules/types';
import { YARD_OBSTACLES } from '../rules/yard';
import { deadKinds } from './dead-bodies';
import { createHorde, emptyRunView } from './horde';
import {
  ART_POINT_LIGHTS,
  createWorldArtFor,
  FX_POINT_LIGHTS,
  KIND_HEIGHT,
  KIND_RADIUS,
} from './index';
import { bakeGround, pathAt } from './yard';
import { GROUND_SIZE } from './yard-ground';

function setup() {
  const fake = createFakeDevice();
  const renderer = new Renderer(fakeRendererGpu(fake));
  const art = createWorldArtFor(renderer);
  return { fake, renderer, art };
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
    // Ground, stone, iron, flames, mist, the Warden (body, see-through outline, ground pool)
    // and five kinds of dead.
    expect(renderer.stats.drawCalls).toBeLessThanOrEqual(14);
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
    // once: flames, mist, the Warden's three lists and five kinds). Art itself allocates nothing.
    expect(counts.typedArrays).toBeLessThanOrEqual(10);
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
    expect(worst).toBeLessThanOrEqual(11);
    expect(fake.errors).toEqual([]);
    expect(art.crowd.rage).toBeGreaterThan(0.5);
    expect(art.dawn).toBeGreaterThan(0.3);
    expect(art.night.lights.ambient[0]).toBeGreaterThan(night0);
    expect(art.night.lights.points.length).toBeLessThanOrEqual(ART_POINT_LIGHTS);
    expect(renderer.stats.drawCalls).toBeLessThanOrEqual(14);
    art.dispose();
  });
});

describe('the ground bake', () => {
  it('holds the paths the rules of the yard describe, and dark earth round solid things', () => {
    const data = bakeGround([10, 10, 0]);
    const size = Math.sqrt(data.length / 4);
    expect(Number.isInteger(size)).toBe(true);
    const at = (x: number, z: number, ch: number) =>
      data[
        (Math.floor((z / GROUND_SIZE + 0.5) * size) * size +
          Math.floor((x / GROUND_SIZE + 0.5) * size)) *
          4 +
          ch
      ];
    // On the crypt path and well off any path.
    expect(pathAt(0, -8)).toBeGreaterThan(0.9);
    expect(at(0, -8, 2)).toBeGreaterThan(200);
    expect(pathAt(9, 13)).toBe(0);
    expect(at(9, 13, 2)).toBeLessThan(20);
    // Dug earth at the grave, scorched earth at a brazier, clean ground elsewhere.
    expect(at(10, 10, 3)).toBeLessThan(200);
    const brazier = YARD_OBSTACLES.find((o) => o.kind === 'brazier');
    if (!brazier) throw new Error('no brazier');
    expect(at(brazier.x, brazier.z, 3)).toBeLessThan(160);
    expect(at(9, 13, 3)).toBe(255);
  });
});

describe('the Bell-Eater', () => {
  it('has a second outline for its rage, on the same joints', () => {
    const boss = deadKinds()[4];
    expect(boss.chargedJoints?.length).toBe(boss.joints.length);
    expect(boss.look.chargeGlow).toBeGreaterThan(0);
  });
});
