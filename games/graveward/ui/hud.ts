/**
 * The in-night HUD: life and Guard orbs, level and XP, six skill slots (glyph, rank pips,
 * cooldown sweep), the dawn clock, kills, carried keepsakes, gear and rites, the elite/boss
 * plate, damage numbers, hurt numbers and the one-off lines (a first chain, an elite rising).
 *
 * Every DOM write is cached: `update` compares against the last value written and quantizes
 * fractions to a fixed string table, so a steady frame writes nothing and allocates nothing.
 */
import type { AnchorCamera, Floats } from '@thunderclap-engine/engine/ui';
import { SKILLS } from '../content/skills';
import type {
  GearId,
  GearSlot,
  HurtAttack,
  KeepsakeId,
  RiteId,
  RunEvent,
  RunHud,
  SkillId,
  StateId,
} from '../rules/types';
import { STATE_COLOR } from '../rules/types';
import {
  ATTACK_WORD,
  CHAIN_COUNT,
  chainCopy,
  clock,
  eliteName,
  GEAR_SLOTS,
  gearName,
  isVow,
  keepsakeName,
  keepsakeText,
  riteCopy,
  SKILL_SLOTS,
  SLOT_NAME,
  skillMaxRank,
  skillName,
  VOW_SKILL,
} from './copy';
import { el, flag, fractionTable, numStr, quantize } from './dom';
import { emptyGlyph, gearGlyph, keepsakeGlyph, riteGlyph, skillGlyph, stateMark } from './glyphs';
import { shared, type UiShared } from './shared';
import { ensureUiStyles } from './style';

/** What `createHud` needs from the game context (the engine overlay). */
export interface HudCtx {
  ui: {
    layers: { hud: HTMLElement };
    floats(camera?: () => AnchorCamera, opts?: { max?: number; life?: number }): Floats;
  };
}

const BAR_STEPS = 200;
const BAR = fractionTable(BAR_STEPS);
const CD_STEPS = 60;
const CD = fractionTable(CD_STEPS);
const SLOT_COUNT = SKILL_SLOTS;
const KEEP_COUNT = 4;
const MAX_PIPS = 6;
const FLOATS_PER_FRAME = 14;
const LINE_SECONDS = 3.2;
/** The first time a chain fires it is named big and stays; after that, small and brief. */
const FIRST_CHAIN_SECONDS = 4.5;
const TAG_SECONDS = 1.3;
/** A storm of chains shows at most one small name every `TAG_GAP`, each chain once a `TAG_REPEAT`. */
const TAG_GAP = 2.5;
const TAG_REPEAT = 12;
/**
 * Damage numbers stay out of the colour language: no state hue, and not gold (gold means
 * "yours / this matches"). A hit is parchment; a crit is the same ink, whiter and bigger.
 */
const HIT_COLOR = '#d9cfb8';
const CRIT_COLOR = '#fffaf0';
/** Shared spawn options: the engine reads them and keeps nothing, so a hit allocates nothing. */
const HIT_FLOAT = { crit: false, color: HIT_COLOR, size: 1 } as const;
const CRIT_FLOAT = { crit: true, color: CRIT_COLOR, size: 1.6 } as const;

interface SlotEls {
  root: HTMLElement;
  glyph: HTMLElement;
  cd: HTMLElement;
  pips: HTMLElement[];
  id: SkillId | null;
  rank: number;
  oath: string | null;
  cdq: number;
}

interface ChipEls {
  root: HTMLElement;
  glyph: HTMLElement;
  pips: HTMLElement[];
  id: string | null;
  rank: number;
}

export interface HudView {
  readonly root: HTMLElement;
  update(hud: RunHud, camera: AnchorCamera): void;
  onEvents(events: readonly RunEvent[], count: number, camera: AnchorCamera): void;
  show(): void;
  hide(): void;
  dispose(): void;
  /** Re-reads the shared config (pause button, damage numbers). */
  refresh(): void;
}

function glyphBox(doc: Document, svg: SVGSVGElement): HTMLElement {
  const box = el(doc, 'span', 'gw-glyph');
  box.append(svg);
  return box;
}

