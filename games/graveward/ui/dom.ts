/** Tiny DOM helpers for the UI lane (no engine import, so happy-dom tests stay light). */

export function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Sets `data-<name>` on or off, writing only on change. */
export function flag(e: HTMLElement, name: string, on: boolean): void {
  const key = name as keyof DOMStringMap;
  if (on) {
    if (e.dataset[key] === undefined) e.dataset[key] = '';
  } else if (e.dataset[key] !== undefined) {
    delete e.dataset[key];
  }
}

/** "0.00" … "1.00" in `steps` steps, built once, so value writes never allocate. */
export function fractionTable(steps: number): string[] {
  const out: string[] = [];
  for (let i = 0; i <= steps; i++) out.push((i / steps).toFixed(4));
  return out;
}

export function quantize(v: number, steps: number): number {
  if (!(v > 0)) return 0;
  if (v >= 1) return steps;
  return Math.round(v * steps);
}

const NUMS: string[] = [];
const NUM_CACHE = 20000;

/** `String(n)` for whole numbers, cached below 20000 so hot paths do not allocate. */
export function numStr(n: number): string {
  const i = Math.max(0, Math.round(n));
  if (i >= NUM_CACHE) return String(i);
  let s = NUMS[i];
  if (s === undefined) {
    s = String(i);
    NUMS[i] = s;
  }
  return s;
}
