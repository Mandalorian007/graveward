/**
 * Touch play. Moving is the only verb, so a thumb anywhere below the top band is a floating
 * stick: it lands where the thumb lands and walks the warden towards the drag. The stick feeds
 * the same `up/down/left/right` actions as the keys (engine touch zones), so the night scene reads
 * one input. A round pause button sits top right, inside the band the stick never starts in.
 *
 * On the overlay root: `data-touch` while the last input was a touch (CSS shows the pause button
 * then), and the scene from `setScene`. The stick only takes thumbs during the night, never under
 * a panel.
 */
import { createTouchZones } from '@thunderclap-engine/engine/input';
import { h } from '@thunderclap-engine/engine/ui';
import type { GwCtx } from './ctx';
import { KEEPOUT_TOP } from './styles';

/** CSS px of drag for a full-speed walk. */
export const STICK_RADIUS = 56;
export const STICK_DEAD_ZONE = 0.12;

export interface TouchControls {
  /** Thumbs move the warden only while this is on (the night, no panel up). */
  setEnabled(on: boolean): void;
  /** Once a tick, after input: moves the drawn stick. No allocation unless it moved. */
  update(): void;
  dispose(): void;
}

const PAUSE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>';

export function installTouch(ctx: GwCtx, onPause: () => void): TouchControls {
  const { input, ui, surface } = ctx;
  const zones = createTouchZones(input, {
    zones: {
      stick: {
        kind: 'stick',
        rect: (w, hgt) => ({ x: 0, y: hgt * KEEPOUT_TOP, w, h: hgt * (1 - KEEPOUT_TOP) }),
        anchor: 'down',
        radius: STICK_RADIUS,
        deadZone: STICK_DEAD_ZONE,
      },
    },
    bindings: {
      left: { zone: 'stick', axis: 'x', dir: -1 },
      right: { zone: 'stick', axis: 'x', dir: 1 },
      up: { zone: 'stick', axis: 'y', dir: -1 },
      down: { zone: 'stick', axis: 'y', dir: 1 },
    },
  });
  zones.enabled = false;
  const stick = zones.zones.stick;

  // The drawn stick: a ring where the thumb landed and a knob under it.
  const base = h('i');
  const knob = h('b');
  const drawn = h('div', { class: 'gw-stick', 'aria-hidden': 'true' }, base, knob);
  document.body.append(drawn);

  const pauseBtn = h('button', {
    class: 'gw-touch-pause',
    type: 'button',
    'aria-label': 'Pause',
    'data-action': 'touch-pause',
  });
  pauseBtn.innerHTML = PAUSE_ICON;
  pauseBtn.addEventListener('click', () => onPause());
  ui.root.append(pauseBtn);

  const syncDevice = () => {
    ui.root.toggleAttribute('data-touch', input.lastDevice === 'touch');
  };
  const offDevice = input.on('device', syncDevice);
  syncDevice();

  let shown = false;
  let left = 0;
  let top = 0;
  let ox = Number.NaN;
  let oy = Number.NaN;
  let kx = Number.NaN;
  let ky = Number.NaN;

  return {
    setEnabled(on) {
      zones.enabled = on;
    },
    update() {
      const on = zones.enabled && stick.active;
      if (on !== shown) {
        shown = on;
        drawn.toggleAttribute('data-on', on);
        // Where the canvas sits on the page, read once per thumb (not every tick).
        if (on) {
          const r = surface.canvas.getBoundingClientRect();
          left = r.left;
          top = r.top;
        }
      }
      if (!on) return;
      const bx = Math.round(left + stick.originX);
      const by = Math.round(top + stick.originY);
      const nx = Math.round(bx + stick.x * STICK_RADIUS);
      const ny = Math.round(by + stick.y * STICK_RADIUS);
      if (bx !== ox || by !== oy) {
        ox = bx;
        oy = by;
        base.style.left = `${bx}px`;
        base.style.top = `${by}px`;
      }
      if (nx !== kx || ny !== ky) {
        kx = nx;
        ky = ny;
        knob.style.left = `${nx}px`;
        knob.style.top = `${ny}px`;
      }
    },
    dispose() {
      offDevice();
      zones.destroy();
      drawn.remove();
      pauseBtn.remove();
    },
  };
}
