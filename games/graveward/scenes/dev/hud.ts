/**
 * Dev gallery for the hud lane (`?scene=hud`): a fake, animating night HUD and every panel with
 * realistic fake data. Keys (with no panel open):
 *   1 level-up (chains)   2 level-up (ranks, Oath, keepsake)   3 reliquary with a union
 *   4 rite   5 dawn   6 end (won)   7 end (fell)   8 title   9 pause   0 settings
 *   C first chain line   E elite plate on/off   K boss rises   H hurt   N damage numbers on/off
 * `&panel=<levelup|levelup2|reliquary|rite|dawn|won|fell|title|pause|settings>` opens one at load,
 * `&t=<seconds>` sets the clock, `&low=1` shows low life. Never ships (dev glob only).
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import type { GwCtx } from '../../game/ctx';
import type { Card, Choice, Pending, RunEvent, RunHud, RunResult } from '../../rules/types';
import type { PanelCtx } from '../../ui';
import {
  configureUi,
  createHud,
  openChoice,
  pausePanel,
  type SettingsValues,
  settingsPanel,
  showPanel,
  titlePanel,
} from '../../ui';

const CHAIN_CARDS: Card[] = [
  { id: 'skill:hearse-wheel', kind: 'skill', skill: 'hearse-wheel', chainsWith: ['coffin-nails'] },
  {
    id: 'skill:vigil-candles',
    kind: 'skill',
    skill: 'vigil-candles',
    chainsWith: ['gravediggers-arc', 'passing-bell'],
  },
  { id: 'skill:last-words', kind: 'skill', skill: 'last-words', chainsWith: [] },
];

const MIXED_CARDS: Card[] = [
  { id: 'rank:coffin-nails:4', kind: 'rank', skill: 'coffin-nails', rank: 4, chainsWith: [] },
  { id: 'oath:pallbearers:oath', kind: 'oath', skill: 'pallbearers', chainsWith: [] },
  { id: 'keep:spare-nails', kind: 'keepsake', keepsake: 'spare-nails', chainsWith: [] },
];

function fakeHud(t: number): RunHud {
  return {
    time: t,
    dawnAt: 600,
    level: 7,
    xp01: 0.35,
    kills: 412,
    hp01: 0.72,
    guard01: 0.4,
    slots: [
      { id: 'gravediggers-arc', rank: 4, oath: null, cooldown01: 0 },
      { id: 'coffin-nails', rank: 3, oath: null, cooldown01: 0 },
      { id: 'passing-bell', rank: 2, oath: null, cooldown01: 0 },
      { id: 'pallbearers', rank: 6, oath: 'oath', cooldown01: 0 },
      { id: 'murder-of-ravens', rank: 1, oath: null, cooldown01: 0 },
    ],
    keepsakes: [
      { id: 'whetstone', rank: 2 },
      { id: 'black-ribbon', rank: 1 },
    ],
    gear: { weapon: 'long-spade', boots: 'pallbearers-tread' },
    rites: ['salt'],
    rerolls: 2,
    banishes: 1,
    boss: null,
  };
}

function fakeResult(won: boolean): RunResult {
  return {
    won,
    time: won ? 623 : 431,
    level: won ? 21 : 14,
    kills: won ? 3870 : 1912,
    build: {
      classId: 'warden',
      skills: [
        { id: 'gravediggers-arc', rank: 6, oath: 'oath', endless: 0 },
        { id: 'coffin-nails', rank: 5, oath: null, endless: 0 },
        { id: 'hearse-wheel', rank: 4, oath: null, endless: 0 },
        { id: 'vigil-candles', rank: 6, oath: 'awakened', endless: 0 },
        { id: 'passing-bell', rank: 3, oath: null, endless: 0 },
        { id: 'grasping-plot', rank: 2, oath: null, endless: 0 },
      ],
      keepsakes: [
        { id: 'whetstone', rank: 3 },
        { id: 'tallow', rank: 2 },
        { id: 'spare-nails', rank: 1 },
      ],
      gear: { weapon: 'long-spade', armor: 'mourning-plate', relic: 'bell-ringers-rope' },
      rites: ['salt', 'mourning'],
      rerolls: 0,
      banishes: 0,
      banished: [],
    },
    chainsSeen: won ? ['nail-wheel', 'grave-candle', 'bell-candle'] : ['nail-wheel'],
  };
}

const PENDING: Record<string, Pending> = {
  levelup: { kind: 'level-up', cards: CHAIN_CARDS },
  levelup2: { kind: 'level-up', cards: MIXED_CARDS },
  reliquary: {
    kind: 'reliquary',
    items: ['veiled-helm', 'bell-ringers-rope'],
    union: 'funeral-march',
  },
  rite: { kind: 'rite', rites: ['salt', 'open-gate', 'mourning'] },
  dawn: { kind: 'dawn', nextExitAt: 900 },
  won: { kind: 'ended', result: fakeResult(true) },
  fell: { kind: 'ended', result: fakeResult(false) },
};

const KEY_PANEL: Record<string, string> = {
  Digit1: 'levelup',
  Digit2: 'levelup2',
  Digit3: 'reliquary',
  Digit4: 'rite',
  Digit5: 'dawn',
  Digit6: 'won',
  Digit7: 'fell',
  Digit8: 'title',
  Digit9: 'pause',
  Digit0: 'settings',
};

export default function hudGallery(ctx: GwCtx): Scene<unknown, Frame, Camera> {
  const q = new URLSearchParams(location.search);
  const hud = createHud(ctx);
  const state = fakeHud(Number(q.get('t') ?? 192));
  const low = q.get('low') === '1';
  const events: RunEvent[] = [];
  for (let i = 0; i < 64; i++) {
    events.push({ type: 'hit', enemyId: 0, x: 0, z: 0, amount: 0, crit: false, skill: null });
  }
  let n = 0;
  let t = 0;
  let hitClock = 0;
  let hurtClock = 2;
  let elite = false;
  let numbers = true;
  let close: (() => void) | null = null;
  const settings: SettingsValues = {
    master: 0.8,
    music: 0.6,
    sfx: 0.9,
    shake: 0.5,
    damageNumbers: true,
    reducedFlashes: false,
  };
  const pctx = ctx as unknown as PanelCtx;
  const log = (c: Choice | string) => console.info('[hud gallery]', c);
  configureUi(ctx, {
    onPause: () => open('pause'),
    onEnd: (a) => {
      log(a);
      closeAll();
    },
  });

  function closeAll() {
    close?.();
    close = null;
  }

  function open(name: string) {
    closeAll();
    if (name === 'title') {
      close = showPanel(
        pctx,
        titlePanel({
          onBegin: () => closeAll(),
          onSettings: () => open('settings'),
          version: 'dev',
        }),
        { label: 'Graveward' },
      );
      return;
    }
    if (name === 'pause') {
      close = showPanel(
        pctx,
        pausePanel({
          onResume: () => closeAll(),
          onSettings: () => open('settings'),
          onGiveUp: () => open('fell'),
          hud: state,
        }),
        { label: 'Paused' },
      );
      return;
    }
    if (name === 'settings') {
      close = showPanel(
        pctx,
        settingsPanel({
          values: settings,
          persistent: true,
          onChange: (p) => {
            Object.assign(settings, p);
            log(JSON.stringify(p));
          },
          onBack: () => closeAll(),
        }),
        { label: 'Settings' },
      );
      return;
    }
    const pending = PENDING[name];
    if (!pending) return;
    close = openChoice(ctx, pending, (choice) => {
      log(choice);
      closeAll();
      // A reroll or banish re-opens with "new" cards, as the night does.
      if (choice.kind === 'reroll' || choice.kind === 'banish') {
        if (choice.kind === 'reroll') state.rerolls = Math.max(0, state.rerolls - 1);
        else state.banishes = Math.max(0, state.banishes - 1);
        open(name === 'levelup' ? 'levelup2' : 'levelup');
      }
    });
  }

  const push = (e: RunEvent) => {
    if (n < events.length) events[n++] = e;
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.repeat || ctx.ui.stack.size > 0) return;
    const panel = KEY_PANEL[e.code];
    if (panel) {
      open(panel);
      return;
    }
    switch (e.code) {
      case 'KeyC':
        push({
          type: 'chain',
          chainId: 'nail-wheel',
          name: 'Nail and Wheel',
          from: 'coffin-nails',
          to: 'hearse-wheel',
          x: 0,
          z: 0,
          first: true,
        });
        break;
      case 'KeyE':
        elite = !elite;
        if (elite) push({ type: 'elite-rise', enemyId: 9, kind: 'grave-knight', x: 2, z: 0 });
        break;
      case 'KeyK':
        push({ type: 'boss', phase: 'rise' });
        break;
      case 'KeyH':
        push({ type: 'hurt', amount: 23 });
        break;
      case 'KeyN':
        numbers = !numbers;
        hud.configure?.({ damageNumbers: numbers });
        break;
    }
  };

  let initialPanel: string | null = null;

  return {
    name: 'hud',
    enter() {
      const { width, height } = ctx.surface.backbuffer;
      ctx.camera.setPerspective((40 * Math.PI) / 180, width / Math.max(1, height), 0.5, 160);
      ctx.camera.lookAt(new Float32Array([-9, 17, 9]), new Float32Array([0, 0, 0]));
      document.addEventListener('keydown', onKey);
      hud.show();
      // Opened after the first HUD update, as in the night (the HUD model is known by then).
      initialPanel = q.get('panel');
      if (q.get('chain') === '1') onKey(new KeyboardEvent('keydown', { code: 'KeyC' }));
      if (q.get('elite') === '1') onKey(new KeyboardEvent('keydown', { code: 'KeyE' }));
    },
    exit() {
      document.removeEventListener('keydown', onKey);
      closeAll();
      hud.dispose();
    },
    update(dt) {
      t += dt;
      state.time += dt;
      state.xp01 = (state.xp01 + dt * 0.03) % 1;
      state.hp01 = low ? 0.18 : 0.62 + 0.22 * Math.sin(t * 0.7);
      state.guard01 = 0.5 + 0.4 * Math.sin(t * 0.4 + 1);
      for (let i = 0; i < state.slots.length; i++) {
        const period = 1.2 + i * 0.7;
        state.slots[i]!.cooldown01 = 1 - ((t + i * 0.37) % period) / period;
      }
      state.boss = elite
        ? { name: 'Grave Knight', hp01: 0.5 + 0.45 * Math.cos(t * 0.3), enemyId: 9 }
        : null;
      hitClock -= dt;
      if (hitClock <= 0 && ctx.ui.stack.size === 0) {
        hitClock = 0.12;
        const crit = Math.random() < 0.15;
        state.kills += Math.random() < 0.4 ? 1 : 0;
        push({
          type: 'hit',
          enemyId: 1,
          x: (Math.random() - 0.5) * 10,
          z: (Math.random() - 0.5) * 8,
          amount: Math.round((crit ? 60 : 14) + Math.random() * 20),
          crit,
          skill: 'coffin-nails',
        });
      }
      hurtClock -= dt;
      if (hurtClock <= 0) {
        hurtClock = 4.5;
        push({ type: 'hurt', amount: 9 + Math.round(Math.random() * 8) });
      }
      hud.onEvents(events, n, ctx.camera);
      n = 0;
    },
    render(frame, camera) {
      frame.clear(0.035, 0.04, 0.055);
      hud.update(state, camera);
      if (initialPanel) {
        const p = initialPanel;
        initialPanel = null;
        open(p);
      }
    },
  };
}
