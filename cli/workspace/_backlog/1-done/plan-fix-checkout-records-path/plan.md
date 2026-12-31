# Plan: Fix Checkout Records Path

**ID:** `fix-checkout-records-path`

**Status:** `DONE`

**Template:** `$DOMAINS/plans/templates/plan.tart`

**Has Context File:** `FALSE`

**Skill:** `write-plan`

**Purpose:** Store checkout records under a configurable directory of the records store (`data.checkoutRecordsPath`, default `_records/checkouts`) and purge the dead `data.template` option.

**Description:** Adds `data.checkoutRecordsPath` to `WorkspaceConfig` — resolved against `data.store.basePath`, defaulting to `'checkouts'` so the workspace writes to `_records/checkouts/` as gitignored — makes `makeCheckoutFilename` and `upsertCheckoutRecord` write there, removes the unused `data.template` option from config, init, tests, docs, and knowledge, and replaces stale `saveCheckoutRecord` references with `upsertCheckoutRecord`.

## Mandatory Reading

::READ `$DOMAINS/plans/structures/plan.art` (Structure) — Describe the work-item changes through a series of iterations and commits with detailed instructions.

---

## Path Variables

| Variable     | Resolved Path                    | Purpose                                                |
| ------------ | -------------------------------- | ------------------------------------------------------ |
| `$WORKSPACE` | Current working directory        | Workspace root directory                               |
| `$DOMAINS`   | `$WORKSPACE/.agents/domains`     | Domain resources directory                             |
| `$PROJECT`   | `$WORKSPACE/checkouts/art-works` | Art Works repository; hosts this plan and backlogs     |
| `$PACKAGE`   | `$PROJECT/cli/workspace`         | Art Workspace Cli package (`@art-works/workspace-cli`) |

## Summary

Fix the `clone` bug that writes checkout records at the `_records/` root instead of `_records/checkouts/` by adding a `data.checkoutRecordsPath` config option defaulting to `'checkouts'` under `data.store.basePath`, and purge the dead `data.template` config option; scope is Package: Art Workspace Cli, coordinated by Milestone: Art Work CLi One.

## Attachments

- `./plan__bugs.md` (Bugs) — Bug report, reproduction evidence, and fix record.

## Scope

Changes in one package (`@art-works/workspace-cli`): config shape and defaults, checkout record file resolution and write path, `init` manifest, tests and fixtures, README, and package knowledge. Reading records is unchanged because discovery is recursive under `data.store.basePath`.

### (Scope) Package: Art Workspace Cli

**Record:** `$PACKAGE/_records/package.art`

**Role:** — Changes required.

**Partial:**

- `owner` — Project: Art Works
- `path` — `cli/workspace`
- `canonicalName` — `@art-works/workspace-cli`

**Changes:**

— Add `data.checkoutRecordsPath` to `WorkspaceConfig` (default `'checkouts'`, resolved against `data.store.basePath`) and write new checkout records there.
— Remove the dead `data.template` option from config types, defaults, `defineConfig`, and `init`.
— Update tests, fixtures, README, and knowledge to match the new config shape and record write path.

**Operations:**

— Run `npm run ci` from `$PROJECT` after each iteration.

**Dependencies:**

- None.

## Execution Context

Execution occurs from `$WORKSPACE/`; code, tests, docs, and knowledge changes happen in `$PROJECT` (package `$PACKAGE`) on branch `main`. Verification runs `npm run ci` from `$PROJECT`.

## Upstream Work

- Milestone: Art Work CLi One – `$PACKAGE/_roadmap/3-now/milestone-art-work-cli-one/milestone.md`
- Parking Lot: Art Workspace Cli Backlog – `$PACKAGE/_backlog/_parking-lot.md`
- Plan Bugs: Workspace CLI — Checkout Records Path – `./plan__bugs.md`

## Required Skills

- `write-plan` – `$WORKSPACE/.agents/skills/write-plan/SKILL.md`
- `render-template` – `$WORKSPACE/.agents/skills/render-template/SKILL.md`

## Domains

- Plans – `$DOMAINS/plans/index.md`
- Work – `$DOMAINS/work/index.md`

## Resource Kinds in Scope

- Package – `$DOMAINS/packages/structures/package.art`

## Workflows

