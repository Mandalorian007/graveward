/**
 * The game's two faces, bundled with the build (no network): Cinzel for display (titles, the
 * dawn clock, buttons) and Alegreya Sans for body text, both SIL OFL 1.1, from the @fontsource
 * packages. Import once, from main.ts.
 *
 * Only what the game draws ships: the latin subset, as woff2 (every browser with WebGPU reads
 * it, so the packages' woff fallbacks would be dead weight), in the weights the stylesheets ask
 * for. Cinzel 600 and 800 (a 700 falls to the 800); Alegreya Sans 400 and 700 (a 600 falls to
 * the 700). Vite copies the four files into dist/ with hashed names.
 *
 * Other lanes use them through CSS vars on the overlay root (see `game/styles.ts`):
 *   --gw-font-display   Cinzel, then Georgia
 *   --gw-font-body      Alegreya Sans, then the system sans
 */
import alegreya400 from '@fontsource/alegreya-sans/files/alegreya-sans-latin-400-normal.woff2?url';
import alegreya700 from '@fontsource/alegreya-sans/files/alegreya-sans-latin-700-normal.woff2?url';
import cinzel600 from '@fontsource/cinzel/files/cinzel-latin-600-normal.woff2?url';
import cinzel800 from '@fontsource/cinzel/files/cinzel-latin-800-normal.woff2?url';

export const FONT_DISPLAY = "'Cinzel', Georgia, 'Times New Roman', serif";
export const FONT_BODY = "'Alegreya Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";

const FACES: readonly { family: string; weight: number; url: string }[] = [
  { family: 'Cinzel', weight: 600, url: cinzel600 },
  { family: 'Cinzel', weight: 800, url: cinzel800 },
  { family: 'Alegreya Sans', weight: 400, url: alegreya400 },
  { family: 'Alegreya Sans', weight: 700, url: alegreya700 },
];

const STYLE_ID = 'gw-fonts';

/** `swap`: text shows at once in the fallback and changes face when the file lands. */
function install(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  // index.html declares Cinzel 800 itself, for its loading screen: one face per weight.
  const declared = new Set(
    [...(doc.fonts ?? [])].map((f) => `${f.family.replace(/['"]/g, '')} ${f.weight}`),
  );
  style.textContent = FACES.filter((f) => !declared.has(`${f.family} ${f.weight}`))
    .map(
      (f) =>
        `@font-face{font-family:'${f.family}';font-style:normal;font-display:swap;` +
        `font-weight:${f.weight};src:url(${JSON.stringify(f.url)}) format('woff2')}`,
    )
    .join('\n');
  doc.head.append(style);
}

if (typeof document !== 'undefined') install(document);
