/**
 * The end-of-night report as a panel: why the night ended, the night as a chart, what each
 * skill did, what you put down, and what you carried. One sheet, read top to bottom: the cause
 * first, the numbers second, the detail last. `report.ts` decides every word and number; this
 * file only lays them out. It keeps the end panel's hooks (`data-panel="end"`, `data-won`,
 * `data-gave-up`, "Another night" and "Title").
 */
import type { KeepsakeId, RiteId, RunResult } from '../rules/types';
import { gearCopy } from './copy';
import { el } from './dom';
import { gearItemGlyph, keepsakeGlyph, riteGlyph, skillGlyph, stateMark } from './glyphs';
import type { PanelView } from './panels';
import { buildReport, count, percent, type Report, type ReportExtras } from './report';
import { nightChart } from './report-chart';
import { ensureReportStyles } from './report-style';

export interface ReportNote {
  text: string;
  key: string;
  value?: string;
  /** Gold: a line about something that is yours (today's best). */
  gold?: boolean;
}

export interface ReportPanelOptions extends ReportExtras {
  result: RunResult;
  /**
   * Quiet lines under the tiles, one per thing the night carried out of the yard (the Ossuary's
   * remembrance, what the codex gained). Each line gets `data-note="<key>"` and, with a `value`,
   * `data-<key>="<value>"` as a hook. Empty or absent: no lines.
   */
  notes?: readonly ReportNote[];
  /** The primary button's words, when the next night is not a plain one ("Practice again"). */
  againLabel?: string;
  onAgain?: () => void;
  /** Back to the class choice for the next night (a plain night only). */
  onClasses?: () => void;
  onTitle?: () => void;
}

function button(
  doc: Document,
  label: string,
  onClick: () => void,
  opts: { primary?: boolean; key?: string } = {},
): HTMLButtonElement {
  const b = el(doc, 'button', 'gw-btn');
  b.type = 'button';
  if (opts.primary) b.dataset.primary = '';
  b.append(doc.createTextNode(label));
  if (opts.key) {
    const badge = el(doc, 'span', 'gw-key', opts.key);
    badge.setAttribute('aria-hidden', 'true');
    b.append(badge);
  }
  b.addEventListener('click', onClick);
  return b;
}

function section(doc: Document, title: string, note?: string): HTMLElement {
  const h = el(doc, 'div', 'gw-section gw-rhead');
  h.append(el(doc, 'span', '', title));
  if (note) h.append(el(doc, 'small', '', note));
  return h;
}

function bar(doc: Document, v01: number): HTMLElement {
  const track = el(doc, 'i', 'gw-rbar');
  const fill = el(doc, 'i');
  fill.style.width = `${(Math.max(0, Math.min(1, v01)) * 100).toFixed(1)}%`;
  track.append(fill);
  return track;
}

function causeBlock(doc: Document, m: Report): HTMLElement {
  const box = el(doc, 'div', 'gw-rcause');
  const lede = el(doc, 'p', 'gw-lede gw-cause');
  lede.append(el(doc, 'b', '', m.cause));
  // Where and how fast, then how far from dawn, as one line of reading.
  const how = el(doc, 'span', 'gw-rhow');
  if (m.how) how.append(doc.createTextNode(`${m.how} `));
  how.append(el(doc, 'span', 'gw-rwhen', m.when));
  lede.append(how);
  box.append(lede);
  if (m.blows.length > 0 && m.blowsTitle) {
    const blows = el(doc, 'div', 'gw-rblows');
    blows.append(el(doc, 'small', '', m.blowsTitle));
    const list = el(doc, 'div', 'gw-rblowlist');
    for (const b of m.blows) {
      const row = el(doc, 'span', 'gw-rblow');
      row.append(
        el(doc, 'b', '', b.what),
        bar(doc, b.share01),
        el(doc, 'em', '', `${count(b.amount)} life`),
      );
      list.append(row);
    }
    blows.append(list);
    box.append(blows);
  }
  if (m.tip) box.append(el(doc, 'p', 'gw-hint gw-tip', m.tip));
  return box;
}

function tiles(doc: Document, m: Report): HTMLElement {
  const stats = el(doc, 'div', 'gw-stats gw-rtiles');
  for (const t of m.tiles) {
    const s = el(doc, 'div', 'gw-stat');
    s.dataset.stat = t.key;
    if (t.best) s.dataset.best = '';
    s.append(el(doc, 'b', '', t.value), el(doc, 'small', '', t.label));
    // Gold says "yours": a record you now hold.
    if (t.best || t.note) {
      // One line under the tile: "New best" in gold, then the record it is measured against.
      const rec = el(doc, 'span', 'gw-rrec');
      if (t.best) rec.append(el(doc, 'em', 'gw-rbest', 'New best'));
      if (t.note) rec.append(el(doc, 'span', 'gw-rnote', t.note));
      s.append(rec);
    }
    stats.append(s);
  }
  return stats;
}

