import type { Command } from 'commander';
import { describe, expect, it } from 'vitest';

import { parseOutputModeOption } from './parseOutputModeOption.js';

function commandWithOutput(output: unknown): Command {
	return { optsWithGlobals: () => ({ output }) } as unknown as Command;
}

describe('parseOutputModeOption', () => {
	it('WHEN the output option is quiet it returns quiet', () => {
		expect(parseOutputModeOption(commandWithOutput('quiet'))).toBe('quiet');
	});

	it('WHEN the output option is verbose it returns verbose', () => {
		expect(parseOutputModeOption(commandWithOutput('verbose'))).toBe('verbose');
	});

	it('WHEN the output option is anything else it falls back to normal', () => {
		expect(parseOutputModeOption(commandWithOutput('loud'))).toBe('normal');
	});

	it('WHEN the output option is unset it falls back to normal', () => {
		expect(parseOutputModeOption(commandWithOutput(undefined))).toBe('normal');
	});
});