- Planning Work – `$DOMAINS/work/workflows/planning-work/workflow.art`
- Executing Work – `$DOMAINS/work/workflows/executing-work/workflow.art`

## Knowledge

- Guide: Noodlestan Workspace – `$WORKSPACE/_guide.md`
- Guide: Art Workspace Cli – `$PACKAGE/_guide.md`
- Knowledge: Art Workspace Cli – `$PACKAGE/knowledge/index.md`
- Conventions: Writing Commit Message – `$WORKSPACE/knowledge/conventions/writing-commit-message.art`

---

## Items:

| Iteration / Instructions              | Status |
| ------------------------------------- | ------ |
| Iteration: Add Checkout Records Path  | `DONE` |
| Iteration: Purge Dead Template Config | `DONE` |
| Iteration: Update Config Knowledge    | `DONE` |

### Iteration: Add Checkout Records Path

**Id:** `add-checkout-records-path`

**Status:** `DONE`

**Purpose:** Give the CLI an explicit, configurable directory for checkout record files and write new records there instead of the store root.

**Description:** Adds `data.checkoutRecordsPath` to the workspace config — default `'checkouts'`, resolved against the resolved `data.store.basePath` (absolute paths kept as-is) — and uses it in `makeCheckoutFilename` and `makeCheckoutRecordFile`. Updates config defaults, the `init` manifest, test helpers, fixtures, and tests so new checkout records land under `_records/checkouts/`.

**Instructions Mode:** `INSTRUCTIONS_INLINED_IN_ITERATION`

**Changes:**

- Add `DEFAULT_CHECKOUT_RECORDS_PATH = 'checkouts'` in `$PACKAGE/src/config/constants.ts`.
- Add `checkoutRecordsPath: string` to `WorkspaceConfig['data']` in `$PACKAGE/src/config/types.ts`.
- Resolve `data.checkoutRecordsPath` in `$PACKAGE/src/config/defineConfig.ts`: default `'checkouts'`, relative resolves against the resolved `data.store.basePath`, absolute kept as-is.
- Add `checkoutRecordsPath: 'checkouts'` to `DEFAULT_CONFIG.data` in `$PACKAGE/src/config/loadWorkspaceConfig.ts` and to `INIT_MANIFEST_SOURCE` in `$PACKAGE/src/commands/init/runInit.ts`.
- Use `config.data.checkoutRecordsPath` in `$PACKAGE/src/private/resources/checkout/private/makeCheckoutFilename.ts`.
- Use `ctx.config.data.checkoutRecordsPath` as `basePath` in `makeCheckoutRecordFile` (`$PACKAGE/src/private/resources/checkout/upsertCheckoutRecord.ts`) and compute `path` with `relative(basePath, filename)`.
- Update `$PACKAGE/src/test/helpers/context/makeWorkspaceConfigFixture.ts` to include `checkoutRecordsPath: resolve(rootPath, '_records/checkouts')`.
- Move checkout record fixtures to `_records/checkouts/` in `$PACKAGE/src/test/helpers/records/writeCheckoutRecordFixture.ts`, `$PACKAGE/test/helpers/setupCloneWorkspace.ts`, and `$PACKAGE/test/fixture-repo/_records/checkouts/art-works-checkout.art`; update `setupCloneWorkspace` cleanup path.
- Update tests: `makeCheckoutFilename.test.ts` (expected paths `_records/checkouts/...`), `cloneSpecific.test.ts` (record at `_records/checkouts/...`, none at root), `runClone.test.ts` (records under `_records/checkouts/`), `loadWorkspaceConfig.test.ts` and `createConfig.test.ts` (default and custom `checkoutRecordsPath`), `test/integration.test.ts` (`clone --all` writes records under `_records/checkouts/`).
- Update `$PACKAGE/README.md` config sample to include `checkoutRecordsPath: 'checkouts'` under `data`.

**Instructions:**

Execute the Changes listed above.

Before starting:

- Read `$PACKAGE/src/config/types.ts`, `defineConfig.ts`, `loadWorkspaceConfig.ts`, `src/private/resources/checkout/private/makeCheckoutFilename.ts`, and `upsertCheckoutRecord.ts`.

Validate that:

- `clone "art md"` in a fresh temp workspace writes `_records/checkouts/art-md-checkout.art` and no `_records/art-md-checkout.art`.
- `npm run ci` passes in `$PROJECT`.

