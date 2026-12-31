import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		include: ['**/*.test.ts'],
		// Git-fixture suites spawn many git processes; the 5s default flakes
		// under full-suite/pre-commit load (green in isolation).
		testTimeout: 10_000,
		hookTimeout: 10_000,
		coverage: {
			provider: 'v8',
			reporter: ['text', 'text-summary'],
			exclude: ['src/index.ts'],
			thresholds: {
				lines: 90,
				functions: 90,
				branches: 75,
				statements: 90,
			},
		},
	},
});
