/**
 * Dev gallery for the hud lane (`?scene=hud`): a fake, animating night HUD and every panel with
 * realistic fake data. Keys (with no panel open):
 *   1 level-up (chains)   2 level-up (rank, Oath, keepsake)   3 reliquary with a union
 *   4 rite   5 dawn   6 end (won)   7 end (fell, with its cause)   8 title   9 pause   0 settings
 *   V level-up with the vow card   L late hand (Awakened Oath, keepsake rank, endless rank)
 *   O one-card hand (Reroll grey: nothing else to deal)   T two-card hand   U reliquary, no union
 *   G end (gave up)   X end (fell to a touch, past dawn)
 *   C a chain (first time big, then small)   S a storm of chains (rate limit)
 *   E elite plate on/off   K the Bell-Eater rises (boss plate)   R it enrages   D it dies
 *   H hurt by a touch   J hurt by a cleave   W the vow slot on/off   N damage numbers on/off
 * `&panel=<levelup|levelup2|vow|late|one|two|reliquary|gear|gearswap|gearnew|rite|dawn|won|fell|felltouch|gaveup|
 * title|pause|settings>` opens one at load. `&t=<seconds>` sets the clock, `&low=1` shows low
 * life, `&chain=1|2` a first or a repeat chain, `&elite=1`, `&boss=1|2` (2 = enraged, with the
 * line), `&vow=1`, `&hurt=cleave`, `&early=1` (the first seconds of a first night: one skill,
 * nothing carried, the first-night prompts), `&gain=1` (a keepsake is gained after a second),
 * `&spread=1` (hits all over the frame, to see the safe bands hold). Never ships (dev glob only).
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import { CHAINS } from '../../content/skills';
import type { GwCtx } from '../../game/ctx';
import type {
  Card,
  Choice,
  HurtAttack,
  Pending,
  RunEvent,
  RunHud,
  RunResult,
} from '../../rules/types';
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

const VOW_CARDS: Card[] = [
  { id: 'skill:ossuary-choir', kind: 'skill', skill: 'ossuary-choir', chainsWith: [] },
  { id: 'rank:passing-bell:3', kind: 'rank', skill: 'passing-bell', rank: 3, chainsWith: [] },
  { id: 'keep:tallow', kind: 'keepsake', keepsake: 'tallow', chainsWith: [] },
];

const LATE_CARDS: Card[] = [
  {
    id: 'oath:gravediggers-arc:awakened',
    kind: 'oath',
    skill: 'gravediggers-arc',
    chainsWith: [],
  },
  {
    id: 'keep-rank:whetstone:3',
    kind: 'keepsake-rank',
    keepsake: 'whetstone',
    rank: 3,
    chainsWith: [],
  },
  { id: 'endless:pallbearers', kind: 'endless', skill: 'pallbearers', chainsWith: [] },
];

const ONE_CARD: Card[] = [
  { id: 'endless:pallbearers', kind: 'endless', skill: 'pallbearers', chainsWith: [] },
];

const TWO_CARDS: Card[] = [
  { id: 'rank:coffin-nails:4', kind: 'rank', skill: 'coffin-nails', rank: 4, chainsWith: [] },
  { id: 'endless:pallbearers', kind: 'endless', skill: 'pallbearers', chainsWith: [] },
];

function fakeHud(t: number): RunHud {
  return {
    time: t,
    dawnAt: 600,
    level: 7,
    xp01: 0.35,
    kills: 412,
    chainsFired: 0,
    hp: 86,
    hpMax: 120,
    hp01: 0.72,
    guard01: 0.4,
    slots: [
      { id: 'gravediggers-arc', rank: 4, oath: null, endless: 0, cooldown01: 0 },
      { id: 'coffin-nails', rank: 3, oath: null, endless: 0, cooldown01: 0 },
      { id: 'passing-bell', rank: 2, oath: null, endless: 0, cooldown01: 0 },
      { id: 'pallbearers', rank: 6, oath: 'oath', endless: 0, cooldown01: 0 },
      { id: 'murder-of-ravens', rank: 1, oath: null, endless: 0, cooldown01: 0 },
    ],
    keepsakes: [
      { id: 'whetstone', rank: 2 },
      { id: 'black-ribbon', rank: 1 },
    ],
    gear: { weapon: 'long-spade', boots: 'pallbearers-tread' },
    rites: ['salt'],
    rerolls: 2,
    banishes: 1,
    canReroll: true,
    boss: null,
  };
}

type EndCase = 'won' | 'fell' | 'felltouch' | 'gaveup';

function fakeResult(how: EndCase): RunResult {
  const won = how === 'won';
  return {
    won,
    time: won ? 683 : how === 'felltouch' ? 652 : 431,
    dawnAt: 600,
    ...(how === 'fell'
      ? { death: { by: 'grave-knight', attack: 'cleave', text: "A Grave Knight's cleave" } }
      : how === 'felltouch'
        ? { death: { by: 'shambler', attack: 'touch', text: 'A Shambler' } }
        : {}),
    level: won ? 21 : 14,
    chainsFired: won ? 1264 : how === 'gaveup' ? 0 : 808,
    kills: won ? 3870 : 1912,
    build: {
      classId: 'warden',
      skills: [
        { id: 'gravediggers-arc', rank: 6, oath: 'oath', endless: won ? 3 : 0 },
        { id: 'coffin-nails', rank: 5, oath: null, endless: 0 },
        { id: 'hearse-wheel', rank: 4, oath: null, endless: 0 },
        { id: 'vigil-candles', rank: 6, oath: 'awakened', endless: 0 },
        { id: 'passing-bell', rank: 3, oath: null, endless: 0 },
        { id: 'grasping-plot', rank: 2, oath: null, endless: 0 },
        { id: 'ossuary-choir', rank: 1, oath: null, endless: 0 },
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
    chainsSeen: won
      ? ['nailed-and-broken', 'a-light-for-the-dead', 'toll-for-the-flame', 'carrion-call']
      : ['nailed-and-broken'],
  };
}

const PENDING: Record<string, Pending> = {
  levelup: { kind: 'level-up', cards: CHAIN_CARDS },
  levelup2: { kind: 'level-up', cards: MIXED_CARDS },
  vow: { kind: 'level-up', cards: VOW_CARDS },
  late: { kind: 'level-up', cards: LATE_CARDS },
  one: { kind: 'level-up', cards: ONE_CARD },
  two: { kind: 'level-up', cards: TWO_CARDS },
  gear: {
    kind: 'reliquary',
    items: ['nailers-hammer', 'grave-shroud'],
    union: null,
  },
  // Both pieces replace one you wear.
  gearswap: {
    kind: 'reliquary',
    items: ['restless-boots', 'nailers-hammer'],
    union: null,
  },
  // Both slots empty; one piece does nothing for this build.
  gearnew: {
    kind: 'reliquary',
    items: ['epitaph-mask', 'rosary-of-teeth'],
    union: null,
  },
  reliquary: {
    kind: 'reliquary',
    items: ['veiled-helm', 'bell-ringers-rope'],
    union: 'funeral-march',
  },
  rite: { kind: 'rite', rites: ['salt', 'open-gate', 'mourning'] },
  dawn: { kind: 'dawn', nextExitAt: 900 },
  won: { kind: 'ended', result: fakeResult('won') },
  fell: { kind: 'ended', result: fakeResult('fell') },
  felltouch: { kind: 'ended', result: fakeResult('felltouch') },
  gaveup: { kind: 'ended', result: fakeResult('gaveup') },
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
  KeyV: 'vow',
  KeyL: 'late',
  KeyO: 'one',
  KeyT: 'two',
  KeyU: 'gear',
  KeyG: 'gaveup',
  KeyX: 'felltouch',
};

/** The hero's own death story for the hurt events: who and how. */
const HURT_BY: Record<HurtAttack, RunEvent & { type: 'hurt' }> = {
  touch: { type: 'hurt', amount: 9, by: 'shambler', attack: 'touch', x: 1, z: 0 },
  cleave: { type: 'hurt', amount: 23, by: 'grave-knight', attack: 'cleave', x: 2, z: 0 },
  slam: { type: 'hurt', amount: 31, by: 'bell-eater', attack: 'slam', x: 0, z: 3 },
  charge: { type: 'hurt', amount: 18, by: 'brute', attack: 'charge', x: 3, z: 1 },
  toll: { type: 'hurt', amount: 14, by: 'bell-eater', attack: 'toll', x: 0, z: 4 },
  stone: { type: 'hurt', amount: 26, by: 'brute', attack: 'stone', x: 3, z: 2 },
  earth: { type: 'hurt', amount: 20, by: 'shambler', attack: 'earth', x: 0, z: 1 },
};

