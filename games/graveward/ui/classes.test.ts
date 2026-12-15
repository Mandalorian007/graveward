// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { SkillId } from '../rules/types';
import { classPanel } from './classes';

const cards = (ossuarySkill: SkillId | null) => {
  const view = classPanel({
    initial: 'warden',
    accent: { warden: '#000', lamplighter: '#000', ossuarist: '#000' },
    onFocus: () => {},
    onPick: () => {},
    onBack: () => {},
    ossuarySkill,
  });
  const card = (id: string) =>
    view.element.querySelector<HTMLElement>(`[data-class="${id}"]`)?.textContent ?? '';
  return { warden: card('warden'), lamp: card('lamplighter'), oss: card('ossuarist') };
};

describe('the class cards and the Ossuary first skill', () => {
  it('shows the starter list with no Ossuary choice', () => {
    const c = cards(null);
    expect(c.warden).toContain('Begins with one of');
    expect(c.lamp).not.toContain('Ossuary');
  });

  it('shows an Iron choice on the Warden and says it does not walk with the Lamplighter', () => {
    const c = cards('coffin-nails');
    expect(c.warden).toContain('Begins with, from the Ossuary');
    expect(c.warden).not.toContain('Hearse Wheel');
    expect(c.lamp).toContain('Begins with one of');
    expect(c.lamp).toContain('Coffin Nails, chosen in the Ossuary, walks with the Warden only.');
  });

  it('a Candle choice is hers too', () => {
    const c = cards('vigil-candles');
    expect(c.lamp).toContain('Begins with, from the Ossuary');
    expect(c.lamp).not.toContain('Passing Bell');
  });

  it('a Bone choice walks with the Ossuarist and the Warden, not the Lamplighter', () => {
    const c = cards('grasping-plot');
    expect(c.oss).toContain('Begins with, from the Ossuary');
    expect(c.oss).toContain('Gravekeeper');
    expect(c.warden).toContain('Begins with, from the Ossuary');
    expect(c.lamp).toContain('walks with the Warden and the Ossuarist only.');
  });
});
