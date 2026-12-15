/** Stormwatch switched off: every call does nothing, touches no storage, sends nothing. */
import type { StormwatchClient } from './client';

export const noopClient: StormwatchClient = {
  enabled: false,
  playerId: null,
  emit() {},
  onGrants: () => () => {},
  signIn() {},
  completeSignIn: async () => ({ status: 'none' }),
  linked: () => null,
  unlink: async () => {},
};
