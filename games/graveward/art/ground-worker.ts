/**
 * A worker that paints one part of the ground's sheets (art/ground-bake.ts sends the part's
 * name) and posts it back, its buffers transferred. The same code as on the main thread, so the
 * pixels are the same.
 */
import { type GroundPart, paintGroundPart } from './yard-ground';

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<GroundPart>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};

scope.onmessage = (e) => {
  const part = e.data;
  const t0 = performance.now();
  const data = paintGroundPart(part) as unknown as Record<string, Uint8Array<ArrayBuffer>>;
  scope.postMessage(
    { part, data, ms: performance.now() - t0 },
    Object.values(data).map((a) => a.buffer),
  );
};
