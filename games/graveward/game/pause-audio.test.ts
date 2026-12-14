import { AudioEngine } from '@thunderclap-engine/engine/audio';
import { type Scene, SceneStack } from '@thunderclap-engine/engine/core';
import { describe, expect, it } from 'vitest';
import { installPauseAudio, PAUSE_KEEPS, PAUSE_SCENE } from './pause-audio';

const scene = (name: string): Scene => ({ name });

describe('installPauseAudio', () => {
  it('pauses the game sounds while the pause scene is on the stack, and only then', async () => {
    const stack = new SceneStack<unknown>({});
    const audio = new AudioEngine();
    installPauseAudio(stack, audio);
    await stack.push(scene('night'));
    expect(audio.paused).toBe(false);

    await stack.push(scene(PAUSE_SCENE));
    expect(audio.paused).toBe(true);
    // Music and the menu's clicks keep playing; the night's sounds hold still.
    expect(audio.pausedBuses).not.toContain('music');
    expect(audio.pausedBuses).not.toContain('ui');
    expect(audio.pausedBuses).toContain('sfx');
    expect(PAUSE_KEEPS).toEqual(['ui', 'music']);

    stack.pop();
    expect(audio.paused).toBe(false);
  });

  it('lets go when the flow clears the stack under the menu', async () => {
    const stack = new SceneStack<unknown>({});
    const audio = new AudioEngine();
    installPauseAudio(stack, audio);
    await stack.push(scene('night'));
    await stack.push(scene(PAUSE_SCENE));
    expect(audio.paused).toBe(true);
    stack.clear();
    await stack.push(scene('title'));
    expect(audio.paused).toBe(false);
  });

  it('the undo unpauses and stops watching', async () => {
    const stack = new SceneStack<unknown>({});
    const audio = new AudioEngine();
    const undo = installPauseAudio(stack, audio);
    await stack.push(scene(PAUSE_SCENE));
    undo();
    expect(audio.paused).toBe(false);
    stack.pop();
    await stack.push(scene(PAUSE_SCENE));
    expect(audio.paused).toBe(false);
  });
});
