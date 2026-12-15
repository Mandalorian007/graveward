/**
 * The codex: the game's own book of everything you have met. Four pages (the dead, skills,
 * finds, records), an index down the left, the entry on the right. On the page of the dead the
 * middle of the book is a window: the codex scene (`scenes/codex.ts`) stands the real model on a
 * plinth behind it.
 *
 * Keys: Up/Down walk the entries, Left/Right (or Q/E) turn the page, Esc goes back. On a pad the
 * d-pad walks the entries (the engine's pad focus), LB/RB turn the page and B goes back (the
 * scene reads those). By touch everything is a tap, and a drag on the window turns the model.
 *
 * Read-only: nothing here changes the save.
 */
import {
  CODEX_COPY,
  CODEX_SECTIONS,
  type CodexSection,
  GROUND_SIGNS,
  type PlaceId,
  SIGN_NAME,
  SIGNS_INTRO,
} from '../content/codex';
import { GEAR } from '../content/gear';
import { KEEPSAKE_MAX_RANK, KEEPSAKES } from '../content/keepsakes';
import { RITES } from '../content/rites';
import { CHAINS, maxRank, SKILLS, UNION_PARTS } from '../content/skills';
import type { CodexSave } from '../game/codex-save';
import type { BestNight } from '../game/save';
import {
  type ClassId,
  ENEMY_KINDS,
  type EnemyKind,
  type GearSlot,
  type KeepsakeId,
  type RiteId,
  type SkillId,
  type StateId,
} from '../rules/types';
import {
  type CodexEntry,
  chainSources,
  classFacts,
  codexIndex,
  count,
  deadFacts,
  deadName,
  hazardFacts,
  type ModeId,
  modeFacts,
  nightName,
  placeFacts,
  recordLines,
  sectionCount,
  sectionFresh,
  slotName,
  stateFacts,
  times,
  type YardFacts,
} from './codex-model';
import { ensureCodexStyles } from './codex-style';
import { joinNames } from './copy';
import { el } from './dom';
import {
  emptyGlyph,
  gearItemGlyph,
  keepsakeGlyph,
  riteGlyph,
  skillGlyph,
  stateMark,
} from './glyphs';
import { type PanelView, stateChip } from './panels';
import { ensureUiStyles } from './style';

export interface CodexOptions {
  best: BestNight;
  codex: CodexSave;
  onBack: () => void;
  /** Opened over a paused night: the way back says so. */
  fromNight?: boolean;
  /** The entry on show changed (the scene swaps the model). Also called once at the start. */
  onSelect?: (entry: CodexEntry) => void;
  /** A drag across the window of the dead, in CSS pixels (the scene turns the model). */
  onSpin?: (dx: number) => void;
  /** Open on this page (default: the dead). */
  section?: CodexSection;
  doc?: Document;
}

export interface CodexView extends PanelView {
  /** The window the model shows through (hidden on the other pages). */
  readonly stage: HTMLElement;
  /** The entry on show. */
  selected(): CodexEntry;
  section(): CodexSection;
  /** Turn the page: -1 back, +1 on. Wraps. */
  turn(dir: number): void;
  /** Walk the entries of this page: -1 up, +1 down. Wraps. */
  move(dir: number): void;
}

const SCHOOL_NAME: Record<string, string> = { iron: 'Iron', candle: 'Candle', bone: 'Bone' };
const TRAIT_NAME: Record<string, string> = {
  swing: 'Swing',
  thrown: 'Thrown',
  ground: 'Ground',
  summon: 'Summon',
  toll: 'Toll',
  mark: 'Mark',
};

function sentence(line: string): string {
  return /[.!?]$/.test(line) ? line : `${line}.`;
}

