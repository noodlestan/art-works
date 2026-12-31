# Art Works

> Manage multi-repository development environments for parallel planning and execution.

Tools for discovering projects, managing knowledge and context resources, and operating across multiple checkouts: cloning, visualizing, synchronizing, and executing commands.

**Keywords:** art, agent-workflows, workspaces, multi-repository, git.

## Packages

- `@art-works/workspace-cli` (`cli/workspace`) — Operate and monitor multi-repository development environments.
- `@art-board/cli` (`cli/board`) — Coordinate agent sessions around a whiteboard (POC).

## Getting started

### Using the Art Workspace Cli

```md
npm install -g @art-works/workspace-cli
art-workspace-cli --help
```

## Planning

Roadmaps and backlogs for Art Works live in the [artificials](https://github.com/noodlestan/artificials) planning repository (`plan/art-works/`).

## Development

### Scripts

- `npm run turbo build` — Build all packages.
- `npm run turbo test` — Run tests in all packages.
- `npm run turbo lint` — Lint all packages (Prettier + ESLint).
- `npm run ci` — Run all CI scripts in all packages.
- `npm run peer:check` — Enforce Noodlestan Commons conventions.

## License

MIT License

Copyright (c) 2026 Noodlestan https://noodlestan.org/

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
