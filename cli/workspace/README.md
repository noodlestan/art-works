# @art-works/workspace-cli

> Operate and monitor multi-repository development environments.

CLI for discovering projects, inspecting and synchronizing checkouts, linking resources, and executing commands across them.

This package is part of the [Art Works](https://art-works.noodlestan.org) project.

## Installation

```bash
npm install -g @art-works/workspace-cli
```

## Config

Create `.art-workspace.mts` in your workspace root.

```ts
import { defineConfig } from '@art-works/workspace-cli/config';

export default defineConfig({
  root: {
    path: process.cwd(),
  },
  checkouts: {
    path: 'checkouts',
  },
  data: {
    store: {
      basePath: '_records/',
      patterns: [
        {
          base: '.',
          pattern: '*.art',
          ignored: ['node_modules/', '.git/', 'dist/'],
          excluded: [],
          gitignore: true,
        },
      ],
    },
    checkoutRecordsPath: 'checkouts',
    template: '.agents/domains/workspace/templates/checkout.art.njk',
  },
  discover: {
    records: {
      defaults: {
        base: '.',
        pattern: '*.art',
        ignored: ['node_modules/', '.git/', 'dist/'],
        excluded: [],
        gitignore: true,
      },
    },
  },
});
```

## Usage

```bash
art-workspace-cli --help
```

### Commands

- `sanity` — List checkout statuses.
- `checkout run` — Execute an arbitrary command in all matching checkouts.
- `clone` — Create new checkout from know reops.
- `pull` — Pull from origin.
- `push` — Push to origin.
- `sync` — Pull from origin then push to origin.
- `branch` — Branch across multitple checkouts.
- `link` — Symlink packages for local dev.
- `repo` — List repositories and their packages.

### Options

- `--no-config-cache` — Ignore the config cache, recompile the config, and refresh the cache for this run.

## Development

### Build Targets

This package is meant for use in Node.js environments. The entry point is built using `esbuild` pre-configured by [Workspace Tooling](https://github.com/noodlestan/workspace-tooling).

### Scripts

- `npm run dev` — rebuild on change
- `npm run build` — produce the full build
- `npm run build:clean` — remove `dist/`
- `npm run lint` — report prettier, eslint, and `tsc --noEmit` issues
- `npm run lint:fix` — fix formatting and lint issues
- `npm run test` — start vitest over every test in watch mode
- `npm run test:unit` — run the unit tests under `src/` once
- `npm run test:integration` — run the tests under `test/` against `dist/`
- `npm run ci` — lint, build, and run both test suites

## License

Copyright (c) 2026 [Noodlestan](https://noodlestan.org/).

Published under an [MIT license](https://noodlestan.mit-license.org/).
