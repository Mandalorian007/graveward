import { describe, expect, it } from 'vitest';
import { putPaintedGround, takePaintedGround } from './ground-painted';
import { GROUND_PARTS, type GroundParts, paintGround, paintGroundPart } from './yard-ground';

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

describe('ground painted ahead (in workers at boot)', () => {
  it('gives the same sheets as painting on the spot', () => {
    const graves = [10, 10, 0, -30, 42, 1.2];
    const stains = [60, -20, 4];
    const painted: Partial<GroundParts> = {};
    for (const part of GROUND_PARTS)
      (painted as Record<string, unknown>)[part] = paintGroundPart(part);
    const ahead = paintGround(graves, stains, painted);
    const here = paintGround(graves, stains);
    for (const key of ['bake', 'cobble', 'soil', 'soilNormal', 'dais'] as const) {
      expect(sameBytes(ahead[key], here[key]), key).toBe(true);
    }
  }, 60_000);

  it('hands each part over once', () => {
    putPaintedGround('dais', { dais: new Uint8Array(4) });
    expect(takePaintedGround().dais).toBeDefined();
    expect(takePaintedGround().dais).toBeUndefined();
  });
});
