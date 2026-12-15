/**
 * Stormwatch: the night's reports to the makers' Discord hub, through the engine's Stormwatch
 * entry (docs/stormwatch.md). Nothing else in the game imports a Stormwatch implementation or
 * the engine's `stormwatch` and `events` entries (scripts/check-boundaries.mjs holds that line).
 *
 *   - `STORMWATCH_HUB_URL` null (the kill switch): `installStormwatch` returns null. No client
 *     is built, no storage is opened, nothing is sent, no control is shown, and the shell's hooks
 *     are a null check.
 *   - a hub URL (committed: on): the real client (./real.ts), and a report (./night.ts) for each
 *     real night, in production builds.
 *   - dev builds never report to that hub. They report only when given
 *     `?sw_hub=http://127.0.0.1:<port>`, a fake hub on this machine
 *     (tests/e2e/stormwatch.spec.ts). Loopback addresses only; dropped from production builds
 *     with the rest of the dev routes (scripts/check-dist.mjs).
 */
import { uuidv7 } from '@thunderclap-engine/engine/events';
import type { Host } from '@thunderclap-engine/engine/host';
import type { ClassId, RunMode } from '../rules/types';
import type { StormwatchClient } from './client';
import { STORMWATCH_HUB_URL } from './config';
import { createNightReport, type NightReport } from './night';
import { noopClient } from './noop';
import { createRealClient, type RealClientOptions } from './real';

export type { StormwatchClient } from './client';
export { STORMWATCH_GAME_ID, STORMWATCH_HUB_URL } from './config';
export type { NightReport } from './night';

export interface Stormwatch {
  readonly client: StormwatchClient;
  /** The report for a night about to open, or null for one that sends nothing (the yard). */
  night(opts: { classId: ClassId; mode: RunMode | undefined }): NightReport | null;
}

const LOOPBACK = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/?$/;

/** The hub a dev build was asked to use (`?sw_hub=`), when it is on this machine. Else null. */
export function devHub(search: string): string | null {
  const url = new URLSearchParams(search).get('sw_hub');
  return url && LOOPBACK.test(url) ? url : null;
}

/** The client for `hubUrl`: the no-op one for null, or when the real one cannot be built. */
export function pickClient(
  hubUrl: string | null,
  host: RealClientOptions['host'],
  extra: Partial<RealClientOptions> = {},
): StormwatchClient {
  if (hubUrl === null) return noopClient;
  try {
    return createRealClient({ hubUrl, host, ...extra });
  } catch (e) {
    // Storage or crypto refused, or the URL is not https: the game plays on without Stormwatch.
    console.warn('[stormwatch] off for this page:', e);
    return noopClient;
  }
}

/** Stormwatch around a client that is on. The practice yard sends nothing. */
export function stormwatchFor(
  client: StormwatchClient,
  now: () => number = Date.now,
  newId: () => string = () => uuidv7(Date.now()),
): Stormwatch {
  return {
    client,
    night: ({ classId, mode }) =>
      mode === 'practice'
        ? null
        : createNightReport({ sink: client, classId, daily: mode === 'daily', now, newId }),
  };
}

/**
 * Build Stormwatch for this page, or return null when it is off. Null is what every caller
 * checks: `stormwatch?.night(…)`. `committed` is the hub URL (tests pass null for the kill
 * switch).
 */
export function installStormwatch(
  host: Pick<Host, 'storage'>,
  committed: string | null = STORMWATCH_HUB_URL,
): Stormwatch | null {
  let hubUrl = committed;
  let extra: Partial<RealClientOptions> = {};
  if (import.meta.env.DEV && typeof location !== 'undefined') {
    // A dev server never reports to the real hub: only to a fake one on this machine, if asked.
    const local = devHub(location.search);
    hubUrl = local;
    if (local) {
      hubUrl = local;
      // A fake hub answers at once: send soon and retry soon, so tests wait on state, not time.
      extra = { allowLoopbackHttp: true, liveDelayMs: 50, backoffBaseMs: 250 };
    }
  }
  if (hubUrl === null) return null;
  const client = pickClient(hubUrl, host, extra);
  return client.enabled ? stormwatchFor(client) : null;
}
