import type { Command } from 'commander';
import { describe, expect, it } from 'vitest';

import { parseConfigDebugOption } from './parseConfigDebugOption.js';

function commandWithConfigCache(configCache: unknown): Command {
	return { optsWithGlobals: () => ({ configCache }) } as unknown as Command;
}

describe('parseConfigDebugOption', () => {
	it('WHEN --no-config-cache is given it returns false', () => {
		expect(parseConfigDebugOption(commandWithConfigCache(false))).toBe(false);
	});

	it('WHEN the config cache option is unset it returns true', () => {
		expect(parseConfigDebugOption(commandWithConfigCache(undefined))).toBe(true);
	});

	it('WHEN the config cache option is enabled it returns true', () => {
		expect(parseConfigDebugOption(commandWithConfigCache(true))).toBe(true);
	});
});
