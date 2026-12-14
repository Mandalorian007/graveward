/**
 * The frame meter (dev builds only; the shell makes one under `import.meta.env.DEV` and nothing
 * in a production build holds a reference to it).
 *
 * What it measures, per displayed frame:
 *   interval   vsync-aligned time between two frames (the `requestAnimationFrame` timestamp)
 *   steps      fixed rules steps the loop ran in that frame (0, 1, 2 ...)
 *   sim        `run.step` + the bot + `drainEvents`
 *   events     fx / hud / sound `onEvents`
 *   fxUpdate   `fx.update`
 *   art        `art.draw` (view building for the yard, the Warden and the dead)
 *   fx         `fx.draw`
 *   ui         `hud.update`
 *   engine     the rest of the render callback: the renderer's own encode and submit
 *   work       the whole frame callback, first update to the last submit
 *   gpu        GPU ms from timestamp queries (every `GPU_EVERY`th frame), split by pass
 *   heap       JS heap growth between frames (allocation rate) and drops (collections)
 *
 * Nothing here allocates per frame: samples go into fixed rings. `report()` allocates (it sorts
 * copies); call it from a test or the overlay, not from a hot path.
 *
 * `window.__gw.perf` is this object. `?perf=1` shows the overlay.
 */
import type { GwCtx } from './ctx';

export const SEC = {
  sim: 0,
  events: 1,
  fxUpdate: 2,
  art: 3,
  fx: 4,
  ui: 5,
} as const;
const SECTION_NAMES = ['sim', 'events', 'fxUpdate', 'art', 'fx', 'ui'] as const;
const N_SEC = SECTION_NAMES.length;
/** Frames kept: a little over a minute at 60 Hz. */
const RING = 4096;
const GPU_RING = 1024;
const GPU_EVERY = 4;

