# Art Workspace Cli - Git Layer

**Purpose:** Document the `private/git/` layer: the pure git wrappers, their signatures,
what each returns, and how failures are handled.

All helpers live in `src/private/git/`, one function per file, each wrapping `simple-git`
against a directory. **Every helper takes primitives** (`dir: string`, `branch: string`,
remote URLs) — none takes a `Checkout`. Translating a `Checkout` into `path` / `branch` /
remote values is the operation layer's job (see [operations.md](operations.md)); the scan
layer composes these helpers into checkout states (see [scan.md](scan.md)).

Every helper in this layer has a same-stem test (`<helper>.test.ts`) using real git
fixtures (bare repos and clones under `src/test/helpers/git/`).

## Error-handling contract

The helpers split into two groups:

- **Queries never throw.** `getCurrentBranch`, `getRemoteBranch`, `getRemoteUrl`,
  `getBehindAheadCount`, `hasLocalBranch`, `hasMergeConflicts`, `hasRemote`,
  `isDetachedHead`, and `isDirty` catch errors and return a neutral value (`null`, `'-'`,
  a zero count, or `false`). Callers (the scan layer) can therefore probe any directory —
  including non-repos and unreachable remotes — without try/catch.
- **Mutations throw.** `cloneCheckout`, `pullCheckout`, `pushCheckout`, and
  `createOrSwitchBranch` propagate `simple-git` errors to the caller; the operation layer
  converts them into logged operation failures.
- `remoteFetch` is the exception: it fetches but swallows all errors, so a scan with
  `refetch` still reports last-known ahead/behind counts when the remote is unreachable.

## Helpers

| Helper                 | Signature                   | Wraps                                                                                                                          | Returns                                                        | On failure                                                                               |
| ---------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `cloneCheckout`        | `(remoteUrl, dir, branch?)` | `git clone <remoteUrl> <dir>`, then best-effort `checkout <branch>`                                                            | `void`                                                         | Clone errors throw; a missing recorded branch is swallowed (stays on the default branch) |
| `createOrSwitchBranch` | `(dir, branch)`             | `hasLocalBranch` → `checkout`, else `checkoutLocalBranch`                                                                      | `'created' \| 'switched'`                                      | Throws                                                                                   |
| `pullCheckout`         | `(dir, branch)`             | `git pull origin <branch>`                                                                                                     | `void`                                                         | Throws                                                                                   |
| `pushCheckout`         | `(dir, branch)`             | `git push origin <branch>`                                                                                                     | `void`                                                         | Throws                                                                                   |
| `remoteFetch`          | `(dir)`                     | `git fetch origin`                                                                                                             | `void`                                                         | Swallows all errors                                                                      |
| `getCurrentBranch`     | `(dir)`                     | `symbolic-ref --short HEAD`, falling back to `status.current`                                                                  | Branch name, `'HEAD'` when detached, `'-'` when indeterminable | `'-'`                                                                                    |
| `getRemoteBranch`      | `(dir)`                     | `branch()` list lookup for `origin/<current>`                                                                                  | `origin/<branch>` or `null`                                    | `null`                                                                                   |
| `getRemoteUrl`         | `(dir)`                     | `listConfig()` → `remote.origin.url` (first value if repeated)                                                                 | URL string or `null`                                           | `null`                                                                                   |
| `getBehindAheadCount`  | `(dir, remoteBranch)`       | `rev-list --left-right --count <remoteBranch>...HEAD`; without a remote branch, `rev-list --count HEAD --not --remotes=origin` | `{ ahead, behind }`                                            | `{ ahead: 0, behind: 0 }`                                                                |
| `hasRemote`            | `(dir)`                     | `getRemotes(false)`                                                                                                            | `boolean` (any remote configured)                              | `false`                                                                                  |
| `hasLocalBranch`       | `(dir, branch)`             | `rev-parse --verify --quiet refs/heads/<branch>`                                                                               | `boolean`                                                      | `false`                                                                                  |
| `hasMergeConflicts`    | `(dir)`                     | `status().conflicted`                                                                                                          | `boolean`                                                      | `false`                                                                                  |
| `isDirty`              | `(dir)`                     | `status().files`                                                                                                               | `boolean` (any file entry)                                     | `false`                                                                                  |
| `isDetachedHead`       | `(dir)`                     | `status().current`, confirmed via `symbolic-ref -q HEAD`                                                                       | `boolean`                                                      | `false`                                                                                  |

## Notes

- **Workspace pull/push bypass this layer.** `doPullWorkspaceCheckout` /
  `doPushWorkspaceCheckout` call `simpleGit(path).pull/push('origin', branch)` directly
  (see [operations.md](operations.md)); `pullCheckout` / `pushCheckout` are used by the
  per-checkout operations only. The behaviour is identical (same git invocation); the
  duplication is a known asymmetry, not a semantic difference.
- **`getCurrentBranch` prefers `symbolic-ref`** over `status.current` because an unborn
  HEAD makes `status.current` parse as noise (e.g. `No`); `symbolic-ref` names the branch
  even with no commits. A spaced `status.current` value is rejected as not-a-branch.
- **`getBehindAheadCount` without a remote branch** counts commits not on any
  `origin` remote as ahead, and reports behind as 0.
- **Checkout vs primitives:** post-refactor, no helper in this layer accepts a `Checkout`
  or a config object; callers pass `checkout.path` and `checkout.record.branch`. The one
  helper that takes a remote directly is `cloneCheckout(remoteUrl, dir, branch?)`, called
  by `doClone` with `checkout.repo.remote`.

## Testing

Git fixtures are appropriate here — this layer is tested against real repositories
(`makeGitRepo`, `makeGitBareRepo`, `makeGitRepoFromBare` plus advance-by-one-commit
helpers in `src/test/helpers/git/`), including the previously missing suites for
`cloneCheckout` (clone, branch checkout, missing-branch tolerance), `getRemoteUrl`
(present / absent / non-repo), `pushCheckout` (push, failure throws), and `remoteFetch`
(reachable / unreachable-swallowed), all of which now exist alongside the other ten
same-stem suites.