function skillTable(doc: Document, m: Report): HTMLElement {
  const table = el(doc, 'div', 'gw-rskills');
  table.setAttribute('role', 'table');
  const head = el(doc, 'div', 'gw-rrow gw-rcols');
  head.setAttribute('role', 'row');
  for (const [cls, word] of [
    ['gw-rname', 'Skill'],
    ['gw-rshare', 'Share of damage'],
    ['gw-rnum', 'Damage'],
    ['gw-rnum', 'Slain'],
    ['gw-rnum gw-rchains', 'Chains started · finished'],
  ] as const) {
    const c = el(doc, 'span', cls, word);
    c.setAttribute('role', 'columnheader');
    head.append(c);
  }
  table.append(head);
  if (m.skills.length === 0) {
    table.append(el(doc, 'p', 'gw-rempty', 'No skills tonight.'));
  }
  for (const k of m.skills) {
    const row = el(doc, 'div', 'gw-rrow');
    row.setAttribute('role', 'row');
    row.dataset.skill = k.id;
    const name = el(doc, 'span', 'gw-rname gw-entry');
    if (k.vow) name.dataset.vow = '';
    const i = el(doc, 'i');
    i.append(skillGlyph(doc, k.id));
    const text = el(doc, 'span');
    text.append(el(doc, 'b', '', k.name), el(doc, 'small', '', k.detail));
    name.append(i, text);
    name.title = `${k.name}: ${k.detail}`;
    const share = el(doc, 'span', 'gw-rshare');
    share.append(bar(doc, k.bar01), el(doc, 'em', '', percent(k.share01)));
    const dmg = el(doc, 'span', 'gw-rnum', count(k.damage));
    dmg.dataset.label = 'damage';
    const kills = el(doc, 'span', 'gw-rnum', count(k.kills));
    kills.dataset.label = 'slain';
    const chains = el(doc, 'span', 'gw-rnum gw-rchains');
    chains.dataset.label = 'chains';
    if (k.chainsStarted === 0 && k.chainsFinished === 0) {
      chains.dataset.none = '';
      chains.textContent = 'none';
    } else chains.textContent = `${count(k.chainsStarted)} · ${count(k.chainsFinished)}`;
    for (const c of [name, share, dmg, kills, chains]) c.setAttribute('role', 'cell');
    row.append(name, share, dmg, kills, chains);
    table.append(row);
  }
  if (m.otherShare01 >= 0.005) {
    table.append(el(doc, 'p', 'gw-rempty', `Shrines did the other ${percent(m.otherShare01)}.`));
  }
  if (m.keeperChains > 0) {
    // The Ossuarist's passive is no skill, so his graves' chains are a line, not a row.
    const n = m.keeperChains;
    const line = el(
      doc,
      'p',
      'gw-rempty',
      `Your Gravekeeper's graves started ${count(n)} ${n === 1 ? 'chain' : 'chains'}.`,
    );
    line.dataset.keeper = String(n);
    table.append(line);
  }
  return table;
}

function kindsBlock(doc: Document, m: Report): HTMLElement {
  const box = el(doc, 'div', 'gw-rkinds');
  if (m.kinds.length === 0) box.append(el(doc, 'p', 'gw-rempty', 'Nothing put down tonight.'));
  for (const k of m.kinds) {
    const row = el(doc, 'div', 'gw-rkind');
    row.dataset.kind = k.kind;
    row.append(el(doc, 'span', '', k.name), bar(doc, k.bar01), el(doc, 'b', '', count(k.count)));
    box.append(row);
  }
  return box;
}

function factsBlock(doc: Document, m: Report): HTMLElement {
  const box = el(doc, 'div', 'gw-rfacts');
  for (const f of m.facts) {
    const row = el(doc, 'div', 'gw-rfact');
    row.append(el(doc, 'span', '', f.label));
    const v = el(doc, 'b', '', f.value);
    if (f.note) v.append(el(doc, 'small', '', ` ${f.note}`));
    row.append(v);
    box.append(row);
  }
  return box;
}

