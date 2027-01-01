import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { simpleGit } from 'simple-git';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { makeCheckoutFixture } from '../../../test/helpers/checkout/makeCheckoutFixture.js';
import { makeCheckoutScanFixture } from '../../../test/helpers/checkout/makeCheckoutScanFixture.js';
import { createWorkspaceContextMock } from '../../../test/helpers/context/createWorkspaceContextMock.js';
import { advanceBareRepoByOneCommit } from '../../../test/helpers/git/advanceBareRepoByOneCommit.js';
import { makeGitBareRepo } from '../../../test/helpers/git/makeGitBareRepo.js';
import { makeGitRepo } from '../../../test/helpers/git/makeGitRepo.js';
import { makeGitRepoFromBare } from '../../../test/helpers/git/makeGitRepoFromBare.js';
import { makeTempDir } from '../../../test/helpers/tempDirs/makeTempDir.js';
import { removeTempDirs } from '../../../test/helpers/tempDirs/removeTempDirs.js';

import { doPushCheckout } from './doPushCheckout.js';

const tempDirs: string[] = [];

afterEach(async () => {
	await removeTempDirs(tempDirs);
	vi.restoreAllMocks();
});

describe('doPushCheckout', () => {
	it('WHEN the checkout has no remote pushing logs a failure operation', async () => {
		const workspaceDir = makeTempDir(tempDirs);
		const ctx = createWorkspaceContextMock(workspaceDir);
		const repoDir = join(workspaceDir, ctx.config.checkouts.path, 'my-repo');
		await makeGitRepo(tempDirs, { commit: true, dir: repoDir });

		const checkout = makeCheckoutFixture({
			path: repoDir,
			repo: { name: 'MyRepo', remote: 'git@example.com:my-repo.git' },
		});
		checkout.scan = makeCheckoutScanFixture(['no-remote']);

		await doPushCheckout(ctx, checkout);

		const expectedPendingOp = expect.objectContaining({ operation: 'push', outcome: 'pending' });
		expect(ctx.operations.log).toHaveBeenNthCalledWith(1, expectedPendingOp);
		const expectedFailureOp = expect.objectContaining({ operation: 'push', outcome: 'failure' });
		expect(ctx.operations.log).toHaveBeenNthCalledWith(2, expectedFailureOp);
	});

	it('WHEN the push is rejected as non-fast-forward, it returns null, logs pending and failure, and refreshes the store scan', async () => {
		const workspaceDir = makeTempDir(tempDirs);
		const ctx = createWorkspaceContextMock(workspaceDir);
		const { dir: bareDir } = await makeGitBareRepo(tempDirs);
		const repoDir = join(workspaceDir, ctx.config.checkouts.path, 'rejected');
		await makeGitRepoFromBare(tempDirs, bareDir, { dir: repoDir });
		await advanceBareRepoByOneCommit(tempDirs, bareDir);
		const git = simpleGit(repoDir);
		writeFileSync(join(repoDir, 'local.txt'), 'local');
		await git.add('.');
		await git.commit('local');

		const checkout = makeCheckoutFixture({
			path: repoDir,
			repo: { name: 'Rejected', remote: bareDir },
		});
		ctx.store.addCheckout(checkout);

		const result = await doPushCheckout(ctx, checkout);

		expect(result).toBeNull();
		const expectedPendingOp = expect.objectContaining({ operation: 'push', outcome: 'pending' });
		expect(ctx.operations.log).toHaveBeenNthCalledWith(1, expectedPendingOp);
		const expectedFailureOp = expect.objectContaining({ operation: 'push', outcome: 'failure' });
		expect(ctx.operations.log).toHaveBeenNthCalledWith(2, expectedFailureOp);
		const issues = ctx.store.getCheckoutForLocation(checkout.record.location)?.scan?.issues() ?? [];
		expect(issues).toContain('1 commit behind');
	});

	it('WHEN the checkout is dirty, a failed push refreshes the store scan with uncommitted files', async () => {
		const workspaceDir = makeTempDir(tempDirs);
		const ctx = createWorkspaceContextMock(workspaceDir);
		const repoDir = join(workspaceDir, ctx.config.checkouts.path, 'dirty-push');
		await makeGitRepo(tempDirs, { commit: true, dir: repoDir });
		writeFileSync(join(repoDir, 'dirty.txt'), 'dirty');

		const checkout = makeCheckoutFixture({
			path: repoDir,
			repo: { name: 'Dirty', remote: 'git@example.com:dirty.git' },
		});
		ctx.store.addCheckout(checkout);

		const result = await doPushCheckout(ctx, checkout);

		expect(result).toBeNull();
		const expectedPendingOp = expect.objectContaining({ operation: 'push', outcome: 'pending' });
		expect(ctx.operations.log).toHaveBeenNthCalledWith(1, expectedPendingOp);
		const expectedFailureOp = expect.objectContaining({ operation: 'push', outcome: 'failure' });
		expect(ctx.operations.log).toHaveBeenNthCalledWith(2, expectedFailureOp);
		const issues = ctx.store.getCheckoutForLocation(checkout.record.location)?.scan?.issues() ?? [];
		expect(issues).toContain('uncommitted files');
	});
});
