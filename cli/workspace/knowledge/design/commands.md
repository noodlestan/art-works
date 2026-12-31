# Art Workspace Cli - Commands

**Purpose:** Specify the command surface of the Art Workspace Cli: arguments, procedures, reports, and edge cases.

Commands are hosted in `@art-works/workspace-cli` (binary `art-workspace-cli`) and invoked from the workspace root, either directly (`art-workspace-cli <command>`) or through npm scripts (`npm run workspace -- <command>`).

## Command Surface

| command         | usage                                                   | status      |
| --------------- | ------------------------------------------------------- | ----------- |
| `init`          | `init`                                                  | implemented |
| `sanity`        | `sanity [--auto] [--refetch]`                           | implemented |
| `pull`          | `pull [-c <PATTERN...>] [--all] [--workspace]`          | implemented |
| `push`          | `push [-c <PATTERN...>] [--all] [--workspace]`          | implemented |
| `sync`          | `sync [-c <PATTERN...>] [--all] [--workspace]`          | implemented |
| `checkouts run` | `checkouts run <command> [-c <PATTERN...>] [-a, --all]` | implemented |
| `repo`          | `repo [<location>...]`                                  | implemented |
| `clone`         | `clone [--all] [<repo>] [<location>]`                   | implemented |
| `branch`        | `branch <branch> [-c <PATTERN...>] [--all]`             | implemented |
| `link`          | `link <location> <package> [<target>]`                  | stubbed     |
| `links`         | `links`                                                 | designed    |
| `unlink`        | `unlink <location> <package> [<target>]`                | stubbed     |
| `publish`       | `publish [--auto]`                                      | stubbed     |

Status meanings: **implemented** — entry point and behaviour exist; **stubbed** — a CLI entry point exists but only logs a placeholder operation and prints `TODO` (see Link, Unlink, Publish); **designed** — described below but no entry point exists yet (only `links`).

Every command that touches checkouts presents reports (see `reports.md`).

## Command Arguments

Shared argument conventions used across commands.

### `--checkouts <PATTERN...>` (shorthand `-c`)

Scope the operation to one or more checkouts. Patterns support exact match and wildcard matching against checkout **name** and **location**.

**Matching rules:**

- Patterns **without** `*` are exact-match only (case-insensitive). If no checkout matches exactly, a warning is printed and the pattern produces zero results. This prevents accidental partial matches.
- Patterns **with** `*` are treated as wildcards: `*` is converted to `.*` (RegExp) and matched against both `CheckoutRecord.name` and `CheckoutRecord.location` (case-insensitive, no `^` anchor).
- Results are deduplicated by `record.location` — the same checkout matched by multiple patterns appears once.

**Examples:**

```bash
npm run workspace pull -c "art-js"              # exact name match
npm run workspace pull -c "art-js-planning"     # exact location match
npm run workspace pull -c "art*"                # wildcard: matches art-js, art-js-planning, etc.
npm run workspace pull -c "* @ planning"        # wildcard: matches all planning checkouts
npm run workspace pull -c "art-js" -c "purr*"   # mixed: exact + wildcard
```

### `--all` (shorthand `-a`)

Apply the operation to all checkouts. Either `--checkouts` or `--all` must be provided. If neither is provided, a usage message is printed and the command exits without performing any operation. (Note: `-a` is also `--auto` on `sanity` and `publish`, where `--all` does not apply.)

### `--auto` (shorthand `-a`)

Enable automatic mode for the command (e.g. auto-push, auto-publish). Behaviour varies by command. Available on `sanity` and `publish`.

### `--workspace` (shorthand `-w`)

Also apply the operation to the workspace root checkout. Available on `pull`, `push`, and `sync`. The workspace root is scanned as a checkout at location `.` on branch `main`; it is not part of the checkout store patterns selected by `-c` / `--all`.

### Global options

All commands accept `--no-config-cache` (ignore the config cache and recompile the config) and `-o, --output <mode>` where mode is `quiet`, `normal` (default), or `verbose`.

## Common Data Flow

Commands share the same skeleton:

1. Load the config (`.art-workspace.mts`).
2. Create a `WorkspaceContext` — a `CheckoutStore` plus an `OperationsLog` (see `context-model.md`).
3. Load repository records; hydrate existing checkouts from checkout records (`loadRepositoryRecords` → `loadCheckoutRecords` → `hydrateStoreFromRecords`).
4. Scan git state; perform the command's work, recording side effects in the log.
5. Present reports. Checkout records are saved per mutation by the commands themselves (`upsertCheckoutRecord`) — there is no global sync step.

## Init

**Usage:** `init`

Create `.art-workspace.mts` in the current directory with the default config values. The written manifest is a plain `export default { ... }` with no package import, so a fresh workspace loads it without a local `node_modules` when the CLI is installed globally. Refuses to overwrite an existing manifest: prints a warning and exits with code 1. A `command` operation (`init`) is logged either way; nothing else runs.

**BDD:**

```gherkin
Feature: Initialise a workspace
  Scenario: init creates the manifest with default values
    Given the current directory has no `.art-workspace.mts`
    When I run "art-workspace-cli init"
    Then `.art-workspace.mts` is created with the default config values
    And exit code is 0

  Scenario: init refuses to overwrite an existing manifest
    Given the current directory already has `.art-workspace.mts`
    When I run "art-workspace-cli init"
    Then the existing manifest is kept unchanged
    And a warning is printed
    And exit code is 1
```

**Edge cases:**

