/**
 * The first night's three prompts, one at a time, low over the yard: "Move" (until you do),
 * "Your skills cast themselves" (when one fires) and what a chain is (after your first kill).
 * Each is one line and goes away by itself. They run on the night's own clock, so they wait
 * while a panel is open, and they play once per session (`UiShared.taught`).
 *
 * Nothing here runs once the prompts are done: `update` returns at its first test.
 */
import { SKILLS } from '../content/skills';
import type { RunHud, StateId } from '../rules/types';
import { STATE_COLOR } from '../rules/types';
import { STATE_NAME, skillName } from './copy';
import { el, flag } from './dom';
import { stateMark } from './glyphs';
import type { UiShared } from './shared';

type Step = 'wait-move' | 'move' | 'wait-cast' | 'cast' | 'wait-chain' | 'chain' | 'done';

/** A night that is already this old when the HUD first sees it is not a first night. */
const FRESH_SECONDS = 5;
const MOVE_AT = 0.8;
const MOVE_MAX = 10;
const MOVE_MIN = 1.6;
const MOVED_FOR = 0.9;
const CAST_SECONDS = 4.5;
const CHAIN_SECONDS = 6.5;
const GAP = 1.1;

export interface TeachView {
  readonly root: HTMLElement;
  /** `gdt`: night seconds since the last call. `moved`: the view moved this frame. */
  update(gdt: number, hud: RunHud, moved: boolean): void;
  /** A skill cast. */
  cast(): void;
  /** A chain fired: the HUD's own "New chain" line teaches it, so the third prompt is dropped. */
  chain(): void;
  /** The step showing now, or null. */
  readonly showing: 'move' | 'cast' | 'chain' | null;
}

function cap(doc: Document, text: string): HTMLElement {
  return el(doc, 'kbd', 'gw-cap', text);
}

export function buildTeach(doc: Document, share: UiShared): TeachView {
  const root = el(doc, 'div', 'gw-teach');
  root.setAttribute('role', 'status');

  // Move: the keys, a stick or a finger, whichever the player is holding (CSS picks one).
  const move = el(doc, 'div', 'gw-teach-step');
  move.dataset.step = 'move';
  const keys = el(doc, 'span', 'gw-teach-how gw-for-keys');
  keys.append(cap(doc, 'W'), cap(doc, 'A'), cap(doc, 'S'), cap(doc, 'D'));
  const pad = el(doc, 'span', 'gw-teach-how gw-for-pad');
  const stick = el(doc, 'i', 'gw-stickcap');
  stick.append(el(doc, 'i'));
  pad.append(stick);
  const touch = el(doc, 'span', 'gw-teach-how gw-for-touch');
  const thumb = el(doc, 'i', 'gw-stickcap');
  thumb.append(el(doc, 'i'));
  touch.append(thumb);
  const moveWords = el(doc, 'span', 'gw-teach-words');
  const moveBig = el(doc, 'b');
  moveBig.append(
    el(doc, 'span', 'gw-for-keys', 'Move'),
    el(doc, 'span', 'gw-for-pad', 'Move with the stick'),
    el(doc, 'span', 'gw-for-touch', 'Drag anywhere to move'),
  );
  moveWords.append(moveBig, el(doc, 'small', '', 'That is all you do.'));
  move.append(keys, pad, touch, moveWords);

  const cast = el(doc, 'div', 'gw-teach-step');
  cast.dataset.step = 'cast';
  const castWords = el(doc, 'span', 'gw-teach-words');
  castWords.append(
    el(doc, 'b', '', 'Your skills cast themselves'),
    el(doc, 'small', '', 'Each slot fills, then fires.'),
  );
  cast.append(castWords, el(doc, 'i', 'gw-teach-arrow'));

  const chain = el(doc, 'div', 'gw-teach-step');
  chain.dataset.step = 'chain';
  const chainWords = el(doc, 'span', 'gw-teach-words');
  const chainBig = el(doc, 'b');
  chainWords.append(
    chainBig,
    el(doc, 'small', '', 'A skill that uses a mark hits harder there. That is a chain.'),
  );
  chain.append(chainWords);

  root.append(move, cast, chain);

  let step: Step = share.taught || share.config.teach === false ? 'done' : 'wait-move';
  let checked = false;
  let t = 0;
  let movedFor = 0;
  let castSeen = false;
  let showing: TeachView['showing'] = null;

  const show = (which: 'move' | 'cast' | 'chain') => {
    showing = which;
    root.dataset.step = which;
    flag(root, 'show', true);
    t = 0;
  };
  const hide = () => {
    showing = null;
    flag(root, 'show', false);
    t = 0;
  };
  const finish = () => {
    step = 'done';
    share.taught = true;
  };

  /** What the first skill leaves, as a sentence with the state's own mark. */
  const fillChain = (hud: RunHud) => {
    const first = hud.slots[0];
    const state: StateId | undefined = first ? SKILLS[first.id]?.leaves[0] : undefined;
    chainBig.replaceChildren();
    if (first && state) {
      const chip = el(doc, 'span', 'gw-state');
      chip.style.setProperty('--c', STATE_COLOR[state]);
      const mark = el(doc, 'i');
      mark.append(stateMark(doc, state));
      chip.append(mark, doc.createTextNode(STATE_NAME[state]));
      chainBig.append(`${skillName(first.id)} leaves `, chip);
    } else {
      chainBig.append('Some skills leave a mark');
    }
  };

  return {
    root,
    get showing() {
      return showing;
    },
    update(gdt, hud, moved) {
      if (step === 'done') return;
      if (!checked) {
        checked = true;
        if (hud.time > FRESH_SECONDS && share.config.teach !== true) {
          step = 'done';
          return;
        }
      }
      if (gdt <= 0) return;
      t += gdt;
      switch (step) {
        case 'wait-move':
          if (moved) movedFor += gdt;
          if (t >= MOVE_AT) {
            step = 'move';
            show('move');
          }
          break;
        case 'move':
          if (moved) movedFor += gdt;
          if ((movedFor >= MOVED_FOR && t >= MOVE_MIN) || t >= MOVE_MAX) {
            hide();
            step = 'wait-cast';
            castSeen = false;
          }
          break;
        case 'wait-cast':
          if (castSeen) {
            step = 'cast';
            show('cast');
          }
          break;
        case 'cast':
          if (t >= CAST_SECONDS) {
            hide();
            step = 'wait-chain';
          }
          break;
        case 'wait-chain':
          if (t >= GAP && hud.kills > 0) {
            fillChain(hud);
            step = 'chain';
            show('chain');
          }
          break;
        case 'chain':
          if (t >= CHAIN_SECONDS) {
            hide();
            finish();
          }
          break;
        default:
          break;
      }
    },
    cast() {
      if (step === 'wait-cast' && t >= GAP) castSeen = true;
    },
    chain() {
      if (step === 'done') return;
      if (step === 'wait-chain') finish();
      else if (step === 'chain') {
        hide();
        finish();
      }
    },
  };
}
