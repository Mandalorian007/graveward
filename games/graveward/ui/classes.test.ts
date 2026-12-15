// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { CLASSES } from '../content/classes';
import type { SkillId } from '../rules/types';
import { classBars, classPanel } from './classes';

const cards = (ossuarySkill: SkillId | null) => {
  const view = classPanel({
    initial: 'warden',
    accent: { warden: '#000', lamplighter: '#000', ossuarist: '#000' },
    onSelect: () => {},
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

describe('the class numbers', () => {
  it('say where each class stands among the three, with a short bar and in words for readers', () => {
    const lamp = classBars(CLASSES.lamplighter);
    const oss = classBars(CLASSES.ossuarist);
    const warden = classBars(CLASSES.warden);
    expect(lamp.life).toBeCloseTo(0.25, 5);
    expect(oss.life).toBe(1);
    expect(warden.life).toBeGreaterThan(lamp.life);
    expect(warden.life).toBeLessThan(oss.life);
    expect(lamp.pace).toBe(1);
    expect(oss.pace).toBeCloseTo(0.25, 5);
    expect([lamp.lifeRank, oss.lifeRank, warden.lifeRank]).toEqual(['least', 'most', '']);
    const view = classPanel({
      initial: 'warden',
      accent: { warden: '#000', lamplighter: '#000', ossuarist: '#000' },
      onSelect: () => {},
      onPick: () => {},
      onBack: () => {},
    });
    const card = view.element.querySelector<HTMLElement>('[data-class="lamplighter"]')!;
    expect(card.querySelectorAll('.gw-class-stats .gw-class-bar')).toHaveLength(2);
    expect(card.getAttribute('aria-label')).toContain('Life 80, the least of the three');
    expect(card.getAttribute('aria-label')).toContain('quick, the quickest of the three');
  });
});

describe('choosing a class, then beginning', () => {
  const open = () => {
    const picked: string[] = [];
    const shown: string[] = [];
    const view = classPanel({
      initial: 'lamplighter',
      accent: { warden: '#000', lamplighter: '#000', ossuarist: '#000' },
      onSelect: (id) => shown.push(id),
      onPick: (id) => picked.push(id),
      onBack: () => {},
    });
    document.body.append(view.element);
    const card = (id: string) =>
      view.element.querySelector<HTMLButtonElement>(`[data-class="${id}"]`)!;
    const begin = view.element.querySelector<HTMLButtonElement>('[data-action="begin"]')!;
    return { view, picked, shown, card, begin };
  };
  const selected = (v: ReturnType<typeof open>) =>
    [...v.view.element.querySelectorAll<HTMLElement>('[data-selected]')].map(
      (c) => c.dataset.class,
    );

  it('opens on the class picked last, selected, and Enter begins as it', () => {
    const v = open();
    expect(selected(v)).toEqual(['lamplighter']);
    expect(v.card('lamplighter').getAttribute('aria-pressed')).toBe('true');
    expect(v.begin.textContent).toMatch(/^Begin the night/);
    expect(v.begin.getAttribute('aria-label')).toBe('Begin the night as the Lamplighter');
    expect(v.view.key('Enter')).toBe(true);
    expect(v.picked).toEqual(['lamplighter']);
    v.view.element.remove();
  });

  it('a click or a number only selects; the button begins as the selected class', () => {
    const v = open();
    v.card('ossuarist').click();
    expect(selected(v)).toEqual(['ossuarist']);
    expect(v.shown.at(-1)).toBe('ossuarist');
    expect(v.view.key('Digit1')).toBe(true);
    expect(selected(v)).toEqual(['warden']);
    expect(v.picked).toEqual([]);
    v.begin.click();
    expect(v.picked).toEqual(['warden']);
    v.view.element.remove();
  });

  it('a card walked to by the arrows is selected, and Enter on Back does not begin', () => {
    const v = open();
    v.card('warden').focus();
    expect(selected(v)).toEqual(['warden']);
    v.view.element.querySelector<HTMLButtonElement>('[data-action="back"]')!.focus();
    expect(v.view.key('Enter')).toBe(false);
    expect(v.picked).toEqual([]);
    v.view.element.remove();
  });
});
