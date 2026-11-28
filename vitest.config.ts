import { defineConfig } from 'vitest/config';

// The tests cover the parts with rules in them: the maths engine, the server, the store and the
// layout. They are plain TypeScript with no DOM, so they run in Node in a few seconds.
export default defineConfig({
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
});
