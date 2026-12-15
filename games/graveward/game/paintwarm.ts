/**
 * Paint warm-up: every look the HUD and the panels can take, painted once at the start.
 *
 * The browser draws the DOM on the GPU too, and it builds a new GPU program the first time it
 * meets a new kind of paint (a gradient under a blend mode, a blurred shadow on a rounded box,
 * a backdrop filter). On a machine that has never drawn it, that stops every frame for
 * 80 to 170 ms (measured, scripts/perf-paint.mjs), and the page can do nothing about it once it
 * has begun. The game's own first uses are spread over the night: the first level-up panel, the
 * first elite's plate, the Bell-Eater's bar. Each would cost one long frame in the middle of
 * play, once per machine.
 *
 * So when the first night is made (the dusk rite is up: a still screen), this builds one small
 * element for every rule in the page's stylesheets, in a closed shadow tree with a copy of
 * those stylesheets, every one in the same small cell, shows the stack for 400 ms shrunk to
 * a 2 by 2 pixel spot in the top-left corner of the dark dusk screen, and removes it. The
 * browser builds its programs then. What does not work, measured with scripts/perf-paint.mjs:
 * hiding it with opacity (a look painted inside a see-through group is a different program
 * from the same look painted plainly, and the real one still stalls), an opaque lid over it,
 * and putting it off-screen (the browser does not paint what is outside the window). Nothing
 * in the page can see inside (a closed shadow tree: no selector, no test, no screen reader
 * reaches it), and nothing in it can be clicked.
 *
 * It follows the stylesheets, so a rule another lane adds is covered without a change here.
 * What it cannot reach: looks that exist only part-way through a keyframe animation.
 */

/** One element to build for a selector: its tag, classes, attributes and the elements under it. */
export interface WarmNode {
  tag: string;
  classes: string[];
  attrs: [string, string][];
  children: WarmNode[];
}

const PSEUDO_ELEMENT = /::[a-zA-Z-]+(\([^)]*\))?/g;
/** Tags a selector may name that are safe and useful to build. */
const TAGS = new Set(['div', 'span', 'b', 'i', 'p', 'button', 'input', 'label', 'h1', 'h2', 'h3']);
const TAGS_MORE = new Set(['ul', 'li', 'em', 'strong', 'small', 'kbd', 'section', 'header']);

