import { describe, expect, it } from 'vitest';
import { BANDS_CSS, bandsFor, HUD_BANDS, HUD_BANDS_COMPACT, inBands } from './bands';

describe('HUD bands', () => {
  it('reserves the top, and the middle of the banner and bottom strips', () => {
    expect(inBands(0.1, 0.05, HUD_BANDS)).toBe(true);
    expect(inBands(0.5, 0.25, HUD_BANDS)).toBe(true);
    expect(inBands(0.05, 0.25, HUD_BANDS)).toBe(false);
    expect(inBands(0.5, 0.5, HUD_BANDS)).toBe(false);
    expect(inBands(0.5, 0.9, HUD_BANDS)).toBe(true);
    expect(inBands(0.95, 0.9, HUD_BANDS)).toBe(false);
    // The toast band: the right edge under the kills.
    expect(inBands(0.9, 0.25, HUD_BANDS)).toBe(true);
    expect(inBands(0.9, 0.4, HUD_BANDS)).toBe(false);
  });

  it('uses the compact set on a short frame and says both in CSS', () => {
    expect(bandsFor(720)).toBe(HUD_BANDS);
    expect(bandsFor(375)).toBe(HUD_BANDS_COMPACT);
    expect(bandsFor(0)).toBe(HUD_BANDS);
    expect(BANDS_CSS).toContain('--gw-band-top: 20%');
    expect(BANDS_CSS).toContain('--gw-band-top: 24%');
    expect(BANDS_CSS).toContain('--gw-band-toast-top: 10%');
  });
});
