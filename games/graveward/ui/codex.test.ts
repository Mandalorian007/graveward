// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { CODEX_COPY } from '../content/codex';
import { SKILLS, STATE_NAME } from '../content/skills';
import { defaultCodex } from '../game/codex-save';
import { seededSave } from '../game/codex-seed';
import { defaultSave } from '../game/save';
import { ENEMY_KINDS } from '../rules/types';
import { codexPanel } from './codex';
import { codexIndex, deadFacts, pageSkills, recordLines, sectionCount } from './codex-model';

const fresh = () =>
  codexPanel({ best: defaultSave().best, codex: defaultCodex(), onBack: vi.fn() });

describe('codex model', () => {
  it('lists every one of the dead, unmet at first', () => {
    const list = codexIndex('dead', defaultCodex());
    expect(list.map((e) => e.id)).toEqual([...ENEMY_KINDS]);
    expect(list.every((e) => !e.known && e.name === CODEX_COPY.unmet)).toBe(true);
    expect(sectionCount('dead', defaultCodex())).toEqual({ found: 0, total: ENEMY_KINDS.length });
  });

  it('drives the skills page from content, unions and vows apart', () => {
    const ids = pageSkills();
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(SKILLS[id].special).toBeFalsy();
    const things = codexIndex('things', seededSave('all').codex);
    expect(things.some((e) => e.kind === 'union')).toBe(true);
    expect(things.some((e) => e.kind === 'vow')).toBe(true);
    expect(things.every((e) => e.known)).toBe(true);
    const all = sectionCount('things', seededSave('all').codex)!;
    expect(all.found).toBe(all.total);
  });

  it('describes each of the dead from the rules numbers', () => {
    for (const kind of ENEMY_KINDS) {
      const f = deadFacts(kind);
      expect(f.name.length).toBeGreaterThan(0);
      for (const m of [f.speed, f.tough, f.blow]) {
        expect(m.pips).toBeGreaterThanOrEqual(1);
        expect(m.pips).toBeLessThanOrEqual(5);
      }
    }
    expect(deadFacts('wraith').speed.pips).toBeGreaterThan(deadFacts('brute').speed.pips);
    expect(deadFacts('bell-eater').tough.pips).toBe(5);
  });

  it('writes the records', () => {
    const s = seededSave('all');
    const lines = recordLines(s.best, s.codex);
    expect(lines.map((l) => l.label)).toContain('Total slain');
    expect(lines.every((l) => l.value.length > 0)).toBe(true);
  });
});

describe('codex panel', () => {
  it('opens on the dead, all unmet, and says so', () => {
    const view = fresh();
    expect(view.section()).toBe('dead');
    expect(view.element.querySelectorAll('.gw-cx-item').length).toBe(ENEMY_KINDS.length);
    expect(view.element.querySelector('.gw-cx-page')!.textContent).toContain(CODEX_COPY.unmet);
    expect(view.element.querySelector('.gw-cx-page')!.textContent).not.toContain('Slain');
  });

  it('turns pages with left and right and walks entries with up and down', () => {
    const onSelect = vi.fn();
    const s = seededSave('all');
    const view = codexPanel({ best: s.best, codex: s.codex, onBack: vi.fn(), onSelect });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(view.selected().id).toBe('shambler');
    view.key('ArrowDown');
    expect(view.selected().id).toBe('wraith');
    view.key('ArrowUp');
    view.key('ArrowUp');
    expect(view.selected().id).toBe('bell-eater');
    view.key('ArrowRight');
    expect(view.section()).toBe('skills');
    view.key('ArrowLeft');
    // The page is where it was left.
    expect(view.selected().id).toBe('bell-eater');
    view.key('ArrowLeft');
    expect(view.section()).toBe('records');
    expect(view.element.querySelector('.gw-cx-page')!.textContent).toContain('Total slain');
  });

  it('goes back on Esc and on the button', () => {
    const onBack = vi.fn();
    const view = codexPanel({ best: defaultSave().best, codex: defaultCodex(), onBack });
    view.key('Escape');
    view.element.querySelector<HTMLButtonElement>('[data-action="back"]')!.click();
    expect(onBack).toHaveBeenCalledTimes(2);
  });

  it('shows a met entry with its record, and marks what is new', () => {
    const s = seededSave('some');
    const view = codexPanel({ best: s.best, codex: s.codex, onBack: vi.fn() });
    const page = view.element.querySelector('.gw-cx-page')!;
    expect(page.textContent).toContain('Slain');
    expect(page.textContent).toContain('How to handle it');
    expect(view.element.querySelector('.gw-cx-item .gw-cx-new')).not.toBeNull();
    expect(view.element.querySelector('.gw-cx-tab[data-section="dead"] .gw-cx-new')).not.toBeNull();
  });

  it('shows every skill, and hides an Awakened Oath until it is found', () => {
    const view = fresh();
    view.turn(1);
    expect(view.element.querySelectorAll('.gw-cx-item').length).toBe(pageSkills().length);
    const id = pageSkills().find((k) => SKILLS[k].awakened)!;
    const item = view.element.querySelector<HTMLButtonElement>(`[data-key="skill:${id}"]`)!;
    item.click();
    const text = view.element.querySelector('.gw-cx-page')!.textContent!;
    expect(text).toContain(SKILLS[id].name);
    expect(text).toContain(SKILLS[id].oath!.name);
    expect(text).not.toContain(SKILLS[id].awakened!.name);
    expect(text).toContain(CODEX_COPY.unseen);

    const s = seededSave('all');
    const full = codexPanel({ best: s.best, codex: s.codex, onBack: vi.fn(), section: 'skills' });
    full.element.querySelector<HTMLButtonElement>(`[data-key="skill:${id}"]`)!.click();
    expect(full.element.querySelector('.gw-cx-page')!.textContent).toContain(
      SKILLS[id].awakened!.name,
    );
  });

  it('keeps finds unnamed until they are seen', () => {
    const view = codexPanel({
      best: defaultSave().best,
      codex: defaultCodex(),
      onBack: vi.fn(),
      section: 'things',
    });
    const names = [...view.element.querySelectorAll('.gw-cx-name')].map((e) => e.textContent);
    expect(new Set(names)).toEqual(new Set([CODEX_COPY.unseen]));
  });
});

describe('the yard and the time of night', () => {
  it('says each time in "When it comes" once', () => {
    for (const kind of ENEMY_KINDS) {
      const times = deadFacts(kind).when.match(/\d+:\d\d/g) ?? [];
      expect(new Set(times).size, `${kind}: ${deadFacts(kind).when}`).toBe(times.length);
    }
  });

  it('heads each state page with its name', () => {
    const view = codexPanel({
      best: defaultSave().best,
      codex: defaultCodex(),
      onBack: vi.fn(),
      section: 'yard',
    });
    for (const st of ['grave', 'pinned', 'candlelight', 'named'] as const) {
      view.element.querySelector<HTMLButtonElement>(`[data-key="state:${st}"]`)!.click();
      const h = view.element.querySelector('.gw-cx-page .gw-cx-entry-name');
      expect(h?.textContent).toBe(STATE_NAME[st]);
    }
  });
});
