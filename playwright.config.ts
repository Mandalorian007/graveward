/**
 * Playwright e2e: the real game in headless Chromium with WebGPU.
 *
 * One browser run at a time on this machine: loading this config in the main Playwright process
 * takes the machine-wide e2e lock (scripts/e2e-lock.mjs) before the build and the servers
 * start, waiting in the queue if another checkout holds it. The lock goes when the run ends.
 *
 * Two servers: the production build under `vite preview` (what players get) and the dev server
 * (dev routes such as `?scene=`, `?bot=1`). Ports come from tests/e2e/ports.ts: inside
 * 5300-5399, with a per-worktree offset so parallel checkouts never share a server.
 *
 *   pnpm test:e2e                      build, serve, run every spec
 *   pnpm exec playwright test <files>  the named specs
 *   E2E_SKIP_BUILD=1 pnpm test:e2e     reuse the dist/ already built
 *   E2E_NO_LOCK=1                      skip the lock (CI only: the machine is the run's own)
 *   E2E_CHROMIUM_ARGS="--flag …"       replace the WebGPU launch flags
 */
import { defineConfig, devices } from '@playwright/test';
import { takeTurnSync } from './scripts/e2e-lock.mjs';
import { DEV_PORT, DEV_URL, PREVIEW_PORT, PREVIEW_URL } from './tests/e2e/ports';

const isCI = !!process.env.CI;

// Workers load this file too; only the main process queues (workers run inside its turn).
if (process.env.TEST_WORKER_INDEX === undefined) takeTurnSync();

/** Flags that give headless Chromium a WebGPU adapter: Metal on macOS, SwiftShader on Linux. */
function webgpuArgs(): string[] {
  const override = process.env.E2E_CHROMIUM_ARGS;
  if (override) return override.split(/\s+/).filter(Boolean);
  const args = ['--enable-unsafe-webgpu'];
  if (process.platform === 'darwin') args.push('--use-angle=metal');
  if (process.platform === 'linux') {
    args.push(
      '--use-angle=swiftshader',
      '--enable-features=Vulkan',
      '--use-webgpu-adapter=swiftshader',
    );
  }
  return args;
}

const preview = `pnpm exec vite preview --port ${PREVIEW_PORT} --strictPort --host 127.0.0.1`;

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.ts',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  // Seven lanes share this machine: two workers keep the game clock honest under load.
  workers: isCI ? 1 : 2,
  forbidOnly: isCI,
  retries: 0,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
  outputDir: 'test-results',
  use: {
    baseURL: PREVIEW_URL,
    trace: 'off',
  },
  projects: [
    {
      name: 'chromium-webgpu',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 720 },
        launchOptions: { args: webgpuArgs() },
      },
    },
  ],
  webServer: [
    {
      command: process.env.E2E_SKIP_BUILD ? preview : `pnpm build && ${preview}`,
      url: PREVIEW_URL,
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: `pnpm exec vite --port ${DEV_PORT} --strictPort --host 127.0.0.1`,
      url: DEV_URL,
      // This machine exports NODE_ENV=production, which would turn `import.meta.env.DEV` off.
      env: { NODE_ENV: 'development' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