- Manifest already exists → warn, keep the file, exit code 1.
- `init` is the only command that does not require an existing config; config discovery still runs, but the manifest it writes is the default config rooted at the current directory.

## Sanity

**Usage:** `sanity [--auto] [--refetch]`

Check git status across all repos. Procedure: load repository records → hydrate checkouts from checkout records → scan the workspace root as a checkout at location `.` (record not persisted and not merged into the store; the scan is kept as `ctx.workspace`) → scan all checkouts → scan extraneous directories → present Workspace Report + Checkout Report + Extraneous Report + Operations Report. The Workspace Report filters out the `unknown project`, `no remote`, and `wrong remote` workspace issues. With `--refetch`, fetch from each remote before scanning so ahead/behind counts are current. With `--auto`, additionally sync the workspace root (pull if it can, then push if it can) and push every checkout that can be pushed and is ahead of its remote (`syncCheckouts` in `commands/sanity/private/`); a dirty or otherwise unpushable checkout is left alone.

**BDD:**

```gherkin
Feature: Sanity check workspace status
  Scenario: sanity shows workspace status
    Given workspace root is on branch "main"
    And checkout "Artificial" is cloned on branch "main"
    When I run "art-workspace-cli sanity"
    Then the Workspace Report lists workspace root
    And the Checkout Report lists "Artificial"

  Scenario: sanity detects "is behind" state
    Given workspace root is behind origin/main by 1 commit
    When I run "art-workspace-cli sanity"
    Then the Workspace Report lists workspace root with state "1 commit behind"

  Scenario: sanity --auto pulls if behind and clean
    Given workspace root is behind origin/main by 1 commit
    And workspace root has no uncommitted changes
    When I run "art-workspace-cli sanity --auto"
    Then workspace root is pulled from origin
    And a pull operation is logged with outcome success

  Scenario: sanity --refetch fetches before scanning
    Given a checkout is behind origin by 1 commit, known only after fetching
    When I run "art-workspace-cli sanity --refetch"
    Then the Checkout Report lists the checkout with state "1 commit behind"

  Scenario: sanity --auto does not pull if dirty
    Given workspace root is behind origin/main by 1 commit
    And workspace root has uncommitted changes
    When I run "art-workspace-cli sanity --auto"
    Then workspace root is not pulled
    And the Workspace Report lists workspace root with state "uncommitted files; 1 commit behind"
```

**Edge cases:**

- Workspace root has no remote → report state "no remote"
- Workspace root is detached → report state "detached HEAD"
- Workspace root has conflicts → report state "merge conflicts"
- Workspace root pull fails → log failure, continue with other operations

## Pull

**Usage:** `pull [-c <PATTERN...>] [--all] [--workspace]`