export interface Quantiles {
  mean: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

export interface PerfReport {
  frames: number;
  /** Seconds of wall time the frames cover. */
  seconds: number;
  fps: number;
  /** The display's frame time as measured (the median interval), ms. */
  refreshMs: number;
  interval: Quantiles;
  /** Frames whose interval was over 1.5 display frames, and over 50 ms. */
  long: number;
  hitches: number;
  /** Share of frames that ran 0, 1, 2 and 3-or-more rules steps. */
  steps: [number, number, number, number];
  cpu: Record<(typeof SECTION_NAMES)[number] | 'engine' | 'render' | 'work', Quantiles>;
  /** The longest frames in the window, worst first: where each one's time went (ms). */
  worst: { interval: number; work: number; sim: number; draw: number; engine: number }[];
  gpu: (Quantiles & { samples: number; source: string; passes: Record<string, number> }) | null;
  heap: { kbPerSec: number; drops: number } | null;
  /** The dead in the view when the report was made, and the most seen. */
  dead: number;
  deadMax: number;
  drawCalls: number;
  instances: number;
  triangles: number;
  shadowDraws: number;
  backbuffer: { width: number; height: number; pixelRatio: number };
  renderScale: number;
}

export interface Perf {
  /** Start timing a section (one at a time; `end` closes it). */
  begin(): void;
  end(section: number): void;
  /** One rules tick ran (the scene's `update`). */
  tick(): void;
  /** How many dead the view holds this frame. */
  dead(n: number): void;
  /**
   * Where things were drawn this frame (the blend check, scripts/perf-blend.mjs): the blend
   * factor, the Warden, the camera's focus and distance, and one of the dead (its id and place).
   */
  drawn(
    alpha: number,
    hx: number,
    hz: number,
    fx: number,
    fz: number,
    dist: number,
    id: number,
    ex: number,
    ez: number,
    tick: number,
  ): void;
  /** The last frames given to `drawn`, oldest first: `[ms, ...the ten values]` each. */
  motion(): number[][];
  reset(): void;
  report(): PerfReport;
  /** Show or hide the overlay. */
  overlay(on: boolean): void;
  dispose(): void;
}

function quantiles(ring: Float32Array, n: number): Quantiles {
  if (n === 0) return { mean: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const s = ring.slice(0, n).sort();
  let sum = 0;
  for (let i = 0; i < n; i++) sum += s[i];
  const at = (q: number) => s[Math.min(n - 1, Math.floor(q * n))];
  const r = (v: number) => Math.round(v * 100) / 100;
  return {
    mean: r(sum / n),
    p50: r(at(0.5)),
    p95: r(at(0.95)),
    p99: r(at(0.99)),
    max: r(s[n - 1]),
  };
}

/** Frames of `drawn` kept, and the numbers in each. */
const DRAWN = 512;
const DRAWN_W = 11;

type Memory = { usedJSHeapSize: number };

export function createPerf(ctx: GwCtx): Perf {
  const renderer = ctx.renderer;
  const hooks = ctx.hooks;
  const interval = new Float32Array(RING);
  const steps = new Uint8Array(RING);
  const work = new Float32Array(RING);
  const render = new Float32Array(RING);
  const engine = new Float32Array(RING);
  const sec: Float32Array[] = [];
  for (let i = 0; i < N_SEC; i++) sec.push(new Float32Array(RING));
  const gpu = new Float32Array(GPU_RING);
  const passSum: Record<string, number> = {};
  const acc = new Float64Array(N_SEC);
  let n = 0; // frames written (capped at RING; the ring wraps at `head`)
  let head = 0;
  let gpuN = 0;
  let gpuHead = 0;
  let gpuSamples = 0;
  let t0 = 0;
  let frameStart = 0;
  let renderStart = 0;
  let lastVsync = 0;
  let pendingInterval = 0;
  let ticks = 0;
  let dead = 0;
  const drawnRing = new Float64Array(DRAWN * DRAWN_W);
  let drawnHead = 0;
  let deadMax = 0;
  let heapLast = 0;
  let heapGrown = 0;
  let heapDrops = 0;
  let firstAt = 0;
  let lastAt = 0;
  let raf = 0;
  let live = true;
  const mem = (performance as unknown as { memory?: Memory }).memory ?? null;

  // Registered before the loop starts, so each frame this runs before the engine's callback:
  // `frameStart` is the start of the frame's work and `ts` is the frame's vsync time.
  const onFrame = (ts: number) => {
    if (!live) return;
    frameStart = performance.now();
    pendingInterval = lastVsync > 0 ? ts - lastVsync : 0;
    lastVsync = ts;
    raf = requestAnimationFrame(onFrame);
  };
  raf = requestAnimationFrame(onFrame);

  const prevBefore = hooks.beforeRender;
  const prevAfter = hooks.afterRender;
  hooks.beforeRender = (time) => {
    prevBefore?.(time);
    renderStart = performance.now();
  };
  hooks.afterRender = (time) => {
    prevAfter?.(time);
    const now = performance.now();
    // The first frame after a reset has no interval; a frame after a hidden tab is not a frame.
    if (pendingInterval > 0 && pendingInterval < 1000) {
      const i = head;
      interval[i] = pendingInterval;
      steps[i] = Math.min(255, ticks);
      work[i] = now - frameStart;
      const r = now - renderStart;
      render[i] = r;
      let drawn = 0;
      for (let s = 0; s < N_SEC; s++) {
        sec[s][i] = acc[s];
        if (s >= SEC.art) drawn += acc[s];
      }
      engine[i] = Math.max(0, r - drawn);
      head = (head + 1) % RING;
      if (n < RING) n++;
      if (firstAt === 0) firstAt = now - pendingInterval;
      lastAt = now;
      if (mem) {
        const h = mem.usedJSHeapSize;
        if (heapLast > 0) {
          if (h > heapLast) heapGrown += h - heapLast;
          else if (h < heapLast - 65536) heapDrops++;
        }
        heapLast = h;
      }
    }
    acc.fill(0);
    ticks = 0;
    if (shown && --overlayIn <= 0) {
      overlayIn = 30;
      paint();
    }
  };

  renderer.timingEvery = GPU_EVERY;
  const offGpu = renderer.onGpuTime((ms) => {
    gpu[gpuHead] = ms;
    gpuHead = (gpuHead + 1) % GPU_RING;
    if (gpuN < GPU_RING) gpuN++;
    gpuSamples++;
    const passes = renderer.timing.passes;
    for (const k in passes) passSum[k] = (passSum[k] ?? 0) + passes[k];
  });

  let shown = false;
  let overlayIn = 0;
  let box: HTMLElement | null = null;
  const f1 = (v: number) => v.toFixed(1);
  const paint = () => {
    if (!box) return;
    const r = perf.report();
    const c = r.cpu;
    const g = r.gpu;
    const passes = g
      ? Object.entries(g.passes)
          .map(([k, v]) => `${k} ${f1(v)}`)
          .join('  ')
      : '';
    box.textContent = [
      `${f1(r.fps)} fps   interval p50 ${f1(r.interval.p50)}  p95 ${f1(r.interval.p95)}  p99 ${f1(r.interval.p99)}  max ${f1(r.interval.max)}`,
      `long ${r.long}  hitch ${r.hitches}  steps 0:${(r.steps[0] * 100).toFixed(0)}% 1:${(r.steps[1] * 100).toFixed(0)}% 2+:${((r.steps[2] + r.steps[3]) * 100).toFixed(0)}%`,
      `cpu p50/p95  work ${f1(c.work.p50)}/${f1(c.work.p95)}  sim ${f1(c.sim.p50)}/${f1(c.sim.p95)}  art ${f1(c.art.p50)}/${f1(c.art.p95)}  fx ${f1(c.fx.p50)}/${f1(c.fx.p95)}  ui ${f1(c.ui.p50)}/${f1(c.ui.p95)}  engine ${f1(c.engine.p50)}/${f1(c.engine.p95)}`,
      g
        ? `gpu p50 ${f1(g.p50)}  p95 ${f1(g.p95)} (${g.source})  ${passes}`
        : 'gpu: no timing on this device',
      `dead ${r.dead}  draws ${r.drawCalls}  inst ${r.instances}  tris ${(r.triangles / 1000).toFixed(0)}k  shadow ${r.shadowDraws}`,
      `${r.backbuffer.width}x${r.backbuffer.height} @${r.backbuffer.pixelRatio.toFixed(2)}  scale ${r.renderScale.toFixed(2)}${r.heap ? `  heap ${r.heap.kbPerSec.toFixed(0)} kB/s  gc ${r.heap.drops}` : ''}`,
    ].join('\n');
  };

  const perf: Perf = {
    begin() {
      t0 = performance.now();
    },
    end(section) {
      acc[section] += performance.now() - t0;
    },
    tick() {
      ticks++;
    },
    dead(count) {
      dead = count;
      if (count > deadMax) deadMax = count;
    },
    drawn(alpha, hx, hz, fx, fz, dist, id, ex, ez, tick) {
      const o = (drawnHead % DRAWN) * DRAWN_W;
      drawnRing[o] = performance.now();
      drawnRing[o + 1] = alpha;
      drawnRing[o + 2] = hx;
      drawnRing[o + 3] = hz;
      drawnRing[o + 4] = fx;
      drawnRing[o + 5] = fz;
      drawnRing[o + 6] = dist;
      drawnRing[o + 7] = id;
      drawnRing[o + 8] = ex;
      drawnRing[o + 9] = ez;
      drawnRing[o + 10] = tick;
      drawnHead++;
    },
    motion() {
      const rows: number[][] = [];
      for (let i = Math.max(0, drawnHead - DRAWN); i < drawnHead; i++) {
        const o = (i % DRAWN) * DRAWN_W;
        rows.push(Array.from(drawnRing.subarray(o, o + DRAWN_W)));
      }
      return rows;
    },
    reset() {
      n = 0;
      head = 0;
      gpuN = 0;
      gpuHead = 0;
      gpuSamples = 0;
      for (const k in passSum) delete passSum[k];
      heapGrown = 0;
      heapDrops = 0;
      heapLast = 0;
      firstAt = 0;
      lastAt = 0;
      deadMax = dead;
    },
    report() {
      const iv = quantiles(interval, n);
      const refresh = iv.p50 || 1000 / 60;
      let long = 0;
      let hitches = 0;
      const st: [number, number, number, number] = [0, 0, 0, 0];
      for (let i = 0; i < n; i++) {
        if (interval[i] > refresh * 1.5) long++;
        if (interval[i] > 50) hitches++;
        st[Math.min(3, steps[i])]++;
      }
      for (let i = 0; i < 4; i++) st[i] = n > 0 ? Math.round((st[i] / n) * 1000) / 1000 : 0;
      const seconds = (lastAt - firstAt) / 1000;
      const cpu = {
        engine: quantiles(engine, n),
        render: quantiles(render, n),
        work: quantiles(work, n),
      } as PerfReport['cpu'];
      for (let s = 0; s < N_SEC; s++) cpu[SECTION_NAMES[s]] = quantiles(sec[s], n);
      const order: number[] = [];
      for (let i = 0; i < n; i++) if (interval[i] > refresh * 1.5) order.push(i);
      order.sort((a, b) => interval[b] - interval[a]);
      const r1 = (v: number) => Math.round(v * 10) / 10;
      const worst = order.slice(0, 6).map((i) => ({
        interval: r1(interval[i]),
        work: r1(work[i]),
        sim: r1(sec[SEC.sim][i] + sec[SEC.events][i] + sec[SEC.fxUpdate][i]),
        draw: r1(sec[SEC.art][i] + sec[SEC.fx][i] + sec[SEC.ui][i]),
        engine: r1(engine[i]),
      }));
      const passes: Record<string, number> = {};
      for (const k in passSum) passes[k] = Math.round((passSum[k] / gpuSamples) * 100) / 100;
      const stats = renderer.stats;
      const bb = ctx.surface.backbuffer;
      return {
        frames: n,
        seconds: Math.round(seconds * 100) / 100,
        fps: seconds > 0 ? Math.round((n / seconds) * 10) / 10 : 0,
        refreshMs: refresh,
        interval: iv,
        long,
        hitches,
        steps: st,
        cpu,
        worst,
        gpu:
          gpuN > 0
            ? {
                ...quantiles(gpu, gpuN),
                samples: gpuSamples,
                source: renderer.timing.source,
                passes,
              }
            : null,
        heap: mem
          ? { kbPerSec: seconds > 0 ? Math.round(heapGrown / 1024 / seconds) : 0, drops: heapDrops }
          : null,
        dead,
        deadMax,
        drawCalls: stats.drawCalls,
        instances: stats.instances,
        triangles: stats.triangles,
        shadowDraws: stats.shadowDraws,
        backbuffer: { width: bb.width, height: bb.height, pixelRatio: bb.pixelRatio },
        renderScale: renderer.resolutionScale,
      };
    },
    overlay(on) {
      shown = on;
      if (on && !box) {
        box = document.createElement('pre');
        box.dataset.gwPerf = '';
        box.style.cssText =
          'position:fixed;left:8px;bottom:8px;z-index:99999;margin:0;padding:6px 8px;' +
          'font:11px/1.35 ui-monospace,Menlo,monospace;color:#d8e0e8;background:rgba(8,10,14,.78);' +
          'pointer-events:none;white-space:pre;border-radius:4px';
        document.body.appendChild(box);
      }
      if (box) box.style.display = on ? 'block' : 'none';
      overlayIn = 0;
    },
    dispose() {
      live = false;
      cancelAnimationFrame(raf);
      offGpu();
      renderer.timingEvery = 0;
      hooks.beforeRender = prevBefore;
      hooks.afterRender = prevAfter;
      box?.remove();
      box = null;
    },
  };
  return perf;
}
