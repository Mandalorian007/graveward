/**
 * The game's two faces, bundled with the build (no network): Cinzel for display (titles, the
 * dawn clock, buttons) and Alegreya Sans for body text, both SIL OFL 1.1, from the @fontsource
 * packages. Vite copies the font files into dist/. Import once, from main.ts.
 *
 * Other lanes use them through CSS vars on the overlay root (see `game/styles.ts`):
 *   --gw-font-display   Cinzel, then Georgia
 *   --gw-font-body      Alegreya Sans, then the system sans
 */
import '@fontsource/cinzel/latin-600.css';
import '@fontsource/cinzel/latin-800.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';

export const FONT_DISPLAY = "'Cinzel', Georgia, 'Times New Roman', serif";
export const FONT_BODY = "'Alegreya Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";
