import { Renderer } from '@thunderclap-engine/engine/render';
import { countAllocs, createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import { ENEMY_KINDS } from '../rules/types';
import { YARD_OBSTACLES } from '../rules/yard';
import { deadBodies } from './bodies';
import { createHorde, emptyRunView } from './horde';
import {
  ART_POINT_LIGHTS,
  createWorldArtFor,
  FX_POINT_LIGHTS,
  KIND_HEIGHT,
  KIND_RADIUS,
} from './index';

function setup() {
  const fake = createFakeDevice();
  const renderer = new Renderer(fakeRendererGpu(fake));
  const art = createWorldArtFor(renderer);
  return { fake, renderer, art };
}

describe('body sizes for fx', () => {
  it('exports a height and a radius for every kind, matching the bodies drawn', () => {
    const bodies = deadBodies();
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
    // Ground, stone, iron, flames, mist, the Warden and five kinds of dead.
    expect(renderer.stats.drawCalls).toBeLessThanOrEqual(12);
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
    // once: flames, mist, the Warden and five kinds). Art itself allocates nothing.
    expect(counts.typedArrays).toBeLessThanOrEqual(8);
    expect(counts.arrayBuffers).toBe(0);
    art.dispose();
  });
});
