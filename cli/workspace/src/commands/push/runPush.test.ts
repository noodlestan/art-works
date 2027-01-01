import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { doPushCheckout } from '../../private/commands/checkouts/doPushCheckout.js';
import { doPushWorkspaceCheckout } from '../../private/commands/workspaces/doPushWorkspaceCheckout.js';
import { scanWorkspaceCheckout } from '../../private/commands/workspaces/scanWorkspaceCheckout.js';
import { scanCheckoutState } from '../../private/scan/scanCheckoutState.js';
import { makeCheckoutFixture } from '../../test/helpers/checkout/makeCheckoutFixture.js';
import { makeCheckoutScanFixture } from '../../test/helpers/checkout/makeCheckoutScanFixture.js';
import { makeWorkspaceCheckoutFixture } from '../../test/helpers/checkout/makeWorkspaceCheckoutFixture.js';
import { createWorkspaceContextMock } from '../../test/helpers/context/createWorkspaceContextMock.js';
import { makeTempDir } from '../../test/helpers/tempDirs/makeTempDir.js';
import { removeTempDirs } from '../../test/helpers/tempDirs/removeTempDirs.js';

import { runPush } from './runPush.js';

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
vi.mock('../../private/commands/checkouts/doPushCheckout.js', () => ({
	doPushCheckout: vi.fn(),
}));
vi.mock('../../private/commands/workspaces/scanWorkspaceCheckout.js', () => ({
	scanWorkspaceCheckout: vi.fn(),
}));
vi.mock('../../private/commands/workspaces/doPushWorkspaceCheckout.js', () => ({
	doPushWorkspaceCheckout: vi.fn(),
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
	vi.mocked(doPushCheckout).mockImplementation(async (_ctx, checkout) => checkout);
	vi.mocked(scanWorkspaceCheckout).mockImplementation(async ctx => ctx.workspace ?? null);
	vi.mocked(doPushWorkspaceCheckout).mockImplementation(async ctx => ctx.workspace ?? null);
});

afterEach(async () => {
	await removeTempDirs(tempDirs);
	vi.restoreAllMocks();
});

describe('runPush', () => {
	it('WHEN no target is selected, it logs a command failure', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'alpha');

		await runPush(ctx, {});

		expect(ctx.operations.log).toHaveBeenCalledWith(
			expect.objectContaining({ operation: 'command', outcome: 'failure' }),
		);
		expect(doPushCheckout).not.toHaveBeenCalled();
	});

	it('WHEN a checkout pattern is selected, it pushes only matching checkouts', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'alpha', ['ahead']);
		addCheckout(ctx, 'beta', ['ahead']);

		await runPush(ctx, { checkouts: ['alpha'] });

		expect(doPushCheckout).toHaveBeenCalledTimes(1);
		expect(doPushCheckout).toHaveBeenCalledWith(
			ctx,
			expect.objectContaining({ record: expect.objectContaining({ location: 'alpha' }) }),
		);
	});

	it('WHEN a checkout cannot be pushed, it is not pushed', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'dirty', ['ahead', 'uncommitted']);
		addCheckout(ctx, 'missing', ['not-cloned']);

		await runPush(ctx, { all: true });

		expect(doPushCheckout).not.toHaveBeenCalled();
	});

	it('WHEN a push fails, the report shows the blocking state and a successful checkout shows its post-operation state', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'clean', ['ahead']);
		addCheckout(ctx, 'dirty', ['ahead']);
		vi.mocked(doPushCheckout).mockImplementation(async (ctx, checkout) => {
			const failed = checkout.record.location === 'dirty';
			const updated = {
				...checkout,
				scan: makeCheckoutScanFixture(failed ? ['ahead', 'uncommitted'] : []),
			};
			ctx.store.updateCheckout(updated);
			return failed ? null : updated;
		});

		await runPush(ctx, { all: true });

		const output = reportOutput();
		const dirtyRow = reportRowFor(output, 'dirty');
		const cleanRow = reportRowFor(output, 'clean');
		expect(doPushCheckout).toHaveBeenCalledTimes(2);
		expect(dirtyRow).toContain('uncommitted files; 1 commit ahead');
		expect(dirtyRow.trimEnd().endsWith('-')).toBe(false);
		expect(cleanRow).not.toContain('1 commit ahead');
		expect(cleanRow.trimEnd().endsWith('unknown project')).toBe(true);
	});

	it('WHEN the workspace option is selected, it pushes the workspace checkout', async () => {
		const workspaceDir = makeTempDir(tempDirs);
		const workspace = makeWorkspaceCheckoutFixture(workspaceDir);
		const ctx = createContext(workspaceDir, workspace);

		await runPush(ctx, { workspace: true });

		expect(scanWorkspaceCheckout).toHaveBeenCalledTimes(1);
		expect(doPushWorkspaceCheckout).toHaveBeenCalledTimes(1);
		expect(doPushCheckout).not.toHaveBeenCalled();
	});
});
