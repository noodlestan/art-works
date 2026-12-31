# Art Workspace Cli - Scan Layer

**Purpose:** Document the scan layer: what each scan function does, the states it
produces, how `remoteFetch` is used, and the performance implications.

The scan layer turns a `Checkout` (record + path) into a `Checkout` with a `scan`
attached: a set of nine typed states from which the rest of the CLI derives issue
strings (`No cloned`, `1 commit behind`, …), operation gates (`can` / `should`), and
report rows. For the operations that consume scans see [operations.md](operations.md);
for the git probes the scan composes see [git.md](git.md).

## Scan functions

| Function                                     | Location                                                   | What it does                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scanCheckoutState(ctx, checkout, refetch?)` | `src/private/scan/scanCheckoutState.ts`                    | The core scan. If `checkout.path` does not exist, returns a no-cloned scan immediately (no operation logged). Otherwise logs a scan operation, probes `.git`, and — only when a `.git` directory exists — runs the git probes below. Always returns a new checkout object with `scan` set; never throws for git failures (a probe failure logs a scan failure operation and leaves that probe's value neutral). |
| `scanAllCheckoutsStates(ctx, refetch?)`      | `src/private/store/scanAllCheckoutsStates.ts`              | Logs a `scan-all-checkouts` operation, then scans every checkout in the store with concurrency 4, updating the store with each result.                                                                                                                                                                                                                                                                          |
| `scanWorkspaceCheckout(ctx, refetch?)`       | `src/private/commands/workspaces/scanWorkspaceCheckout.ts` | Builds the workspace-root checkout (`createCheckout(config, '.', undefined, 'main', 'Workspace')` at `config.root.path`), scans it with `scanCheckoutState`, assigns `ctx.workspace`, and returns it. The workspace checkout is not added to the store.                                                                                                                                                         |
| `scanExtraneousCheckouts(ctx, store)`        | `src/commands/sanity/private/scanExtraneousCheckouts.ts`   | Lists directories under the checkouts path that are not known store locations, builds an extraneous checkout for each (`createExtraneousCheckout`), and scans it. A missing/unreadable checkouts path yields an empty list. Used by `sanity` for the Untracked report.                                                                                                                                          |

### Git probes inside `scanCheckoutState`

Only when `<path>/.git` exists (a plain directory therefore scans cheaply, with no git
processes at all):

1. `getCurrentBranch`, `hasRemote`, `isDetachedHead`, `hasMergeConflicts`, `isDirty` —
   always probed.
2. When a remote exists and the branch is a real branch (not `'-'` / `'HEAD'`):
   `getRemoteBranch`, then `remoteFetch` **only when `refetch` is set**, then
   `getBehindAheadCount`.
3. When a remote exists and the checkout record has a repository remote: `getRemoteUrl`
   to detect a wrong remote.

`remoteFetch` failures are swallowed by the git helper, so a `refetch` scan against an
unreachable remote still completes with last-known ahead/behind counts.

### Who scans, and when

- **Handlers** scan before acting: `pull` / `push` / `sync` / `checkouts run` / `branch`
  scan each selected checkout (`refetch = true` for pull/push/sync), `sanity` scans the
  workspace and all checkouts, and `repo` / `branch` finish with `scanAllCheckoutsStates`.
- **Operations** re-scan after mutating (`scanCheckoutState(ctx, checkout, true)`), so
  reports and follow-up gates (`sync`'s push-after-pull) see post-operation state.
- **`--refetch` (sanity `-r`)** is the only user-facing scan switch: it makes the initial
  workspace/all-checkouts scans fetch first. Everywhere else refetch is hard-coded by the
  caller.

## States

`createCheckoutScan(states)` (`src/private/scan/private/`) wraps the nine states behind
a typed accessor `scan.state(type)` plus three derivations. State factories live in
`src/private/scan/states/`, one per state type.

| State type     | Fields                                                  | Produced by                                                                 | Meaning                                                                                 |
| -------------- | ------------------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `repo`         | `known: boolean`                                        | `createRepoState(Boolean(checkout.repo))`                                   | The checkout record resolved to a known repository.                                     |
| `exists`       | `exists: boolean`                                       | `createExistsState(true)` for existing paths; `false` in the no-cloned scan | The checkout directory exists on disk.                                                  |
| `git-dir`      | `hasGit: boolean`                                       | `createGitDirState(hasGitDir)`                                              | `<path>/.git` exists.                                                                   |
| `remote`       | `branch: string \| null`, `expectedBranch`, `hasRemote` | `createRemoteState(branch, checkout.record.branch, remote)`                 | Current branch vs the branch the record expects, and whether any remote is configured.  |
| `sync`         | `delta`, `ahead`, `behind`                              | `createSyncState(ahead - behind, ahead, behind)`                            | Position relative to the remote-tracking branch.                                        |
| `committed`    | `clean: boolean`                                        | `createCommittedState(!dirty)`                                              | Working tree has no uncommitted changes.                                                |
| `no-conflicts` | `clear: boolean`                                        | `createNoConflictsState(!conflicts)`                                        | No merge conflicts.                                                                     |
| `no-detached`  | `attached: boolean`                                     | `createNoDetachedState(!detached)`                                          | HEAD is attached to a branch.                                                           |
| `wrong-remote` | `wrong: boolean`                                        | `createWrongRemoteState(wrongRemote)`                                       | `origin` URL differs from the recorded repository remote (only probed when both exist). |

The no-cloned scan (`createCheckoutNoClonedScan(known)` in `src/private/scan/private/`)
assembles the same state set with `exists: false`, `hasGit: false`, a null remote branch
and empty expected branch, and neutral clean/clear/attached flags — so `can`/`issues`
behave uniformly for missing checkouts. It is the one scan built without a
`wrong-remote` state; that is safe because `issues()` returns early at `not cloned`
before consulting it and `can()` never asks for it. The accessor
(`createStateAccessor`) throws `missing checkout state: <type>` for any other missing
type, so every other scan must supply all nine states.

### Derivations on `CheckoutScan`

- **`issues()`** — human-readable problem list, in this order: `unknown project` (repo
  not known); then an early return of `[..., 'not cloned']` when the checkout does not
  exist, or `[..., 'no git']` when `.git` is missing; then `detached HEAD`,
  `wrong branch` (current ≠ expected branch, only when attached and an expected branch
  is recorded), `merge conflicts`, `no remote`, `wrong remote`, `uncommitted files`,
  and `<n> commit(s) ahead` / `behind`. Reports join these with `'; '`. `sanity`
  filters `unknown project`, `no remote`, and `wrong remote` out of the _workspace_
  report only.
- **`can(op)`** — permission gate (may this operation run at all?):
  - `clone`: the checkout does not exist.
  - `branch`: exists and HEAD is attached.
  - `pull` / `push` (and any other op): exists, has a remote, is on the expected branch,
    is clean, has no conflicts, and is attached. Ahead/behind counts are **not**
    consulted — an up-to-date checkout `can('pull')` and `can('push')`.
- **`should(op)`** — need gate (is the operation necessary?):
  - `clone`: the checkout does not exist.
  - `pull`: `behind > 0`. `push`: `ahead > 0`. All other ops: `false`.
  - Only sanity's `syncCheckouts` combines both (`can('push') && should('push')`); the
    `pull` / `push` / `sync` handlers gate on `can` alone, which is why up-to-date
    checkouts still log (no-op) pull/push operations.

`CheckoutOp` values are `clone`, `pull`, `push`, `branch` (see
`src/private/operations/types.ts`).

## Performance implications

- **Probes are processes.** A scan of a real checkout spawns up to ~8 git processes
  (branch, remotes, detached, conflicts, dirty, remote branch, counts, URL). Scans are
  the unit of work in this CLI: every command scans each selected checkout before acting
  and operations re-scan after mutating, so a `sync --all` on N checkouts performs
  roughly 2N scans. Concurrency is capped at 4 (`runWithConcurrency`) for handler loops
  and `scanAllCheckoutsStates`, which bounds process fan-out but not total work.
- **Fetching is opt-in per scan.** `remoteFetch` runs only when the caller passes
  `refetch = true` (post-mutation re-scans and sanity `--refetch`). Without it,
  ahead/behind counts come from the last-known remote-tracking refs and can be stale —
  which is why a checkout can scan as up to date and still be behind reality until
  something fetches.
- **Cheap paths exist.** Missing checkouts short-circuit before any logging or probing,
  and existing non-git directories skip all git probes after the `.git` access check.
- **Test cost follows the same shape:** suites that scan real git checkouts pay per-probe
  process costs (see the test-strategy notes in [index.md](index.md)); unit tests supply
  scan fixtures (`makeCheckoutScanFixture`) instead of scanning.

## Testing

The scan layer is covered at its own level: `scanCheckoutState.test.ts` (real git
fixtures), one suite per state factory (`states/*.test.ts`), `createCheckoutScan.test.ts`
(derivations), `createCheckoutNoClonedScan` / `createStateAccessor` suites, and
`scanWorkspaceCheckout.test.ts` / `scanAllCheckoutsStates.test.ts` for the composed
functions. The one scan-adjacent factory without a same-stem suite is
`createScanCheckoutStateOperation` (the operation logged per scan), covered indirectly
through the scan suites.
