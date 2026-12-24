import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Rules work in local dates. Pin a zone so "today" and "overdue" mean the same on every machine.
    env: { TZ: 'America/Chicago' },
    // GitHub's Intel Mac runs the database tests many times slower than a PC.
    ...(process.env['CI'] ? { testTimeout: 90_000, hookTimeout: 90_000 } : {}),
  },
});
