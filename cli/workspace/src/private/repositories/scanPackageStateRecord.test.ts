import { execSync } from 'node:child_process';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PackageRecord, PackageStateRecord } from '../resources/types.js';

import { scanPackageStateRecord } from './scanPackageStateRecord.js';

vi.mock('node:child_process', async importOriginal => {
	const actual = await importOriginal<typeof import('node:child_process')>();
	return { ...actual, execSync: vi.fn() };
});

const pkg: PackageRecord = {
	kind: 'package',
	name: 'Pkg',
	canonicalName: '@scope/pkg',
	path: 'pkg',
};

function recordWithVersion(version: string | null): PackageStateRecord {
	return {
		canonicalName: pkg.canonicalName,
		version,
		publishedVersion: null,
		directory: '/pkg',
		states: [],
	};
}

beforeEach(() => {
	vi.mocked(execSync).mockReset();
});

describe('scanPackageStateRecord', () => {
	it('WHEN the version is published it records the published version', () => {
		vi.mocked(execSync).mockReturnValue('1.2.3\n' as never);
		const record = recordWithVersion('1.2.3');

		scanPackageStateRecord(pkg, record);

		expect(record.publishedVersion).toBe('1.2.3');
	});

	it('WHEN npm info fails it records the published version as unknown', () => {
		vi.mocked(execSync).mockImplementation(() => {
			throw new Error('network unreachable');
		});
		const record = recordWithVersion('1.2.3');

		scanPackageStateRecord(pkg, record);

		expect(record.publishedVersion).toBe('unknown');
	});

	it('WHEN the version is 0.0.0 it does not query npm', () => {
		const record = recordWithVersion('0.0.0');

		scanPackageStateRecord(pkg, record);

		expect(execSync).not.toHaveBeenCalled();
		expect(record.publishedVersion).toBeNull();
	});

	it('WHEN there is no local version it does not query npm', () => {
		const record = recordWithVersion(null);

		scanPackageStateRecord(pkg, record);

		expect(execSync).not.toHaveBeenCalled();
		expect(record.publishedVersion).toBeNull();
	});
});
