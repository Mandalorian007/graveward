/**
 * Builders for the shell's screens: title, pause and settings. Each returns a `PanelView`
 * (element, key handler, first focus); push it with `showPanel` (index.ts) or put
 * `view.element` in your own stack entry with `chrome: 'none'`.
 */
import type { RunHud } from '../rules/types';
import { buildOf, clock, STATE_HELP, STATE_ORDER } from './copy';
import { el } from './dom';
import { buildList, type PanelView, stateChip } from './panels';
import { ensureUiStyles } from './style';

/** The pause menu's line on the places the edge arrows point to (`pointer.ts`). */
export const PLACES_LINE =
  'They point to places that help when you walk to them. The Font heals you when you are hurt. ' +
  'The Pyre burns an elite near you. The Storm shrine throws lightning at the dead around you.';

function button(
  doc: Document,
  label: string,
  onClick: () => void,
  primary = false,
): HTMLButtonElement {
  const b = el(doc, 'button', 'gw-btn', label);
  b.type = 'button';
  if (primary) b.dataset.primary = '';
  b.addEventListener('click', onClick);
  return b;
}

/** The way into the codex, from the title and from pause. */
function codexButton(doc: Document, onClick: () => void): HTMLButtonElement {
  const b = button(doc, 'Codex', onClick);
  b.dataset.action = 'codex';
  return b;
}

function sheet(doc: Document, kind: string): { root: HTMLElement; body: HTMLElement } {
  ensureUiStyles(doc);
  const root = el(doc, 'div', 'gw-root gw-panel');
  root.dataset.panel = kind;
  const body = el(doc, 'div', 'gw-sheet gw-panel');
  root.append(body);
  return { root, body };
}

// ------------------------------------------------------------------------ title

export interface TitleOptions {
  onBegin: () => void;
  onSettings: () => void;
  /** Opens the codex. The button is only there when this is given. */
  onCodex?: () => void;
  /** Shown small under the menu, e.g. "v0.1.0". */
  version?: string;
  /** The best night so far, from the save store; omit or null before the first night. */
  best?: { time: number; level: number; won: boolean } | null;
  /** The Ossuary's door: shown when given, with the remembrance in hand beside it. */
  ossuary?: { remembrance: number; onOpen: () => void } | null;
  /** Opens the daily night's setup. `note` sits beside it (the streak). Shown when given. */
  daily?: { note: string; onOpen: () => void } | null;
  /** Opens the practice yard's setup. Shown when given. */
  onPractice?: () => void;
  /** Stormwatch's Link Discord entry (stormwatch/ui.ts), last in the menu. Absent while off. */
  discord?: HTMLElement | null;
  doc?: Document;
}

export function titlePanel(o: TitleOptions): PanelView {
  const doc = o.doc ?? document;
  const { root, body } = sheet(doc, 'title');
  body.append(el(doc, 'h1', 'gw-title-word', 'Graveward'));
  body.append(
    el(
      doc,
      'p',
      'gw-lede',
      'One night in a graveyard. Your skills cast themselves. You only move.',
    ),
  );
  if (o.best) {
    body.append(
      el(
        doc,
        'p',
        'gw-hint',
        `Best night: ${o.best.won ? 'saw the dawn' : 'fell'} at ${clock(o.best.time)}, level ${o.best.level}`,
      ),
    );
  }
  const menu = el(doc, 'div', 'gw-menu');
  const begin = button(doc, 'Begin the night', o.onBegin, true);
  menu.append(begin);
  if (o.daily) {
    const daily = button(doc, 'Daily night', o.daily.onOpen);
    daily.dataset.action = 'daily';
    if (o.daily.note) daily.append(el(doc, 'span', 'gw-count', o.daily.note));
    menu.append(daily);
  }
  if (o.onPractice) {
    const yard = button(doc, 'Practice yard', o.onPractice);
    yard.dataset.action = 'practice';
    menu.append(yard);
  }
  if (o.ossuary) {
    const door = button(doc, 'The Ossuary', o.ossuary.onOpen);
    door.dataset.action = 'ossuary';
    const count = el(doc, 'span', 'gw-count', `${o.ossuary.remembrance} remembrance`);
    count.dataset.ossuaryCount = '';
    door.append(count);
    menu.append(door);
  }
  if (o.onCodex) menu.append(codexButton(doc, o.onCodex));
  menu.append(button(doc, 'Settings', o.onSettings));
  if (o.discord) menu.append(o.discord);
  body.append(menu);
  body.append(el(doc, 'p', 'gw-hint', 'Move with WASD, the arrow keys, a stick or a finger.'));
  if (o.version) body.append(el(doc, 'span', 'gw-version', o.version));
  return { element: root, focus: begin, key: () => false };
}