function chainsBlock(doc: Document, m: Report): HTMLElement {
  const chains = el(doc, 'div', 'gw-rchainlist');
  if (m.chains.length === 0) {
    chains.append(
      el(
        doc,
        'p',
        'gw-rempty',
        'None tonight. A skill that uses a state chains with one that leaves it.',
      ),
    );
  }
  for (const c of m.chains) {
    const row = el(doc, 'div', 'gw-rchain');
    row.dataset.chain = c.id;
    // The mark of the state the chain passes through (the one place a state hue shows here).
    const mark = el(doc, 'i');
    if (c.state) mark.append(stateMark(doc, c.state));
    const name = el(doc, 'span', '', c.name);
    if (c.fresh) {
      row.dataset.fresh = '';
      name.append(el(doc, 'em', '', 'New'));
    }
    row.append(mark, name, el(doc, 'b', '', c.count > 0 ? `×${count(c.count)}` : ''));
    chains.append(row);
  }
  return chains;
}

function itemsBlock(doc: Document, m: Report): HTMLElement {
  const list = el(doc, 'div', 'gw-ritems');
  for (const it of m.items) {
    const e = el(doc, 'div', 'gw-entry');
    const i = el(doc, 'i');
    i.append(
      it.type === 'keepsake'
        ? keepsakeGlyph(doc, it.id as KeepsakeId)
        : it.type === 'gear'
          ? gearItemGlyph(doc, it.id, gearCopy(it.id)?.slot ?? 'relic')
          : riteGlyph(doc, it.id as RiteId),
    );
    const t = el(doc, 'span');
    t.append(el(doc, 'b', '', it.name));
    if (it.detail) t.append(doc.createTextNode(` · ${it.detail.toLowerCase()}`));
    e.append(i, t);
    e.title = it.detail ? `${it.name} · ${it.detail}` : it.name;
    list.append(e);
  }
  return list;
}

/** The report panel for a finished night. */
export function reportPanel(doc: Document, o: ReportPanelOptions): PanelView {
  ensureReportStyles(doc);
  const m = buildReport(o.result, o);
  const p = el(doc, 'div', 'gw-root gw-panel gw-report');
  p.dataset.panel = 'end';
  p.dataset.intro = '';
  p.dataset.won = m.won ? 'true' : 'false';
  p.dataset.gaveUp = m.gaveUp ? 'true' : 'false';
  const sheet = el(doc, 'div', 'gw-sheet gw-panel');

  const top = el(doc, 'div', 'gw-rtop');
  top.append(el(doc, 'div', 'gw-banner', m.banner), causeBlock(doc, m));
  sheet.append(top, tiles(doc, m));
  const notes = (o.notes ?? []).filter((n) => n.text.length > 0);
  if (notes.length > 0) {
    const box = el(doc, 'div', 'gw-rnotes');
    for (const n of notes) {
      const line = el(doc, 'p', `gw-rnote-line gw-${n.key}`, n.text);
      line.dataset.note = n.key;
      if (n.value !== undefined) line.setAttribute(`data-${n.key}`, n.value);
      if (n.gold) line.dataset.gold = '';
      // The Ossuary's line keeps its old hook.
      if (n.key === 'remembrance') line.classList.add('gw-end-note');
      box.append(line);
    }
    sheet.append(box);
  }

  if (m.chart) {
    const night = el(doc, 'div', 'gw-rnight');
    const { chart, legend } = nightChart(doc, m.chart);
    const head = section(doc, 'The night');
    head.append(legend);
    night.append(head, chart);
    sheet.append(night);
  }

  const cols = el(doc, 'div', 'gw-rcols2');
  const col = (name: string) => {
    const c = el(doc, 'div', 'gw-rcol');
    c.dataset.col = name;
    cols.append(c);
    return c;
  };
  col('build').append(
    section(doc, 'Your build', m.hasStats ? `${count(m.totalDamage)} damage dealt` : undefined),
    skillTable(doc, m),
  );
  if (m.hasStats) {
    col('dead').append(
      section(doc, 'The dead you put down'),
      kindsBlock(doc, m),
      factsBlock(doc, m),
    );
  } else cols.dataset.plain = '';
  col('chains').append(section(doc, 'Chains', m.chainsFound), chainsBlock(doc, m));
  if (m.items.length > 0) col('carried').append(itemsBlock(doc, m));
  sheet.append(cols);

  let focus: HTMLElement | null = null;
  if (o.onAgain || o.onTitle) {
    const actions = el(doc, 'div', 'gw-actions');
    if (o.onAgain) {
      const again = button(doc, o.againLabel ?? 'Another night', o.onAgain, { primary: true });
      actions.append(again);
      focus = again;
    }
    if (o.onClasses) actions.append(button(doc, 'Choose class', o.onClasses));
    if (o.onTitle) actions.append(button(doc, 'Title', o.onTitle, { key: 'Esc' }));
    sheet.append(actions);
  }
  p.append(sheet);
  return {
    element: p,
    focus,
    key(code) {
      if (code === 'Escape' && o.onTitle) {
        o.onTitle();
        return true;
      }
      return false;
    },
  };
}
