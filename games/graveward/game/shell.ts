/**
 * The shell: everything between the engine and the scenes. Builds the save, the settings, the
 * session's one `Sound`, the flow (title, night, end), the pause menu, touch, and the keyboard
 * walk through panels, then starts on the title. main.ts calls `engineOptions` and `startShell`;
 * nothing else does.
 *
 * Every menu is the HUD lane's (`ui/`): the shell opens them and wires them with `configureUi`
 * (the UI's sounds, the HUD's pause button, the display settings, the end panel's buttons),
 * again whenever a setting changes.
 */
import type { CreateGameOptions, EngineCtx, KitParticleFields } from '@thunderclap-engine/engine';
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Host } from '@thunderclap-engine/engine/host';
import { withParticles } from '@thunderclap-engine/engine/kit';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import { focusableWithin } from '@thunderclap-engine/engine/ui';
import { createSound, defineSounds, type Sound } from '../audio';
import { dailyFor } from '../rules/daily';
import { unlocksFor } from '../rules/ossuary';
import type { ClassId } from '../rules/types';
import { createCodexScene } from '../scenes/codex';
import { createEndScene } from '../scenes/end';
import { createNightScene, type NightScene } from '../scenes/night';
import { createPauseScene, type PauseScene } from '../scenes/pause';
import { createTitleScene } from '../scenes/title';
import { installStormwatch, type NightReport } from '../stormwatch';
import { createDiscordUi } from '../stormwatch/ui';
import { configureUi, showPanel } from '../ui';
import { defaultYardPicks, openDaily, openYard, type YardPicks } from '../ui/modes';
import { openOssuary } from '../ui/ossuary';
import { recordCodex } from './codex-save';
import { seededSave } from './codex-seed';
import type { Action, GwCtx } from './ctx';
import { createProbe, type DevHandle, exposeDev, exposeOverflows } from './dev';
import { Flow, type SceneName } from './flow';
import { BINDINGS, BUTTON_KEYS, latchHeld } from './input';
import type { Pacing } from './pacing';
import { PadKeys, padPressed } from './pad-keys';
import { openSettings } from './panels';
import { installPauseAudio } from './pause-audio';
import { createPerf, type Perf } from './perf';
import { createQuality } from './quality';
import { createGwSave, dailyStreak, type GwSave, SAVE_GAME_ID } from './save';
import { SettingsController } from './settings';
import { ensureGameStyles, THEME } from './styles';
import { dateText, todayKey } from './today';
import { installTouch } from './touch';

export const GAME_TITLE = 'Graveward';
/** When the audio context is made behind the title (ms after the shell starts). */
const AUDIO_EARLY_MS = 1500;

type GwScene = Scene<unknown, Frame, Camera>;
export type GwEngine = EngineCtx<Action, GwSave> & KitParticleFields;

export function engineOptions(
  root: HTMLElement,
  extra: { forceUnsupported?: boolean; host?: Host } = {},
): CreateGameOptions<Action, GwSave> & { particles: ReturnType<typeof withParticles> } {
  return {
    root,
    title: GAME_TITLE,
    design: { width: 1920, height: 1080 },
    // The night fills the window whatever its shape: an upright phone is not a strip between
    // two bars (the camera frames the hero for the shape, scenes/framing.ts `framePull`). The
    // backbuffer keeps the old caps: at most 2 device px per CSS px (a 3x phone draws at 2x)
    // and at most 2560x1440 pixels, as the letterboxed surface had.
    surface: { fit: 'fill', maxDpr: 2, maxPixels: 2560 * 1440 },
    crash: true,
    save: (host) => createGwSave({ host }),
    mixerKey: SAVE_GAME_ID,
    styles: (doc) => ensureGameStyles(doc),
    theme: THEME,
    input: { bindings: BINDINGS, buttonKeys: BUTTON_KEYS },
    post: {
      bloom: { enabled: true, intensity: 0.8, threshold: 1.0, knee: 0.5 },
      vignette: { enabled: true, intensity: 0.55, radius: 0.55, softness: 0.55 },
      grade: { enabled: true, tonemap: 'aces', exposure: 1.0 },
    },
    particles: withParticles({ space: 'world', blend: 'additive', capacity: 8192, floorY: 0 }),
    ...extra,
  };
}