export function codexPanel(o: CodexOptions): CodexView {
  const doc = o.doc ?? document;
  ensureUiStyles(doc);
  ensureCodexStyles(doc);
  const codex = o.codex;
  const seen = new Set(codex.seen);

  const root = el(doc, 'div', 'gw-root gw-panel gw-cx');
  root.dataset.panel = 'codex';
  if (o.fromNight) root.dataset.fromNight = '';

  // ------------------------------------------------------------------ head ----
  const head = el(doc, 'header', 'gw-cx-head');
  const title = el(doc, 'h2', 'gw-cx-title', CODEX_COPY.title);
  const tabs = el(doc, 'div', 'gw-cx-tabs');
  tabs.setAttribute('role', 'tablist');
  const tabEls = new Map<CodexSection, HTMLElement>();
  const padL = el(doc, 'span', 'gw-cx-bumper gw-for-pad', 'LB');
  const padR = el(doc, 'span', 'gw-cx-bumper gw-for-pad', 'RB');
  tabs.append(padL);
  for (const s of CODEX_SECTIONS) {
    // Not buttons: the entries own the focus walk (keys and pad), the tabs are Left/Right and taps.
    const t = el(doc, 'div', 'gw-cx-tab');
    t.setAttribute('role', 'tab');
    t.dataset.section = s.id;
    t.append(el(doc, 'span', 'gw-cx-tab-name', s.name));
    const n = sectionCount(s.id, codex);
    if (n) t.append(el(doc, 'small', '', `${n.found} of ${n.total}`));
    if (sectionFresh(s.id, codex)) {
      const dot = el(doc, 'i', 'gw-cx-new', 'New');
      t.append(dot);
    }
    t.addEventListener('click', () => show(s.id, true));
    tabEls.set(s.id, t);
    tabs.append(t);
  }
  tabs.append(padR);
  const back = el(doc, 'button', 'gw-btn gw-cx-back');
  back.type = 'button';
  back.dataset.action = 'back';
  back.append(doc.createTextNode(o.fromNight ? 'Back to the night' : 'Back'));
  const key = el(doc, 'span', 'gw-key', 'Esc');
  key.dataset.pad = 'B';
  key.setAttribute('aria-hidden', 'true');
  back.append(key);
  back.addEventListener('click', () => o.onBack());
  head.append(title, tabs, back);

  // ------------------------------------------------------------------ book ----
  const book = el(doc, 'div', 'gw-cx-book');
  const index = el(doc, 'nav', 'gw-cx-index');
  const stage = el(doc, 'div', 'gw-cx-stage');
  const plate = el(doc, 'div', 'gw-cx-plate');
  const turnHint = el(doc, 'div', 'gw-cx-turn gw-for-touch', 'Drag to turn');
  stage.append(el(doc, 'i', 'gw-cx-corner'), turnHint, plate);
  const page = el(doc, 'article', 'gw-cx-page');
  book.append(index, stage, page);

  const foot = el(doc, 'p', 'gw-hint gw-cx-foot');
  foot.append(
    el(doc, 'span', 'gw-for-keys', 'Up and Down: entries. Left and Right: pages. Esc: back.'),
    el(doc, 'span', 'gw-for-pad', 'D-pad: entries. LB and RB: pages. B: back.'),
    el(doc, 'span', 'gw-for-touch', 'Tap an entry to read it.'),
  );
  root.append(head, book, foot);

  // A drag on the window turns the model.
  let dragId = -1;
  let dragX = 0;
  stage.addEventListener('pointerdown', (e) => {
    dragId = e.pointerId;
    dragX = e.clientX;
    stage.setPointerCapture?.(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== dragId) return;
    o.onSpin?.(e.clientX - dragX);
    dragX = e.clientX;
  });
  const endDrag = (e: PointerEvent) => {
    if (e.pointerId === dragId) dragId = -1;
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  // ----------------------------------------------------------------- state ----
  let section: CodexSection = o.section ?? 'dead';
  let entries: CodexEntry[] = [];
  let at = 0;
  let items: HTMLButtonElement[] = [];
  /** Where each page was left, so turning back returns to the same entry. */
  const left = new Map<CodexSection, number>();

  const glyphFor = (e: CodexEntry): Element | null => {
    if (!e.known) return emptyGlyph(doc);
    switch (e.kind) {
      case 'skill':
      case 'union':
      case 'vow':
        return skillGlyph(doc, e.id as SkillId);
      case 'keepsake':
        return keepsakeGlyph(doc, e.id as KeepsakeId);
      case 'gear':
        return gearItemGlyph(
          doc,
          e.id,
          (GEAR as Record<string, { slot: GearSlot }>)[e.id]?.slot ?? 'relic',
        );
      case 'rite':
        return riteGlyph(doc, e.id as RiteId);
      case 'chain': {
        const c = CHAINS.find((x) => x.id === e.id);
        return c ? stateMark(doc, c.state) : emptyGlyph(doc);
      }
      case 'state':
        return stateMark(doc, e.id as StateId);
      default:
        return null;
    }
  };

  const buildIndex = () => {
    index.replaceChildren();
    items = [];
    let group: string | undefined;
    // Records is one page: nothing to walk.
    if (section === 'records') return;
    entries.forEach((e, i) => {
      if (e.group && e.group !== group) {
        group = e.group;
        const known = entries.filter((x) => x.group === group && x.known).length;
        const total = entries.filter((x) => x.group === group).length;
        const h = el(doc, 'div', 'gw-cx-group');
        h.append(el(doc, 'span', '', group), el(doc, 'small', '', `${known} of ${total}`));
        index.append(h);
      }
      const b = el(doc, 'button', 'gw-cx-item');
      b.type = 'button';
      b.dataset.key = e.key;
      b.dataset.known = e.known ? 'true' : 'false';
      const g = glyphFor(e);
      if (g) {
        const icon = el(doc, 'i', 'gw-cx-icon');
        icon.append(g);
        b.append(icon);
      } else if (e.kind === 'dead') {
        b.append(el(doc, 'i', 'gw-cx-num', ROMAN[i] ?? String(i + 1)));
      }
      b.append(el(doc, 'span', 'gw-cx-name', e.name));
      if (e.fresh) b.append(el(doc, 'i', 'gw-cx-new', 'New'));
      // Focus is selection: the pad's d-pad and Tab walk the entries and the page follows.
      b.addEventListener('focus', () => select(i, false));
      b.addEventListener('click', () => select(i, true));
      items.push(b);
      index.append(b);
    });
  };

  const select = (i: number, focus: boolean) => {
    if (entries.length === 0) return;
    const n = ((i % entries.length) + entries.length) % entries.length;
    const changed = n !== at || page.childElementCount === 0;
    at = n;
    left.set(section, at);
    for (let k = 0; k < items.length; k++) {
      if (k === at) items[k]!.setAttribute('aria-current', 'true');
      else items[k]!.removeAttribute('aria-current');
    }
    const b = items[at];
    if (focus && b && doc.activeElement !== b) b.focus({ preventScroll: true });
    b?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (!changed) return;
    const e = entries[at]!;
    renderPage(e);
    page.scrollTop = 0;
    o.onSelect?.(e);
  };

  const show = (s: CodexSection, focus: boolean) => {
    section = s;
    root.dataset.section = s;
    for (const [id, t] of tabEls) t.setAttribute('aria-selected', id === s ? 'true' : 'false');
    tabEls.get(s)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    entries = codexIndex(s, codex);
    buildIndex();
    page.replaceChildren();
    at = -1;
    select(left.get(s) ?? 0, focus);
  };

  // ----------------------------------------------------------------- pages ----
  const h = (text: string) => el(doc, 'div', 'gw-section gw-cx-h', text);
  const para = (cls: string, text: string) => el(doc, 'p', cls, text);

  const record = (rows: [string, string][]): HTMLElement => {
    const box = el(doc, 'div', 'gw-cx-record');
    box.append(el(doc, 'div', 'gw-cx-record-title', 'Your record'));
    const grid = el(doc, 'div', 'gw-cx-record-grid');
    for (const [label, value] of rows) {
      const cell = el(doc, 'div', 'gw-cx-rec');
      cell.append(el(doc, 'b', '', value), el(doc, 'small', '', label));
      grid.append(cell);
    }
    box.append(grid);
    return box;
  };

  const pips = (label: string, m: { word: string; pips: number }): HTMLElement => {
    const row = el(doc, 'div', 'gw-cx-measure');
    row.append(el(doc, 'small', '', label));
    const dots = el(doc, 'span', 'gw-cx-pips');
    dots.setAttribute('aria-hidden', 'true');
    for (let i = 1; i <= 5; i++) {
      const d = el(doc, 'i');
      if (i <= m.pips) d.dataset.on = '';
      dots.append(d);
    }
    row.append(dots, el(doc, 'b', '', m.word));
    return row;
  };

  const kicker = (text: string) => el(doc, 'div', 'gw-cx-kicker', text);
  const name = (text: string) => el(doc, 'h3', 'gw-cx-entry-name', text);

  const lockedPage = (kind: string, why: string) => {
    page.dataset.known = 'false';
    page.append(kicker(kind), name(CODEX_COPY.unseen), para('gw-cx-lore', why));
  };

  const stateRow = (label: string, states: readonly StateId[]): HTMLElement => {
    const row = el(doc, 'div', 'gw-cx-states');
    row.append(el(doc, 'small', '', label));
    const chips = el(doc, 'span', 'gw-cx-chips');
    if (states.length === 0) chips.append(el(doc, 'span', 'gw-cx-none', 'Nothing'));
    for (const st of states) chips.append(stateChip(doc, st));
    row.append(chips);
    return row;
  };

  const skillLine = (id: SkillId): HTMLElement => {
    const s = el(doc, 'span', 'gw-cx-skill');
    const icon = el(doc, 'i', 'gw-cx-icon');
    icon.append(skillGlyph(doc, id));
    s.append(icon, el(doc, 'span', '', SKILLS[id]?.name ?? id));
    return s;
  };

  const deadPage = (e: CodexEntry) => {
    const kind = e.id as EnemyKind;
    plate.replaceChildren();
    if (!e.known) {
      page.dataset.known = 'false';
      plate.append(el(doc, 'b', '', CODEX_COPY.unmet));
      page.append(
        kicker('The dead'),
        name(CODEX_COPY.unmet),
        para('gw-cx-lore', CODEX_COPY.unmetDead),
      );
      return;
    }
    const f = deadFacts(kind);
    const r = codex.dead[kind]!;
    plate.append(el(doc, 'small', '', f.rank), el(doc, 'b', '', f.name));
    page.append(kicker(f.rank), name(f.name), para('gw-cx-lore', f.lore));
    const measures = el(doc, 'div', 'gw-cx-measures');
    measures.append(pips('Speed', f.speed), pips('Toughness', f.tough), pips('Its blow', f.blow));
    page.append(measures);
    page.append(h('What it does'), para('gw-cx-text', f.does));
    page.append(h('How it hurts you'), para('gw-cx-text', f.hurts));
    const blows = el(doc, 'div', 'gw-cx-blows');
    for (const a of f.attacks) {
      const row = el(doc, 'div', 'gw-cx-blow');
      row.dataset.attack = a.attack;
      const head = el(doc, 'div', 'gw-cx-blow-head');
      head.append(el(doc, 'b', '', a.name), el(doc, 'small', '', a.blow.word));
      row.append(head, el(doc, 'span', '', a.warn));
      blows.append(row);
    }
    page.append(blows);
    page.append(h('When it comes'), para('gw-cx-text gw-cx-when', f.when));
    if (f.marks.length > 0) {
      page.append(h('The marks on it'));
      const marks = el(doc, 'div', 'gw-cx-marks');
      for (const m of f.marks) {
        const row = el(doc, 'div', 'gw-cx-mark');
        row.dataset.state = m.state;
        row.append(stateChip(doc, m.state), el(doc, 'span', '', m.text));
        marks.append(row);
      }
      page.append(marks);
    }
    page.append(h('How to handle it'), para('gw-cx-text', f.handle));
    page.append(
      record([
        ['Slain', count(r.slain)],
        ['Killed you', r.killedYou > 0 ? times(r.killedYou) : 'Never'],
        ['First met', nightName(r.met)],
      ]),
    );
  };

  const paras = (list: readonly string[]) => {
    for (let i = 0; i < list.length; i++) {
      page.append(para(i === 0 ? 'gw-cx-lore' : 'gw-cx-text', list[i]!));
    }
  };

  const namedList = (f: YardFacts) => {
    if (f.list.length === 0) return;
    if (f.listHead) page.append(h(f.listHead));
    const box = el(doc, 'div', 'gw-cx-oaths');
    for (const l of f.list) {
      const card = el(doc, 'div', 'gw-cx-oath');
      card.append(el(doc, 'b', '', l.name), el(doc, 'span', '', l.text));
      box.append(card);
    }
    page.append(box);
  };

  /** A page of the yard: kicker, name, words, labelled facts and a named list. */
  const yardPage = (f: YardFacts) => {
    page.append(kicker(f.kicker), name(f.name));
    paras(f.paras);
    if (f.rows.length > 0) {
      const box = el(doc, 'div', 'gw-cx-facts');
      for (const r of f.rows) {
        const row = el(doc, 'div', 'gw-cx-fact');
        row.append(el(doc, 'small', '', r.label), el(doc, 'span', '', r.value));
        box.append(row);
      }
      page.append(box);
    }
    namedList(f);
  };

  const statePage = (st: StateId) => {
    const f = stateFacts(st);
    page.dataset.state = st;
    // The name as a heading, like every other page; the chip under it is the mark you will see.
    page.append(kicker(f.kicker), name(f.name));
    const title = el(doc, 'div', 'gw-cx-state-title');
    title.append(stateChip(doc, st));
    page.append(title);
    paras(f.paras);
    const left = el(doc, 'div', 'gw-cx-touches');
    for (const id of f.leftBy) left.append(skillLine(id));
    page.append(h('Left by'), left);
    namedList(f);
  };

  const signsPage = () => {
    page.append(kicker('Danger'), name('Warnings on the ground'), para('gw-cx-lore', SIGNS_INTRO));
    const box = el(doc, 'div', 'gw-cx-facts');
    for (const [kind, text] of Object.entries(GROUND_SIGNS)) {
      const row = el(doc, 'div', 'gw-cx-fact');
      row.dataset.sign = kind;
      row.append(
        el(doc, 'small', '', SIGN_NAME[kind as keyof typeof GROUND_SIGNS]),
        el(doc, 'span', '', text),
      );
      box.append(row);
    }
    page.append(box);
  };

  const ranksList = (lines: readonly string[], first: number): HTMLElement => {
    const list = el(doc, 'ol', 'gw-cx-ranks');
    lines.forEach((line, i) => {
      const li = el(doc, 'li');
      li.append(el(doc, 'small', '', `Rank ${first + i}`), el(doc, 'span', '', sentence(line)));
      list.append(li);
    });
    return list;
  };

  const skillBody = (id: SkillId) => {
    const s = SKILLS[id];
    page.append(para('gw-cx-lore', s.blurb));
    const marks = el(doc, 'div', 'gw-cx-marks');
    marks.append(stateRow('Leaves', s.leaves), stateRow('Uses', s.uses));
    page.append(marks);
    for (const st of s.uses) {
      const text = s.useText[st];
      if (!text) continue;
      const row = el(doc, 'p', 'gw-cx-use');
      row.append(stateChip(doc, st), doc.createTextNode(` ${text}`));
      page.append(row);
    }
    if (s.ranks.length > 0) page.append(h('Ranks'), ranksList(s.ranks, 2));
  };

  const skillPage = (e: CodexEntry) => {
    const id = e.id as SkillId;
    const s = SKILLS[id];
    const traits = s.traits.map((t) => TRAIT_NAME[t] ?? t).join(', ');
    page.dataset.school = s.school;
    page.append(
      kicker(`${SCHOOL_NAME[s.school] ?? s.school} skill${traits ? ` · ${traits}` : ''}`),
      name(s.name),
    );
    skillBody(id);
    if (s.oath || s.awakened) {
      page.append(h(`Rank ${maxRank(id)}: the Oath`));
      const oaths = el(doc, 'div', 'gw-cx-oaths');
      if (s.oath) {
        const o1 = el(doc, 'div', 'gw-cx-oath');
        o1.append(el(doc, 'small', '', 'Oath'), el(doc, 'b', '', s.oath.name));
        o1.append(el(doc, 'span', '', sentence(s.oath.text)));
        oaths.append(o1);
      }
      if (s.awakened) {
        const o2 = el(doc, 'div', 'gw-cx-oath');
        const known = seen.has(`awakened:${id}`);
        o2.dataset.known = known ? 'true' : 'false';
        o2.append(el(doc, 'small', '', 'Awakened Oath'));
        if (known) {
          o2.append(el(doc, 'b', '', s.awakened.name));
          o2.append(el(doc, 'span', '', sentence(s.awakened.text)));
          const need = KEEPSAKES[s.awakened.needs]?.name ?? s.awakened.needs;
          o2.append(el(doc, 'em', '', `Needs the ${need}.`));
        } else {
          o2.append(el(doc, 'b', '', CODEX_COPY.unseen));
          o2.append(el(doc, 'span', '', CODEX_COPY.unseenHow.awakened));
        }
        oaths.append(o2);
      }
      page.append(oaths);
    }
    const r = codex.skills[id];
    page.append(
      record([
        ['Nights carried', String(r?.nights ?? 0)],
        ['Best rank', r && r.bestRank > 0 ? String(r.bestRank) : '-'],
        ['Dawns won with it', String(r?.dawns ?? 0)],
      ]),
    );
  };

  const chainPage = (e: CodexEntry) => {
    if (!e.known) return lockedPage('Chain', CODEX_COPY.unseenHow.chain);
    const c = CHAINS.find((x) => x.id === e.id)!;
    page.append(kicker('Chain'), name(c.name));
    const flow = el(doc, 'div', 'gw-cx-chain');
    const from = el(doc, 'div', 'gw-cx-chain-side');
    from.append(el(doc, 'small', '', 'Left by'));
    for (const id of chainSources(c.id)) from.append(skillLine(id));
    const mid = el(doc, 'div', 'gw-cx-chain-mid');
    mid.append(el(doc, 'i', 'gw-cx-arrow'), stateChip(doc, c.state), el(doc, 'i', 'gw-cx-arrow'));
    const to = el(doc, 'div', 'gw-cx-chain-side');
    to.append(el(doc, 'small', '', 'Used by'), skillLine(c.to));
    flow.append(from, mid, to);
    page.append(flow);
    const text = SKILLS[c.to]?.useText[c.state];
    if (text) page.append(h('What happens'), para('gw-cx-text', text));
    page.append(record([['Fired', times(codex.chains[c.id] ?? 0)]]));
  };

  const keepsakePage = (e: CodexEntry) => {
    if (!e.known) return lockedPage('Keepsake', CODEX_COPY.unseenHow.keepsake);
    const k = KEEPSAKES[e.id as KeepsakeId];
    page.append(kicker('Keepsake'), name(k.name), para('gw-cx-lore', k.blurb));
    const lifts = k.traits.map((t) => TRAIT_NAME[t] ?? t);
    const also = k.also.map((id) => SKILLS[id]?.name ?? id);
    if (lifts.length + also.length > 0) {
      const what = [
        lifts.length > 0 ? `${joinNames(lifts)} skills` : '',
        also.length > 0 ? joinNames(also) : '',
      ].filter(Boolean);
      page.append(h('Lifts'), para('gw-cx-text', `${what.join(', and ')}.`));
    }
    page.append(h('Ranks'), ranksList(k.ranks.slice(0, KEEPSAKE_MAX_RANK), 1));
    // The Oaths it is the key to, once a night has shown them.
    const keys = (Object.keys(SKILLS) as SkillId[]).filter(
      (id) => SKILLS[id].awakened?.needs === k.id && seen.has(`awakened:${id}`),
    );
    if (keys.length > 0) {
      const names = keys.map((id) => `${SKILLS[id].awakened!.name} (${SKILLS[id].name})`);
      page.append(h('The key to'), para('gw-cx-text', `${joinNames(names)}.`));
    }
  };

  const gearPage = (e: CodexEntry) => {
    if (!e.known) return lockedPage('Gear', CODEX_COPY.unseenHow.gear);
    const g = (GEAR as Record<string, (typeof GEAR)[keyof typeof GEAR]>)[e.id]!;
    page.append(kicker(`Gear · ${slotName(g.slot)}`), name(g.name), para('gw-cx-text', g.text));
    if (g.cost) page.append(h('You give up'), para('gw-cx-text', g.cost));
    if (g.touches.length > 0) {
      const row = el(doc, 'div', 'gw-cx-touches');
      for (const id of g.touches) row.append(skillLine(id));
      page.append(h('Works with'), row);
    }
  };

  const ritePage = (e: CodexEntry) => {
    if (!e.known) return lockedPage('Rite', CODEX_COPY.unseenHow.rite);
    const r = RITES[e.id as RiteId];
    page.append(
      kicker('Rite · sworn at dusk'),
      name(r.name),
      para('gw-cx-lore', r.rule),
      para('gw-cx-text', r.detail),
    );
  };

  const specialPage = (e: CodexEntry) => {
    const union = e.kind === 'union';
    if (!e.known) {
      return lockedPage(
        union ? 'Union' : 'Vow',
        union ? CODEX_COPY.unseenHow.union : CODEX_COPY.unseenHow.vow,
      );
    }
    const id = e.id as SkillId;
    const s = SKILLS[id];
    page.append(kicker(`${union ? 'Union' : 'Vow'} · ${SCHOOL_NAME[s.school] ?? s.school}`));
    page.append(name(s.name));
    const parts = UNION_PARTS[id];
    if (parts) {
      const row = el(doc, 'div', 'gw-cx-touches');
      for (const p of parts) row.append(skillLine(p));
      page.append(h('Made from, both at their Oath'), row);
    }
    skillBody(id);
    const r = codex.skills[id];
    page.append(
      record([
        ['Nights carried', String(r?.nights ?? 0)],
        ['Dawns won with it', String(r?.dawns ?? 0)],
      ]),
    );
  };

  const recordsPage = () => {
    page.append(kicker('Records'), name('Your nights'));
    if (o.best.nights <= 0) page.append(para('gw-cx-lore', CODEX_COPY.empty));
    const grid = el(doc, 'div', 'gw-cx-records');
    for (const line of recordLines(o.best, codex)) {
      const cell = el(doc, 'div', 'gw-cx-rec');
      cell.append(el(doc, 'b', '', line.value), el(doc, 'small', '', line.label));
      grid.append(cell);
    }
    page.append(grid);
    const met = ENEMY_KINDS.filter((k) => codex.dead[k]);
    if (met.length > 0) {
      page.append(h('The dead you have put down'));
      const tally = el(doc, 'div', 'gw-cx-written');
      const most = Math.max(1, ...met.map((k) => codex.dead[k]?.slain ?? 0));
      for (const k of met) {
        const n = codex.dead[k]?.slain ?? 0;
        const row = el(doc, 'div', 'gw-cx-bar');
        row.append(el(doc, 'span', '', deadName(k)));
        const bar = el(doc, 'i');
        // A root scale: three Bell-Eaters still show beside five thousand shamblers.
        bar.style.setProperty('--f', String(Math.sqrt(n / most)));
        row.append(bar, el(doc, 'small', '', count(n)));
        tally.append(row);
      }
      page.append(tally);
    }
    page.append(h('Written in the book'));
    const written = el(doc, 'div', 'gw-cx-written');
    for (const s of CODEX_SECTIONS) {
      const n = sectionCount(s.id, codex);
      if (!n) continue;
      const row = el(doc, 'div', 'gw-cx-bar');
      row.append(el(doc, 'span', '', s.name));
      const bar = el(doc, 'i');
      bar.style.setProperty('--f', String(n.total > 0 ? n.found / n.total : 0));
      row.append(bar, el(doc, 'small', '', `${n.found} of ${n.total}`));
      written.append(row);
    }
    page.append(written);
  };

  const renderPage = (e: CodexEntry) => {
    page.replaceChildren();
    page.dataset.kind = e.kind;
    page.dataset.known = 'true';
    delete page.dataset.school;
    stage.dataset.known = e.known ? 'true' : 'false';
    switch (e.kind) {
      case 'dead':
        return deadPage(e);
      case 'skill':
        return skillPage(e);
      case 'chain':
        return chainPage(e);
      case 'keepsake':
        return keepsakePage(e);
      case 'gear':
        return gearPage(e);
      case 'rite':
        return ritePage(e);
      case 'union':
      case 'vow':
        return specialPage(e);
      case 'state':
        return statePage(e.id as StateId);
      case 'hazard':
        return yardPage(hazardFacts(e.id));
      case 'signs':
        return signsPage();
      case 'place':
        return yardPage(placeFacts(e.id as PlaceId));
      case 'class':
        return yardPage(classFacts(e.id as ClassId));
      case 'mode':
        return yardPage(modeFacts(e.id as ModeId));
      default:
        return recordsPage();
    }
  };

  const turn = (dir: number) => {
    const i = CODEX_SECTIONS.findIndex((s) => s.id === section);
    const n = CODEX_SECTIONS.length;
    show(CODEX_SECTIONS[(i + dir + n) % n]!.id, true);
  };
  const move = (dir: number) => select(at + dir, true);

  show(section, false);

  return {
    element: root,
    get focus() {
      return items[at] ?? back;
    },
    stage,
    selected: () => entries[at]!,
    section: () => section,
    turn,
    move,
    key(code) {
      switch (code) {
        case 'Escape':
        case 'Backspace':
          o.onBack();
          return true;
        case 'ArrowLeft':
        case 'KeyQ':
        case 'KeyA':
          turn(-1);
          return true;
        case 'ArrowRight':
        case 'KeyE':
        case 'KeyD':
          turn(1);
          return true;
        case 'ArrowUp':
        case 'KeyW':
          move(-1);
          return true;
        case 'ArrowDown':
        case 'KeyS':
          move(1);
          return true;
        default:
          return false;
      }
    },
  };
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/**
 * The arrow keys, before the engine's own focus walk sees them (it would step Left/Right through
 * the entries): Up/Down walk the entries, Left/Right turn the page. `isTop` says the codex is the
 * top panel and armed. Returns the undo.
 */
export function bindCodexKeys(doc: Document, view: CodexView, isTop: () => boolean): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!e.code.startsWith('Arrow') || !isTop()) return;
    if (view.element.dataset.arming !== undefined) return;
    if (view.key(e.code)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  doc.addEventListener('keydown', onKey, true);
  return () => doc.removeEventListener('keydown', onKey, true);
}
