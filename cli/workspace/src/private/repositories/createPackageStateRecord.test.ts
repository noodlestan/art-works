import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { makeTempDir } from '../../test/helpers/tempDirs/makeTempDir.js';
import { removeTempDirs } from '../../test/helpers/tempDirs/removeTempDirs.js';

import { createPackageStateRecord } from './createPackageStateRecord.js';

const tempDirs: string[] = [];

afterEach(async () => {
	await removeTempDirs(tempDirs);
});

const pkg = { kind: 'package' as const, name: 'Pkg', canonicalName: '@scope/pkg', path: 'pkg' };

function writePackageJson(dir: string, contents: string) {
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, 'package.json'), contents);
}

describe('createPackageStateRecord', () => {
	it('WHEN the package.json exists at the project/namespace path it reads the version', () => {
		const checkout = makeTempDir(tempDirs);
		writePackageJson(join(checkout, 'proj', 'ns', 'pkg'), JSON.stringify({ version: '1.2.3' }));

		const { pkgPath, record } = createPackageStateRecord(checkout, 'proj', 'ns', pkg);

		expect(pkgPath).toBe(join(checkout, 'proj', 'ns', 'pkg'));
		expect(record.version).toBe('1.2.3');
		expect(record.states).toEqual([]);
	});

	it('WHEN the package.json only exists at the project path it falls back to that path', () => {
		const checkout = makeTempDir(tempDirs);
		writePackageJson(join(checkout, 'proj', 'pkg'), JSON.stringify({ version: '4.5.6' }));

		const { pkgPath, record } = createPackageStateRecord(checkout, 'proj', 'ns', pkg);

		expect(pkgPath).toBe(join(checkout, 'proj', 'pkg'));
		expect(record.version).toBe('4.5.6');
	});

	it('WHEN no package.json exists it records the no package.json state', () => {
		const checkout = makeTempDir(tempDirs);

		const { record } = createPackageStateRecord(checkout, 'proj', 'ns', pkg);

		expect(record.version).toBeNull();
		expect(record.states).toEqual(['no package.json']);
	});

	it('WHEN the package.json is invalid JSON it records the no package.json state', () => {
		const checkout = makeTempDir(tempDirs);
		writePackageJson(join(checkout, 'proj', 'ns', 'pkg'), 'not json');

		const { record } = createPackageStateRecord(checkout, 'proj', 'ns', pkg);

		expect(record.version).toBeNull();
		expect(record.states).toEqual(['no package.json']);
	});
});
