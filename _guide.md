# Guide: Art Works

> Host and manage the Art Works orchestration tools and applications.

Monorepo containing the Art Works orchestration tools and applications, and the Art Workspace Cli source under `cli/`.

## Recommended Reading

Agents SHOULD scan these files for relevant clarifications when faced with ambiguity or omissions that may result from missing definitions.

- `_guide.md` — this file: system overview, layout, setup, verification.
- `_records/namespaces/*.art` — namespaces used by packages hosted here.
- `_records/repository.art` — the repository record.

## Repository Layout

```
_records/        — repository, namespace, and license records
knowledge/       — repository-level knowledge documentation
cli/             — CLI packages
cli/workspace    — `@art-works/workspace-cli`
```

## Records Management

Records are co-located with the resources they describe in `_records/` directories:

- **Repository:** `_records/repository.art`
- **Namespace:** `_records/namespace.art`
- **License:** `_records/license.art`

The project record lives on the planning side: `artificials/plan/works/_records/project.art`.

## Knowledge References

This repository maintains knowledge references at:

- `knowledge/index.md` — Repository-level knowledge.
- `cli/workspace/knowledge/index.md` — Art Workspace Cli.

## Conventions

This repository follows strict conventions.

Read the convention indexes listed below and follow them when planning and executing work.

The following conventions apply to all packages in this repository:

- `./node_modules/@noodlestan/conventions-typescript/art/index.md` — TypeScript conventions.
- `./node_modules/@noodlestan/conventions-unit-tests/art/index.md` — Unit Tests conventions.

In case of ambiguity or conflict applying conventions, follow links from the convention indexes to extended convention files and read the examples there for what to follow and what to avoid.

### Roadmapping and Planning Work

Planning artefacts for this repository are maintained in the `artificials` repository at `plan/works/`, with its own `_roadmap/` and `_backlog/` (including the `cli/workspace/` trees). Do not add planning artefacts to this repository. The relationship is declared in `package.json` under `artDependencies`.

## Operating Instructions

### Operating Instructions: Setting Up

**Instructions:**

Run from the repository root (monorepo):

```bash
npm ci # to install dependencies.
```

### Operating Instructions: Verifying Completion

**Instructions:**

Runs automatically on pre-commit hook (from the repository root):

```bash
npm run ci # lint, test and build
npm run peer:check # enforces Noodlestan commons conventions
```
