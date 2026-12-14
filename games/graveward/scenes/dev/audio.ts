/**
 * Dev: the sound gallery (`?scene=audio`). Owned by the audio lane.
 *
 * - Events: fires real `RunEvent`s through `createSound`, the same path as the night (routing,
 *   batching, the rate gate and the voice pool), from a random spot left or right of centre.
 * - Horde: 300 kills in one frame, and 300 over a second, to hear the limiter at work.
 * - Moods and the night / life sliders drive the music.
 * - Bank: every sound in the bank, played raw.
 *
 * Keys: 1-6 moods, H horde burst, J horde stream, C cast every skill, Space a random event.
 * Click anywhere first: browsers keep audio locked until a gesture.
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import { createSoundFor, type MusicMood, type UiSound } from '../../audio';
import { BANK, SOUND_NAMES } from '../../audio/bank';
import { SKILLS } from '../../content/skills';
import type { GwCtx } from '../../game/ctx';
import type { EnemyKind, RunEvent, SkillId, StateId } from '../../rules/types';

const MOODS: MusicMood[] = ['title', 'night', 'elite', 'boss', 'dawn', 'silent'];
const KINDS: EnemyKind[] = ['shambler', 'wraith', 'brute', 'grave-knight'];
const STATES: StateId[] = ['grave', 'pinned', 'candlelight', 'named'];
const UIS: UiSound[] = ['hover', 'pick', 'reroll', 'banish', 'open', 'close'];
/** Chains that run through each state (from leaves it, to uses it). */
const CHAINS: [SkillId, SkillId, string][] = [
  ['gravediggers-arc', 'vigil-candles', 'grave'],
  ['coffin-nails', 'hearse-wheel', 'pinned'],
  ['vigil-candles', 'passing-bell', 'candlelight'],
  ['last-words', 'murder-of-ravens', 'named'],
];
/** The view is the identity: a sound at world x plays at x / 14 across the stereo field. */
const VIEW = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

const CSS = `
.gw-audio{position:fixed;inset:0;overflow:auto;padding:16px 20px;color:#c9c6bf;
  font:13px/1.4 system-ui,sans-serif;background:rgba(8,9,12,.92);z-index:10}
.gw-audio h2{font-size:13px;font-weight:600;margin:14px 0 6px;color:#8d8a84;
  text-transform:uppercase;letter-spacing:.08em}
.gw-audio button{margin:2px;padding:4px 9px;background:#1b1d22;color:#dcd8cf;
  border:1px solid #34373e;border-radius:4px;cursor:pointer;font:inherit}
.gw-audio button:hover{background:#262931}
.gw-audio button.on{border-color:#c9c6bf}
.gw-audio label{display:inline-flex;gap:8px;align-items:center;margin-right:18px}
.gw-audio .read{font:12px ui-monospace,monospace;color:#9d9a93;white-space:pre}
`;

