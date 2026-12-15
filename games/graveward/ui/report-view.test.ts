// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { botChoice, botInput } from '../rules/bot';
import { createRun } from '../rules/run';
import type { RunInput, RunResult } from '../rules/types';
import { reportPanel } from './report-view';

/** A real night to its end, or given up at `giveUpAt` seconds. Standing still gets you killed. */
function night(seed: string, walk: boolean, giveUpAt = 0): RunResult {
  const run = createRun({ seed, classId: 'warden' });
  const input: RunInput = { moveX: 0, moveZ: 0 };
  for (let i = 0; i < 60 * 60 * 14; i++) {
    const p = run.pending;
    if (p) {
      if (p.kind === 'ended') return p.result;
      run.choose(p.kind === 'dawn' ? { kind: 'leave' } : botChoice(run)!);
      continue;
    }
    if (giveUpAt > 0 && i >= giveUpAt * 60) break;
    if (walk) botInput(run, input);
    run.step(input, DT);
  }
  return run.result!();
}

const DT = 1 / 60;

const died = night('3', false);

function open(over: Partial<Parameters<typeof reportPanel>[1]> = {}) {
  const onAgain = vi.fn();
  const onTitle = vi.fn();
  const view = reportPanel(document, { result: died, onAgain, onTitle, ...over });
  document.body.replaceChildren(view.element);
  return { view, root: view.element, onAgain, onTitle };
}

describe('the report on the page', () => {
  it('is the end panel, and leads with why the night ended', () => {
    const { root } = open();
    expect(root.dataset.panel).toBe('end');
    expect(root.querySelector('.gw-banner')!.textContent).toBe('You fell');
    expect(root.querySelector('.gw-rhow')!.textContent).toMatch(/^You were /);
    expect(root.querySelectorAll('.gw-rblows .gw-rblow').length).toBeGreaterThan(0);
  });

  it('has a row for each skill, a bar for each kind, the chart and its marks', () => {
    const { root } = open();
    for (const k of died.build.skills) {
      expect(root.querySelector(`.gw-rrow[data-skill="${k.id}"]`)).not.toBeNull();
    }
    expect(root.querySelectorAll('.gw-rkind[data-kind]').length).toBeGreaterThan(0);
    expect(root.querySelector('.gw-rplot svg')).not.toBeNull();
    expect(root.querySelector('.gw-rmark[data-kind="death"]')).not.toBeNull();
    expect(root.querySelector('img, canvas')).toBeNull();
  });

  it('focuses "Another night", and each button answers once asked', () => {
    const { view, root, onAgain, onTitle } = open();
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('.gw-actions button')];
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Another night',
      expect.stringContaining('Title'),
    ]);
    expect(view.focus).toBe(buttons[0]);
    buttons[0]!.click();
    expect(onAgain).toHaveBeenCalledTimes(1);
    buttons[1]!.click();
    expect(onTitle).toHaveBeenCalledTimes(1);
  });

  it('shows gold "New best" only on what the night beat', () => {
    const prev = { longestTime: 30, highestLevel: 99, mostKills: 1, nights: 2, chainsSeen: [] };
    const { root } = open({ newBests: ['time'], prev });
    const best = [...root.querySelectorAll<HTMLElement>('[data-stat][data-best]')];
    expect(best.map((b) => b.dataset.stat)).toEqual(['time']);
    expect(best[0]!.querySelector('.gw-rbest')!.textContent).toBe('New best');
    expect(open().root.querySelector('[data-best]')).toBeNull();
  });

  it('blames nothing when the night was given up', () => {
    const { root } = open({ result: night('3', true, 30), gaveUp: true });
    expect(root.textContent).toContain('You gave up the night');
    expect(root.textContent).not.toMatch(/killed you|took you/);
    expect(root.querySelector('.gw-rblows')).toBeNull();
    expect(root.querySelector('.gw-rmark[data-kind="death"]')).toBeNull();
  });

  it('gives the Gravekeeper his own line for the chains his graves started', () => {
    const kept = { ...died, stats: { ...died.stats!, keeperChains: 12 } };
    const line = open({ result: kept }).root.querySelector<HTMLElement>('[data-keeper]');
    expect(line?.textContent).toBe("Your Gravekeeper's graves started 12 chains.");
    expect(open().root.querySelector('[data-keeper]')).toBeNull();
  });
});
