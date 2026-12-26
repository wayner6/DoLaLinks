import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  // Not `.test.ts` / `.spec.ts`, which vitest would pick up
  testMatch: '**/*.e2e.ts',
  outputDir: '.playwright/results',
  fullyParallel: true,
  workers: 4,
  timeout: 15_000,
  reporter: 'list',
})
