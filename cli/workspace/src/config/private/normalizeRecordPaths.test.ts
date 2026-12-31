import { describe, expect, it } from 'vitest';

import { DEFAULT_RECORDS_PATTERN } from '../constants.js';

import { normalizeRecordPaths } from './normalizeRecordPaths.js';

describe('normalizeRecordPaths', () => {
	it('WHEN no records config is given it returns the default pattern', () => {
		expect(normalizeRecordPaths()).toEqual([DEFAULT_RECORDS_PATTERN]);
	});

	it('WHEN defaults are given it fills missing fields from the defaults', () => {
		const [pattern] = normalizeRecordPaths({
			defaults: { base: 'records', pattern: '*.md', gitignore: false },
			paths: [{ pattern: '*.txt' }],
		});

		expect(pattern).toMatchObject({ base: 'records', pattern: '*.txt', gitignore: false });
		expect(pattern?.ignored).toEqual(DEFAULT_RECORDS_PATTERN.ignored);
	});

	it('WHEN a path and the defaults both exclude entries it concatenates them', () => {
		const [pattern] = normalizeRecordPaths({
			defaults: { excluded: ['b/'] },
			paths: [{ excluded: ['a/'] }],
		});

		expect(pattern?.excluded).toEqual(['a/', 'b/']);
	});

	it('WHEN paths are given without defaults it fills the rest from the default pattern', () => {
		const [pattern] = normalizeRecordPaths({ paths: [{ base: 'data' }] });

		expect(pattern).toMatchObject({
			base: 'data',
			pattern: DEFAULT_RECORDS_PATTERN.pattern,
			gitignore: DEFAULT_RECORDS_PATTERN.gitignore,
		});
	});
});
