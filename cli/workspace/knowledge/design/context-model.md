# Art Workspace Cli - Context Model

**Purpose:** Explain the per-command data model of the Art Workspace Cli: `WorkspaceContext`, `CheckoutStore`, `Checkout`, the records behind them, and the functions that scan and sync them.

## WorkspaceContext

Per-command invocation context. Passed as a single object to all routines — never destructured. It is the designed shape of the imperative execution model (see `index.md` — Execution Model, and `records/adr/execution-model.art`).

```typescript
interface WorkspaceContext {
  config: WorkspaceConfig; // loaded from .art-workspace.mts (root.path = invocation cwd)
  store: CheckoutStore; // in-memory checkout state
  log: OperationsLog; // append-only side-effect log
}
```

## CheckoutStore

In-memory state of all known checkouts. Created per command invocation and hydrated from disk records. Keyed by checkout location.

| member                             | semantics                                                   |
| ---------------------------------- | ----------------------------------------------------------- |
| `addCheckout(checkout)`            | add a checkout; logs an error on duplicate location         |
| `getCheckoutForLocation(location)` | exact location lookup                                       |
| `getCheckoutOfRepo(name)`          | first checkout whose repo name matches (case-insensitive)   |
| `getCheckoutByName(name)`          | first checkout whose record name matches (case-insensitive) |
| `updateCheckout(checkout)`         | replace a checkout in the store by location                 |
| `getAllCheckouts()`                | all checkouts                                               |
| `scanAllCheckoutsStates()`         | scan every checkout in the store                            |

The store is populated by `hydrateStoreFromRecords(config, store, records)` (see Scanning below), called by every command after loading records. Records are persisted by the commands themselves via `upsertCheckoutRecord` — the store is in-memory only (see Syncing).

## Checkout

Individual repo checkout identity. `repo`, `record`, and `path` come from the store; optional computed state is populated by `scanCheckoutState`.

```typescript
interface Checkout {
  repo?: RepositoryRecord; // undefined = no matching repository record
  record: CheckoutRecord; // name, location, branch, repository
  recordHandle?: ArtRecord; // record handle for in-place updates — present for loaded records, set after save
  path: string; // absolute dir = join(config.root.path, config.checkouts.path, record.location)
  scan?: CheckoutScan;
}

interface CheckoutScan {
	 states: CheckoutState[];
	 state(type): CheckoutState;
	 should(op: 'clone' | 'push' | 'pull' | 'branch'): boolean;
	 can(op: 'clone' | 'push' | 'pull' | 'branch'): boolean;
	 issues(): string[];
}

`CheckoutState` is a discriminated union of `repo`, `exists`, `remote`, `sync`,
`committed`, `no-conflicts`, and `no-detached`. Guards and `issues()` are
derived from those states; callers do not inspect raw git flags.
```

## Records

Records are the source of truth (see `records/adr/cli.art` — "Records as Source of Truth").

- **`RepositoryRecord`** — repository facts: name, remote, purpose, description, consumers. Persisted in `_records/repositories/{repo}.art`. Read-only facts; never mutated by commands.
- **`CheckoutRecord`** — checkout state: name, location, branch, repository (repo name reference). Persisted (but gitignored) in the checkout records directory — `data.checkoutRecordsPath`, default `_records/checkouts/{slug}-checkout.art` — as `{slug}-checkout.art`. Workspace-local state, owned by the CLI commands (see `records/adr/cli.art` — "Checkouts as CLI-Managed Records — Structure: Checkout").
- **`RepositoryCheckoutRecordHandle`** — pairs a `CheckoutRecord` with an optional `RepositoryRecord` and the source `recordHandle: ArtRecord` (the record handle used to save in-place updates). Returned by `loadCheckoutRecords` so callers can carry the handle through to `upsertCheckoutRecord`.
- **`WorkspaceRecord`** — the workspace itself and its known repositories, in `_records/workspace.art`.

Repo identity is by name, case-insensitive; package names are interchangeable with repo names. The canonical form is the record heading (`## Repository: Artificial`).

## Project Records

Three record kinds are read from _inside_ each checkout — from the project's own `.art` records — by the `repo`, `link`, `links`, and `publish` commands. All are **read-only** — never mutated by commands.

- **`ProjectRecord`** — a project hosted in a checkout: name, remote, canonical name, path, namespaces (by name), workspaces. Discovered via `findRecordFiles` and parsed by `readProjectRecord`.
- **`ProjectNamespace`** — a namespace within a project: name, path, packages (by name). Discovered via `findRecordFiles` and parsed by `readNamespaceRecord`.
- **`ProjectPackage`** — a package within a namespace: name, canonical name, path, version. Discovered via `findRecordFiles` and parsed by `readPackageRecord`.

Records are discovered dynamically using `findRecordFiles(checkoutPath, config.records.pattern, [{kind}])` which scans for `.art` files recursively.

