import { defineConfig } from 'vitest/config'

// Pure-TypeScript unit tests only (planner, URI codec, math). No React Native runtime.
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
})