function pipsRow(doc: Document, n: number): { row: HTMLElement; pips: HTMLElement[] } {
  const row = el(doc, 'span', 'gw-pips');
  const pips: HTMLElement[] = [];
  for (let i = 0; i < n; i++) {
    const p = el(doc, 'i', 'gw-pip');
    row.append(p);
    pips.push(p);
  }
  return { row, pips };
}

function setPips(pips: HTMLElement[], rank: number, max: number, oath: boolean): void {
  for (let i = 0; i < pips.length; i++) {
    const p = pips[i]!;
    const on = i < rank;
    p.hidden = i >= max;
    flag(p, 'on', on);
    flag(p, 'oath', oath && i === max - 1);
  }
}

function makeOrb(doc: Document, kind: 'life' | 'guard', label: string) {
  const wrap = el(doc, 'div', 'gw-orbwrap');
  wrap.dataset.kind = kind;
  const orb = el(doc, 'div', 'gw-orb');
  orb.setAttribute('role', 'meter');
  orb.setAttribute('aria-label', label);
  orb.setAttribute('aria-valuemin', '0');
  orb.setAttribute('aria-valuemax', '100');
  const trail = el(doc, 'i', 'gw-orb-trail');
  const fill = el(doc, 'i', 'gw-orb-fill');
  const gloss = el(doc, 'i', 'gw-orb-gloss');
  orb.append(trail, fill, gloss);
  // The figure sits over the fill: life as a whole number, with the most it can be under it.
  const num = el(doc, 'b', 'gw-orb-num');
  const max = el(doc, 'small', 'gw-orb-max');
  const figure = el(doc, 'span', 'gw-orb-figure');
  figure.append(num, max);
  figure.hidden = kind !== 'life';
  orb.append(figure);
  wrap.append(orb, el(doc, 'small', '', label));
  return { wrap, orb, trail, fill, num, max, q: -1 };
}

