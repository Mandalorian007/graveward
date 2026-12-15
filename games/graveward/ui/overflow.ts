/**
 * The text half of the layout guard (`window.__gwOverflows`). The engine's layout check sees a
 * widget larger than its region; it cannot see a word that runs out of its own card, such as a
 * long class name on a narrow phone. This walks the open panels' headings, titles and button
 * labels and lists every one whose text is wider than the box that holds it, or that runs past
 * the edge of its card.
 *
 * Read only when a test asks (never per frame): it measures text, which costs a layout.
 */

/** Text that must never be cut or spill: headings, card titles, kickers and button labels. */
export const TEXT_GUARD_SELECTOR = [
  '.gw-heading',
  '.gw-banner',
  '.gw-title',
  '.gw-kicker',
  '.gw-btn',
  '.gw-title-word',
  'h1',
  'h2',
  'h3',
].join(', ');

/** What holds a guarded text: it must stay inside this box. */
const BOX_SELECTOR = '.gw-card, .gw-btn, .gw-daily-card, .gw-sheet, .gw-panel';

/** Sub-pixel rounding allowed, CSS px. */
const SLACK = 1.5;

export interface TextOverflow {
  readonly kind: 'text';
  /** The words that do not fit (cut to 40 characters). */
  readonly text: string;
  /** The panel it is on (`data-panel`), or '' when it is on none. */
  readonly panel: string;
  /** How far past its box it runs, CSS px. */
  readonly by: number;
}

function shown(e: Element, win: Window): boolean {
  if (e.getClientRects().length === 0) return false;
  const cs = win.getComputedStyle(e);
  return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0;
}

/**
 * Every guarded text inside `root` (the panels layer) that is wider than its own box, or whose
 * words run past the left or right edge of the card, button or sheet that holds it.
 * Panels under another panel (an inert host) are skipped: they are hidden.
 */
export function textOverflows(root: ParentNode): TextOverflow[] {
  const doc = (root as Node).ownerDocument ?? (root as Document);
  const win = doc.defaultView;
  if (!win) return [];
  const out: TextOverflow[] = [];
  const range = doc.createRange();
  for (const e of root.querySelectorAll(TEXT_GUARD_SELECTOR)) {
    if (!(e instanceof win.HTMLElement)) continue;
    if (e.closest('[inert]') || !shown(e, win)) continue;
    const words = (e.textContent ?? '').trim();
    if (!words) continue;
    let by = 0;
    // A box that clips or scrolls its own text.
    if (e.clientWidth > 0 && e.scrollWidth - e.clientWidth > SLACK)
      by = e.scrollWidth - e.clientWidth;
    // Words that spill out of the card that holds them.
    // A button holds its own label; anything else is held by the nearest card or sheet.
    const holder = e.matches('.gw-btn') ? e : e.parentElement?.closest(BOX_SELECTOR);
    if (holder) {
      range.selectNodeContents(e);
      const t = range.getBoundingClientRect();
      const b = holder.getBoundingClientRect();
      if (t.width > 0) by = Math.max(by, t.right - b.right, b.left - t.left);
    }
    if (by > SLACK) {
      out.push({
        kind: 'text',
        text: words.slice(0, 40),
        panel: e.closest<HTMLElement>('[data-panel]')?.dataset.panel ?? '',
        by: Math.round(by),
      });
    }
  }
  range.detach();
  return out;
}
