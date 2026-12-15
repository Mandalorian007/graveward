/**
 * Stormwatch (docs/stormwatch.md): the one switch.
 *
 * `STORMWATCH_HUB_URL` is the hub this game reports to, or null. It is on: production builds
 * report nights to the makers' hub below. Null means Stormwatch is off: no control on any page,
 * no request of any kind, nothing stored. Turning it on was a deliberate step with its own order
 * (docs/stormwatch.md); the kill switch is setting this back to null and publishing the build.
 * Dev servers never report here, only to a fake hub on this machine (`?sw_hub=`).
 *
 * The value must be an `https://` address. It is public (it ships in the bundle), never a secret.
 */
export const STORMWATCH_HUB_URL: string | null = 'https://opulent-cat-636.convex.site';

/** This game's key on the hub. Permanent once the hub has seen an event under it. */
export const STORMWATCH_GAME_ID = 'graveward';