Reading is hierarchical — **project first, then namespaces, then packages** — and the records are linked by name (`project.namespaces` → `namespace.name`, `namespace.packages` → `package.name`). A record missing a referenced name is skipped with a warning. This order matters: the project is the root (remote + canonical name), namespaces mediate between project and packages, and packages are the leaves (most numerous, resolved last when paths can be fully composed).

```typescript
interface ProjectRecord {
  name: string; // ## Project: Artificial
  path: string; // **Path:** — project root within the checkout
  namespaceNames: string[]; // **Namespaces:** — names, linked to ProjectNamespace
}

interface NamespaceRecord {
  name: string; // ## Namespace: Art Domains
  path: string; // **Path:** — relative to the project path
  packageNames: string[]; // **Packages:** — names, linked to PackageRecord
}

interface PackageRecord {
  name: string; // ## Package: Art Mantras
  canonicalName: string; // **Canonical Name:** — @scope/name
  path: string; // **Path:** — package dir relative to the namespace path; package.json lives here
}

interface ProjectGraph {
  projects: ProjectRecord[];
  namespaces: Map<string, NamespaceRecord>;
  packages: Map<string, PackageRecord>;
  warnings: string[];
}
```

The types are deliberately minimal: paths and names (what `repo`/`link`/`links`/`publish` resolve on disk) plus relationships (what links the hierarchy together).

### Reader Organization

The resource readers and loaders (`src/private/resources/`) are organized **by resource kind**, consuming generic record discovery and reading from `@art-lib/fs-records`:

```text
src/private/resources/
  repository/           # repository: read-only
    readRepositoryRecord.ts
    loadRepositoryRecords.ts
  checkout/             # checkout: read/write
    loadCheckoutRecords.ts
    upsertCheckoutRecord.ts
    private/
      makeCheckoutFilename.ts
  project/              # project records: read-only
    readProjectRecord.ts
    loadProjectRecords.ts
  namespace/            # namespace records: read-only
    readNamespaceRecord.ts
    loadNamespaceRecords.ts
  package/              # package records: read-only
    readPackageRecord.ts
    loadPackageRecords.ts
  projectGraph/         # graph loading, consolidation, finding
    loadProjectGraph.ts
    consolidateProjectGraph.ts
    findPackage.ts
  types.ts
```

### Reading Procedure

```text
loadProjectGraph(config, checkoutPath)
  projects    = await loadProjectRecords(config, checkoutPath)
  namespaces  = await loadNamespaceRecords(config, checkoutPath)
  packages    = await loadPackageRecords(config, checkoutPath)
  return consolidateProjectGraph(projects, namespaces, packages)
```

Each loader uses `findRecordFiles(checkoutPath, config.records.pattern, [{kind}])` to discover `.art` files recursively, passes each file to the corresponding singular reader (`readProjectRecord`, `readNamespaceRecord`, `readPackageRecord`), ignores null results, and returns typed records.

`consolidateProjectGraph` links projects → namespaces → packages by name, generates warnings for missing references, and returns a `ProjectGraph`.

`findPackage(graph, packageName)` locates a package across all projects by canonical name first, then by plain name.

## Scanning Checkouts

- **`scanCheckoutState(checkout)`** — read git state from the filesystem and return a new checkout with an optional `scan` field. Records are not mutated.
- **`scanAllCheckoutsStates(store)`** — scan every checkout in the store (store capability).
- **`scanExtraneousCheckouts(config)`** — create and scan directory-only checkouts for locations without records; these are returned to sanity and never added to the store.
- **`hydrateStoreFromRecords(config, store, records)`** — create a checkout instance per `RepositoryCheckoutRecord` (`createCheckout(config, record.checkout.location, record.repo, record.checkout.branch, record.checkout.name)`) and add it to the store.
- **`pullCheckout(checkout)`** — pull a checkout's branch from origin. Returns a `PullResult` with the updated checkout and success/error status.

Git state is read through small git-introspection helpers (branch, remote branch, unpushed count, behind count, merge conflicts, remote presence, detached head, dirty).

## Syncing

Checkout records are persisted **per mutation, by the commands themselves** through `upsertCheckoutRecord(ctx, checkout)`: `clone` creates a new record (destination generated by `makeCheckoutFilename`) and `doClone`/`cloneIfMissing` update the branch after cloning, and `branch` updates the record after switching. There is no global sync step — the store is in-memory only and is discarded at the end of the invocation. `upsertCheckoutRecord` writes the record through `@art-js/records` (a `Module` section containing a `Checkout: {name}` record with `repository`, `location`, and `branch`) to the generated file. `makeCheckoutFilename(config, data)` derives the slug from `data.name` and returns `{data.checkoutRecordsPath}/{name lowercased, spaces → dashes}-checkout.art`.
