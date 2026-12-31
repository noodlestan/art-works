import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { makeWorkspaceConfigFixture } from '../test/helpers/context/makeWorkspaceConfigFixture.js';

import { defineConfig } from './index.js';

describe('defineConfig', () => {
	it('WHEN a config is defined it returns the input config unchanged', () => {
		const config = makeWorkspaceConfigFixture('.');

		expect(defineConfig(config)).toEqual(config);
	});

	it('WHEN no checkout records path is given it defaults to checkouts under the store base path', () => {
		const config = defineConfig({
			root: { path: '/tmp/workspace' },
			data: { store: { basePath: '_records/', patterns: [] } },
		});

		expect(config.data.checkoutRecordsPath).toBe(resolve('/tmp/workspace', '_records/checkouts'));
	});

	it('WHEN a relative checkout records path is given it resolves against the store base path', () => {
		const config = defineConfig({
			root: { path: '/tmp/workspace' },
			data: {
				store: { basePath: '_records/', patterns: [] },
				checkoutRecordsPath: 'custom/checkouts',
			},
		});

		expect(config.data.checkoutRecordsPath).toBe(
			resolve('/tmp/workspace', '_records/custom/checkouts'),
		);
	});

	it('WHEN an absolute checkout records path is given it keeps it as-is', () => {
		const config = defineConfig({
			root: { path: '/tmp/workspace' },
			data: {
				store: { basePath: '_records/', patterns: [] },
				checkoutRecordsPath: '/var/records/checkouts',
			},
		});

		expect(config.data.checkoutRecordsPath).toBe('/var/records/checkouts');
	});
});