export default function audioScene(ctx: GwCtx): Scene<unknown, Frame, Camera> {
  const audio = ctx.audio;
  const sound = createSoundFor(audio, () => VIEW);
  const events: RunEvent[] = [];
  let root: HTMLDivElement | null = null;
  let style: HTMLStyleElement | null = null;
  let night = 0.2;
  let life = 1;
  let stream = 0;
  let readAt = 0;
  let read: HTMLDivElement | null = null;
  let enemy = 1;
  const moodButtons = new Map<MusicMood, HTMLButtonElement>();

  const x = () => (Math.random() * 2 - 1) * 16;
  const fire = (...es: RunEvent[]) => {
    events.length = 0;
    events.push(...es);
    sound.onEvents(events, events.length);
  };
  const setMood = (m: MusicMood) => {
    sound.setMood(m);
    for (const [k, b] of moodButtons) b.classList.toggle('on', k === m);
  };

  const skills = Object.keys(SKILLS) as SkillId[];
  const castOf = (skill: SkillId): RunEvent => ({ type: 'cast', skill, x: x(), z: 0, yaw: 0 });
  const hitOf = (skill: SkillId | null, crit = false): RunEvent => ({
    type: 'hit',
    enemyId: enemy++,
    x: x(),
    z: 0,
    amount: 10,
    crit,
    skill,
  });
  const killOf = (kind: EnemyKind): RunEvent => ({
    type: 'kill',
    enemyId: enemy++,
    kind,
    x: x(),
    z: 0,
  });
  const chainOf = (i: number, first: boolean): RunEvent => {
    const [from, to, name] = CHAINS[i] as [SkillId, SkillId, string];
    return { type: 'chain', chainId: name, name, from, to, x: x(), z: 0, sx: 0, sz: 0, first };
  };
  const horde = (n: number) => {
    const es: RunEvent[] = [];
    for (let i = 0; i < n; i++) {
      es.push(killOf(i % 7 === 0 ? 'wraith' : i % 13 === 0 ? 'brute' : 'shambler'));
      es.push(hitOf(skills[i % skills.length] as SkillId, i % 9 === 0));
    }
    return es;
  };
  const randomEvent = (): RunEvent => {
    const pick = Math.floor(Math.random() * 5);
    if (pick === 0) return castOf(skills[Math.floor(Math.random() * skills.length)] as SkillId);
    if (pick === 1) return hitOf(skills[Math.floor(Math.random() * skills.length)] as SkillId);
    if (pick === 2) return killOf(KINDS[Math.floor(Math.random() * 3)] as EnemyKind);
    if (pick === 3) return chainOf(Math.floor(Math.random() * 4), false);
    return { type: 'shard', xp: 1 };
  };

  const build = () => {
    style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.className = 'gw-audio';
    document.body.appendChild(root);

    const section = (title: string) => {
      const h = document.createElement('h2');
      h.textContent = title;
      root!.appendChild(h);
      const d = document.createElement('div');
      root!.appendChild(d);
      return d;
    };
    const button = (parent: HTMLElement, label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.addEventListener('click', fn);
      parent.appendChild(b);
      return b;
    };

    const head = document.createElement('div');
    head.textContent =
      'Sound gallery. Click once to wake audio. Keys: 1-6 moods, H horde burst, J horde stream, C every cast, Space random.';
    root.appendChild(head);
    read = document.createElement('div');
    read.className = 'read';
    root.appendChild(read);

    const music = section('Music');
    MOODS.forEach((m, i) => {
      moodButtons.set(
        m,
        button(music, `${i + 1} ${m}`, () => setMood(m)),
      );
    });
    const sliders = document.createElement('div');
    sliders.style.marginTop = '8px';
    music.appendChild(sliders);
    const slider = (label: string, value: number, fn: (v: number) => void) => {
      const l = document.createElement('label');
      l.textContent = label;
      const s = document.createElement('input');
      s.type = 'range';
      s.min = '0';
      s.max = '1';
      s.step = '0.01';
      s.value = String(value);
      s.addEventListener('input', () => fn(Number(s.value)));
      l.appendChild(s);
      sliders.appendChild(l);
    };
    slider('Night', night, (v) => {
      night = v;
    });
    slider('Life', life, (v) => {
      life = v;
    });

    const cast = section('Skills: cast / hit');
    for (const s of skills) {
      button(cast, `${SKILLS[s].name}`, () => fire(castOf(s)));
      button(cast, 'hit', () => fire(hitOf(s)));
    }
    button(cast, 'Plain hit', () => fire(hitOf(null)));
    button(cast, 'Crit', () => fire(hitOf(null, true)));

    const dead = section('The dead');
    for (const k of KINDS) button(dead, `Kill ${k}`, () => fire(killOf(k)));
    button(dead, 'H: horde burst (300 in a frame)', () => fire(...horde(300)));
    button(dead, 'J: horde stream (300 over a second)', () => {
      stream = 300;
    });

    const states = section('States and chains');
    for (const s of STATES) {
      button(states, `State ${s}`, () =>
        fire({ type: 'state', state: s, enemyId: enemy++, x: x(), z: 0 }),
      );
    }
    CHAINS.forEach(([, , name], i) => {
      button(states, `Chain ${name}`, () => fire(chainOf(i, false)));
      button(states, 'first', () => fire(chainOf(i, true)));
    });

    const night_ = section('The night');
    const ev: [string, () => RunEvent][] = [
      ['Hurt', () => ({ type: 'hurt', amount: 12, by: 'shambler', attack: 'touch', x: 0, z: 0 })],
      ['Shard', () => ({ type: 'shard', xp: 1 })],
      ['Level up', () => ({ type: 'level', level: 2 })],
      [
        'Elite rises',
        () => ({ type: 'elite-rise', enemyId: enemy++, kind: 'grave-knight', x: x(), z: 0 }),
      ],
      ['Font', () => ({ type: 'shrine', kind: 'font', x: x(), z: 0 })],
      ['Pyre', () => ({ type: 'shrine', kind: 'pyre', x: x(), z: 0 })],
      ['Storm', () => ({ type: 'shrine', kind: 'storm', x: x(), z: 0 })],
      ['Grave sealed', () => ({ type: 'grave-sealed', x: x(), z: 0 })],
      ['Union', () => ({ type: 'union', skill: 'passing-bell' })],
      ['Vow', () => ({ type: 'vow', skill: 'passing-bell' })],
      ['Boss rises', () => ({ type: 'boss', phase: 'rise' })],
      ['Boss dies', () => ({ type: 'boss', phase: 'dead' })],
      ['Dawn', () => ({ type: 'dawn' })],
      ['Death', () => ({ type: 'death' })],
    ];
    for (const [label, make] of ev) button(night_, label, () => fire(make()));
    button(night_, '10 shards', () => {
      for (let i = 0; i < 10; i++) setTimeout(() => fire({ type: 'shard', xp: 1 }), i * 70);
    });

    const ui = section('Interface');
    for (const k of UIS) {
      const b = button(ui, k, () => sound.ui(k));
      if (k === 'hover') b.addEventListener('mouseenter', () => sound.ui('hover'));
    }

    const bank = section('Bank (raw)');
    for (const name of SOUND_NAMES) {
      const e = BANK[name];
      if (e.spec.loop) {
        let v: ReturnType<typeof audio.loop> | null = null;
        const b = button(bank, `${name} (loop)`, () => {
          if (v) {
            v.stop(0.5);
            v = null;
            b.classList.remove('on');
          } else {
            v = audio.loop(name, { bus: e.bus, gain: e.gain });
            b.classList.add('on');
          }
        });
      } else {
        button(bank, name, () => audio.play(name, { bus: e.bus, gain: e.gain }));
      }
    }
  };

  const onKey = (k: KeyboardEvent) => {
    if (k.repeat) return;
    const n = Number(k.key);
    if (n >= 1 && n <= MOODS.length) setMood(MOODS[n - 1] as MusicMood);
    else if (k.code === 'KeyH') fire(...horde(300));
    else if (k.code === 'KeyJ') stream = 300;
    else if (k.code === 'KeyC') fire(...skills.map(castOf));
    else if (k.code === 'Space') {
      k.preventDefault();
      fire(randomEvent());
    }
  };

  return {
    name: 'dev-audio',
    enter() {
      build();
      window.addEventListener('keydown', onKey);
      setMood('night');
    },
    exit() {
      window.removeEventListener('keydown', onKey);
      sound.dispose();
      root?.remove();
      style?.remove();
    },
    update(dt) {
      sound.setIntensity(night, life);
      if (stream > 0) {
        const n = Math.min(stream, Math.ceil(300 * dt));
        stream -= n;
        fire(...horde(n));
      }
      readAt -= dt;
      if (read && readAt <= 0) {
        readAt = 0.25;
        read.textContent =
          `audio ${audio.state}   voices sfx ${audio.voices('sfx').length}  ` +
          `music ${audio.voices('music').length}  ui ${audio.voices('ui').length}   ` +
          `night ${night.toFixed(2)}  life ${life.toFixed(2)}`;
      }
    },
    render(frame) {
      frame.clear(0.03, 0.035, 0.05);
    },
  };
}
