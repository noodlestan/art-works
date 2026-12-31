import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { makeTempDir } from '../../test/helpers/tempDirs/makeTempDir.js';
import { removeTempDirs } from '../../test/helpers/tempDirs/removeTempDirs.js';

import { removeLegacyBundle } from './removeLegacyBundle.js';

const tempDirs: string[] = [];

afterEach(async () => {
	await removeTempDirs(tempDirs);
});

describe('removeLegacyBundle', () => {
	it('WHEN a legacy bundle exists at the root it removes it', () => {
		const root = makeTempDir(tempDirs);
		const bundle = join(root, '.art-workspace-bundle.mjs');
		writeFileSync(bundle, 'legacy');

		removeLegacyBundle(root);

		expect(existsSync(bundle)).toBe(false);
	});

	it('WHEN no legacy bundle exists it does nothing', () => {
		const root = makeTempDir(tempDirs);

		expect(() => removeLegacyBundle(root)).not.toThrow();
		expect(existsSync(join(root, '.art-workspace-bundle.mjs'))).toBe(false);
	});
});
