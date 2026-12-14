import { describe, expect, it } from 'vitest';
import { splitSelectors, warmTree } from './paintwarm';

describe('the paint warm-up reads a selector', () => {
  it('builds classes, attributes and children', () => {
    const t = warmTree('.gw-plate[data-boss] > .gw-bar i');
    expect(t).toEqual({
      tag: 'div',
      classes: ['gw-plate'],
      attrs: [['data-boss', '']],
      children: [
        {
          tag: 'div',
          classes: ['gw-bar'],
          attrs: [],
          children: [{ tag: 'i', classes: [], attrs: [], children: [] }],
        },
      ],
    });
  });

  it('drops pseudo-classes and pseudo-elements, keeping what they hang on', () => {
    const t = warmTree('.gw-btn:not(:disabled):hover::before');
    expect(t?.classes).toEqual(['gw-btn']);
    expect(warmTree('.a:has(> .b) .c::after')?.children[0]?.classes).toEqual(['c']);
  });

  it('keeps attribute values, spaces and all', () => {
    const t = warmTree('.gw-panel[data-panel="level up"] .gw-card');
    expect(t?.attrs).toEqual([['data-panel', 'level up']]);
    expect(t?.children[0]?.classes).toEqual(['gw-card']);
  });

  it('puts a sibling beside, under one parent', () => {
    const t = warmTree('.p .a + .b');
    expect(t?.children.map((c) => c.classes[0])).toEqual(['a', 'b']);
    const top = warmTree('.a ~ .b');
    expect(top?.children.map((c) => c.classes[0])).toEqual(['a', 'b']);
  });

  it('does not build the page itself', () => {
    expect(warmTree('html')).toBeNull();
    expect(warmTree('body .x')).toBeNull();
    expect(warmTree(':root')).toBeNull();
    expect(warmTree('canvas')).toBeNull();
  });

  it('splits a list on its own commas only', () => {
    expect(splitSelectors('.a, .b:not(.c, .d), [x="1,2"]')).toEqual([
      '.a',
      '.b:not(.c, .d)',
      '[x="1,2"]',
    ]);
  });
});