// ------------------------------------------------------------------------ pause

export interface PauseOptions {
  onResume: () => void;
  onSettings: () => void;
  /** Opens the codex over the paused night. The button is only there when this is given. */
  onCodex?: () => void;
  /** Ends the night as a loss. The button asks once more before it calls this. */
  onGiveUp: () => void;
  /** The current HUD model: a one-line summary and the build, by name. */
  hud?: RunHud | null;
  doc?: Document;
}

export function pausePanel(o: PauseOptions): PanelView {
  const doc = o.doc ?? document;
  const { root, body } = sheet(doc, 'pause');
  // Like the dusk step: the night held still under a dark veil, lettering and no box.
  root.dataset.veil = '';
  body.append(el(doc, 'div', 'gw-dusk-kicker', 'The night waits'));
  body.append(el(doc, 'h2', 'gw-banner', 'Paused'));
  if (o.hud) {
    const left = o.hud.dawnAt - o.hud.time;
    const stats = el(doc, 'div', 'gw-stats');
    const stat = (value: string, label: string) => {
      const s = el(doc, 'div', 'gw-stat');
      s.append(el(doc, 'b', '', value), el(doc, 'small', '', label));
      stats.append(s);
    };
    stat(
      left > 0 ? clock(Math.ceil(left)) : `+${clock(Math.floor(-left))}`,
      left > 0 ? 'Dawn in' : 'Past dawn',
    );
    stat(String(o.hud.level), 'Level');
    stat(String(o.hud.kills), 'Slain');
    body.append(stats);
  }
  // The one place that names everything the HUD shows as icons, and says what the marks mean.
  const cols = el(doc, 'div', 'gw-cols');
  if (o.hud && o.hud.slots.length > 0) {
    const col = el(doc, 'div', 'gw-col');
    col.append(el(doc, 'div', 'gw-section', 'Your build'), buildList(doc, buildOf(o.hud)));
    cols.append(col);
  }
  const marks = el(doc, 'div', 'gw-col');
  marks.append(el(doc, 'div', 'gw-section', 'What your skills leave and use'));
  const legend = el(doc, 'div', 'gw-legend');
  for (const id of STATE_ORDER) {
    const row = el(doc, 'div', 'gw-legend-row');
    row.append(stateChip(doc, id), el(doc, 'span', '', STATE_HELP[id]));
    legend.append(row);
  }
  marks.append(legend);
  cols.append(marks);
  body.append(cols);
  const tips = el(doc, 'p', 'gw-tips');
  tips.append(
    el(doc, 'b', '', 'Chains.'),
    ' A skill that uses a mark hits harder where another skill leaves it. ',
    el(doc, 'b', '', 'Guard.'),
    ' Iron skills grant it: the more of the dead stand close to you, the less each hit hurts.',
  );
  body.append(tips);
  // The arrows at the edge of the night name places; this is where they are explained in full.
  const places = el(doc, 'p', 'gw-tips');
  places.dataset.tips = 'places';
  places.append(el(doc, 'b', '', 'Arrows at the edge.'), ` ${PLACES_LINE}`);
  body.append(places);
  const menu = el(doc, 'div', 'gw-actions');
  const resume = button(doc, 'Resume', o.onResume, true);
  let armed = false;
  const giveUp = button(doc, 'Give up the night', () => {
    if (armed) {
      o.onGiveUp();
      return;
    }
    armed = true;
    giveUp.textContent = 'Give up? Press again';
  });
  giveUp.dataset.action = 'give-up';
  menu.append(resume);
  if (o.onCodex) menu.append(codexButton(doc, o.onCodex));
  menu.append(button(doc, 'Settings', o.onSettings), giveUp);
  body.append(menu);
  return {
    element: root,
    focus: resume,
    key(code) {
      if (code === 'Escape' || code === 'KeyP') {
        o.onResume();
        return true;
      }
      return false;
    },
  };
}