After executing:

- Commit with the blueprint below.

**Dependencies:**

- None.

#### Commits:

| ID                          | Repository / Checkout / Branch  | Policy   | Hash    | Status      |
| --------------------------- | ------------------------------- | -------- | ------- | ----------- |
| `add-checkout-records-path` | Art Works / `$PROJECT` / `main` | `NOPUSH` | 55327ad | `COMMITTED` |

##### Commit: `add-checkout-records-path`

**Repository:** Art Works

**Message:**

```text
fix(workspace-cli): Store checkout records under data.checkoutRecordsPath.

- Add `data.checkoutRecordsPath`, default `checkouts` under `data.store.basePath`.
- Use it in `makeCheckoutFilename` and `makeCheckoutRecordFile`.
- Move checkout fixtures and update unit and integration tests.
```

### Iteration: Purge Dead Template Config

**Id:** `purge-dead-template-config`

**Status:** `DONE`

**Purpose:** Remove the unused `data.template` option so config, docs, and tests stop advertising a feature the CLI does not implement.

**Description:** Deletes `data.template` from `WorkspaceConfig`, `defineConfig`, `loadWorkspaceConfig`, `runInit`, test fixtures, and tests; record creation stays programmatic through `@art-js/records`.

**Instructions Mode:** `INSTRUCTIONS_INLINED_IN_ITERATION`

**Changes:**

- Remove `template: string` from `WorkspaceConfig['data']` in `$PACKAGE/src/config/types.ts`.
- Remove `checkoutTemplatePath` and the `template` return from `$PACKAGE/src/config/defineConfig.ts`.
- Remove `template` from `DEFAULT_CONFIG.data` in `$PACKAGE/src/config/loadWorkspaceConfig.ts` and from `INIT_MANIFEST_SOURCE` in `$PACKAGE/src/commands/init/runInit.ts` (update the adjacent doc comment if needed).
- Remove `template: 'checkout.art.njk'` from `$PACKAGE/src/test/helpers/context/makeWorkspaceConfigFixture.ts`.
- Update `$PACKAGE/src/config/loadWorkspaceConfig.test.ts`: remove `template` from `SOME_CONFIG`, `CHANGED_CONFIG`, assertions, and the inline manifest string.
- Update `$PACKAGE/src/private/cli/createConfig.test.ts`: remove the `config.data.template` assertion.
- Update `$PACKAGE/src/commands/init/runInit.test.ts` and `$PACKAGE/test/integration.test.ts` init tests: assert `checkoutRecordsPath: 'checkouts'` is present and `template` is absent.

**Instructions:**

Execute the Changes listed above.

Validate that:

- `grep -rn "data\.template\|checkout.art.njk" $PACKAGE/src $PACKAGE/test` returns no matches.
- `npm run ci` passes in `$PROJECT`.

After executing:

- Commit with the blueprint below.

**Dependencies:**

- Iteration `add-checkout-records-path`.

#### Commits:

| ID                           | Repository / Checkout / Branch  | Policy   | Hash    | Status      |
| ---------------------------- | ------------------------------- | -------- | ------- | ----------- |
| `purge-dead-template-config` | Art Works / `$PROJECT` / `main` | `NOPUSH` | 419c4ab | `COMMITTED` |

##### Commit: `purge-dead-template-config`

**Repository:** Art Works

**Message:**

```text
refactor(workspace-cli): Purge dead data.template config.

- Remove `data.template` from types, defaults, `defineConfig`, and `init`.
- Drop template assertions and manifest entries from tests.
```

### Iteration: Update Config Knowledge

**Id:** `update-config-knowledge`

**Status:** `DONE`

**Purpose:** Make docs and knowledge describe the current config shape and record-writing path, with no references to the removed template option.

**Description:** Updates the package README, config README, and package knowledge to document `data.checkoutRecordsPath`, remove `data.template` and template-rendering references, and replace stale `saveCheckoutRecord` references with `upsertCheckoutRecord`.

**Instructions Mode:** `INSTRUCTIONS_INLINED_IN_ITERATION`

**Changes:**