/** Dev-only levers main.ts reads from the query (all off in a production build). */
export interface DevLevers {
  seed?: number;
  /** The rules bot walks. `'full'` also takes every choice; `'walk'` leaves them to the panels. */
  bot?: 'full' | 'walk' | null;
  speed?: number;
  /** Show the frame meter's overlay (`?perf=1`). */
  perf?: boolean;
  /** Open the night straight away instead of the title. */
  night?: boolean;
  /** main.ts is about to open a dev scene: start no scene and no session sound. */
  devScene?: boolean;
  /** Who walks the night (`?class=lamplighter`); otherwise the class picked last. */
  heroClass?: ClassId;
}

export interface Shell {
  ctx: GwCtx;
  flow: Flow<GwScene>;
  settings: SettingsController;
  pause(): void;
}

export function startShell(
  engine: GwEngine,
  appRoot: HTMLElement,
  dev: DevLevers | null,
  pacing: Pacing | null = null,
): Shell {
  const { ui, input, save, stack, hooks } = engine;
  const settings = new SettingsController(save, engine.audio, ui.root);
  // The picture's detail follows the frame rate while the setting is on (game/quality.ts).
  const quality = createQuality(engine.renderer, settings.adaptive);
  settings.onChange(() => {
    quality.adaptive = settings.adaptive;
  });
  if (pacing) pacing.onFrame = (ts, intervalMs, cpuMs) => quality.frame(ts, intervalMs, cpuMs);
  const ctx = Object.assign(engine, { settings }) as GwCtx;
  const probe = createProbe();
  // Dev only: the frame meter. A production build never makes one.
  let perf: Perf | undefined;
  if (import.meta.env.DEV) {
    perf = createPerf(ctx);
    if (dev?.perf) perf.overlay(true);
  }

  // One Sound for the whole session: the music carries across title, night and end, and nothing
  // is rebuilt per night. Made on first use, so a dev scene (which brings its own) never has two.
  defineSounds(engine.audio);
  let session: Sound | null = null;
  const sound = (): Sound => {
    if (!session) {
      performance.mark('gw:sound');
      session = createSound(ctx);
      performance.measure('gw:sound', 'gw:sound');
    }
    return session;
  };

  let night: NightScene | null = null;
  // Stormwatch (docs/stormwatch.md): null while the hub URL is null, and then nothing below runs.
  const stormwatch = installStormwatch(engine.host);
  let report: NightReport | null = null;
  let pauseScene: PauseScene | null = null;
  let swallowPause = false;

  // Link Discord (stormwatch/ui.ts): null while Stormwatch is off, and then neither the title
  // nor Settings shows a word of it.
  const discord = stormwatch
    ? createDiscordUi({
        client: stormwatch.client,
        show: (view, label) => showPanel(ctx, view, { label }),
        toast: (text, tone) => ui.toasts.show(text, { tone, duration: 7000 }),
        flush: () => save.flush(),
      })
    : null;
  void discord?.boot();
  const showSettings = () =>
    openSettings(ctx, settings, save.persistent, discord?.settingsSection() ?? null);
  const showOssuary = () =>
    openOssuary(
      ctx,
      {
        get: () => save.get().ossuary,
        set: (next) => {
          save.update((d) => {
            d.ossuary = next;
            return d;
          });
        },
        heroClass: () => save.get().settings.heroClass,
      },
      () => {
        save.flush();
        // The title's door shows what is left to spend.
        const count = ui.root.querySelector('[data-ossuary-count]');
        if (count) count.textContent = `${save.get().ossuary.remembrance} remembrance`;
      },
    );

  // The practice yard's sheet as last set, for this session only (the yard keeps nothing).
  const yardPicks: YardPicks = defaultYardPicks();
  let fallToast: { readonly element: HTMLElement; dismiss(): void } | null = null;
  const showYard = () =>
    openYard(ctx, yardPicks, (yard) => {
      flow.practice(yard, dev?.seed);
    });
  /** Beside "Daily night" on the title: the streak while one is going. */
  const dailyNote = () => {
    const n = dailyStreak(save.get().daily, todayKey());
    return n > 1 ? `${n} days in a row` : '';
  };
  const showDaily = () => {
    const date = todayKey();
    const data = save.get();
    openDaily(ctx, {
      night: dailyFor(date),
      dateText: dateText(),
      best: data.daily.days[date] ?? null,
      streak: dailyStreak(data.daily, date),
      heroClass: data.settings.heroClass,
      onBegin: () => flow.daily(date),
    });
  };

  const flow: Flow<GwScene> = new Flow<GwScene>(
    { clear: () => stack.clear(), push: (s) => void stack.push(s) },
    save,
    {
      title: (how) => {
        night = null;
        performance.mark('gw:title');
        return createTitleScene(ctx, {
          choose: how?.choose,
          best: save.get().best,
          version: __APP_VERSION__,
          sound: sound(),
          heroClass: dev?.heroClass ?? save.get().settings.heroClass,
          onBegin: (classId) => flow.beginAs(classId, dev?.seed),
          onSettings: showSettings,
          discord: discord ? () => discord.titleEntry(showSettings) : undefined,
          // The door shows once there has been a night: before that there is nothing to spend.
          ossuary:
            save.get().best.nights > 0 || save.get().ossuary.earned > 0
              ? { remembrance: save.get().ossuary.remembrance, onOpen: showOssuary }
              : undefined,
          onCodex: () => flow.toCodex(),
          daily: { note: dailyNote(), onOpen: showDaily },
          onPractice: showYard,
          // Read when the choice opens: the Ossuary may have changed it since the title came up.
          ossuarySkill: () => unlocksFor(save.get().ossuary).startSkill ?? null,
        });
      },
      codex: () => {
        night = null;
        const data = save.get();
        return createCodexScene(ctx, {
          best: data.best,
          codex: data.codex,
          onBack: () => flow.toTitle(),
        });
      },
      night: ({ seed, classId, unlocks, run }) => {
        report = stormwatch?.night({ classId, mode: run?.mode }) ?? null;
        performance.mark('gw:night');
        night = createNightScene(ctx, {
          seed,
          classId,
          unlocks,
          run,
          // One "would have fallen" notice at a time, and none left over the end report.
          onFall: (falls) => {
            if (fallToast?.element.isConnected) return;
            const n = falls === 1 ? '' : ` (${falls} times)`;
            fallToast = ui.toasts.show(`You would have fallen${n}. Can't die is on.`, {
              duration: 2600,
            });
            fallToast.element.classList.add('gw-fall-toast');
          },
          sound: sound(),
          probe,
          perf,
          bot: dev?.bot,
          speed: dev?.speed,
          onBegun: report?.begun,
          onEnd: (result) => {
            fallToast?.dismiss();
            fallToast = null;
            report?.ended(result);
            flow.end(result);
          },
        });
        performance.measure('gw:night', 'gw:night');
        return night;
      },
      end: (info) => {
        night = null;
        return createEndScene(ctx, {
          info,
          sound: sound(),
          heroClass: save.get().settings.heroClass,
        });
      },
    },
    { latch: () => latchHeld(input) },
  );

  const setScene = (name: SceneName) => {
    appRoot.dataset.scene = name;
    ui.root.dataset.scene = name;
  };
  flow.onChange(setScene);

  /** The codex over the pause menu: read-only, and back lands on the menu again. */
  const openCodexOverNight = () => {
    if (!pauseScene || stack.top !== pauseScene) return;
    const data = save.get();
    // Tonight so far, folded into a copy for the page only: the save is written at the night's end.
    const live = night?.giveUpResult();
    const codex = live ? recordCodex(data.codex, live, data.best.nights + 1).codex : data.codex;
    const scene: GwScene = createCodexScene(ctx, {
      best: data.best,
      codex,
      fromNight: true,
      onBack: () => {
        if (stack.top === scene) stack.pop();
      },
    });
    void stack.push(scene);
  };

  const pause = () => {
    if (pauseScene || flow.state !== 'night' || !night) return;
    const scene = createPauseScene(ctx, {
      hud: night.hud(),
      onSettings: showSettings,
      onCodex: openCodexOverNight,
      onGiveUp: () => {
        const n = night;
        if (!n) return;
        const result = n.giveUpResult();
        report?.ended(result);
        flow.end(result, true);
      },
      onClosed: () => {
        pauseScene = null;
        appRoot.removeAttribute('data-paused');
        // The key that closed the menu is still down: nothing reads Pause until it lifts.
        swallowPause = true;
      },
    });
    pauseScene = scene;
    appRoot.dataset.paused = 'true';
    void stack.push(scene);
  };

  const touch = installTouch(ctx);

  const display = () => {
    const s = settings.get();
    return { damageNumbers: s.damageNumbers, reducedFlashes: s.reducedFlashes };
  };
  if (!dev?.devScene) {
    configureUi(ctx, {
      sound: (kind) => sound().ui(kind),
      onPause: pause,
      onEnd: (action) =>
        action === 'again'
          ? flow.again()
          : action === 'classes'
            ? flow.toClasses()
            : flow.toTitle(),
      ...display(),
    });
    settings.onChange(() => {
      const d = display();
      if (night) night.configure(d);
      else configureUi(ctx, d);
    });
  }

  // Pad X and Y are R and B to the top panel (reroll, banish) while one is open.
  const padKeys = new PadKeys((code) => {
    document.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
  });
  const NO_PADS: (Gamepad | null)[] = [];

  // The panels show pad buttons on their key caps while a pad was the last thing pressed. The
  // keys `padKeys` sends are not the player's (`isTrusted` is false) and do not count.
  const docRoot = document.documentElement;
  const notPad = (e: Event) => {
    if (e.isTrusted) delete docRoot.dataset.gwInput;
  };
  document.addEventListener('keydown', notPad, true);
  document.addEventListener('pointerdown', notPad, true);

  hooks.update = () => {
    const pads = navigator.getGamepads?.() ?? NO_PADS;
    if (padPressed(pads)) docRoot.dataset.gwInput = 'pad';
    padKeys.poll(pads, ui.stack.hasModal);
    if (swallowPause) swallowPause = input.held('pause');
    else if (!ui.stack.hasModal && flow.state === 'night' && input.pressed('pause')) pause();
    touch.setEnabled(flow.state === 'night' && !pauseScene && !ui.stack.hasModal);
    touch.update();
  };
  // Leaving the tab mid-night pauses it (the loop stops anyway; coming back to a menu is kinder
  // than to a fight already in motion) and writes the save.
  hooks.hide = () => {
    if (flow.state === 'night' && !ui.stack.hasModal) pause();
    flow.commit();
  };
  installPauseAudio(stack, engine.audio);

  // Up and down walk the top panel's controls, wrapping, sliders included (the engine's panel
  // arrows leave a focused slider's arrows to the slider, which traps focus in Settings).
  ui.root.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const open = ui.root.querySelectorAll<HTMLElement>('.tc-panel');
    const top = open[open.length - 1];
    if (!top) return;
    const items = focusableWithin(top);
    if (items.length === 0) return;
    e.preventDefault();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const step = e.key === 'ArrowDown' ? 1 : -1;
    const next =
      at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length;
    items[next]?.focus();
  });

  exposeOverflows(ctx);
  if (import.meta.env.DEV && perf) {
    const handle: DevHandle = {
      ctx,
      perf,
      quality,
      state: () => ({ ...probe, scene: flow.state, paused: pauseScene !== null }),
      begin: (seed, classId) => (classId ? flow.beginAs(classId, seed) : flow.begin(seed)),
      pause,
      toTitle: () => flow.toTitle(),
      toCodex: () => flow.toCodex(),
      seedSave: (kind) => save.set(seededSave(kind)),
      choose: (choice) => night?.choose(choice) ?? false,
      botPick: () => night?.botPick() ?? null,
      speed: (n) => night?.setSpeed(n),
      saveData: () => save.get(),
      mode: () => flow.mode,
    };
    exposeDev(handle);
  }

  if (!save.persistent) {
    ui.toasts.show('This browser is not keeping saves. Your bests last until you close the page.', {
      tone: 'warn',
      duration: 9000,
    });
  } else if (save.status.loadResult === 'recovered') {
    ui.toasts.show('Your saved bests could not be read, so they start fresh.', {
      tone: 'warn',
      duration: 9000,
    });
  }

  ctx.surface.canvas.focus();
  if (dev?.devScene) return { ctx, flow, settings, pause };
  // Making the audio context takes the browser a long moment (170 ms measured). Left to the
  // first gesture it lands on the click of "Begin the night", in the frame the night opens; made
  // here, behind the title, the click only resumes it. Without a gesture it starts suspended,
  // and the engine's own gesture listener still resumes it.
  window.setTimeout(() => void engine.audio.unlock(), AUDIO_EARLY_MS);
  if (dev?.night) {
    if (dev.heroClass) flow.beginAs(dev.heroClass, dev.seed);
    else flow.begin(dev.seed);
  } else flow.toTitle();
  return { ctx, flow, settings, pause };
}