// --------------------------------------------------------------------- settings

export interface SettingsValues {
  /** 0..1 */
  master: number;
  music: number;
  sfx: number;
  /** Screen shake, 0..1. */
  shake: number;
  damageNumbers: boolean;
  reducedFlashes: boolean;
  /** Lower the picture's detail while frames run late. */
  adaptive: boolean;
}

export interface SettingsOptions {
  values: SettingsValues;
  /** False when the save store cannot persist (private mode): the panel says so. */
  persistent: boolean;
  onChange: (patch: Partial<SettingsValues>) => void;
  onBack: () => void;
  /** Stormwatch's Discord section (stormwatch/ui.ts), under the others. Absent while off. */
  discord?: HTMLElement | null;
  doc?: Document;
}

type Num = 'master' | 'music' | 'sfx' | 'shake';
type Bool = 'damageNumbers' | 'reducedFlashes' | 'adaptive';

export function settingsPanel(o: SettingsOptions): PanelView {
  const doc = o.doc ?? document;
  const { root, body } = sheet(doc, 'settings');
  root.dataset.veil = '';
  body.append(el(doc, 'h2', 'gw-banner', 'Settings'));
  const groups = el(doc, 'div', 'gw-cols');
  let list = el(doc, 'div', 'gw-col gw-fields');
  const group = (title: string) => {
    list = el(doc, 'div', 'gw-col gw-fields');
    list.append(el(doc, 'div', 'gw-section', title));
    groups.append(list);
  };
  let first: HTMLElement | null = null;

  const range = (key: Num, label: string) => {
    const row = el(doc, 'div', 'gw-field');
    const id = `gw-set-${key}`;
    const lab = el(doc, 'label', '', label);
    lab.htmlFor = id;
    const wrap = el(doc, 'span');
    const input = el(doc, 'input');
    input.type = 'range';
    input.id = id;
    input.min = '0';
    input.max = '100';
    input.step = '5';
    input.value = String(Math.round(o.values[key] * 100));
    const out = el(doc, 'output', '', `${input.value}%`);
    input.style.setProperty('--p', `${input.value}%`);
    input.addEventListener('input', () => {
      out.textContent = `${input.value}%`;
      input.style.setProperty('--p', `${input.value}%`);
      o.onChange({ [key]: Number(input.value) / 100 } as Partial<SettingsValues>);
    });
    wrap.append(input, out);
    row.append(lab, wrap);
    list.append(row);
    first ??= input;
  };
  const check = (key: Bool, label: string) => {
    const row = el(doc, 'div', 'gw-field');
    const id = `gw-set-${key}`;
    const lab = el(doc, 'label', '', label);
    lab.htmlFor = id;
    const input = el(doc, 'input');
    input.type = 'checkbox';
    input.id = id;
    input.checked = o.values[key];
    input.addEventListener('change', () => {
      o.onChange({ [key]: input.checked } as Partial<SettingsValues>);
    });
    row.append(lab, input);
    list.append(row);
  };
  group('Sound');
  range('master', 'Volume');
  range('music', 'Music');
  range('sfx', 'Sounds');
  group('Screen');
  range('shake', 'Screen shake');
  check('damageNumbers', 'Damage numbers');
  check('reducedFlashes', 'Fewer flashes');
  check('adaptive', 'Lower detail when slow');
  body.append(groups);
  // Discord sits under the first (shortest) column, so the panel stays the same height.
  if (o.discord) (groups.firstElementChild ?? body).append(o.discord);
  if (!o.persistent) {
    body.append(el(doc, 'p', 'gw-hint', 'This browser will not keep these after you close it.'));
  }
  const back = button(doc, 'Back', o.onBack, true);
  const actions = el(doc, 'div', 'gw-actions');
  actions.append(back);
  body.append(actions);
  return {
    element: root,
    focus: first ?? back,
    key(code) {
      if (code === 'Escape') {
        o.onBack();
        return true;
      }
      return false;
    },
  };
}
