import { createOperationFailure, createOperationSuccess } from '@art-lib/operations';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { doCheckoutRun } from '../../private/commands/checkouts/doCheckoutRun.js';
import { createCheckoutRunOperation } from '../../private/operations/createCheckoutRunOperation.js';
import { scanCheckoutState } from '../../private/scan/scanCheckoutState.js';
import { makeCheckoutFixture } from '../../test/helpers/checkout/makeCheckoutFixture.js';
import { makeCheckoutScanFixture } from '../../test/helpers/checkout/makeCheckoutScanFixture.js';
import { createWorkspaceContextMock } from '../../test/helpers/context/createWorkspaceContextMock.js';
import { makeTempDir } from '../../test/helpers/tempDirs/makeTempDir.js';
import { removeTempDirs } from '../../test/helpers/tempDirs/removeTempDirs.js';

import { runCheckoutsRun } from './runCheckoutsRun.js';

vi.mock('../../private/resources/repository/loadRepositoryRecords.js', () => ({
	loadRepositoryRecords: vi.fn(async () => []),
}));
vi.mock('../../private/resources/checkout/loadCheckoutRecords.js', () => ({
	loadCheckoutRecords: vi.fn(async () => []),
}));
vi.mock('../../private/store/hydrateStoreFromRecords.js', () => ({
	hydrateStoreFromRecords: vi.fn(),
}));
vi.mock('../../private/scan/scanCheckoutState.js', () => ({ scanCheckoutState: vi.fn() }));
vi.mock('../../private/commands/checkouts/doCheckoutRun.js', () => ({ doCheckoutRun: vi.fn() }));

const tempDirs: string[] = [];

function createContext(...args: Parameters<typeof createWorkspaceContextMock>) {
	const ctx = createWorkspaceContextMock(...args);
	vi.mocked(ctx.operations.all).mockReturnValue([]);
	return ctx;
}

function addCheckout(
	ctx: ReturnType<typeof createContext>,
	name: string,
	location: string,
	scenarios: Parameters<typeof makeCheckoutScanFixture>[0] = [],
) {
	ctx.store.addCheckout(
		makeCheckoutFixture({
			record: { name, location, branch: 'main', repository: undefined },
			path: `/checkouts/${location}`,
			scan: makeCheckoutScanFixture(scenarios),
		}),
	);
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.spyOn(console, 'info').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.mocked(scanCheckoutState).mockImplementation(async (_ctx, checkout) => checkout);
	// Mirrors doCheckoutRun's logging contract; execution itself is covered
	// for real in doCheckoutRun.test.ts.
	vi.mocked(doCheckoutRun).mockImplementation(async (ctx, checkout, command) => {
		const pending = createCheckoutRunOperation(checkout, command);
		ctx.operations.log(pending);
		if (!checkout.scan?.state('exists').exists) {
			ctx.operations.log(createOperationFailure(pending, new Error('checkout not cloned')));
		} else if (command.includes('exit 1')) {
			ctx.operations.log(createOperationFailure(pending, new Error('Exit code: 1')));
		} else {
			ctx.operations.log(createOperationSuccess(pending));
		}
		return checkout;
	});
});

afterEach(async () => {
	await removeTempDirs(tempDirs);
	vi.restoreAllMocks();
});

describe('checkouts run command', () => {
	it('WHEN neither -c nor --all is provided, it prints usage and runs nothing', async () => {
		const ctx = createContext(makeTempDir(tempDirs));

		await runCheckoutsRun(ctx, { command: 'touch marker.txt' });

		expect(ctx.operations.log).toHaveBeenCalledWith(
			expect.objectContaining({ operation: 'command', outcome: 'pending' }),
		);
		expect(ctx.operations.log).toHaveBeenCalledWith(
			expect.objectContaining({ operation: 'command', outcome: 'failure' }),
		);
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Usage: Use '));
		expect(doCheckoutRun).not.toHaveBeenCalled();
	});

	it('WHEN --all is provided, it runs the command in every checkout', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'Art', 'art');
		addCheckout(ctx, 'Purrception', 'purr');

		await runCheckoutsRun(ctx, { command: 'touch marker.txt', all: true });

		expect(doCheckoutRun).toHaveBeenCalledTimes(2);
		expect(doCheckoutRun).toHaveBeenCalledWith(
			ctx,
			expect.objectContaining({ record: expect.objectContaining({ name: 'Art' }) }),
			'touch marker.txt',
		);
		expect(ctx.operations.log).toHaveBeenCalledWith(
			expect.objectContaining({ operation: 'run', outcome: 'success' }),
		);
	});

	it('WHEN a pattern is provided, it runs only in matching checkouts', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'Art', 'art');
		addCheckout(ctx, 'Purrception', 'purr');

		await runCheckoutsRun(ctx, { command: 'touch marker.txt', checkouts: ['art*'] });

		expect(doCheckoutRun).toHaveBeenCalledTimes(1);
		expect(doCheckoutRun).toHaveBeenCalledWith(
			ctx,
			expect.objectContaining({ record: expect.objectContaining({ name: 'Art' }) }),
			'touch marker.txt',
		);
	});

	it('WHEN the command exits non-zero, it logs a failure for each checkout', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'Art', 'art');
		addCheckout(ctx, 'Purrception', 'purr');

		await runCheckoutsRun(ctx, { command: 'sh -c "exit 1"', all: true });

		const failedRuns = vi
			.mocked(ctx.operations.log)
			.mock.calls.filter(
				([operation]) => operation.operation === 'run' && operation.outcome === 'failure',
			);
		expect(failedRuns).toHaveLength(2);
		expect(failedRuns[0]?.[0].text()).toContain('Exit code: 1');
	});

	it('WHEN a checkout is recorded but not cloned, it logs a failure operation', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'Missing', 'missing', ['not-cloned']);

		await runCheckoutsRun(ctx, { command: 'touch marker.txt', all: true });

		expect(doCheckoutRun).toHaveBeenCalledTimes(1);
		const failure = vi
			.mocked(ctx.operations.log)
			.mock.calls.find(
				([operation]) => operation.operation === 'run' && operation.outcome === 'failure',
			)?.[0];
		expect(failure?.text()).toContain('checkout not cloned');
	});

	it('WHEN no checkout matches the pattern, it warns and executes nothing', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'Art', 'art');

		await runCheckoutsRun(ctx, { command: 'touch marker.txt', checkouts: ['nonexistent'] });

		expect(console.warn).toHaveBeenCalledWith('no checkout matches pattern: "nonexistent"');
		expect(doCheckoutRun).not.toHaveBeenCalled();
	});
});
