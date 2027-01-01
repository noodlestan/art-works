import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { doPullCheckout } from '../../private/commands/checkouts/doPullCheckout.js';
import { doPullWorkspaceCheckout } from '../../private/commands/workspaces/doPullWorkspaceCheckout.js';
import { scanWorkspaceCheckout } from '../../private/commands/workspaces/scanWorkspaceCheckout.js';
import { scanCheckoutState } from '../../private/scan/scanCheckoutState.js';
import { makeCheckoutFixture } from '../../test/helpers/checkout/makeCheckoutFixture.js';
import { makeCheckoutScanFixture } from '../../test/helpers/checkout/makeCheckoutScanFixture.js';
import { makeWorkspaceCheckoutFixture } from '../../test/helpers/checkout/makeWorkspaceCheckoutFixture.js';
import { createWorkspaceContextMock } from '../../test/helpers/context/createWorkspaceContextMock.js';
import { makeTempDir } from '../../test/helpers/tempDirs/makeTempDir.js';
import { removeTempDirs } from '../../test/helpers/tempDirs/removeTempDirs.js';

import { runPull } from './runPull.js';

vi.mock('../../private/resources/repository/loadRepositoryRecords.js', () => ({
	loadRepositoryRecords: vi.fn(async () => []),
}));
vi.mock('../../private/resources/checkout/loadCheckoutRecords.js', () => ({
	loadCheckoutRecords: vi.fn(async () => []),
}));
vi.mock('../../private/store/hydrateStoreFromRecords.js', () => ({
	hydrateStoreFromRecords: vi.fn(),
}));
vi.mock('../../private/scan/scanCheckoutState.js', () => ({
	scanCheckoutState: vi.fn(),
}));
vi.mock('../../private/commands/checkouts/doPullCheckout.js', () => ({
	doPullCheckout: vi.fn(),
}));
vi.mock('../../private/commands/workspaces/scanWorkspaceCheckout.js', () => ({
	scanWorkspaceCheckout: vi.fn(),
}));
vi.mock('../../private/commands/workspaces/doPullWorkspaceCheckout.js', () => ({
	doPullWorkspaceCheckout: vi.fn(),
}));

const tempDirs: string[] = [];

function createContext(...args: Parameters<typeof createWorkspaceContextMock>) {
	const ctx = createWorkspaceContextMock(...args);
	vi.mocked(ctx.operations.all).mockReturnValue([]);
	return ctx;
}

function addCheckout(
	ctx: ReturnType<typeof createContext>,
	location: string,
	scenarios: Parameters<typeof makeCheckoutScanFixture>[0] = [],
) {
	ctx.store.addCheckout(
		makeCheckoutFixture({
			record: { name: location, location, branch: 'main', repository: undefined },
			path: `/checkouts/${location}`,
			scan: makeCheckoutScanFixture(scenarios),
		}),
	);
}

function reportOutput(): string {
	return vi
		.mocked(console.info)
		.mock.calls.map(call => String(call[0] ?? ''))
		.join('\n');
}

function reportRowFor(output: string, location: string): string {
	return output.split('\n').find(line => line.includes(`checkouts/${location}`)) ?? '';
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.spyOn(console, 'info').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.mocked(scanCheckoutState).mockImplementation(async (_ctx, checkout) => checkout);
	vi.mocked(doPullCheckout).mockImplementation(async (_ctx, checkout) => checkout);
	vi.mocked(scanWorkspaceCheckout).mockImplementation(async ctx => ctx.workspace ?? null);
	vi.mocked(doPullWorkspaceCheckout).mockImplementation(async ctx => ctx.workspace ?? null);
});

afterEach(async () => {
	await removeTempDirs(tempDirs);
	vi.restoreAllMocks();
});

describe('runPull', () => {
	it('WHEN no target is selected, it logs a command failure', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'alpha');

		await runPull(ctx, {});

		expect(ctx.operations.log).toHaveBeenCalledWith(
			expect.objectContaining({ operation: 'command', outcome: 'failure' }),
		);
		expect(doPullCheckout).not.toHaveBeenCalled();
	});

	it('WHEN a checkout pattern is selected, it pulls only matching checkouts', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'alpha', ['behind']);
		addCheckout(ctx, 'beta', ['behind']);

		await runPull(ctx, { checkouts: ['alpha'] });

		expect(doPullCheckout).toHaveBeenCalledTimes(1);
		expect(doPullCheckout).toHaveBeenCalledWith(
			ctx,
			expect.objectContaining({ record: expect.objectContaining({ location: 'alpha' }) }),
		);
	});

	it('WHEN a checkout cannot be pulled, it is not pulled', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'dirty', ['behind', 'uncommitted']);
		addCheckout(ctx, 'missing', ['not-cloned']);

		await runPull(ctx, { all: true });

		expect(doPullCheckout).not.toHaveBeenCalled();
	});

	it('WHEN a pull fails, the report shows the blocking state and a successful checkout shows its post-operation state', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'clean', ['behind']);
		addCheckout(ctx, 'dirty', ['behind']);
		vi.mocked(doPullCheckout).mockImplementation(async (ctx, checkout) => {
			const failed = checkout.record.location === 'dirty';
			const updated = {
				...checkout,
				scan: makeCheckoutScanFixture(failed ? ['behind', 'uncommitted'] : []),
			};
			ctx.store.updateCheckout(updated);
			return failed ? null : updated;
		});

		await runPull(ctx, { all: true });

		const output = reportOutput();
		const dirtyRow = reportRowFor(output, 'dirty');
		const cleanRow = reportRowFor(output, 'clean');
		expect(doPullCheckout).toHaveBeenCalledTimes(2);
		expect(dirtyRow).toContain('uncommitted files; 1 commit behind');
		expect(dirtyRow.trimEnd().endsWith('-')).toBe(false);
		expect(cleanRow).not.toContain('1 commit behind');
		expect(cleanRow.trimEnd().endsWith('unknown project')).toBe(true);
	});

	it('WHEN the workspace option is selected, it pulls the workspace checkout', async () => {
		const workspaceDir = makeTempDir(tempDirs);
		const workspace = makeWorkspaceCheckoutFixture(workspaceDir);
		const ctx = createContext(workspaceDir, workspace);

		await runPull(ctx, { workspace: true });

		expect(scanWorkspaceCheckout).toHaveBeenCalledTimes(1);
		expect(doPullWorkspaceCheckout).toHaveBeenCalledTimes(1);
		expect(doPullCheckout).not.toHaveBeenCalled();
	});
});
