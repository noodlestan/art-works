import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { doPullCheckout } from '../../private/commands/checkouts/doPullCheckout.js';
import { doPushCheckout } from '../../private/commands/checkouts/doPushCheckout.js';
import { scanWorkspaceCheckout } from '../../private/commands/workspaces/scanWorkspaceCheckout.js';
import { syncWorkspaceCheckout } from '../../private/commands/workspaces/syncWorkspaceCheckout.js';
import { scanCheckoutState } from '../../private/scan/scanCheckoutState.js';
import { makeCheckoutFixture } from '../../test/helpers/checkout/makeCheckoutFixture.js';
import { makeCheckoutScanFixture } from '../../test/helpers/checkout/makeCheckoutScanFixture.js';
import { makeWorkspaceCheckoutFixture } from '../../test/helpers/checkout/makeWorkspaceCheckoutFixture.js';
import { createWorkspaceContextMock } from '../../test/helpers/context/createWorkspaceContextMock.js';
import { makeTempDir } from '../../test/helpers/tempDirs/makeTempDir.js';
import { removeTempDirs } from '../../test/helpers/tempDirs/removeTempDirs.js';

import { runSync } from './runSync.js';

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
vi.mock('../../private/commands/checkouts/doPushCheckout.js', () => ({
	doPushCheckout: vi.fn(),
}));
vi.mock('../../private/commands/workspaces/scanWorkspaceCheckout.js', () => ({
	scanWorkspaceCheckout: vi.fn(),
}));
vi.mock('../../private/commands/workspaces/syncWorkspaceCheckout.js', () => ({
	syncWorkspaceCheckout: vi.fn(),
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
	vi.mocked(doPushCheckout).mockImplementation(async (_ctx, checkout) => checkout);
	vi.mocked(scanWorkspaceCheckout).mockImplementation(async ctx => ctx.workspace ?? null);
	vi.mocked(syncWorkspaceCheckout).mockImplementation(async ctx => ctx.workspace ?? null);
});

afterEach(async () => {
	await removeTempDirs(tempDirs);
	vi.restoreAllMocks();
});

describe('runSync', () => {
	it('WHEN --all targets a clean checkout, sync pulls and pushes it successfully', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'alpha', ['behind', 'ahead']);

		await runSync(ctx, { all: true });

		expect(doPullCheckout).toHaveBeenCalledTimes(1);
		expect(doPushCheckout).toHaveBeenCalledTimes(1);
	});

	it('WHEN --all targets a checkout with uncommitted changes, sync skips it', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'alpha', ['behind', 'uncommitted']);

		await runSync(ctx, { all: true });

		expect(doPullCheckout).not.toHaveBeenCalled();
		expect(doPushCheckout).not.toHaveBeenCalled();
	});

	it('WHEN --all targets a checkout that is not cloned, sync skips it', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'alpha', ['not-cloned']);

		await runSync(ctx, { all: true });

		expect(doPullCheckout).not.toHaveBeenCalled();
		expect(doPushCheckout).not.toHaveBeenCalled();
	});

	it('WHEN --all targets an up-to-date checkout, sync still pulls and pushes it', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'alpha');

		await runSync(ctx, { all: true });

		expect(doPullCheckout).toHaveBeenCalledTimes(1);
		expect(doPushCheckout).toHaveBeenCalledTimes(1);
	});

	it('WHEN pulling a checkout fails, sync skips its push', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'alpha', ['behind']);
		vi.mocked(doPullCheckout).mockResolvedValue(null);

		await runSync(ctx, { all: true });

		expect(doPullCheckout).toHaveBeenCalledTimes(1);
		expect(doPushCheckout).not.toHaveBeenCalled();
	});

	it('WHEN a push is rejected, the report shows the blocking state and a successful checkout shows its post-operation state', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'alpha', ['behind', 'ahead']);
		addCheckout(ctx, 'beta', ['behind', 'ahead']);
		vi.mocked(doPullCheckout).mockImplementation(async (ctx, checkout) => {
			const updated = {
				...checkout,
				scan: makeCheckoutScanFixture(checkout.record.location === 'alpha' ? ['ahead'] : []),
			};
			ctx.store.updateCheckout(updated);
			return updated;
		});
		vi.mocked(doPushCheckout).mockImplementation(async (ctx, checkout) => {
			const failed = checkout.record.location === 'alpha';
			const updated = {
				...checkout,
				scan: makeCheckoutScanFixture(failed ? ['behind'] : []),
			};
			ctx.store.updateCheckout(updated);
			return failed ? null : updated;
		});

		await runSync(ctx, { all: true });

		const output = reportOutput();
		const alphaRow = reportRowFor(output, 'alpha');
		const betaRow = reportRowFor(output, 'beta');
		expect(doPushCheckout).toHaveBeenCalledTimes(2);
		expect(alphaRow).toContain('1 commit behind');
		expect(alphaRow.trimEnd().endsWith('-')).toBe(false);
		expect(betaRow).not.toContain('commit ahead');
		expect(betaRow).not.toContain('commit behind');
		expect(betaRow.trimEnd().endsWith('unknown project')).toBe(true);
	});

	it('WHEN a pull fails, the report shows the blocking state, sync skips its push, and a successful checkout shows its post-operation state', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'alpha', ['behind']);
		addCheckout(ctx, 'beta', ['behind']);
		vi.mocked(doPullCheckout).mockImplementation(async (ctx, checkout) => {
			const failed = checkout.record.location === 'alpha';
			const updated = {
				...checkout,
				scan: makeCheckoutScanFixture(failed ? ['behind', 'uncommitted'] : []),
			};
			ctx.store.updateCheckout(updated);
			return failed ? null : updated;
		});

		await runSync(ctx, { all: true });

		const output = reportOutput();
		const alphaRow = reportRowFor(output, 'alpha');
		const betaRow = reportRowFor(output, 'beta');
		const pushedLocations = vi
			.mocked(doPushCheckout)
			.mock.calls.map(([, checkout]) => checkout.record.location);
		expect(pushedLocations).toEqual(['beta']);
		expect(alphaRow).toContain('uncommitted files; 1 commit behind');
		expect(alphaRow.trimEnd().endsWith('-')).toBe(false);
		expect(betaRow).not.toContain('1 commit behind');
		expect(betaRow.trimEnd().endsWith('unknown project')).toBe(true);
	});

	it('WHEN the workspace option is absent, sync leaves the workspace root unchanged', async () => {
		const workspaceDir = makeTempDir(tempDirs);
		const workspace = makeWorkspaceCheckoutFixture(workspaceDir);
		const ctx = createContext(workspaceDir, workspace);
		addCheckout(ctx, 'alpha', ['behind']);

		await runSync(ctx, { all: true });

		expect(scanWorkspaceCheckout).not.toHaveBeenCalled();
		expect(syncWorkspaceCheckout).not.toHaveBeenCalled();
		expect(ctx.workspace).toBe(workspace);
	});

	it('WHEN the workspace option is set, sync pulls and pushes the workspace root', async () => {
		const workspaceDir = makeTempDir(tempDirs);
		const workspace = makeWorkspaceCheckoutFixture(workspaceDir);
		const ctx = createContext(workspaceDir, workspace);

		await runSync(ctx, { workspace: true });

		expect(scanWorkspaceCheckout).toHaveBeenCalledTimes(1);
		expect(syncWorkspaceCheckout).toHaveBeenCalledTimes(1);
	});

	it('WHEN no target is selected, it logs a command failure', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'alpha', ['behind']);

		await runSync(ctx, {});

		expect(ctx.operations.log).toHaveBeenCalledWith(
			expect.objectContaining({ operation: 'command', outcome: 'failure' }),
		);
		expect(doPullCheckout).not.toHaveBeenCalled();
		expect(doPushCheckout).not.toHaveBeenCalled();
	});
});
