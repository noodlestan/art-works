import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { makeTempDir } from '../../test/helpers/tempDirs/makeTempDir.js';
import { removeTempDirs } from '../../test/helpers/tempDirs/removeTempDirs.js';

import { getRepositoryCheckoutPackages } from './getRepositoryCheckoutPackages.js';

const tempDirs: string[] = [];

afterEach(async () => {
	await removeTempDirs(tempDirs);
});

describe('getRepositoryCheckoutPackages', () => {
	it('WHEN the graph resolves it returns a package state record per package', () => {
		const checkout = makeTempDir(tempDirs);
		const pkgDir = join(checkout, 'proj', 'ns', 'pkg');
		mkdirSync(pkgDir, { recursive: true });
		writeFileSync(join(pkgDir, 'package.json'), JSON.stringify({ version: '0.0.0' }));

		const records = getRepositoryCheckoutPackages(checkout, {
			projects: [{ kind: 'project', name: 'Proj', path: 'proj', namespaceNames: ['Ns'] }],
			namespaces: new Map([
				['Ns', { kind: 'namespace', name: 'Ns', path: 'ns', packageNames: ['Pkg'] }],
			]),
			packages: new Map([
				['Pkg', { kind: 'package', name: 'Pkg', canonicalName: '@scope/pkg', path: 'pkg' }],
			]),
			warnings: [],
		});

		// version 0.0.0 keeps the npm lookup out of this unit test (see scanPackageStateRecord).
		expect(records).toHaveLength(1);
		expect(records[0]).toMatchObject({
			canonicalName: '@scope/pkg',
			version: '0.0.0',
			publishedVersion: null,
			states: [],
		});
	});

	it('WHEN the graph references unknown namespaces or packages it skips them', () => {
		const checkout = makeTempDir(tempDirs);

		const records = getRepositoryCheckoutPackages(checkout, {
			projects: [{ kind: 'project', name: 'Proj', path: 'proj', namespaceNames: ['MissingNs'] }],
			namespaces: new Map(),
			packages: new Map(),
			warnings: [],
		});

		expect(records).toEqual([]);
	});
});
