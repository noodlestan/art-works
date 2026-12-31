# Knowledge: Art Workspace Cli

## Documents

| Document                           | Purpose                                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------- |
| [overview.md](overview.md)         | Overview of the Art Workspace Cli: benefits, definitions, use cases, and how it works |
| [dependencies.md](dependencies.md) | Dependency observations and choices behind this CLI                                   |
| [principles.md](principles.md)     | Principles guiding the design, authoring, and distribution of the Art Workspace Cli   |
| [operations.md](operations.md)     | The `do*` operation layer: guards, side effects, delegations, command mapping         |
| [git.md](git.md)                   | The `private/git/` layer: pure git wrappers, signatures, error handling               |
| [scan.md](scan.md)                 | The scan layer: scan functions, the nine checkout states, `can`/`should`/`issues`     |

## Design Documents

| Document                                             | Purpose                                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [design/commands.md](design/commands.md)             | Command surface of the Art Workspace Cli: arguments, procedures, reports, and edge cases   |
| [design/config.md](design/config.md)                 | The `.art-workspace.mts` manifest: structure, authoring, loading, exports, and type safety |
| [design/context-model.md](design/context-model.md)   | Per-command data model: `WorkspaceContext`, `CheckoutStore`, and the records behind them   |
| [design/operations-log.md](design/operations-log.md) | Append-only side-effect log of a command invocation                                        |
| [design/reports.md](design/reports.md)               | Markdown table reports of findings and side effects                                        |
| [design/\_pseudo.md](design/_pseudo.md)              | Pseudo-code and BDD expectations for the Art Works use cases                               |

## Decision Records

| Record                                             | Purpose                                                                                                     |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [adr/cli.art](adr/cli.art)                         | How the CLI is structured and delivered: package layout, manifest format, records, tooling, and type safety |
| [adr/execution-model.art](adr/execution-model.art) | How Art Works commands execute: imperative one-shot now, reactive layer later                               |
| [adr/distribution.art](adr/distribution.art)       | How this CLI is shaped for its consumers: module format, compiled output, and declarations                  |

## Global Install Execution Model

The CLI behaves identically from a global installation and from a local install; only the executable's location changes. Configuration is always resolved from the working directory, never from the CLI's install location.

### Locating configuration

1. Every command starts at the current working directory.
2. It walks up through parent directories to the first directory holding `.art-workspace.mts`; that directory becomes the config root and the CLI reports `Running from config at <path>`.
3. If no directory in the chain holds a manifest, the CLI reports `running without config`, warns that the manifest was not found, and falls back to the default config rooted at the current directory.

The config root anchors everything relative: the compiled bundle cache and a relative `data.store.basePath` resolve against it.

### Global vs local modes

- **Global** — `npm install -g @art-works/workspace-cli` puts the `art-workspace-cli` binary on the `PATH`; run it from any directory inside a workspace. Discovery depends only on the working directory, so nothing resolves from the install location. The manifest is a plain `export default { ... }` (optionally wrapped in `defineConfig`), with no package import required, so a fresh workspace loads it without a local `node_modules`.
- **Local** — running from a workspace script, `npx art-workspace-cli`, or `node dist/index.mjs` follows the same current-directory/parent discovery and the same config semantics.
- **`init`** — bootstraps a fresh workspace: writes `.art-workspace.mts` with the default values into the current directory and refuses to overwrite an existing manifest.

### Workspace config shape

```typescript
interface WorkspaceConfig {
  root: { path: string }; // config root, set by discovery
  checkouts: { path: string }; // checkout directory, relative to the root
  data: { store: FSRecordsAdapterOptions; checkoutRecordsPath: string };
  discover: { records: { paths: FSRecordsPattern[] } };
}
```

- `root` — the workspace root: the directory where the manifest was found, or the current directory when running without one.
- `checkouts` — where checkouts live, relative to the root. Default `checkouts`.
- `data.store` — where record files are written: `basePath` (relative to `root`) plus scan `patterns`. Default `basePath: '_records/'`.
- `data.checkoutRecordsPath` — where checkout record files are written: path relative to `data.store.basePath` (or absolute). Default `'checkouts'`, resolving to `_records/checkouts/`. It must stay inside `data.store.basePath` to be discovered.
- `discover.records` — how record files are found: `defaults` merged into each `paths` entry (`base`, `pattern`, `ignored`, `excluded`, `gitignore`). Default `pattern: '*.art'`.

The manifest exports a partial config; `defineConfig` fills the defaults and normalises the record paths. Defaults, discovery details, and the bundle cache are documented in [design/config.md](design/config.md) and in `src/config/README.md`.

## Test Strategy

Decisions from the test-suite audit and redesign (see the planning attachment
`plan__test-coverage-audit.md` in the Art Works planning package):

**Git fixtures are allowed when:**

1. Directly testing git integration (the `private/git/` suites, `scanCheckoutState`,
   and other scan-layer suites that must observe real repository state).
2. Mocking would require >20 lines of `vi.mock` / `vi.spyOn` setup plus cleanup.

**Mocking is preferred when:**

1. Testing a layer above git — e.g. `doPullCheckout` tests mock `pullCheckout` rather
   than building bare repos; `run*` command tests mock the `do*` layer (below).
2. The same fixture setup repeats across >3 tests.

**Adopted mock patterns** (existing helpers, aligned to the strategy — no renames):

- `mockCheckout(overrides)` → `makeCheckoutFixture(overrides)` +
  `makeCheckoutScanFixture(scenarios)` (`ahead` / `behind` / `uncommitted` /
  `no-remote` / `not-cloned`) in `src/test/helpers/checkout/`: a minimal `Checkout`
  with a scenario scan, no git repository needed. `makeWorkspaceCheckoutFixture` is
  the workspace-root variant.
- `mockWorkspaceContext()` → `createWorkspaceContextMock(tempDir[, workspace])` in
  `src/test/helpers/context/`: real config fixture + store + mocked operations log
  and logger.
- `mockGitRepo(dir)` → git fixtures (`makeGitRepo`, `makeGitBareRepo`,
  `makeGitRepoFromBare`) remain the pattern where fixtures are allowed (above);
  `simple-git` is not mocked in the git-layer suites.
- **Command-boundary pattern** (adopted for `run*` tests): module-mock the record
  loaders (`loadRepositoryRecords` / `loadCheckoutRecords` → `[]`), `hydrateStoreFromRecords`,
  and `scanCheckoutState` (identity — the scan rides on the fixture checkout); pre-populate
  `ctx.store` with fixture checkouts; spy the `do*` operations. This asserts routing,
  gating, and delegation with zero git fixtures, as in `runPull` / `runPush` / `runSync` /
  `runSanity` / `runCheckoutsRun` tests.

**Timeouts:** git-fixture suites spawn many processes and flake under full-suite load at
the 5s Vitest default (green in isolation). `vitest.config.ts` therefore sets
`testTimeout` / `hookTimeout` to 10s; this absorbs load spikes without masking hangs.