- Update `$PACKAGE/README.md`: remove `template` from the config sample (keep `checkoutRecordsPath: 'checkouts'` under `data`).
- Update `$PACKAGE/src/config/README.md`: remove the `data.template` default row, add `data.checkoutRecordsPath` (default `'checkouts'`, resolved against `data.store.basePath`), update the manifest example, and add the resolution note for `data.checkoutRecordsPath`.
- Update `$PACKAGE/knowledge/design/config.md`: Configuration Shape (`data: { store: FSRecordsAdapterOptions; checkoutRecordsPath: string }`), Defaults table, resolution note, and the authoring example at line 64 (currently `checkouts: { path: '_records/checkouts/' }`).
- Update `$PACKAGE/knowledge/index.md`: config shape and bullets (`data.checkoutRecordsPath` — where checkout records are written, relative to `data.store.basePath`, default `'checkouts'`).
- Update `$PACKAGE/knowledge/design/context-model.md`: replace `_ops/_records/checkouts/{name}.art` and `saveCheckoutRecord` descriptions with the current layout (`data.checkoutRecordsPath`, default `_records/checkouts/{slug}-checkout.art`, `upsertCheckoutRecord`, `makeCheckoutFilename`); update the resource reader file tree to `upsertCheckoutRecord.ts`.
- Update `$PACKAGE/knowledge/design/_pseudo.md`: `makeCheckoutFilename` returns `join(config.data.checkoutRecordsPath, slug + "-checkout.art")`; replace `saveCheckoutRecord` pseudo and template rendering with `upsertCheckoutRecord` via `@art-js/records`; update remaining `saveCheckoutRecord` references (lines 144, 190, 506, 896).
- Update `$PACKAGE/knowledge/design/commands.md` (line 66) and `$PACKAGE/knowledge/overview.md` (lines 47, 51, 57): replace `saveCheckoutRecord` with `upsertCheckoutRecord` and drop "templates" from the config summary.
- Do not edit historical plan/report files under `_backlog/0-archive/` or `_backlog/1-done/`.

**Instructions:**

Execute the Changes listed above.

Validate that:

- `grep -rn "data\.template\|checkout.art.njk\|config\.records\.checkouts" $PACKAGE/src $PACKAGE/test $PACKAGE/knowledge $PACKAGE/README.md $PACKAGE/_guide.md` returns no matches.
- `npm run ci` passes in `$PROJECT`.

After executing:

- Commit with the blueprint below.

**Dependencies:**

- Iteration `purge-dead-template-config`.

#### Commits:

| ID                        | Repository / Checkout / Branch  | Policy   | Hash    | Status      |
| ------------------------- | ------------------------------- | -------- | ------- | ----------- |
| `update-config-knowledge` | Art Works / `$PROJECT` / `main` | `NOPUSH` | f1749db | `COMMITTED` |

##### Commit: `update-config-knowledge`

**Repository:** Art Works

**Message:**

```text
docs(workspace-cli): Update config knowledge for checkout records path.

- Document `data.checkoutRecordsPath` and remove `data.template` from config docs.
- Replace stale `saveCheckoutRecord` references with `upsertCheckoutRecord`.
```

---

## Work

### Next

Plan complete. Follow-ups in the Coordination section cover updating the workspace manifest with a new CLI release and publishing the package.

### Blockers

- None.

---

## Operating Instructions

| Operation              | Source                                                        | Origin | Overrides | Workflow       | Purpose                                                      |
| ---------------------- | ------------------------------------------------------------- | ------ | --------- | -------------- | ------------------------------------------------------------ |
| Setting Up             | `$WORKSPACE/_guide.md`                                        |        |           | Executing Work | Prepare the execution environment.                           |
| Writing Commit Message | `$WORKSPACE/knowledge/conventions/writing-commit-message.art` |        |           | Planning Work  | Write standardized message according to context conventions. |
| Verifying Completion   | `$PROJECT/_guide.md`                                          |        |           | Executing Work | Confirm the work item satisfies its intended outcome.        |

::READ `$WORKSPACE/knowledge/conventions/writing-commit-message.art` — Commit message conventions.

---

## Coordination

### Not In Scope

- **Workspace manifest update** — `$WORKSPACE/.art-workspace.mts` keeps `template` until the workspace installs a new `@art-works/workspace-cli` version; to be changed together with the version update after this fix.
- **Workspace domain template** — `$WORKSPACE/.agents/domains/workspaces/templates/checkout.art.njk` and its domain listings are workspace context outside this package; retire or update them only if the template is no longer needed.
- **Publishing** — no npm publish or version bump of `@art-works/workspace-cli` in this plan; stop before publishing.
- **Historical backlog records** — archived plans and reports that mention `data.template` or the template file are historical and are not edited.

