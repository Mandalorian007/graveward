import { describe, expect, it } from 'vitest';
import { PadKeys, type PadLike, padPressed } from './pad-keys';

const pad = (...down: number[]): PadLike => ({
  buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i) })),
});

describe('pad keys', () => {
  it('sends R for X and B for Y, once per press', () => {
    const sent: string[] = [];
    const keys = new PadKeys((c) => sent.push(c));
    keys.poll([pad()], true);
    keys.poll([pad(2)], true);
    keys.poll([pad(2)], true);
    keys.poll([pad()], true);
    keys.poll([null, pad(3)], true);
    expect(sent).toEqual(['KeyR', 'KeyB']);
  });

  it('a button held when the panel opens does nothing until pressed again', () => {
    const sent: string[] = [];
    const keys = new PadKeys((c) => sent.push(c));
    keys.poll([pad(2)], false);
    keys.poll([pad(2)], true);
    expect(sent).toEqual([]);
    keys.poll([pad()], true);
    keys.poll([pad(2)], true);
    expect(sent).toEqual(['KeyR']);
  });

  it('knows when a pad is in the hand', () => {
    expect(padPressed([])).toBe(false);
    expect(padPressed([null, pad()])).toBe(false);
    expect(padPressed([null, pad(0)])).toBe(true);
  });
});
