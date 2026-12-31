import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { scanWorkspaceCheckout } from '../../private/commands/workspaces/scanWorkspaceCheckout.js';
import { syncWorkspaceCheckout } from '../../private/commands/workspaces/syncWorkspaceCheckout.js';
import { scanAllCheckoutsStates } from '../../private/store/scanAllCheckoutsStates.js';
import { makeCheckoutFixture } from '../../test/helpers/checkout/makeCheckoutFixture.js';
import { makeCheckoutScanFixture } from '../../test/helpers/checkout/makeCheckoutScanFixture.js';
import { makeWorkspaceCheckoutFixture } from '../../test/helpers/checkout/makeWorkspaceCheckoutFixture.js';
import { createWorkspaceContextMock } from '../../test/helpers/context/createWorkspaceContextMock.js';
import { makeTempDir } from '../../test/helpers/tempDirs/makeTempDir.js';
import { removeTempDirs } from '../../test/helpers/tempDirs/removeTempDirs.js';

import { scanExtraneousCheckouts } from './private/scanExtraneousCheckouts.js';
import { syncCheckouts } from './private/syncCheckouts.js';
import { runSanity } from './runSanity.js';

vi.mock('../../private/resources/repository/loadRepositoryRecords.js', () => ({
	loadRepositoryRecords: vi.fn(async () => []),
}));
vi.mock('../../private/resources/checkout/loadCheckoutRecords.js', () => ({
	loadCheckoutRecords: vi.fn(async () => []),
}));
vi.mock('../../private/store/hydrateStoreFromRecords.js', () => ({
	hydrateStoreFromRecords: vi.fn(),
}));
vi.mock('../../private/commands/workspaces/scanWorkspaceCheckout.js', () => ({
	scanWorkspaceCheckout: vi.fn(),
}));
vi.mock('../../private/commands/workspaces/syncWorkspaceCheckout.js', () => ({
	syncWorkspaceCheckout: vi.fn(),
}));
vi.mock('../../private/store/scanAllCheckoutsStates.js', () => ({
	scanAllCheckoutsStates: vi.fn(),
}));
vi.mock('./private/scanExtraneousCheckouts.js', () => ({
	scanExtraneousCheckouts: vi.fn(),
}));
vi.mock('./private/syncCheckouts.js', () => ({
	syncCheckouts: vi.fn(),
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

function printedOutput(): string {
	return vi
		.mocked(console.info)
		.mock.calls.map(([line]) => String(line))
		.join('\n');
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.spyOn(console, 'info').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.mocked(scanWorkspaceCheckout).mockImplementation(async ctx => ctx.workspace ?? null);
	vi.mocked(syncWorkspaceCheckout).mockImplementation(async ctx => ctx.workspace ?? null);
	vi.mocked(scanAllCheckoutsStates).mockImplementation(async () => undefined);
	vi.mocked(syncCheckouts).mockImplementation(async () => undefined);
	vi.mocked(scanExtraneousCheckouts).mockImplementation(async () => []);
});

afterEach(async () => {
	await removeTempDirs(tempDirs);
	vi.restoreAllMocks();
});

describe('runSanity', () => {
	it('WHEN both reports are printed the workspace report comes before the checkout report', async () => {
		const workspaceDir = makeTempDir(tempDirs);
		const ctx = createContext(workspaceDir, makeWorkspaceCheckoutFixture(workspaceDir));
		addCheckout(ctx, 'alpha');

		await runSanity(ctx, { auto: false });

		const output = printedOutput();
		expect(output.indexOf('Workspace:')).toBeGreaterThanOrEqual(0);
		expect(output.indexOf('Workspace:')).toBeLessThan(output.indexOf('Checkouts:'));
		expect(scanWorkspaceCheckout).toHaveBeenCalledTimes(1);
		expect(scanAllCheckoutsStates).toHaveBeenCalledTimes(1);
		expect(syncWorkspaceCheckout).not.toHaveBeenCalled();
		expect(syncCheckouts).not.toHaveBeenCalled();
	});

	it('WHEN --auto is set it syncs the workspace and pushes clean unpushed checkouts', async () => {
		const workspaceDir = makeTempDir(tempDirs);
		const ctx = createContext(workspaceDir, makeWorkspaceCheckoutFixture(workspaceDir));
		addCheckout(ctx, 'alpha', ['ahead']);

		await runSanity(ctx, { auto: true });

		expect(syncWorkspaceCheckout).toHaveBeenCalledTimes(1);
		expect(syncCheckouts).toHaveBeenCalledTimes(1);
	});

	it('WHEN refetch is true it fetches ahead/behind data before scanning', async () => {
		const workspaceDir = makeTempDir(tempDirs);
		const ctx = createContext(workspaceDir, makeWorkspaceCheckoutFixture(workspaceDir));
		addCheckout(ctx, 'alpha', ['behind']);

		await runSanity(ctx, { auto: false, refetch: true });

		expect(scanWorkspaceCheckout).toHaveBeenCalledWith(ctx, true);
		expect(scanAllCheckoutsStates).toHaveBeenCalledWith(ctx, true);
		expect(printedOutput()).toContain('1 commit behind');
	});

	it('WHEN a checkout is missing it reports "not cloned"', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'alpha', ['not-cloned']);

		await runSanity(ctx, { auto: false });

		expect(printedOutput()).toContain('not cloned');
	});

	it('WHEN the repo is dirty it shows the repo with issues', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		addCheckout(ctx, 'alpha', ['uncommitted']);

		await runSanity(ctx, { auto: false });

		expect(printedOutput()).toContain('uncommitted files');
	});

	it('WHEN the report is printed it filters "unknown project" from the workspace output', async () => {
		const workspaceDir = makeTempDir(tempDirs);
		const ctx = createContext(workspaceDir, makeWorkspaceCheckoutFixture(workspaceDir));

		await runSanity(ctx, { auto: false });

		const workspaceSection = printedOutput().split('Workspace:')[1]?.split('Checkouts:')[0];
		expect(workspaceSection).toBeDefined();
		expect(workspaceSection).not.toContain('unknown project');
	});

	it('WHEN the workspace root is behind origin it detects the behind state', async () => {
		const workspaceDir = makeTempDir(tempDirs);
		const workspace = makeWorkspaceCheckoutFixture(workspaceDir, {
			scan: makeCheckoutScanFixture(['behind']),
		});
		const ctx = createContext(workspaceDir, workspace);

		await runSanity(ctx, { auto: false });

		const workspaceSection = printedOutput().split('Workspace:')[1]?.split('Checkouts:')[0];
		expect(workspaceSection).toContain('1 commit behind');
	});

	it('WHEN a directory is untracked it appears in the Extraneous Report', async () => {
		const ctx = createContext(makeTempDir(tempDirs));
		vi.mocked(scanExtraneousCheckouts).mockResolvedValue([
			makeCheckoutFixture({
				record: { name: 'stray', location: 'stray', branch: 'main', repository: undefined },
				path: '/checkouts/stray',
				scan: makeCheckoutScanFixture(),
			}),
		]);

		await runSanity(ctx, { auto: false });

		const output = printedOutput();
		expect(output).toContain('Untracked:');
		expect(output).toContain('stray');
	});
});
