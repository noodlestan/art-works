import { describe, expect, it } from 'vitest';

import { formatError } from './formatError.js';

describe('formatError', () => {
	it('WHEN the error is an Error it returns its message', () => {
		expect(formatError(new Error('boom'))).toBe('boom');
	});

	it('WHEN the error is a string it returns the string', () => {
		expect(formatError('boom')).toBe('boom');
	});

	it('WHEN the error is another value it stringifies it', () => {
		expect(formatError(42)).toBe('42');
	});
});
