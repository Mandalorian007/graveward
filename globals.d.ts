/**
 * Build-time globals, replaced with string literals by Vite (`define` in vite.config.ts), in the
 * dev server, the production build and the unit tests alike.
 */

/** The app version: package.json version, then the short commit, e.g. "0.1.0+abc1234". */
declare const __APP_VERSION__: string;
/** The short commit alone, e.g. "abc1234" ("dev" when the build has no git). */
declare const __APP_COMMIT__: string;
