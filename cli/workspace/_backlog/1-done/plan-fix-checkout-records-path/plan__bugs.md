# Plan Bugs: Workspace CLI — Checkout Records Path

**Plan:** `fix-checkout-records-path`

## Summary

Lists bugs reported for `@art-works/workspace-cli` related to where checkout records are persisted. Sources include user sessions, the workspace manifest, and source code investigation.

## Bug Format

Every bug entry MUST follow this shape:

- `Bug.id` — stable identifier shared with the matching plan iteration.
- `Scenario` — reproduce steps.
- `Expected` — expected behaviour.
- `Happened` — observed behaviour, with evidence when available.
- `Description` — the short bug description in one sentence.

Fixed bugs stay at the bottom of the file and additionally record:

- `Root Cause` — why the bug occurred.
- `Fix` — how the bug was fixed.
- `Test` — coverage added or why it was not tested.
- `Improvements` — other changes to make/made.
- `Follow Ups` — remaining work.
- `Commit.id` — implementation commit or iteration identifier.

## Bugs

### Bug: `clone` writes checkout records at the `_records/` root instead of `_records/checkouts/`

**Bug.id:** `checkout-record-at-store-root`

**Description:** `clone` persists the checkout record directly under `data.store.basePath` (`_records/`) instead of the checkout records directory (`_records/checkouts/`).

**Scenario:** In a fresh workspace with no checkouts yet, run `npm run workspace clone "art md"`.

**Expected:** The checkout record is created at `$WORKSPACE/_records/checkouts/art-md-checkout.art` — the directory gitignored by `_records/checkouts` in the workspace `.gitignore`.

**Happened:** The checkout record is created at `$WORKSPACE/_records/art-md-checkout.art`, and `_records/checkouts/` is not created.

**Evidence:** Reproduced in a temp workspace carrying the workspace manifest (`data.store.basePath: '_records/'`, `checkouts.path: 'checkouts'`) and a repository record for Art MD, running `node cli/workspace/dist/index.mjs clone "art md"`:

```text
Running from config at <temp>/.art-workspace.mts
⚙️ [config] rebuilt bundle
🟢 | Art MD | art-md | clone | to art-md | (0ms)

Checkouts:
----------
repo    location          branch  states
Art MD  checkouts/art-md  main    -

Operations:
-----------
    repo    checkout  operation  message    ms
🟢  Art MD  art-md    clone      to art-md  0
```

Filesystem after the run:

```text
<temp>/_records/art-md-checkout.art        <- checkout record (wrong directory)
<temp>/_records/repositories/art-md.art
<temp>/checkouts/art-md/
(no <temp>/_records/checkouts/)
```

Record contents:

```md
# Module

## Checkout: Art MD

**Repository:** Art MD

**Location:** art-md

**Branch:** main
```

**Root Cause:** `makeCheckoutFilename` (`$PACKAGE/src/private/resources/checkout/private/makeCheckoutFilename.ts`, line 8) returns `join(config.data.store.basePath, \`${slug}-checkout.art\`)`, and `makeCheckoutRecordFile` (`$PACKAGE/src/private/resources/checkout/upsertCheckoutRecord.ts`, lines 11-14) uses `ctx.config.data.store.basePath`as the file`basePath`. `data.store.basePath`defaults to`'_records/'`, and `WorkspaceConfig`has no field for a checkout records directory. The workspace manifest sets`data.store.basePath: '_records/'`and`checkouts.path: 'checkouts'`(the clone destination). Commit`102e828`repurposed`checkouts.path`from the checkout records directory to the clone directory and switched the filename to`data.store.basePath`, so checkout records stopped resolving to `_records/checkouts/`.

**Fix:** Add `data.checkoutRecordsPath` to `WorkspaceConfig` — default `'checkouts'`, resolved against `data.store.basePath` (absolute paths kept as-is), so the default resolves to `<root>/_records/checkouts`. Use it in `makeCheckoutFilename` and `makeCheckoutRecordFile`, update the `init` manifest and config defaults, and purge the dead `data.template` option (`defineConfig` still defaulted it but no code read it since commit `b955f3c`).

**Test:** Update `makeCheckoutFilename.test.ts` expectations to `_records/checkouts/...`; update `cloneSpecific.test.ts` to assert the record lands in `_records/checkouts/` and not at the store root; assert checkout records in `runClone.test.ts` and the `clone --all` integration test; assert default/custom `checkoutRecordsPath` in `loadWorkspaceConfig.test.ts` and `createConfig.test.ts`; update init manifest tests (`runInit.test.ts`, `test/integration.test.ts`) to expect `checkoutRecordsPath` and no `template`.

**Improvements:** Move checkout fixtures (`writeCheckoutRecordFixture.ts`, `setupCloneWorkspace.ts`, `test/fixture-repo`) to `_records/checkouts/`; update docs and knowledge to document `data.checkoutRecordsPath` and remove stale `data.template`/`saveCheckoutRecord` references.

**Follow Ups:** Update `$WORKSPACE/.art-workspace.mts` (remove `template`, optionally declare `checkoutRecordsPath`) when the workspace upgrades to the new `@art-works/workspace-cli` version; publish the new package version. Retire or update `.agents/domains/workspaces/templates/checkout.art.njk` and its domain listings if the template is no longer needed.

**Commit.id:** `add-checkout-records-path` (`55327ad`)