/** Drop `:name` and `:name(...)` (with nested brackets) from a selector. */
function stripPseudoClasses(sel: string): string {
  let out = '';
  let i = 0;
  while (i < sel.length) {
    const c = sel[i];
    if (c === '[') {
      const end = sel.indexOf(']', i);
      if (end < 0) return out;
      out += sel.slice(i, end + 1);
      i = end + 1;
    } else if (c === ':') {
      i++;
      while (i < sel.length && /[a-zA-Z-]/.test(sel[i])) i++;
      if (sel[i] === '(') {
        let depth = 1;
        i++;
        while (i < sel.length && depth > 0) {
          if (sel[i] === '(') depth++;
          else if (sel[i] === ')') depth--;
          i++;
        }
      }
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

function compound(text: string): WarmNode | null {
  const node: WarmNode = { tag: 'div', classes: [], attrs: [], children: [] };
  const re =
    /\.([\w-]+)|#[\w-]+|\[([\w-]+)(?:[~|^$*]?=\s*"?([^"\]]*)"?)?\s*\]|^([a-zA-Z][\w-]*)|\*/g;
  let m: RegExpExecArray | null = re.exec(text);
  let any = false;
  while (m) {
    any = true;
    if (m[1]) node.classes.push(m[1]);
    else if (m[2]) node.attrs.push([m[2], m[3] ?? '']);
    else if (m[4]) {
      const tag = m[4].toLowerCase();
      if (!TAGS.has(tag) && !TAGS_MORE.has(tag)) return null;
      node.tag = tag;
    }
    m = re.exec(text);
  }
  return any ? node : null;
}

/**
 * The elements that one selector (no commas) matches, outermost first, or null when it names
 * something this does not build (`html`, `body`, `canvas`). Pseudo-classes and pseudo-elements
 * are dropped: `.a:hover > .b::before` builds `.a > .b`. A sibling (`+`, `~`) is built as a
 * second child of the same parent. Pure: no DOM.
 */
export function warmTree(selector: string): WarmNode | null {
  const sel = stripPseudoClasses(selector.replace(PSEUDO_ELEMENT, '')).trim();
  if (!sel) return null;
  // Split on combinators outside brackets.
  const parts: string[] = [];
  const combos: string[] = [];
  let cur = '';
  let inAttr = false;
  let pending = '';
  for (const c of sel) {
    if (inAttr) {
      cur += c;
      if (c === ']') inAttr = false;
    } else if (c === '[') {
      if (pending && cur === '' && parts.length > 0) combos.push(pending.trim() || ' ');
      pending = '';
      inAttr = true;
      cur += c;
    } else if (c === ' ' || c === '>' || c === '+' || c === '~') {
      if (cur) {
        parts.push(cur);
        cur = '';
      }
      pending += c;
    } else {
      if (pending && parts.length > 0 && cur === '') combos.push(pending.trim() || ' ');
      pending = '';
      cur += c;
    }
  }
  if (cur) parts.push(cur);
  if (parts.length === 0) return null;
  let root: WarmNode | null = null;
  let parent: WarmNode | null = null;
  let last: WarmNode | null = null;
  for (let i = 0; i < parts.length; i++) {
    const node = compound(parts[i]);
    if (!node) return null;
    if (!last) root = node;
    else {
      const combo = combos[i - 1] ?? ' ';
      if (combo === '+' || combo === '~') {
        // A sibling: under the same parent (a root sibling gets a plain wrapper).
        if (!parent) {
          parent = { tag: 'div', classes: [], attrs: [], children: [last] };
          root = parent;
        }
        parent.children.push(node);
      } else {
        last.children.push(node);
        parent = last;
      }
    }
    last = node;
  }
  return root;
}

/** Split a selector list on its top-level commas. */
export function splitSelectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const c of list) {
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    if (c === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** How long the warm-up stays painted (ms): a few frames for the browser to draw it. */
const SHOW_MS = 400;
/** Each rule's cell (CSS px), and the size it is shown at: a spot no one sees on the dark dusk. */
const CELL = 40;
const SPECK = 2;
const WARM_Z = 2147483647;

let warmed = false;

function build(doc: Document, node: WarmNode, leafText: string): HTMLElement {
  const el = doc.createElement(node.tag);
  if (node.classes.length) el.className = node.classes.join(' ');
  for (const [k, v] of node.attrs) {
    // `hidden` and the like would take the element out of the picture.
    if (k === 'hidden' || k === 'inert') continue;
    try {
      el.setAttribute(k, v);
    } catch {
      // An attribute name the DOM refuses: the rule goes unwarmed.
    }
  }
  if (node.tag === 'input') (el as HTMLInputElement).tabIndex = -1;
  if (node.children.length === 0 && node.tag !== 'input') el.textContent = leafText;
  for (const c of node.children) el.append(build(doc, c, leafText));
  return el;
}

function collect(rules: CSSRuleList, seen: Set<string>, out: WarmNode[]): void {
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i] as CSSRule & { selectorText?: string; cssRules?: CSSRuleList };
    if (typeof rule.selectorText === 'string') {
      for (const sel of splitSelectors(rule.selectorText)) {
        const key = stripPseudoClasses(sel.replace(PSEUDO_ELEMENT, '')).trim();
        if (seen.has(key)) continue;
        seen.add(key);
        const tree = warmTree(sel);
        if (tree) out.push(tree);
      }
    }
    // Media and supports blocks (keyframes have no selectors and add nothing).
    if (rule.cssRules && typeof rule.selectorText !== 'string') collect(rule.cssRules, seen, out);
  }
}

/**
 * Paint every styled look once (see the header). Runs once per page; later calls do nothing.
 * Returns how many element trees were built (0 when it did not run).
 */
export function warmPaint(doc: Document, force = false, debug = false): number {
  if (warmed && !force) return 0;
  warmed = true;
  const styles = doc.querySelectorAll('style');
  if (styles.length === 0 || typeof doc.body?.attachShadow !== 'function') return 0;
  performance.mark('gw:warm-paint');
  const host = doc.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText =
    `position:fixed;left:0;top:0;width:${CELL}px;height:${CELL}px;overflow:hidden;contain:strict;` +
    `transform-origin:0 0;transform:scale(${SPECK / CELL});pointer-events:none;z-index:${WARM_Z};`;
  const shadow = host.attachShadow({ mode: debug ? 'open' : 'closed' });
  const trees: WarmNode[] = [];
  const seen = new Set<string>();
  for (const s of styles) {
    const copy = doc.createElement('style');
    copy.textContent = s.textContent;
    shadow.append(copy);
    try {
      if (s.sheet) collect(s.sheet.cssRules, seen, trees);
    } catch {
      // A sheet that cannot be read: nothing to warm from it.
    }
  }
  // No animation or transition holds a look back: each element shows its settled state.
  const still = doc.createElement('style');
  still.textContent =
    '*, *::before, *::after { animation-delay: -30s !important; animation-play-state: paused !important; transition: none !important; }';
  shadow.append(still);
  // Everything sits in one box that stands in for the UI root (its variables come from the
  // `.gw-root` rule; the ones the HUD sets element by element get a middling value here).
  const box = doc.createElement('div');
  box.className = 'gw-root';
  box.style.cssText =
    `position:relative;display:block;width:${CELL}px;height:${CELL}px;contain:strict;` +
    '--c:#8fb4c8;--v:0.5;--cd:0.5;--p:50%;--a:0.5;--n:1;';
  for (let i = 0; i < trees.length; i++) {
    // Every rule gets the same small cell, one on top of the next, and holds its fixed and
    // absolute children inside itself.
    const cell = doc.createElement('div');
    cell.style.cssText = `position:absolute;left:0;top:0;width:${CELL}px;height:${CELL}px;overflow:hidden;contain:strict;`;
    cell.append(build(doc, trees[i], '0'));
    box.append(cell);
  }
  shadow.append(box);
  doc.body.append(host);
  const win = doc.defaultView;
  // Held for a moment and then two shown frames more: the first paint of it may itself be slow.
  if (win) {
    win.setTimeout(() => {
      win.requestAnimationFrame(() => win.requestAnimationFrame(() => host.remove()));
    }, SHOW_MS);
  } else host.remove();
  performance.measure('gw:warm-paint', 'gw:warm-paint');
  return trees.length;
}
