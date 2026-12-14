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
  KeepsakeId,
  RiteId,
  RunEvent,
  RunHud,
  SkillId,
} from '../rules/types';
import {
  clock,
  GEAR_SLOTS,
  gearName,
  keepsakeName,
  keepsakeText,
  riteCopy,
  SLOT_NAME,
  skillMaxRank,
  skillName,
} from './copy';
import { el, flag, fractionTable, numStr, quantize } from './dom';
import { emptyGlyph, gearGlyph, keepsakeGlyph, riteGlyph, skillGlyph } from './glyphs';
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
const SLOT_COUNT = 6;
const KEEP_COUNT = 4;
const MAX_PIPS = 6;
const FLOATS_PER_FRAME = 14;
const LINE_SECONDS = 3.2;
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
  wrap.append(orb, el(doc, 'small', '', label));
  return { wrap, orb, trail, fill, q: -1 };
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
  const plateName = el(doc, 'span');
  const plateBar = el(doc, 'div', 'gw-bar');
  const plateTrail = el(doc, 'i', 'gw-trail');
  const plateFill = el(doc, 'i', 'gw-fill');
  plateBar.append(plateTrail, plateFill);
  plate.append(plateName, plateBar);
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
  line.append(lineSmall, lineBig);
  let lineLeft = 0;
  let linePriority = 0;

  // ----- bottom bar
  const bottom = el(doc, 'div', 'gw-bottom');
  const life = makeOrb(doc, 'life', 'Life');
  const guard = makeOrb(doc, 'guard', 'Guard');
  const mid = el(doc, 'div', 'gw-mid');
  const levelEl = el(doc, 'div', 'gw-level', 'Level 1');
  const slotsEl = el(doc, 'div', 'gw-slots');
  const slots: SlotEls[] = [];
  for (let i = 0; i < SLOT_COUNT; i++) {
    const s = el(doc, 'div', 'gw-slot');
    const glyph = glyphBox(doc, emptyGlyph(doc));
    const cd = el(doc, 'i', 'gw-cd');
    const { row, pips } = pipsRow(doc, MAX_PIPS);
    s.append(glyph, cd, row);
    slotsEl.append(s);
    setPips(pips, 0, MAX_PIPS, false);
    slots.push({ root: s, glyph, cd, pips, id: null, rank: -1, oath: null, cdq: -1 });
  }
  const xp = el(doc, 'div', 'gw-xp');
  xp.setAttribute('role', 'meter');
  xp.setAttribute('aria-label', 'Experience');
  const xpFill = el(doc, 'i');
  xp.append(xpFill);
  mid.append(levelEl, slotsEl, xp);
  bottom.append(life.wrap, mid, guard.wrap);

  // ----- hurt
  const hurt = el(doc, 'div', 'gw-hurt');
  const hurtNums: HTMLElement[] = [];
  for (let i = 0; i < 3; i++) {
    const n = el(doc, 'div', 'gw-hurtnum');
    hurtNums.push(n);
  }
  let hurtNext = 0;

  root.append(hurt, top, line, bottom, ...hurtNums);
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
  let bossq = -1;
  let lowHp = false;

  function setOrb(o: ReturnType<typeof makeOrb>, v: number): void {
    const q = quantize(v, BAR_STEPS);
    if (q === o.q) return;
    o.q = q;
    o.fill.style.setProperty('--v', BAR[q]!);
    o.trail.style.setProperty('--v', BAR[q]!);
    o.orb.setAttribute('aria-valuenow', numStr((q * 100) / BAR_STEPS));
  }

  function showLine(small: string, big: string, tone: 'gold' | 'bone' | 'dread', pri: number) {
    if (lineLeft > 0 && pri < linePriority) return;
    lineSmall.textContent = small;
    lineBig.textContent = big;
    line.dataset.tone = tone;
    flag(line, 'show', true);
    lineLeft = LINE_SECONDS;
    linePriority = pri;
  }

  function hurtFlash(amount: number): void {
    const n = hurtNums[hurtNext]!;
    hurtNext = (hurtNext + 1) % hurtNums.length;
    n.textContent = `-${numStr(amount)}`;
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
      const dt = lastNow < 0 ? 0 : Math.min(0.1, (now - lastNow) / 1000);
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
      const low = hud.hp01 > 0 && hud.hp01 < 0.3;
      if (low !== lowHp) {
        lowHp = low;
        flag(life.wrap, 'low', low);
      }

      for (let i = 0; i < SLOT_COUNT; i++) {
        const v = hud.slots[i];
        setSlot(slots[i]!, v ? v.id : null, v ? v.rank : 0, v?.oath ?? null, v ? v.cooldown01 : 0);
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
      if (name !== bossName) {
        bossName = name;
        plate.hidden = name === null;
        if (name !== null) plateName.textContent = name;
        flag(plate, 'boss', name?.toLowerCase().includes('bell') === true);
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

      if (lineLeft > 0) {
        lineLeft -= dt;
        if (lineLeft <= 0) {
          flag(line, 'show', false);
          linePriority = 0;
        }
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
            if (e.amount > 0) hurtFlash(e.amount);
            break;
          case 'chain':
            if (!share.chains.has(e.chainId)) share.chains.set(e.chainId, e.name);
            if (e.first) showLine('New chain', e.name, 'gold', 2);
            break;
          case 'elite-rise':
            showLine('An elite rises', eliteName(e.kind), 'dread', 1);
            break;
          case 'boss':
            if (e.phase === 'rise') showLine('Dawn breaks', 'The Bell-Eater wakes', 'dread', 3);
            else showLine('The Bell-Eater falls', 'The night is yours', 'gold', 3);
            break;
          case 'union':
            showLine('Union', skillName(e.skill), 'gold', 2);
            break;
          case 'vow':
            showLine('Vow taken', skillName(e.skill), 'gold', 2);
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

function eliteName(kind: string): string {
  switch (kind) {
    case 'grave-knight':
      return 'A Grave Knight';
    case 'brute':
      return 'A Brute';
    case 'wraith':
      return 'A Wraith';
    case 'bell-eater':
      return 'The Bell-Eater';
    default:
      return 'Something old';
  }
}