export function buildHud(ctx: HudCtx): HudView {
  const host = ctx.ui.layers.hud;
  const doc = host.ownerDocument;
  ensureUiStyles(doc);
  const share: UiShared = shared(ctx);

  const root = el(doc, 'div', 'gw-root gw-hud');
  root.setAttribute('aria-hidden', 'false');

  // ----- top row
  const top = el(doc, 'div', 'gw-top');
  const carried = el(doc, 'div', 'gw-carried');
  const keepRow = el(doc, 'div', 'gw-row');
  keepRow.append(el(doc, 'span', 'gw-row-label', 'Keepsakes'));
  const keeps: ChipEls[] = [];
  for (let i = 0; i < KEEP_COUNT; i++) {
    const chip = el(doc, 'span', 'gw-chip');
    chip.dataset.empty = '';
    const glyph = glyphBox(doc, emptyGlyph(doc));
    const { row, pips } = pipsRow(doc, 3);
    chip.append(glyph, row);
    keepRow.append(chip);
    keeps.push({ root: chip, glyph, pips, id: null, rank: 0 });
  }
  const gearRow = el(doc, 'div', 'gw-row');
  gearRow.append(el(doc, 'span', 'gw-row-label', 'Gear'));
  const gears = new Map<GearSlot, { root: HTMLElement; id: GearId | null }>();
  for (const slot of GEAR_SLOTS) {
    const chip = el(doc, 'span', 'gw-chip');
    chip.dataset.empty = '';
    chip.title = `${SLOT_NAME[slot]}: empty`;
    chip.append(glyphBox(doc, gearGlyph(doc, slot)));
    gearRow.append(chip);
    gears.set(slot, { root: chip, id: null });
  }
  const riteLine = el(doc, 'div', 'gw-rite');
  riteLine.hidden = true;
  const riteIds: RiteId[] = [];
  carried.append(keepRow, gearRow, riteLine);

  const centre = el(doc, 'div', 'gw-centre');
  const clockEl = el(doc, 'div', 'gw-clock');
  const clockLabel = el(doc, 'small', '', 'Dawn in');
  const clockTime = el(doc, 'b', '', '00:00');
  clockEl.append(clockLabel, clockTime);
  const plate = el(doc, 'div', 'gw-plate');
  plate.hidden = true;
  // An elite gets a small plate; the Bell-Eater a wide one, with a notch at half life where it
  // enrages.
  const plateKicker = el(doc, 'small', 'gw-plate-kicker', 'Elite');
  const plateName = el(doc, 'span');
  const plateBar = el(doc, 'div', 'gw-bar');
  const plateTrail = el(doc, 'i', 'gw-trail');
  const plateFill = el(doc, 'i', 'gw-fill');
  plateBar.append(plateTrail, plateFill, el(doc, 'u', 'gw-notch'));
  plate.append(plateKicker, plateName, plateBar);
  centre.append(clockEl, plate);

  const right = el(doc, 'div', 'gw-kills');
  const killsNum = el(doc, 'b', '', '0');
  right.append(killsNum, el(doc, 'small', '', 'Slain'));
  const pauseBtn = el(doc, 'button', 'gw-pause', 'Pause');
  pauseBtn.type = 'button';
  pauseBtn.hidden = true;
  pauseBtn.addEventListener('click', () => share.config.onPause?.());
  right.append(pauseBtn);
  top.append(carried, centre, right);

  // ----- the one-off line
  const line = el(doc, 'div', 'gw-line');
  line.setAttribute('role', 'status');
  const lineSmall = el(doc, 'small');
  const lineBig = el(doc, 'b');
  const lineMark = el(doc, 'i', 'gw-mark');
  const lineText = el(doc, 'span');
  lineMark.hidden = true;
  lineBig.append(lineMark, lineText);
  line.append(lineSmall, lineBig);
  let lineLeft = 0;
  let linePriority = 0;
  let lineState: StateId | null = null;

  // ----- a chain firing again: a small name in the same place, brief and rate-limited
  const tag = el(doc, 'div', 'gw-chaintag');
  const tagMark = el(doc, 'i', 'gw-mark');
  const tagText = el(doc, 'span');
  tag.append(tagMark, tagText);
  let tagLeft = 0;
  let tagState: StateId | null = null;
  let tagName = '';
  /** Seconds this HUD has run, and when each chain (last slot: an unknown one) may show next. */
  let ran = 0;
  let tagNextAt = 0;
  const chainNextAt = new Float64Array(CHAIN_COUNT + 1);
  // One mark per state per holder, built once: showing a chain only swaps a child.
  const marks = (): Record<StateId, SVGSVGElement> => ({
    grave: stateMark(doc, 'grave'),
    pinned: stateMark(doc, 'pinned'),
    candlelight: stateMark(doc, 'candlelight'),
    named: stateMark(doc, 'named'),
  });
  const lineMarks = marks();
  const tagMarks = marks();

  // ----- bottom bar
  const bottom = el(doc, 'div', 'gw-bottom');
  const life = makeOrb(doc, 'life', 'Life');
  const guard = makeOrb(doc, 'guard', 'Guard');
  const mid = el(doc, 'div', 'gw-mid');
  const levelEl = el(doc, 'div', 'gw-level', 'Level 1');
  const slotsEl = el(doc, 'div', 'gw-slots');
  const slots: SlotEls[] = [];
  const makeSlot = (className: string): SlotEls => {
    const s = el(doc, 'div', className);
    const glyph = glyphBox(doc, emptyGlyph(doc));
    const cd = el(doc, 'i', 'gw-cd');
    const { row, pips } = pipsRow(doc, MAX_PIPS);
    s.append(glyph, cd, row);
    setPips(pips, 0, MAX_PIPS, false);
    return { root: s, glyph, cd, pips, id: null, rank: -1, oath: null, cdq: -1 };
  };
  for (let i = 0; i < SLOT_COUNT; i++) {
    const s = makeSlot('gw-slot');
    slotsEl.append(s.root);
    slots.push(s);
  }
  // The vow (Ossuary Choir) stands beside the six in a slot of its own, once it is earned.
  const vowSlot = makeSlot('gw-slot gw-vowslot');
  const vowWrap = el(doc, 'div', 'gw-vow');
  vowWrap.append(vowSlot.root, el(doc, 'small', '', 'Vow'));
  vowWrap.hidden = true;
  let vowShown = false;
  const slotRow = el(doc, 'div', 'gw-slotrow');
  slotRow.append(slotsEl, vowWrap);
  const xp = el(doc, 'div', 'gw-xp');
  xp.setAttribute('role', 'meter');
  xp.setAttribute('aria-label', 'Experience');
  const xpFill = el(doc, 'i');
  xp.append(xpFill);
  mid.append(levelEl, slotRow, xp);
  bottom.append(life.wrap, mid, guard.wrap);

  // ----- hurt
  const hurt = el(doc, 'div', 'gw-hurt');
  const hurtNums: HTMLElement[] = [];
  const hurtWords: HTMLElement[] = [];
  const hurtFigures: HTMLElement[] = [];
  for (let i = 0; i < 3; i++) {
    const n = el(doc, 'div', 'gw-hurtnum');
    const figure = el(doc, 'b');
    const word = el(doc, 'small');
    n.append(figure, word);
    hurtNums.push(n);
    hurtFigures.push(figure);
    hurtWords.push(word);
  }
  let hurtNext = 0;

  root.append(hurt, top, line, tag, bottom, ...hurtNums);
  host.append(root);

  // ----- floats
  let cam: AnchorCamera | null = null;
  const camFn = () => cam as AnchorCamera;
  const floats = ctx.ui.floats(camFn, { max: 48, life: 0.8 });
  const at = new Float32Array(3);

  // ----- caches
  let lastNow = -1;
  let clockSec = -1;
  let clockLate = false;
  let level = -1;
  let xpq = -1;
  let kills = -1;
  let bossName: string | null = null;
  let bossIsBoss = false;
  let bossq = -1;
  let raged = false;
  let lowHp = false;
  let hpShown = -1;
  let hpMaxShown = -1;

  function setOrb(o: ReturnType<typeof makeOrb>, v: number): void {
    const q = quantize(v, BAR_STEPS);
    if (q === o.q) return;
    o.q = q;
    o.fill.style.setProperty('--v', BAR[q]!);
    o.trail.style.setProperty('--v', BAR[q]!);
    o.orb.setAttribute('aria-valuenow', numStr((q * 100) / BAR_STEPS));
  }

  /** Returns false when a line that matters more is still up. */
  function showLine(
    small: string,
    big: string,
    tone: 'gold' | 'bone' | 'dread',
    pri: number,
    seconds: number = LINE_SECONDS,
    state: StateId | null = null,
  ): boolean {
    if (lineLeft > 0 && pri < linePriority) return false;
    lineSmall.textContent = small;
    lineText.textContent = big;
    if (state !== lineState) {
      lineState = state;
      lineMark.hidden = state === null;
      if (state) lineMark.replaceChildren(lineMarks[state]);
    }
    line.dataset.tone = tone;
    flag(line, 'show', true);
    lineLeft = seconds;
    linePriority = pri;
    // The big line and the small chain name share a place: the line wins.
    hideTag();
    return true;
  }

  function hideTag(): void {
    if (tagLeft <= 0) return;
    tagLeft = 0;
    flag(tag, 'show', false);
  }

  /** A chain that has fired before: its name, small, if the HUD has been quiet long enough. */
  function showTag(index: number, name: string, state: StateId | null): void {
    if (lineLeft > 0 || ran < tagNextAt || ran < chainNextAt[index]!) return;
    tagNextAt = ran + TAG_GAP;
    chainNextAt[index] = ran + TAG_REPEAT;
    if (name !== tagName) {
      tagName = name;
      tagText.textContent = name;
    }
    if (state !== tagState) {
      tagState = state;
      tagMark.hidden = state === null;
      if (state) {
        tagMark.replaceChildren(tagMarks[state]);
        tag.style.setProperty('--c', STATE_COLOR[state]);
      }
    }
    flag(tag, 'show', true);
    tagLeft = TAG_SECONDS;
  }

  function hurtFlash(amount: number, attack: HurtAttack): void {
    const n = hurtNums[hurtNext]!;
    hurtFigures[hurtNext]!.textContent = minusStr(amount);
    // A blow that was drawn on the ground first is named, so you know which shape hit you.
    const word = ATTACK_WORD[attack];
    const w = hurtWords[hurtNext]!;
    if (w.textContent !== word) w.textContent = word;
    hurtNext = (hurtNext + 1) % hurtNums.length;
    const dx = (hurtNext - 1) * 26;
    if (typeof n.animate === 'function') {
      n.animate(
        [
          { opacity: 1, transform: `translate(calc(-50% + ${dx}px), 0) scale(1.25)` },
          { opacity: 1, transform: `translate(calc(-50% + ${dx}px), -10px) scale(1)`, offset: 0.2 },
          { opacity: 0, transform: `translate(calc(-50% + ${dx}px), -42px) scale(1)` },
        ],
        { duration: 900, easing: 'ease-out' },
      );
      const strong = share.config.reducedFlashes ? 0.25 : 0.7;
      hurt.animate([{ opacity: strong }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
    }
  }

  function setRage(on: boolean): void {
    if (raged === on) return;
    raged = on;
    flag(plate, 'rage', on);
    if (bossIsBoss) plateKicker.textContent = on ? 'Enraged' : 'Boss';
  }

  function setSlot(
    s: SlotEls,
    id: SkillId | null,
    rank: number,
    oath: string | null,
    cd01: number,
  ) {
    if (s.id !== id) {
      s.id = id;
      s.glyph.replaceChildren(id ? skillGlyph(doc, id) : emptyGlyph(doc));
      flag(s.root, 'filled', id !== null);
      const data = id ? SKILLS[id] : undefined;
      if (data) s.root.dataset.school = data.school;
      else delete s.root.dataset.school;
      s.root.title = id ? skillName(id) : 'Empty slot';
      s.rank = -1;
    }
    if (s.rank !== rank || s.oath !== oath) {
      s.rank = rank;
      s.oath = oath;
      setPips(s.pips, id ? rank : 0, id ? skillMaxRank(id) : MAX_PIPS, oath !== null);
      flag(s.root, 'oath', oath !== null);
    }
    const q = id ? quantize(cd01, CD_STEPS) : 0;
    if (q !== s.cdq) {
      s.cdq = q;
      s.cd.style.setProperty('--cd', CD[q]!);
    }
  }

  function setKeep(c: ChipEls, id: KeepsakeId | null, rank: number) {
    if (c.id !== id) {
      c.id = id;
      c.glyph.replaceChildren(id ? keepsakeGlyph(doc, id) : emptyGlyph(doc));
      flag(c.root, 'empty', id === null);
      flag(c.root, 'on', id !== null);
      c.rank = -1;
    }
    if (c.rank !== rank) {
      c.rank = rank;
      setPips(c.pips, id ? rank : 0, 3, false);
      c.root.title = id ? `${keepsakeName(id)}: ${keepsakeText(id, rank)}` : 'Empty keepsake slot';
    }
  }

  function setRites(rites: readonly RiteId[]) {
    // Compare ids, not just the count: a new night can carry a different rite in the same place.
    let same = rites.length === riteIds.length;
    for (let i = 0; same && i < rites.length; i++) same = rites[i] === riteIds[i];
    if (same) return;
    riteIds.length = 0;
    riteLine.replaceChildren();
    for (const r of rites) {
      riteIds.push(r);
      const entry = el(doc, 'span');
      const i = el(doc, 'i');
      i.append(riteGlyph(doc, r));
      entry.append(i, doc.createTextNode(riteCopy(r).name));
      entry.title = riteCopy(r).rule;
      riteLine.append(entry);
    }
    riteLine.hidden = rites.length === 0;
  }

  const view: HudView = {
    root,
    update(hud, camera) {
      cam = camera;
      share.hud = hud;
      share.counts = null;
      const now = typeof performance !== 'undefined' ? performance.now() : 0;
      const dt = lastNow < 0 ? 0 : Math.max(0, Math.min(0.1, (now - lastNow) / 1000));
      lastNow = now;

      // Clock.
      const left = hud.dawnAt - hud.time;
      const late = left <= 0;
      const sec = late ? Math.floor(-left) : Math.ceil(left);
      if (late !== clockLate) {
        clockLate = late;
        clockLabel.textContent = late ? 'Past dawn' : 'Dawn in';
        flag(clockEl, 'late', late);
        clockSec = -1;
      }
      if (sec !== clockSec) {
        clockSec = sec;
        clockTime.textContent = late ? `+${clock(sec)}` : clock(sec);
      }

      if (hud.level !== level) {
        if (level > 0 && hud.level > level) {
          flag(levelEl, 'pulse', false);
          void levelEl.offsetWidth;
          flag(levelEl, 'pulse', true);
        }
        level = hud.level;
        levelEl.textContent = `Level ${numStr(level)}`;
      }
      const xq = quantize(hud.xp01, BAR_STEPS);
      if (xq !== xpq) {
        xpq = xq;
        xpFill.style.setProperty('--v', BAR[xq]!);
      }
      if (hud.kills !== kills) {
        kills = hud.kills;
        killsNum.textContent = numStr(kills);
      }
      setOrb(life, hud.hp01);
      setOrb(guard, hud.guard01);
      // Life as a figure: rounded up, so it never reads 0 while you still stand.
      const hp = hud.hp > 0 ? Math.ceil(hud.hp) : 0;
      if (hp !== hpShown) {
        hpShown = hp;
        life.num.textContent = numStr(hp);
      }
      const hpMax = Math.round(hud.hpMax);
      if (hpMax !== hpMaxShown) {
        hpMaxShown = hpMax;
        life.max.textContent = `of ${numStr(hpMax)}`;
      }
      const low = hud.hp01 > 0 && hud.hp01 < 0.3;
      if (low !== lowHp) {
        lowHp = low;
        flag(life.wrap, 'low', low);
      }

      // The six in order; the vow is not one of them, wherever it sits in the list.
      let at = 0;
      let vow = false;
      for (let i = 0; i < hud.slots.length; i++) {
        const v = hud.slots[i]!;
        if (isVow(v.id)) {
          vow = true;
          setSlot(vowSlot, v.id, v.rank, v.oath, v.cooldown01);
        } else if (at < SLOT_COUNT) {
          setSlot(slots[at++]!, v.id, v.rank, v.oath, v.cooldown01);
        }
      }
      for (; at < SLOT_COUNT; at++) setSlot(slots[at]!, null, 0, null, 0);
      if (vow !== vowShown) {
        vowShown = vow;
        vowWrap.hidden = !vow;
        if (!vow) setSlot(vowSlot, null, 0, null, 0);
      }
      for (let i = 0; i < KEEP_COUNT; i++) {
        const k = hud.keepsakes[i];
        setKeep(keeps[i]!, k ? k.id : null, k ? k.rank : 0);
      }
      for (let i = 0; i < GEAR_SLOTS.length; i++) {
        const slot = GEAR_SLOTS[i]!;
        const g = gears.get(slot)!;
        const id = hud.gear[slot] ?? null;
        if (g.id !== id) {
          g.id = id;
          flag(g.root, 'empty', id === null);
          flag(g.root, 'on', id !== null);
          g.root.title = `${SLOT_NAME[slot]}: ${id ? gearName(id) : 'empty'}`;
        }
      }
      setRites(hud.rites);

      // Plate.
      const boss = hud.boss;
      const name = boss ? boss.name : null;
      const isBoss = boss?.boss === true;
      if (name !== bossName || isBoss !== bossIsBoss) {
        bossName = name;
        bossIsBoss = isBoss;
        plate.hidden = name === null;
        flag(root, 'plate', name !== null);
        if (name !== null) plateName.textContent = name;
        flag(plate, 'boss', isBoss);
        if (!isBoss) setRage(false);
        else plateKicker.textContent = raged ? 'Enraged' : 'Boss';
        if (!isBoss) plateKicker.textContent = 'Elite';
        bossq = -1;
      }
      if (boss) {
        const q = quantize(boss.hp01, BAR_STEPS);
        if (q !== bossq) {
          bossq = q;
          plateFill.style.setProperty('--v', BAR[q]!);
          plateTrail.style.setProperty('--v', BAR[q]!);
        }
      }

      ran += dt;
      if (lineLeft > 0) {
        lineLeft -= dt;
        if (lineLeft <= 0) {
          flag(line, 'show', false);
          linePriority = 0;
        }
      }
      if (tagLeft > 0) {
        tagLeft -= dt;
        if (tagLeft <= 0) flag(tag, 'show', false);
      }
      floats.update(dt);
    },

    onEvents(events, count, camera) {
      cam = camera;
      const numbers = share.config.damageNumbers !== false;
      let spawned = 0;
      for (let i = 0; i < count; i++) {
        const e = events[i]!;
        switch (e.type) {
          case 'hit':
            if (!numbers || e.amount <= 0) break;
            if (spawned >= FLOATS_PER_FRAME && !e.crit) break;
            spawned++;
            at[0] = e.x;
            at[1] = 1.5;
            at[2] = e.z;
            floats.spawn(numStr(e.amount), at, e.crit ? CRIT_FLOAT : HIT_FLOAT);
            break;
          case 'hurt':
            if (e.amount > 0) hurtFlash(e.amount, e.attack);
            break;
          case 'chain': {
            // The name and the state it passes through come from the chain table.
            const c = chainCopy(e.chainId);
            const chainName = c ? c.name : e.name;
            if (!share.chains.has(e.chainId)) share.chains.set(e.chainId, chainName);
            const index = c ? c.index : CHAIN_COUNT;
            if (e.first) {
              const up = showLine(
                'New chain',
                chainName,
                'gold',
                2,
                FIRST_CHAIN_SECONDS,
                c ? c.state : null,
              );
              if (up) chainNextAt[index] = ran + TAG_REPEAT;
            } else {
              showTag(index, chainName, c ? c.state : null);
            }
            break;
          }
          case 'elite-rise':
            showLine('An elite rises', eliteName(e.kind), 'dread', 1);
            break;
          case 'boss':
            if (e.phase === 'rise') {
              setRage(false);
              showLine('Dawn breaks', 'The Bell-Eater wakes', 'dread', 3, 4);
            } else if (e.phase === 'rage') {
              // Said once: the sim sends `rage` once, and a repeat is ignored here too.
              if (raged) break;
              setRage(true);
              showLine(
                'The Bell-Eater is enraged',
                'It strikes faster and slams three times',
                'dread',
                3,
                4.5,
              );
            } else {
              setRage(false);
              showLine('The Bell-Eater falls', 'The night is yours', 'gold', 3, 4);
            }
            break;
          case 'union':
            showLine('Union', skillName(e.skill), 'gold', 2);
            break;
          case 'vow':
            showLine(
              'Vow earned',
              `${skillName(e.skill === VOW_SKILL ? VOW_SKILL : e.skill)} takes its own slot`,
              'gold',
              2,
            );
            break;
          default:
            break;
        }
      }
    },

    show() {
      root.hidden = false;
    },
    hide() {
      root.hidden = true;
    },
    dispose() {
      floats.dispose();
      root.remove();
    },
    refresh() {
      pauseBtn.hidden = !share.config.onPause;
      if (share.config.damageNumbers === false) floats.clear();
    },
  };
  view.refresh();
  return view;
}

const MINUS: string[] = [];

/** "-23", cached for the usual range so a hurt allocates nothing. */
function minusStr(n: number): string {
  const i = Math.max(0, Math.round(n));
  if (i >= 1000) return `-${i}`;
  let v = MINUS[i];
  if (v === undefined) {
    v = `-${i}`;
    MINUS[i] = v;
  }
  return v;
}