### Evidence

- `clone "art md"` in a fresh temp workspace creates `_records/art-md-checkout.art` and no `_records/checkouts/` directory.
- After the fix, `clone "art md"` in a fresh temp workspace (with or without an explicit `checkoutRecordsPath`) creates `_records/checkouts/art-md-checkout.art` and no `_records/art-md-checkout.art`.
- `grep -rn "\.template" src --include="*.ts" | grep -v "\.test\.ts"` returned only `src/config/defineConfig.ts:11` before the purge, proving no code read the template.
- The workspace `.gitignore` ignores `_records/checkouts`; existing workspace checkout records live at `_records/checkouts/*-checkout.art`.

### Findings

- Both `makeCheckoutFilename` and `makeCheckoutRecordFile` derive the checkout record location from `config.data.store.basePath` (`_records/`), with no checkout-specific subdirectory.
- `loadCheckoutRecords` discovers records recursively under `data.store.basePath` (`_records/`); writes to `_records/checkouts/` need no reader changes.
- `data.template` is dead since commit `b955f3c` replaced `saveCheckoutRecord` with `upsertCheckoutRecord` using `@art-js/records`; the default template path does not exist in the workspace (the file is `.agents/domains/workspaces/templates/checkout.art.njk`).
- Commit `102e828` repurposed `checkouts.path` from the checkout records directory to the clone destination and moved `makeCheckoutFilename` onto `data.store.basePath`, introducing the regression.
- `$WORKSPACE/_records/checkouts/` already holds the workspace checkout records; only `workspace.art` sits at `_records/` root.
- `checkouts/management/_backlog/3-now/plan-migrate-planning-to-own-repos/plan.md` records the same defect as a workspace-cli follow-up.
- **Gitignore filtering interacts with the checkout records directory** — `data.store.patterns[].gitignore` defaults to `true`; because checkout records are intended to be gitignored, `loadCheckoutRecords` only discovers them when the store pattern sets `gitignore: false` (the workspace manifest does). The `runSanity.test.ts` fixture `.gitignore` was anchored to `/checkouts/` so `_records/checkouts/` remains discoverable; the caveat is documented in the config docs.

### Decisions

- **Config key under `data`** — `data.checkoutRecordsPath` (not `checkouts.recordsPath`), because the path is a records-store concern; default `'checkouts'` resolved against `data.store.basePath`, absolute values kept as-is.
- **Purge `data.template`** — record creation is programmatic through `@art-js/records`; the template is not re-wired.
- **Reading unchanged** — recursive discovery under `data.store.basePath` finds checkout records in `_records/checkouts/`; `data.checkoutRecordsPath` must stay inside `data.store.basePath` to be discovered.

### Knowledge to Update

- `$PACKAGE/README.md` — config sample.
- `$PACKAGE/src/config/README.md` — manifest example, defaults table, resolution notes.
- `$PACKAGE/knowledge/design/config.md` — shape, defaults, authoring example.
- `$PACKAGE/knowledge/index.md` — config shape and bullets.
- `$PACKAGE/knowledge/design/context-model.md` — checkout record persistence and reader file tree.
- `$PACKAGE/knowledge/design/_pseudo.md` — `makeCheckoutFilename`, `upsertCheckoutRecord`, and remaining `saveCheckoutRecord` references.
- `$PACKAGE/knowledge/design/commands.md` — record-saving references.
- `$PACKAGE/knowledge/overview.md` — config summary and record-saving references.

### Follow Ups

- Update `$WORKSPACE/.art-workspace.mts` (remove `template`, optionally declare `checkoutRecordsPath`) when the workspace upgrades to the new `@art-works/workspace-cli` version.
- Publish the new `@art-works/workspace-cli` version and upgrade the workspace install.
- Retire or update `$WORKSPACE/.agents/domains/workspaces/templates/checkout.art.njk`, `domain.art`, and `index.md` if the template is no longer needed.
- Update the stale config wording in `$PACKAGE/_backlog/6-plan/plan-update-knowledge-resources/plan.md` (line 137) if that plan is worked.

### Feedback

- None.