Pull from origin for selected checkouts. A checkout is pulled when its scan `can('pull')` — it exists, has a remote, is on its expected branch, is clean, has no merge conflicts, and is attached (not detached). Being behind is **not** checked: an up-to-date checkout that can be pulled is pulled too (a no-op `git pull`, logged as a pull operation). See [Command Arguments](#command-arguments) for `--checkouts`, `--all`, and `--workspace` behaviour.

**BDD:**

```gherkin
Feature: Pull from origin
  Scenario: pull clean checkouts that are behind
    Given checkout "Artificial" is cloned on branch "main" and is behind origin by 1 commit
    And checkout "Artificial" has no uncommitted changes
    When I run "art-workspace-cli pull --all"
    Then checkout "Artificial" is pulled from origin
    And a pull operation is logged with outcome success
    And the Checkout Report lists "Artificial" with no "behind" state

  Scenario: pull skips dirty checkouts
    Given checkout "Artificial" is cloned on branch "main" and is behind origin by 1 commit
    And checkout "Artificial" has uncommitted changes
    When I run "art-workspace-cli pull --all"
    Then checkout "Artificial" is not pulled
    And no pull operation is logged for "Artificial"
    And the Checkout Report lists "Artificial" with state "uncommitted files; 1 commit behind"

  Scenario: pull still pulls checkouts that are already up to date
    Given checkout "Artificial" is cloned on branch "main" and is up to date with origin
    And checkout "Artificial" is clean
    When I run "art-workspace-cli pull --all"
    Then a pull operation is logged for "Artificial" with outcome success (the `git pull` is a no-op)

  Scenario: pull skips checkouts not cloned
    Given checkout "Purrception" is recorded but not cloned
    When I run "art-workspace-cli pull --all"
    Then checkout "Purrception" is skipped silently (no pull operation is logged for it)

  Scenario: pull with no target selection logs a command failure
    When I run "art-workspace-cli pull"
    Then a command failure operation is logged
    And a usage message is printed
```

**Edge cases:**

- Checkout not cloned → skip silently (no pull operation).
- Checkout has no remote → skip, report state "no remote".
- Checkout is dirty (uncommitted changes) → skip, keep "uncommitted files" state.
- Checkout has merge conflicts → skip, report state "merge conflicts".
- Checkout is detached, or not on its expected branch → skip.
- Up-to-date checkout → still pulled (no-op) and logged, as long as it can be pulled.
- `--workspace` → also pull the workspace root when it can be pulled.
- Pull fails → log failure, continue with other checkouts.

## Push

**Usage:** `push [-c <PATTERN...>] [--all] [--workspace]`

Push to origin for selected checkouts. A checkout is pushed when its scan `can('push')` — it exists, has a remote, is on its expected branch, is clean, has no merge conflicts, and is attached. Being ahead is **not** checked: an up-to-date checkout that can be pushed is pushed too (a no-op `git push`, logged as a push operation). `push` does **not** pull first: a diverged (ahead and behind) checkout fails its push with a logged failure. Use `sync` (pull-then-push) or `sanity --auto` for pull-then-push behaviour. See [Command Arguments](#command-arguments) for `--checkouts`, `--all`, and `--workspace` behaviour.

**BDD:**

```gherkin
Feature: Push to origin
  Scenario: push clean checkouts that are ahead
    Given checkout "Artificial" is cloned on branch "main" and is ahead of origin by 1 commit
    And checkout "Artificial" has no uncommitted changes
    When I run "art-workspace-cli push --all"
    Then checkout "Artificial" is pushed to origin
    And a push operation is logged with outcome success
    And the Checkout Report lists "Artificial" with no "ahead" state

  Scenario: push does not pull first if behind (diverged)
    Given checkout "Artificial" is cloned on branch "main" and is ahead of origin by 1 commit
    And checkout "Artificial" is also behind origin by 1 commit (diverged)
    And checkout "Artificial" has no uncommitted changes
    When I run "art-workspace-cli push --all"
    Then no pull operation is logged for "Artificial"
    And the push fails (non-fast-forward) and a push operation is logged with outcome failure

  Scenario: push skips dirty checkouts
    Given checkout "Artificial" is cloned on branch "main" and is ahead of origin by 1 commit
    And checkout "Artificial" has uncommitted changes
    When I run "art-workspace-cli push --all"
    Then checkout "Artificial" is not pushed
    And no push operation is logged for "Artificial"
    And the Checkout Report lists "Artificial" with state "uncommitted files; 1 commit ahead"

  Scenario: push still pushes checkouts that are already up to date
    Given checkout "Artificial" is cloned on branch "main" and is up to date with origin
    And checkout "Artificial" is clean
    When I run "art-workspace-cli push --all"
    Then a push operation is logged for "Artificial" with outcome success (the `git push` is a no-op)

  Scenario: push skips checkouts not cloned
    Given checkout "Purrception" is recorded but not cloned
    When I run "art-workspace-cli push --all"
    Then checkout "Purrception" is skipped silently (no push operation is logged for it)

  Scenario: push with no target selection logs a command failure
    When I run "art-workspace-cli push"
    Then a command failure operation is logged
    And a usage message is printed
```

**Edge cases:**

- Checkout not cloned → skip silently (no push operation).
- Checkout has no remote → skip, report state "no remote".
- Checkout is dirty (uncommitted changes) → skip, keep "uncommitted files" state.
- Checkout has merge conflicts → skip, report state "merge conflicts".
- Checkout is detached, or not on its expected branch → skip.
- Diverged (ahead and behind) → push is still attempted and fails; no pull is attempted first.
- Up-to-date checkout → still pushed (no-op) and logged, as long as it can be pushed.
- `--workspace` → also push the workspace root when it can be pushed.
- Push fails → log failure, continue with other checkouts.

## Sync

**Usage:** `sync [-c <PATTERN...>] [--all] [--workspace]`

Sync selected checkouts — pull then push. For each checkout that can be pulled, pull it; then, if the pulled checkout can be pushed, push it. As with `pull` and `push`, ahead/behind counts are not gates: an up-to-date checkout is still pulled (no-op) and pushed (no-op), both logged. If the pull fails, the push for that checkout is skipped. See [Command Arguments](#command-arguments) for `--checkouts`, `--all`, and `--workspace` behaviour.

**BDD:**

```gherkin
Feature: Sync checkouts
  Scenario: sync clean checkouts
    Given checkout "Artificial" is cloned on branch "main" and is behind origin by 1 commit
    And checkout "Artificial" has no uncommitted changes
    When I run "art-workspace-cli sync --all"
    Then checkout "Artificial" is pulled from origin
    And checkout "Artificial" is pushed to origin
    And a pull operation is logged with outcome success
    And a push operation is logged with outcome success

  Scenario: sync skips dirty checkouts
    Given checkout "Artificial" is cloned on branch "main" and is behind origin by 1 commit
    And checkout "Artificial" has uncommitted changes
    When I run "art-workspace-cli sync --all"
    Then checkout "Artificial" is not pulled or pushed
    And the Checkout Report lists "Artificial" with state "uncommitted files; 1 commit behind"

  Scenario: sync skips checkouts not cloned
    Given checkout "Purrception" is recorded but not cloned
    When I run "art-workspace-cli sync --all"
    Then checkout "Purrception" is skipped silently (no pull or push operation is logged for it)

  Scenario: sync still pulls and pushes up to date checkouts
    Given checkout "Artificial" is cloned on branch "main" and is up to date with origin
    When I run "art-workspace-cli sync --all"
    Then a pull operation is logged for "Artificial" (no-op)
    And a push operation is logged for "Artificial" (no-op)

  Scenario: sync leaves the workspace root unchanged without --workspace
    Given workspace root is behind origin by 1 commit
    When I run "art-workspace-cli sync --all"
    Then workspace root is not pulled or pushed

  Scenario: sync --workspace pulls and pushes the workspace root
    Given workspace root is behind origin by 1 commit and clean
    When I run "art-workspace-cli sync --workspace"
    Then workspace root is pulled from origin
    And workspace root is pushed to origin

  Scenario: sync skips the workspace push when the workspace pull fails
    Given workspace root pull fails
    When I run "art-workspace-cli sync --workspace"
    Then the workspace pull failure is logged
    And workspace root is not pushed
```

**Edge cases:**

- Checkout not cloned → skip silently (no pull or push operation).
- Checkout has no remote → skip, report state "no remote".
- Checkout is dirty (uncommitted changes) → skip, keep "uncommitted files" state.
- Checkout has merge conflicts → skip, report state "merge conflicts".
- Checkout pull fails → log failure, skip push for this checkout.
- Checkout push fails → log failure, continue with other checkouts.
- Without `--workspace` the workspace root is left unchanged; with it, the workspace root is pulled then pushed, and a failed workspace pull skips the workspace push.
- Up-to-date checkout → still pulled and pushed (both no-ops), as long as it can be pulled and pushed.

## Checkout Run

**Usage:** `checkouts run <command> [-c <PATTERN...>] [-a, --all]`

Run an arbitrary shell command in each selected checkout. `<command>` is a **single** positional argument: quote the whole inner command so it arrives as one string (e.g. `checkouts run "npm run ci -- --filter x" --all`). Inner flags therefore belong inside the quoted string — a bare `--` does not work as an inner-command separator, because words after the first positional are dropped by the argument parser (`checkouts run npm run ci` runs only `npm`). See [Command Arguments](#command-arguments) for `--checkouts` and `--all` behaviour.

**BDD:**

```gherkin
Feature: Run a command across checkouts
  Scenario: run executes the command in matching checkouts
    Given checkout "Artificial" is cloned at "checkouts/artificial"
    And checkout "Purrception" is cloned at "checkouts/purrception"
    When I run "art-workspace-cli checkouts run \"touch marker.txt\" -c art*"
    Then a file "marker.txt" exists in checkout "Artificial"
    And no file "marker.txt" exists in checkout "Purrception"
    And a run operation is logged with outcome success for "Artificial"

  Scenario: run --all executes in every checkout
    Given checkout "Artificial" is cloned
    And checkout "Purrception" is cloned
    When I run "art-workspace-cli checkouts run \"touch marker.txt\" --all"
    Then a file "marker.txt" exists in checkout "Artificial"
    And a file "marker.txt" exists in checkout "Purrception"

  Scenario: run without -c or --all prints usage and exits
    When I run "art-workspace-cli checkouts run \"touch marker.txt\""
    Then a usage message is printed
    And no run operation is logged

  Scenario: run logs failure on non-zero exit
    Given checkout "Artificial" is cloned
    When I run "art-workspace-cli checkouts run \"sh -c 'exit 1'\" --all"
    Then a run operation is logged with outcome failure for "Artificial"

  Scenario: run skips uncloned checkouts with a failure
    Given checkout "Purrception" is recorded but not cloned
    When I run "art-workspace-cli checkouts run \"touch marker.txt\" --all"
    Then a run operation is logged with outcome failure for "Purrception"
    And the failure message is "checkout not cloned"

  Scenario: run warns when no checkout matches
    When I run "art-workspace-cli checkouts run \"touch marker.txt\" -c nonexistent"
    Then a warning is printed for "no checkout matches pattern"
    And no run operation is logged
```

**Edge cases:**

- Neither `-c` nor `--all` → usage message, no operation.
- No checkout matches the pattern → warning, no operation.
- Checkout not cloned → failure operation `checkout not cloned`, continue.
- Command exits non-zero → failure operation, continue with other checkouts.
- Spawn error (unknown command) → failure operation, continue.
- The inner command is a single quoted positional string; inner flags go inside the quotes (e.g. `checkouts run "npm run ci -- --filter x" --all`). Unquoted multi-word commands lose every word after the first.

## Repo

**Usage:** `repo [<location>...]`

List the packages of active checkouts (all checkouts when none specified). Each argument is a checkout location. Read each checkout's project graph recursively via `loadProjectGraph` (project → namespaces → packages; record files are discovered by `findRecordFiles`). Collect `PackageStateRecord` values per checkout via `getRepositoryCheckoutPackages`. Present results grouped by checkout: each checkout's Repository State Report (`Repository:`, `Checkout:`) is immediately followed by its Package State Report (`Packages for ...`). Multiple checkouts of the same repository remain distinct — each checkout location produces its own report pair.

**BDD:**

```gherkin
Feature: List repositories and their packages
  Scenario: list a single checkout's packages
    Given checkout "Artificial" is cloned with project records
    When I run "art-workspace-cli repo Artificial"
    Then the Repository State Report lists "Artificial"
    And the Package State Report lists namespace "Art Domains"
    And the Package State Report lists package "@artisans/art-mantras" with current version from package.json
    And the Package State Report lists the published version from npm info

  Scenario: repo defaults to all checkouts when none specified
    Given checkouts "Artificial" and "Purrception" are cloned
    When I run "art-workspace-cli repo"
    Then the Repository State Report lists "Artificial"
    And the Package State Report lists packages for "Artificial"
    And the Repository State Report lists "Purrception"
    And the Package State Report lists packages for "Purrception"
    And each Repository State Report is immediately followed by its Package State Report

  Scenario: keeps two checkouts of one repository distinct
    Given checkout "Artificial" is cloned at "checkouts/artificial" with version "1.0.0"
    And checkout "Artificial @ bug-fixes" is cloned at "checkouts/artificial-bug-fixes" with version "2.0.0"
    When I run "art-workspace-cli repo"
    Then the Repository State Report lists "Artificial"
    And the Package State Report lists version "1.0.0" for "Artificial"
    And the Repository State Report lists "Artificial @ bug-fixes"
    And the Package State Report lists version "2.0.0" for "Artificial @ bug-fixes"

  Scenario: checkout has no project records
    Given checkout "Purrception" is cloned without project records
    When I run "art-workspace-cli repo Purrception"
    Then the Repository State Report lists "Purrception" with state "no project records"

  Scenario: unknown checkout warns and skips
    When I run "art-workspace-cli repo Unknown"
    Then a warning is printed for "unknown checkout: Unknown"

  Scenario: project references a missing namespace
    Given project "Artificial" lists namespace "Missing" with no namespace record
    When I run "art-workspace-cli repo Artificial"
    Then a warning is printed for "unknown namespace: Missing"
    And the missing namespace is skipped

  Scenario: namespace references a missing package
    Given namespace "Art Domains" lists package "Missing" with no package record
    When I run "art-workspace-cli repo Artificial"
    Then a warning is printed for "unknown package: Missing"
    And the missing package is skipped

  Scenario: package path has no package.json
    Given package "@artisans/art-mantras" has no package.json at its resolved path
    When I run "art-workspace-cli repo Artificial"
    Then the Package State Report lists "@artisans/art-mantras" with state "no package.json"

  Scenario: npm info fails
    Given the npm registry is unreachable
    When I run "art-workspace-cli repo Artificial"
    Then the Package State Report lists "@artisans/art-mantras" with published version "unknown"
    And the Package State Report lists state "npm info failed"
```

**Edge cases:**

- Unknown checkout (name or location) → warn on stderr, skip.
- No project records in the checkout → report the checkout with state `no project records`.
- Project record references a missing namespace record → warn, skip the namespace.
- Namespace record references a missing package record → warn, skip the package.
- `package.json` missing at the resolved package path → package state `no package.json`.
- `npm info` fails (unreachable registry, never published) → published version `unknown`, package state `npm info failed`.
- `repo` is read-only: no operations are logged; per-package failures surface as package states in the report.

## Clone

**Usage:** `clone [--all] [<repo>] [<location>]`

Three modes:

- **`clone --all`** — bootstrap the workspace by cloning all repos from the workspace record, updating records, and presenting the Checkout Report with Operations Report.
- **`clone <repo> [<location>]`** — clone a single repo for targeted work. The first argument is the repository name (case-insensitive manifest lookup; an `@scope/` prefix is stripped). The optional second argument is a location suffix: the resolved location is `safePath(<repo> <location>)` (e.g. `clone Artificial foo` → location `artificial foo` → `checkouts/artificial foo`). When omitted, the location defaults to `safePath(<repo>)` (e.g. `checkouts/artificial`). The checkout name is `{repo-name}` at the default location, or `{repo-name} @ {location}` at a custom location. Cloning a repo that already has a checkout at the **same** location is idempotent (the existing checkout is scanned, not re-cloned); cloning it to a **different** location creates a second checkout. Refuses when the target location is already used by a different checkout, or when the target directory exists without a checkout record.
- **`clone`** (no args) — status mode: present the Checkout Report and Extraneous Report without cloning.

**BDD:**

```gherkin
Feature: Clone single repo
  Scenario: clone with default location
    Given repo "Artificial" exists in the manifest
    When I run "art-workspace-cli clone Artificial"
    Then checkout "Artificial" is created at "checkouts/artificial"
    And the Checkout Report contains "Artificial"

  Scenario: clone with explicit location
    Given repo "Artificial" exists in the manifest
    When I run "art-workspace-cli clone Artificial foo"
    Then checkout "Artificial @ foo" is created at "checkouts/artificial foo"
    And the Checkout Report contains "Artificial @ foo"

  Scenario: clone is idempotent
    Given checkout "Artificial" exists at "checkouts/artificial"
    When I run "art-workspace-cli clone Artificial"
    Then no new checkout is created (the existing checkout is scanned and reported instead of cloned)
    And the Checkout Report contains "Artificial"

  Scenario: unknown repo fails
    When I run "art-workspace-cli clone Unknown"
    Then a clone failure is logged for "unknown repo"

  Scenario: location taken by different checkout
    Given checkout "foo" exists at "checkouts/artificial foo"
    When I run "art-workspace-cli clone Artificial foo"
    Then a clone failure is logged for "location artificial foo is already used by checkout 'foo'"

  Scenario: target directory exists without a checkout record
    Given directory "checkouts/artificial" exists but has no checkout record
    When I run "art-workspace-cli clone Artificial"
    Then a clone failure is logged for "directory already exists at <targetDir>"
```

**Edge cases:**

- Unknown repo name → log `clone` failure: `unknown repo "{name}"`.
- Repo already has a checkout at the same location → idempotent: scan and report it, do not clone again.
- Repo already has a checkout at a different location → a second checkout is created at the new location (no refusal).
- Location already used by a different checkout → log failure: `location {loc} is already used by checkout '{name}'`.
- Target directory exists without a checkout record → log failure: `directory already exists at {targetDir}`.
- All unhappy paths produce a log operation (success or failure) with a clear message — never a silent return.

## Branch

**Usage:** `branch <branch> [-c <PATTERN...>] [--all]`

Create and checkout the same feature branch in selected checkouts. See [Command Arguments](#command-arguments) for `--checkouts` and `--all` behaviour.

**BDD:**

```gherkin
Feature: Branch across checkouts
  Scenario: branch creates new branch in specified checkouts
    Given checkout "Artificial" is cloned on branch "main" at "checkouts/artificial"
    And checkout "Purrception" is cloned on branch "main" at "checkouts/purrception"
    When I run "art-workspace-cli branch feat/x --all"
    Then branch "feat/x" exists in checkout "Artificial"
    And branch "feat/x" exists in checkout "Purrception"
    And the Operations Report contains "Artificial | branch"
    And the Operations Report contains "Purrception | branch"

  Scenario: branch without -c or --all prints usage and runs nothing
    When I run "art-workspace-cli branch feat/x"
    Then a usage message is printed
    And a command failure operation is logged
    And no branch operation is logged

  Scenario: branch switches to existing branch
    Given checkout "Artificial" has branch "feat/x"
    When I run "art-workspace-cli branch feat/x -c artificial"
    Then the Operations Report contains "Artificial | branch | switched to feat/x"

  Scenario: pattern matching no checkout warns and skips
    When I run "art-workspace-cli branch feat/x -c unknown-location"
    Then a warning is printed for "no checkout matches pattern"
    And no branch operation is logged

  Scenario: uncloned checkout logs failure
    Given checkout "Artificial" is recorded but not cloned
    When I run "art-workspace-cli branch feat/x -c artificial"
    Then the Operations Report contains "Artificial | branch | failure"
    And the failure message is "checkout not cloned"
```

**Edge cases:**

- Unknown location (no matching checkout record) → log branch failure `not cloned`, continue.
- Checkout not cloned on disk → log branch failure `checkout not cloned`, continue.
- Branch already exists → checkout the existing branch (`switched to {branch}`).
- Uncommitted changes → `git checkout` may fail; the error is logged as a branch failure, continue.

## Link

**Implementation status:** stubbed — the CLI entry point exists but takes no arguments yet; it logs a placeholder `linked` operation (empty package and target) and prints `link command - TODO`. The BDD below is the designed behaviour, not yet implemented.

**Usage:** `link <location> <package> [<target>]`

Symlink a source package from a repo checkout location into a target location (`node_modules`) for local development. The `<location>` and `<target>` params are both checkout locations and should resolve to existing checkouts. If `target` is omitted the link is created in root workspace `node_modules/`. Read the `location` repository's project records for project, namespaces, and packages (records are at `_records/`). Match package to input `<package>`. Resolve `packagePath` = `{location}/{project-path}/{namespace-path}/{package-path}`. Resolve `{target}/node_modules/{canonical-name}`. Check if is dir/file — remove it. Create symlink to `packagePath`.

**BDD:**

```gherkin
Feature: Link a local package into a target checkout
  Scenario: link package to default target
    Given checkout "Artificial" is cloned with project records
    And package "@artisans/art-mantras" exists at path "artisans/apps/art-mantras/"
    When I run "art-workspace-cli link Artificial @artisans/art-mantras"
    Then a symlink is created at "node_modules/@artisans/art-mantras"
    And the symlink points to "checkouts/artificial/artisans/apps/art-mantras/"
    And a linked operation is logged with outcome success

  Scenario: link package to explicit target
    Given checkout "Purrception" is cloned
    When I run "art-workspace-cli link Artificial @artisans/art-mantras Purrception"
    Then a symlink is created at "checkouts/purrception/node_modules/@artisans/art-mantras"

  Scenario: link replaces an existing symlink
    Given a symlink already exists at "node_modules/@artisans/art-mantras"
    When I run "art-workspace-cli link Artificial @artisans/art-mantras"
    Then the existing symlink is removed
    And a new symlink is created

  Scenario: link replaces an npm-installed directory
    Given a directory "node_modules/@artisans/art-mantras" exists
    When I run "art-workspace-cli link Artificial @artisans/art-mantras"
    Then the existing directory is removed
    And a symlink is created

  Scenario: unknown package fails
    When I run "art-workspace-cli link Artificial @unknown/missing"
    Then a linked operation is logged with outcome failure
    And the failure message names the unknown package

  Scenario: unknown location checkout fails
    When I run "art-workspace-cli link Unknown @artisans/art-mantras"
    Then a linked operation is logged with outcome failure
    And the failure message names the unknown location

  Scenario: scoped target needs directory creation
    Given no directory exists at "node_modules/@artisans"
    When I run "art-workspace-cli link Artificial @artisans/art-mantras"
    Then the directory "node_modules/@artisans" is created
    And the symlink is created at "node_modules/@artisans/art-mantras"
```

**Edge cases:**

- Location repository does not exist / not cloned → link operation failure.
- Location repository does not have project, namespace, or package records → failure.
- Project, namespace, or package record in location repository is invalid → failure.
- Unknown package name → link operation failure.
- Existing symlink → replace.
- Existing directory (npm-installed) → replace.
- Link target uses canonical-name; a scoped name may need intermediate directories (ensured) before creating the basename link.

## Links

**Implementation status:** designed only — there is no `links` command or entry point in the CLI yet. The BDD below is the designed behaviour, not yet implemented.

**Usage:** `links`

Show symlink sources. Scan the workspace root `node_modules` and the `node_modules` of every known repository's projects (project records at `{checkout}/_records/`; resolve `{checkout-location}/{project-path}/node_modules`). For each entry that is a symlink — including scoped `@scope/pkg` subdirectories — collect a link (`package`, `location`). Present the Symlink Report.

**BDD:**

```gherkin
Feature: Show symlink sources
  Scenario: lists a linked package
    Given package "@no-comply/core" is symlinked into checkout "Purrception" node_modules
    When I run "art-workspace-cli links"
    Then the Symlink Report lists "@no-comply/core"
    And the Symlink Report lists location "Purrception"

  Scenario: lists scoped packages recursively
    Given scoped package "@noodlestan/esbuild" is symlinked into the root node_modules
    When I run "art-workspace-cli links"
    Then the Symlink Report lists "@noodlestan/esbuild"
    And the Symlink Report lists location "workspace root"

  Scenario: no symlinks found
    When I run "art-workspace-cli links"
    Then the Symlink Report is empty

  Scenario: repository without project records is skipped
    Given repo "Purrception" has no project records
    When I run "art-workspace-cli links"
    Then repo "Purrception" is skipped with a warning
```

**Edge cases:**

- Known repository without project records → warn, skip.
- Invalid project record → warn, skip the project.
- Scoped packages (`@scope/...`) → check the subdirectory entries, not the scope directory itself.
- `links` is read-only: no operations are logged.

## Unlink

**Implementation status:** stubbed — the CLI entry point exists but takes no arguments yet; it logs a placeholder `unlink` operation (empty package and target) and prints `unlink command - TODO`. The BDD below is the designed behaviour, not yet implemented.

**Usage:** `unlink <location> <package> [<target>]`

Remove a package symlink created by `link` and restore the published version with `npm install`. Params mirror `link`: `<location>` is the source checkout holding the package, `<package>` is the package name or canonical name, `<target>` is the consumer checkout location (defaults to the workspace root `node_modules/`). Procedure: read the source checkout's project records → resolve the package's canonical name → remove `{target}/node_modules/{canonical-name}` when it is a symlink → run `npm install` in the target → record `unlink` operations → present Operations Report.

**BDD:**

```gherkin
Feature: Unlink a local package from a target checkout
  Scenario: unlink removes an existing symlink and restores
    Given a symlink exists at "checkouts/purrception/node_modules/@artisans/art-mantras"
    When I run "art-workspace-cli unlink Artificial @artisans/art-mantras Purrception"
    Then the symlink is removed
    And npm install runs in "checkouts/purrception"
    And an unlink operation is logged with outcome success

  Scenario: unlink defaults to workspace root target
    Given a symlink exists at "node_modules/@artisans/art-mantras"
    When I run "art-workspace-cli unlink Artificial @artisans/art-mantras"
    Then the symlink is removed
    And npm install runs in the workspace root

  Scenario: target entry is npm-installed, not a symlink
    Given a directory "node_modules/@artisans/art-mantras" exists
    When I run "art-workspace-cli unlink Artificial @artisans/art-mantras"
    Then nothing is removed
    And no unlink operation is logged

  Scenario: unknown package fails
    When I run "art-workspace-cli unlink Artificial @unknown/missing"
    Then an unlink operation is logged with outcome failure
    And the failure message names the unknown package

  Scenario: unknown location checkout fails
    When I run "art-workspace-cli unlink Unknown @artisans/art-mantras"
    Then an unlink operation is logged with outcome failure
    And the failure message names the unknown location
```

**Edge cases:**

- Location repository does not exist / not cloned → unlink operation failure.
- Unknown package name → unlink operation failure.
- Target entry is not a symlink (npm-installed) → skip, no operation.
- Symlink doesn't exist → skip, no operation.
- `npm install` fails → report error, continue.

## Publish

**Implementation status:** stubbed — the CLI entry point exists (with `--auto`) but only logs a placeholder `publish` operation (empty package and version) and prints `publish command - TODO`. The BDD below is the designed behaviour, not yet implemented.

**Usage:** `publish [--auto]`

Push repos and publish packages to npm. Procedure: load existing checkouts → scan all → for each checkout: if `--auto`, push clean unpushed repos → read the checkout's project records (project → namespaces → packages) → check each package's version on npm → if `--auto`, publish unpublished packages → present Checkout Report + Operations Report.

**BDD:**

```gherkin
Feature: Publish packages
  Scenario: push and publish unpublished packages
    Given checkout "Artificial" is cloned on branch "main" with 2 unpushed commits
    And package "@artisans/art-mantras" at version 0.0.2 is unpublished
    When I run "art-workspace-cli publish --auto"
    Then the branch is pushed to origin
    And @artisans/art-mantras@0.0.2 is published to npm
    And a push operation is logged with outcome success
    And a publish operation is logged with outcome success

  Scenario: already published packages are skipped
    Given package "@artisans/art-mantras" at version 0.0.1 is already published
    When I run "art-workspace-cli publish --auto"
    Then no publish operation is logged for "@artisans/art-mantras"

  Scenario: repo not cloned is skipped
    Given checkout "Purrception" is not cloned
    When I run "art-workspace-cli publish --auto"
    Then checkout "Purrception" is skipped with a warning

  Scenario: no remote skips the push
    Given checkout "Artificial" has no remote
    When I run "art-workspace-cli publish --auto"
    Then no push operation is logged for "Artificial"
    And issue "no remote" is reported

  Scenario: npm publish fails and continues
    Given @artisans/art-mantras@0.0.2 fails to publish
    When I run "art-workspace-cli publish --auto"
    Then a publish operation is logged with outcome failure for "@artisans/art-mantras"
    And remaining packages are still processed
```

**Edge cases:**

- Repo not cloned → skip with warning.
- No remote configured → skip push, log issue.
- Package already published → skip.
- `npm publish` fails → report error, continue with other packages.
- OTP required → error if `--auto`.

## Test Coverage

Which designed behaviour is actually tested (unit tests under `src/**/*.test.ts`, CLI integration tests under `test/`), and what is flagged untested. "Command level" means the `run*` handler tests; several behaviours are covered at the `do*` operation or `git` layer instead.

| Command                       | Tested                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Flagged untested / notes                                                                                                                                                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `init`                        | Both BDD scenarios (`runInit.test.ts`): creates manifest with defaults; refuses overwrite.                                                                                                                                                                                                                                                                                                                                                                   | —                                                                                                                                                                                                                                                               |
| `sanity`                      | Report order (workspace before checkouts), `--auto` delegation to workspace sync + checkout push sync, `--refetch` passed to both scans, dirty / not-cloned checkout issues surfacing in the Checkout Report, workspace behind state, workspace-issue filtering, extraneous report (`runSanity.test.ts`, mocked scan/sync boundaries). State derivation (dirty/detached/conflict/behind) and push gating are covered at the scan and `syncCheckouts` layers. | Workspace-root `no remote` / `detached HEAD` states, dirty-workspace-not-pulled, and workspace-pull-failure handling are covered at the scan / `syncWorkspaceCheckout` layers, not at sanity-command level.                                                     |
| `pull`                        | Command level: no-target failure, pattern-only pull, dirty / not-cloned not pulled, `--workspace` pull (`runPull.test.ts`, mocked scan/pull boundaries). Pull-failure logging at operation level (`doPullCheckout.test.ts`).                                                                                                                                                                                                                                 | No-remote skip and the up-to-date still-pulls behaviour are not covered at pull-command level (up-to-date pull-then-push is covered via `sync`).                                                                                                                |
| `push`                        | Command level: no-target failure, pattern-only push, dirty / not-cloned not pushed, `--workspace` push (`runPush.test.ts`, mocked scan/push boundaries). No-remote push failure at operation level (`doPushCheckout.test.ts`).                                                                                                                                                                                                                               | Up-to-date still-pushes and the diverged push-fails-without-pulling behaviour are not covered at command level.                                                                                                                                                 |
| `sync`                        | Clean pull+push, dirty skip, not-cloned skip, up-to-date still pulls and pushes, checkout pull failure skips its push, workspace absent/present (`runSync.test.ts`, mocked scan/pull/push boundaries).                                                                                                                                                                                                                                                       | Stale-tracking-ref recovery (git layer) and workspace pull failure skipping its push (covered inside `syncWorkspaceCheckout` tests).                                                                                                                            |
| `checkouts run`               | All six BDD scenarios at handler level against mocked scan/`doCheckoutRun` boundaries (`runCheckoutsRun.test.ts`), plus missing-command-argument and `--all` acceptance at CLI level (`test/integration.test.ts`). Execution, non-zero exit, and not-cloned handling are covered for real without git fixtures at the operation level (`doCheckoutRun.test.ts`).                                                                                             | Quoted multi-word inner commands with inner flags (e.g. `"npm run ci -- --filter x"`) have no CLI-level test; the unquoted form silently drops words after the first (see Checkout Run above). Spawn-error (unknown command) handling is not explicitly tested. |
| `repo`                        | Single checkout, defaults-to-all, grouping of repository+package reports, no project records, unknown checkout warn/skip, missing namespace/package warns, missing `package.json`, npm-info failure (`runRepo.test.ts`).                                                                                                                                                                                                                                     | Two checkouts of the same repository keeping distinct versions has no direct case.                                                                                                                                                                              |
| `clone`                       | `clone --all`, single-repo clone leaving others untouched, record written under `_records/checkouts/`, status mode (`runClone.test.ts`); empty repo list and existing-destination adoption (`cloneAll`); unknown repo, custom location, location-taken and directory-exists failures (`cloneSpecific`); empty/non-empty status (`cloneStatus`); exists/missing-no-repo (`cloneIfMissing`).                                                                   | Cloning the same repo to a second location (creates a second checkout; see Clone above) has no direct case.                                                                                                                                                     |
| `branch`                      | No-target usage, single-checkout create, `--all`, wildcard pattern, no-match warn/skip, not-cloned failure, checkout-without-repository-record still branches, switch-to-existing (`runBranch.test.ts`).                                                                                                                                                                                                                                                     | Uncommitted-changes checkout failure (edge case below) has no direct case.                                                                                                                                                                                      |
| `link` / `unlink` / `publish` | Only that the stub logs its TODO status (`runLink` / `runUnlink` / `runPublish` tests).                                                                                                                                                                                                                                                                                                                                                                      | All designed BDD above is unimplemented.                                                                                                                                                                                                                        |
| `links`                       | —                                                                                                                                                                                                                                                                                                                                                                                                                                                            | No command exists.                                                                                                                                                                                                                                              |

## Constraints

- Each repo alone: `git clone <repo>` + `npm install` + `npm run ci` passes without the workspace.
- The workspace `context` checkout edits workspace-owned artefacts only; extracted projects are edited in their own checkouts.

## Implementation Status

- **Implemented:** `init` (create-or-refuse `.art-workspace.mts`), `clone` (all / specific / status), `sanity` (scan + `--refetch` + `--auto` workspace sync and push-ahead), `pull`, `push`, and `sync` (each with `-c` / `--all` selection and `-w, --workspace`), `checkouts run` (quoted inner command, `-c` / `--all`), `repo` (repository + package state reports), and `branch` (create/switch across checkouts), on top of the shared data model and reports.
- **Stubbed:** `link`, `unlink`, `publish` — CLI entry points exist but only log a placeholder operation with empty package/target/version fields and print `{command} command - TODO`; the procedures and BDD above are the designed behaviour (from `artificials/plan/art-works/_roadmap/_architect.md` use cases and the pseudo contract), not yet implemented.
- **Designed only:** `links` — no CLI command exists yet; the section above is the designed behaviour.
