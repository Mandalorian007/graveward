/**
 * The night as a chart, drawn in code: life as a line, the dead on screen as a filled shape
 * behind it, and a mark for each thing that happened (level-ups, elites, reliquaries, the
 * Bell-Eater, the fall). The shapes stretch with the sheet; the marks and words are plain
 * elements placed by percentage, so they never stretch or shrink out of reading size.
 *
 * Colour (D-004): life is the HUD's blood red, the dead are bone, marks are bone told apart by
 * shape. No state hue, no gold, no Warden red.
 */
import { clock } from './copy';
import { el } from './dom';
import { MARK_WORD, type ReportChart } from './report';

const SVG_NS = 'http://www.w3.org/2000/svg';
const W = 1000;
const H = 100;

function points(
  list: readonly { t: number; v: number }[],
  from: number,
  span: number,
  top: number,
): string {
  let out = '';
  for (const p of list) {
    const x = ((p.t - from) / span) * W;
    const y = H - (Math.max(0, p.v) / top) * H;
    out += `${out ? ' ' : ''}${x.toFixed(1)},${y.toFixed(1)}`;
  }
  return out;
}

/** Marks that are a line the height of the chart, with a word beside them. */
const TALL = new Set(['boss', 'boss-dead', 'death']);
const LABEL: Record<string, string> = { boss: 'Bell-Eater', 'boss-dead': 'Dawn', death: 'Fell' };

/** The chart, and its legend apart (it sits in the section's heading line). */
export function nightChart(
  doc: Document,
  c: ReportChart,
): { chart: HTMLElement; legend: HTMLElement } {
  const root = el(doc, 'div', 'gw-rchart');
  root.setAttribute('role', 'img');
  root.setAttribute(
    'aria-label',
    `Life and the dead on screen over ${clock(c.span)}${c.from > 0 ? ` from ${clock(c.from)}` : ''}. Most dead at once: ${c.deadMax}.`,
  );

  const legend = el(doc, 'div', 'gw-rlegend');
  const key = (kind: string, word: string) => {
    const k = el(doc, 'span', 'gw-rkey');
    const swatch = el(doc, 'i', 'gw-rswatch');
    swatch.dataset.kind = kind;
    k.append(swatch, doc.createTextNode(word));
    legend.append(k);
  };
  key('life', 'Life');
  key('dead', `Dead on screen (most ${c.deadMax})`);
  for (const kind of c.legend) key(kind, MARK_WORD[kind]);

  const plot = el(doc, 'div', 'gw-rplot');
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  // A little headroom, so the tallest crowd does not touch the top edge.
  const deadTop = c.deadMax * 1.12;
  const area = doc.createElementNS(SVG_NS, 'polygon');
  area.setAttribute('class', 'gw-rdead');
  area.setAttribute('points', `0,${H} ${points(c.dead, c.from, c.span, deadTop)} ${W},${H}`);
  const half = doc.createElementNS(SVG_NS, 'line');
  half.setAttribute('class', 'gw-rgrid');
  half.setAttribute('x1', '0');
  half.setAttribute('x2', String(W));
  half.setAttribute('y1', String(H / 2));
  half.setAttribute('y2', String(H / 2));
  const line = doc.createElementNS(SVG_NS, 'polyline');
  line.setAttribute('class', 'gw-rlife');
  line.setAttribute('points', points(c.life, c.from, c.span, 1.12));
  svg.append(area, half, line);
  plot.append(svg);

  for (const m of c.marks) {
    const mark = el(doc, 'i', 'gw-rmark');
    mark.dataset.kind = m.kind;
    mark.style.left = `${(m.at01 * 100).toFixed(2)}%`;
    mark.title = `${MARK_WORD[m.kind]} at ${clock(m.t)}`;
    plot.append(mark);
    if (TALL.has(m.kind)) {
      const word = el(doc, 'span', 'gw-rword', LABEL[m.kind]);
      word.dataset.kind = m.kind;
      // Words hang left of a mark in the right half, so they stay on the chart.
      if (m.at01 > 0.5) {
        word.dataset.side = 'left';
        word.style.right = `${((1 - m.at01) * 100).toFixed(2)}%`;
      } else word.style.left = `${(m.at01 * 100).toFixed(2)}%`;
      plot.append(word);
    }
  }

  const axis = el(doc, 'div', 'gw-raxis');
  axis.append(
    el(doc, 'span', '', c.from > 0 ? `from ${clock(c.from)}` : '00:00'),
    el(doc, 'span', '', clock(c.from + c.span / 2)),
    el(doc, 'span', '', clock(c.from + c.span)),
  );
  root.append(plot, axis);
  return { chart: root, legend };
}
