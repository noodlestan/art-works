# Art Workspace Cli - Operations Layer

**Purpose:** Document the `do*` operation layer: what each operation does, its guards and
side effects, what it delegates to, and which command calls it.

The operations live in `src/private/commands/checkouts/` (per-checkout operations) and
`src/private/commands/workspaces/` (workspace-root operations and their coordinator). This
file describes the code as it is, not as intended. For the command surface see
[design/commands.md](design/commands.md); for the git helpers see [git.md](git.md); for the
scan layer see [scan.md](scan.md).

## Common contract

Every per-checkout operation has the shape
`(ctx, checkout[, arg]) => Promise<Checkout | null>` and follows the same pattern:

1. Create a pending operation (`create*Operation`) and log it.
2. Delegate the actual work (a git helper, a branch helper, or a shell command).
3. Re-scan the checkout (`scanCheckoutState(ctx, checkout, true)` — with refetch), update
   the store with the rescanned checkout, and log success.
4. On any thrown error, log a failure operation wrapping the error and return `null`.

Callers decide whether an operation runs at all (usually via the scan gates
`can(...)` / `should(...)` — see [scan.md](scan.md)). Operations themselves do not check
ahead/behind counts, except where noted below. The workspace operations
(`doPullWorkspaceCheckout` / `doPushWorkspaceCheckout`) instead read `ctx.workspace`,
throw if it is absent, and return `null` (logging nothing) when the workspace scan cannot
perform the operation.

Side effects, by operation kind:

| Side effect          | Where                                                                                                                              |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Operations log       | Every operation logs pending, then success or failure (operation kinds: `pull`, `push`, `run`, `branch`, `clone`).                 |
| Store update         | Pull/push/run/clone operations store the rescanned checkout (`ctx.store.updateCheckout`).                                          |
| Checkout record      | `clone` and `branch` persist the checkout record (`upsertCheckoutRecord`) before updating the store.                               |
| Console output       | Only `doCheckoutRun` prints (command output/error blocks). Present/report printing is done by the `run*` handlers, not operations. |
| Re-scan with refetch | Pull, push, run, and workspace pull/push re-scan with `refetch = true` after mutating.                                             |

## Per-checkout operations (`private/commands/checkouts/`)

### `doPullCheckout(ctx, checkout)`

- **Delegates to:** `pullCheckout(checkout.path, checkout.record.branch)` (git layer), then `scanCheckoutState(ctx, checkout, true)`.
- **Logs:** pending `pull`, then success, or failure on error. Returns the rescanned checkout, or `null` on failure.
- **Guards:** none inside the operation. Callers gate on `scan.can('pull')` (see mapping below).

### `doPushCheckout(ctx, checkout)`

- Mirror of `doPullCheckout` with `pushCheckout` / `createPushOperation`. It never pulls
  first: a diverged checkout's push fails and is logged as a push failure.
- **Callers:** `runPush`, `runSync` (after a successful pull), and sanity's `syncCheckouts`
  (only when `can('push') && should('push')`, i.e. the checkout is ahead).

### `doCheckoutRun(ctx, checkout, command)`

- **Gate inside the operation:** if the checkout scan shows it does not exist
  (`!checkout.scan?.state('exists').exists`), logs a `run` failure (`checkout not cloned`)
  and returns `null` without logging a pending operation.
- **Delegates to:** `runCommandInDirectory(checkout.path, command)` (exec layer). Logs
  pending, then success (exit code 0) or failure (`Exit code: <n>`). Stdout/stderr are
  printed to the console (with a `[No output]` notice when both are empty).
- **Afterwards:** re-scans with refetch and updates the store, even when the command exits
  non-zero. A thrown spawn/rescan error logs a failure and returns `null`.

### `doBranchCheckout(ctx, checkout, branch)`

- **Delegates to:** `createOrSwitchBranch(checkout.path, branch)`, which returns
  `'created'` or `'switched'`; the success message is `created <branch>` /
  `switched to <branch>`.
- **Persists:** upserts the checkout record with `record.branch = branch`, then updates the
  store with the upserted checkout. On error it logs a branch failure (built from a fresh
  `createBranchOperation`, not the pending one) and returns `null`.
- **Gate:** none inside; `runBranch` logs a `branch` failure itself when
  `!scan.can('branch')` (the checkout does not exist or HEAD is detached).

### `doClone(ctx, checkout)`

