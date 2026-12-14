/**
 * Picture detail that follows the machine.
 *
 * The scene (the yard, the dead, shadows, bloom, mist) is drawn into targets that can be smaller
 * than the window and scaled up at the end; the HUD and panels are DOM and stay sharp. At a
 * retina pixel ratio the window is up to 2560×1440, which a laptop's integrated GPU cannot
 * always fill 60 times a second. So while "Lower detail when slow" is on (the default), the
 * engine's frame governor watches the frames: when more than a tenth of them run late and the
 * GPU is what is late, the scene drops 15% in each direction (two steps, down to 70%, about
 * half the pixels; lower than that, thin limbs and blades stair-step); after 20 clean
 * seconds with GPU time to spare it comes back a step. A machine with headroom never leaves
 * full detail. With the setting off the scene is always drawn at full size.
 *
 * Late frames that are the main thread's (a GC pause, another tab) are not answered: drawing
 * fewer pixels would not help them.
 */
import { createGovernor, type Governor, stepKnob } from '@thunderclap-engine/engine/quality';

/** The least the scene is drawn at, per direction (49% of the pixels). */
export const MIN_SCALE = 0.7;
const STEP = 0.15;
/** Take a GPU time sample every this many frames while adapting. */
const SAMPLE_EVERY = 6;

/** The slice of the engine's renderer this drives. */
export interface QualityRenderer {
  timingEvery: number;
  readonly timing: { readonly gpuMs: number; readonly source: string; readonly samples: number };
  setResolution(opts: { scale?: number }): void;
}

export interface Quality {
  /** Whether detail follows the frame rate (the setting). Off puts the scene back to full. */
  adaptive: boolean;
  /** The scene's scale now, `MIN_SCALE`..1. */
  readonly scale: number;
  /** One line for the dev overlay. */
  readonly line: string;
  readonly governor: Governor;
  /**
   * Dev (scripts/perf-governor.mjs): frames to report in place of the real ones, to watch the
   * governor work on a machine that is never slow. Null (always, outside that script) is real.
   */
  pretend: { intervalMs: number; gpuMs: number } | null;
  /** Once per displayed frame: the time (ms), the interval since the last, main-thread ms. */
  frame(now: number, intervalMs: number, cpuMs: number): void;
}

export function createQuality(renderer: QualityRenderer, adaptive: boolean): Quality {
  let scale = 1;
  let on = false;
  const governor = createGovernor({
    rungs: [
      stepKnob({
        name: 'resolution',
        get: () => scale,
        set: (v) => {
          scale = Math.round(v * 100) / 100;
          renderer.setResolution({ scale });
        },
        min: MIN_SCALE,
        max: 1,
        step: STEP,
      }),
    ],
  });
  const quality: Quality = {
    get adaptive() {
      return on;
    },
    set adaptive(v: boolean) {
      if (v === on) return;
      on = v;
      governor.enabled = v;
      if (v) {
        if (renderer.timingEvery === 0) renderer.timingEvery = SAMPLE_EVERY;
      } else {
        governor.set(0);
      }
    },
    get scale() {
      return scale;
    },
    get line() {
      return on ? governor.line : 'governor: off (full detail)';
    },
    governor,
    pretend: null,
    frame(now, intervalMs, cpuMs) {
      if (!on) return;
      const p = quality.pretend;
      if (p) {
        governor.frame(now, p.intervalMs, cpuMs, p.gpuMs, p.gpuMs);
        return;
      }
      const t = renderer.timing;
      if (t.samples === 0) governor.frame(now, intervalMs, cpuMs, null, null);
      // The GPU's own time doubles as the latency: a late frame in a window where the GPU had
      // time to spare is someone else's (another program, the compositor) and sheds nothing.
      else
        governor.frame(now, intervalMs, cpuMs, t.gpuMs, t.source === 'timestamp' ? t.gpuMs : null);
    },
  };
  governor.enabled = false;
  quality.adaptive = adaptive;
  return quality;
}