export default function hudGallery(ctx: GwCtx): Scene<unknown, Frame, Camera> {
  const q = new URLSearchParams(location.search);
  const hud = createHud(ctx);
  const early = q.get('early') === '1';
  const state = fakeHud(Number(q.get('t') ?? (early ? 0 : 192)));
  if (early) {
    state.level = 1;
    state.kills = 0;
    state.xp01 = 0;
    state.slots.length = 1;
    state.slots[0]!.rank = 1;
    state.keepsakes.length = 0;
    state.gear = {};
    state.rites.length = 0;
    state.guard01 = 0;
  }
  const low = q.get('low') === '1';
  const spread = q.get('spread') === '1' ? 3.2 : 1;
  let gainAt = q.get('gain') === '1' ? 1 : -1;
  const lastCd: number[] = [0, 0, 0, 0, 0, 0, 0];
  const events: RunEvent[] = [];
  for (let i = 0; i < 64; i++) {
    events.push({ type: 'hit', enemyId: 0, x: 0, z: 0, amount: 0, crit: false, skill: null });
  }
  let n = 0;
  let t = 0;
  let hitClock = 0;
  let hurtClock = 2;
  let elite = false;
  let boss = false;
  // `&hide=1`: the Bell-Eater's hide is spent and turning blows.
  const query = new URLSearchParams(location.search);
  // `&pointer=<degrees>`: a fake view with one thing 60 m off at that bearing, one spent thing
  // nearer, so the off-screen pointer can be seen before the map carries objectives.
  const bearing = query.get('pointer');
  const rad = (Number(bearing ?? 0) * Math.PI) / 180;
  const fakeView = {
    bossHide01: query.get('hide') === '1' ? 0.04 : 0.7,
    bossAbsorbT: query.get('hide') === '1' ? 0.1 : 99,
    hero: { x: 0, z: 0 },
    objectives:
      bearing === null
        ? []
        : [
            { kind: 'pyre', x: Math.sin(rad) * 20, z: -Math.cos(rad) * 20, ready01: 0.4 },
            { kind: 'font', x: Math.sin(rad) * 60, z: -Math.cos(rad) * 60, ready01: 1 },
          ],
  };
  let rage = false;
  let vow = false;
  let chainAt = 0;
  let numbers = true;
  let close: (() => void) | null = null;
  const settings: SettingsValues = {
    master: 0.8,
    music: 0.6,
    sfx: 0.9,
    shake: 0.5,
    damageNumbers: true,
    reducedFlashes: false,
    adaptive: true,
  };
  const pctx = ctx as unknown as PanelCtx;
  const log = (c: Choice | string) => console.info('[hud gallery]', c);
  configureUi(ctx, {
    onPause: () => open('pause'),
    onEnd: (a) => {
      log(a);
      closeAll();
    },
    teach: early,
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
          onGiveUp: () => open('gaveup'),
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
    // As the run does: a hand that is all there is cannot be rerolled.
    state.canReroll = name !== 'one' && name !== 'two';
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

  const chain = (i: number, first: boolean) => {
    const c = CHAINS[i % CHAINS.length]!;
    push({
      type: 'chain',
      chainId: c.id,
      name: c.name,
      from: 'coffin-nails',
      to: c.to,
      x: 0,
      z: 0,
      sx: 0,
      sz: 0,
      first,
    });
  };

  /** The vow is always last in the slots, outside the six. */
  const setVow = (on: boolean) => {
    if (vow === on) return;
    vow = on;
    if (on)
      state.slots.push({ id: 'ossuary-choir', rank: 1, oath: null, endless: 0, cooldown01: 0 });
    else state.slots.pop();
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
        // The same chain twice is the repeat; press again for the next one.
        chain(chainAt >> 1, (chainAt & 1) === 0);
        chainAt = (chainAt + 1) % (CHAINS.length * 2);
        break;
      case 'KeyS':
        for (let i = 0; i < CHAINS.length; i++) chain(i, false);
        break;
      case 'KeyE':
        elite = !elite;
        if (elite) push({ type: 'elite-rise', enemyId: 9, kind: 'grave-knight', x: 2, z: 0 });
        break;
      case 'KeyK':
        boss = true;
        rage = false;
        push({ type: 'boss', phase: 'rise' });
        break;
      case 'KeyR':
        boss = true;
        rage = true;
        push({ type: 'boss', phase: 'rage' });
        break;
      case 'KeyD':
        boss = false;
        rage = false;
        push({ type: 'boss', phase: 'dead' });
        break;
      case 'KeyH':
        push(HURT_BY.touch);
        break;
      case 'KeyJ':
        push(HURT_BY.cleave);
        break;
      case 'KeyW':
        setVow(!vow);
        if (vow) push({ type: 'vow', skill: 'ossuary-choir' });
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
      const key = (code: string) => onKey(new KeyboardEvent('keydown', { code }));
      if (q.get('vow') === '1') setVow(true);
      if (q.get('chain') === '1') chain(3, true);
      if (q.get('chain') === '2') chain(6, false);
      if (q.get('elite') === '1') key('KeyE');
      if (q.get('boss') === '1') key('KeyK');
      if (q.get('boss') === '2') key('KeyR');
      const hurt = q.get('hurt');
      if (hurt && hurt in HURT_BY) {
        push(HURT_BY[hurt as HurtAttack]);
        hurtClock = 99;
      }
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
      state.hp = state.hp01 * state.hpMax;
      // Guard is the share of each hit removed: 0 with no iron skill, 0.45 at the very most.
      state.guard01 = early ? 0 : Math.max(0, 0.2 + 0.22 * Math.sin(t * 0.4 + 1));
      for (let i = 0; i < state.slots.length; i++) {
        const period = 1.2 + i * 0.7;
        const slot = state.slots[i]!;
        const cd = 1 - ((t + i * 0.37) % period) / period;
        // The shade is gone and comes back: the skill cast.
        if (cd > lastCd[i]! + 0.5) push({ type: 'cast', skill: slot.id, x: 0, z: 0, yaw: 0 });
        lastCd[i] = cd;
        slot.cooldown01 = cd;
      }
      if (gainAt >= 0 && t >= gainAt) {
        gainAt = -1;
        state.keepsakes.push({ id: 'tallow', rank: 1 });
      }
      // The plate is the run's: the Bell-Eater when it stands, else the nearest elite.
      state.boss = boss
        ? {
            name: 'The Bell-Eater',
            hp01: rage ? 0.34 + 0.1 * Math.cos(t * 0.3) : 0.78 + 0.1 * Math.cos(t * 0.3),
            enemyId: 1,
            kind: 'bell-eater',
            boss: true,
          }
        : elite
          ? {
              name: 'Grave Knight',
              hp01: 0.5 + 0.45 * Math.cos(t * 0.3),
              enemyId: 9,
              kind: 'grave-knight',
              boss: false,
            }
          : null;
      hitClock -= dt;
      if (hitClock <= 0 && ctx.ui.stack.size === 0) {
        hitClock = 0.12;
        const crit = Math.random() < 0.15;
        state.kills += Math.random() < 0.4 ? 1 : 0;
        push({
          type: 'hit',
          enemyId: 1,
          x: (Math.random() - 0.5) * 10 * spread,
          z: (Math.random() - 0.5) * 8 * spread,
          amount: Math.round((crit ? 60 : 14) + Math.random() * 20),
          crit,
          skill: 'coffin-nails',
        });
      }
      hurtClock -= dt;
      if (hurtClock <= 0) {
        hurtClock = 4.5;
        push(HURT_BY.touch);
      }
      hud.onEvents(events, n, ctx.camera);
      n = 0;
    },
    render(frame, camera) {
      frame.clear(0.035, 0.04, 0.055);
      hud.update(state, camera, fakeView);
      if (initialPanel) {
        const p = initialPanel;
        initialPanel = null;
        open(p);
      }
    },
  };
}