- **Guard:** returns `null` silently (no operation logged) when `checkout.repo` is absent.
- **Delegates to:** `cloneCheckout(checkout.repo.remote, checkout.path, checkout.record.branch)`,
  then re-scans, logs success (from an operation built on the rescanned checkout), reads the
  actual current branch, and upserts the record with that branch (falling back to the
  recorded branch, then `'main'`). Updates the store. On error logs a clone failure from the
  pending operation and returns `null`.
- **Caller:** `cloneIfMissing` only (which first checks whether the checkout directory or
  record already exists and scans instead of cloning in that case).

## Workspace operations (`private/commands/workspaces/`)

These operate on `ctx.workspace` (set by `scanWorkspaceCheckout`, see [scan.md](scan.md)).
Unlike the per-checkout pull/push, they call `simple-git` **directly**
(`simpleGit(path).pull('origin', branch)` / `.push(...)`) instead of the `private/git/`
helpers.

### `doPullWorkspaceCheckout(ctx)` / `doPushWorkspaceCheckout(ctx)`

- Throw `Error('No workspace in context.')` when `ctx.workspace` is undefined.
- Return `null` without logging when `!workspace.scan?.can('pull' | 'push')`.
- Otherwise log pending, pull/push, re-scan with refetch, log success, and return the
  rescanned workspace checkout. On error log failure and return `null`.
- They do **not** assign `ctx.workspace`. `syncWorkspaceCheckout` does; the `pull`/`push`
  handlers ignore the return value and afterwards present the workspace report from the
  pre-operation scan in `ctx.workspace`.

### `syncWorkspaceCheckout(ctx)` (coordinator, not a `do*` operation)

- Pulls via `doPullWorkspaceCheckout`; if that returns `null` (cannot pull or pull failed),
  returns `ctx.workspace` unchanged and does not push.
- Otherwise assigns `ctx.workspace = pulled`, pushes via `doPushWorkspaceCheckout`, assigns
  `ctx.workspace = pushed` on success, and returns the pushed (or pulled) checkout.

### `scanWorkspaceCheckout(ctx, refetch?)`

Documented with the scan layer in [scan.md](scan.md). Listed here because it lives in this
directory: it builds the workspace checkout (location `.`, branch `main`, no repository),
scans it, assigns `ctx.workspace`, and returns it.

## Command → operation mapping

| Command                                              | Per-checkout path                                                                                       | Workspace path (`-w` / `--auto`)                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `pull`                                               | `scanCheckoutState` → if `can('pull')`, `doPullCheckout`                                                | `-w`: `scanWorkspaceCheckout` → `doPullWorkspaceCheckout` |
| `push`                                               | `scanCheckoutState` → if `can('push')`, `doPushCheckout`                                                | `-w`: `scanWorkspaceCheckout` → `doPushWorkspaceCheckout` |
| `sync`                                               | `scanCheckoutState` → if `can('pull')`, `doPullCheckout`; if pulled and `can('push')`, `doPushCheckout` | `-w`: `scanWorkspaceCheckout` → `syncWorkspaceCheckout`   |
| `sanity --auto`                                      | `syncCheckouts` → `doPushCheckout` only when `can('push') && should('push')`                            | `syncWorkspaceCheckout`                                   |
| `checkouts run`                                      | `scanCheckoutState` → `doCheckoutRun` (no `can` gate; the operation checks existence itself)            | —                                                         |
| `branch`                                             | `scanCheckoutState` → if `can('branch')`, `doBranchCheckout`; else the handler logs a `branch` failure  | —                                                         |
| `clone`                                              | `cloneIfMissing` → `doClone` when the checkout is missing                                               | —                                                         |
| `repo`, `init`, `link`, `links`, `unlink`, `publish` | No `do*` operations (`init` writes the manifest directly; the last three are stubs)                     | —                                                         |

## Error handling summary

- Mutation failures (git errors, non-zero exit codes, clone failures) never throw out of a
  per-checkout operation: they are logged as operation failures and reported to the caller
  as a `null` return, so handlers can continue with the next checkout.
- The only throwing operations are `doPullWorkspaceCheckout` / `doPushWorkspaceCheckout`
  when `ctx.workspace` is missing — a programming error by the caller, not a git failure.
- Record persistence (`upsertCheckoutRecord`) happens inside `doClone` / `doBranchCheckout`
  after the mutation succeeds; its failures are caught by the same try/catch and logged as
  operation failures.
