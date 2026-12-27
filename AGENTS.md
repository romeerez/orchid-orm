# Repository Guidelines

## Project Overview

Orchid ORM is a pnpm monorepo of PostgreSQL libraries. PostgreSQL is the only supported database.

| Package                 | Purpose                                                                  | Depends on       |
| ----------------------- | ------------------------------------------------------------------------ | ---------------- |
| `pqb`                   | Core query builder and column abstractions                               | —                |
| `orm`                   | User-facing tables, relations, repositories, and migration generation    | `pqb`, `rake-db` |
| `rake-db`               | Migration management, database operations, introspection, and generation | `pqb`            |
| `create-orm`            | New-project scaffolding                                                  | —                |
| `schemaConfigs/zod`     | Optional Zod schemas for ORM columns                                     | `pqb`            |
| `schemaConfigs/valibot` | Optional Valibot schemas for ORM columns                                 | `pqb`            |
| `test-factory`          | Typed data factories                                                     | `pqb`, `orm`     |
| `test-utils`            | Internal shared testing utilities                                        | —                |

Agents MUST maintain this `AGENTS.md` when repository structure, commands, conventions, or workflows change and the guidance would otherwise become stale.

## Nested `AGENTS.md` Maintenance

After a code change, update nested `AGENTS.md` files when the change establishes durable knowledge that the code and tests do not convey, or makes existing guidance stale. Put new knowledge in the most deeply colocated `AGENTS.md` for the package or cohesive feature folder it concerns, creating that file when none exists; use the package-level file only for knowledge that applies across the whole package.

Nested files are a progressively more focused layer of guidance: they add only durable knowledge specific to their subtree and never repeat parent guidance. Record the feature's intent, invariants and boundaries to preserve, externally meaningful constraints, and durable decisions with their rationale when that rationale prevents a plausible but harmful change.

Also record feature-specific test knowledge: the regressions most likely to occur, the viable way to exercise them, and test patterns that prove the feature's important behavior. Keep this focused on subtree-specific risks and evidence, not generic test commands or parent-level testing rules.

Do not record implementation mechanics, file-by-file or symbol-by-symbol descriptions, temporary task context, current bugs, or details already evident from the code, tests, or parent `AGENTS.md`. Move such material to code comments or normal documentation when it must be retained. Remove entries that no longer describe a durable constraint.

## Project Intent

Public APIs must be fully type-safe. For non-trivial type mappings, add `assertType` coverage for the intended API and `@ts-expect-error` coverage for rejected inputs. Internal typing may be relaxed when it keeps implementation simpler without weakening the public contract.

Tests protect public API and observable behavior, not implementation details. Code should optimize first for simplicity, clarity, and conciseness. Organize modules and functions by responsibility; after substantial generation or editing, remove duplication and split code that mixes responsibilities.

### `pqb`

- Flexible and composable: cover PostgreSQL features without forcing SQL-shaped APIs.
- Explicit and intuitive: prefer simplicity and usability over resemblance to SQL syntax.
- Column abstractions customize parsing, encoding, validation, and per-table data behavior.

### `orm`

- Defines and configures tables, views, and relations over `pqb`.
- Integrates relations into the same query-builder interface.
- Delegates non-relation query behavior to `pqb`.
- Exposes configurable database/ORM constructors and all `pqb` table facilities, including scopes and soft-delete.
- Generates migrations from differences between database structure and user definitions.

### `rake-db`

- Offers CLI and programmatic database-management APIs.
- Runs TypeScript DSL migrations and records applied migrations in a database table.
- Introspects PostgreSQL, represents structures as AST nodes, and generates migration code from structural differences.

Schema config packages remain optional validation integrations. `test-factory` remains an optional testing library driven by ORM/query shapes.

## Architecture & Data Flow

Dependency direction is `pqb` → `orm` / `rake-db` / schema configs / `test-factory`; do not introduce reverse dependencies.

- `packages/pqb/src/query/db.ts` assembles adapter-backed `Db` query/table objects, columns, selections, scopes, soft-delete, hooks, and computed columns.
- `packages/orm/src/orm-instance/orm-instance.ts` materializes table and view declarations into `Db` queries, then attaches metadata, relations, and initialization. `packages/orm/src/relations/relations.ts` resolves relations; through/source relations wait for their dependencies.
- `packages/rake-db/src/config/`, `commands/`, `migration/`, and `generate/` separate configuration, CLI operations, migration execution, and database structure ⇄ AST ⇄ generated migration code.
- Schema config packages implement `pqb`'s `ColumnSchemaConfig` contract rather than duplicating column behavior.

Consumer-facing APIs use documented package-root exports. First-party packages that need implementation-level `pqb` functionality import `pqb/internal`, never deep source paths. `packages/pqb/src/public.ts` defines the narrow consumer facade; `packages/pqb/src/internal.ts` defines the changeable first-party facade. Update export facades deliberately.

## Key Directories

| Path                                        | Purpose                                                                     |
| ------------------------------------------- | --------------------------------------------------------------------------- |
| `packages/pqb/src/`                         | Query builder, columns, adapters, and SQL construction                      |
| `packages/orm/src/`                         | Tables, relations, ORM creation, repositories, and ORM migration generation |
| `packages/rake-db/src/`                     | Migration CLI/API, database operations, introspection, and generators       |
| `packages/schemaConfigs/{zod,valibot}/src/` | Validation adapters                                                         |
| `packages/test-utils/src/`                  | Shared database, SQL, adapter, and type-test helpers                        |
| `packages/test-factory/src/`                | Typed fake-data factories                                                   |
| `packages/create-orm/src/`                  | Scaffolder CLI and serial initialization steps                              |
| `docs/src/guide/`                           | Authored VitePress documentation                                            |
| `scripts/`                                  | Verification, build, coverage, and assistant-sync tooling                   |
| `.changeset/`                               | Pending package release metadata                                            |

## Development Commands

Use the root package aliases rather than spelling out `pnpm --filter`:

| Area                             | Command prefix      |
| -------------------------------- | ------------------- |
| `packages/pqb`                   | `pnpm pqb`          |
| `packages/orm`                   | `pnpm orm`          |
| `packages/rake-db`               | `pnpm rake-db`      |
| `packages/create-orm`            | `pnpm create-orm`   |
| `packages/schemaConfigs/zod`     | `pnpm zod`          |
| `packages/schemaConfigs/valibot` | `pnpm valibot`      |
| `packages/test-factory`          | `pnpm test-factory` |
| `packages/test-utils`            | `pnpm test-utils`   |

Paths passed after `check` are relative to the selected package. Run a focused non-watch test as `pnpm <package-alias> check <path/to/file.test.ts>`, for example `pnpm orm check src/relations/chain.test.ts`. Do not use watch-mode `test`/`t` in agent runs.

```sh
pnpm verify                         # required changed-package verification
pnpm types                          # workspace TypeScript checks
pnpm build                          # Turbo/Rolldown package builds
pnpm lint:check && pnpm fmt:check   # non-mutating style checks
pnpm doc                            # VitePress development server
pnpm doc:build                      # build documentation
```

For database-backed work, set up PostgreSQL as described in `CONTRIBUTING.md`. Set `ADAPTER=postgres-js`, `ADAPTER=postgres-js-v3`, `ADAPTER=node-postgres`, or `ADAPTER=bun` for adapter-sensitive tests.

## Code Conventions & Common Patterns

- Use kebab-case for files and directories. Colocate tests as `*.test.ts`, including qualified names such as `get.query.test.ts`.
- Prefer `interface` over `type` when practical.
- For type-only error paths that throw, use `expect(() => expression).toThrow()` rather than unreachable `false &&` or `if (false)` blocks.
- Do not use IIFEs. Save nested ternary results to a named constant instead of nesting them in another expression.
- In production runtime code (not tests), prefer micro-optimizations, especially on hot paths. For example, use an index or `slice` instead of array destructuring or a rest copy that does the same: `select[0]` rather than `const [item] = select`, `path[0]` and `path.slice(1)` rather than a `[{ returnType }, ...rest]` parameter.
- Prefer `if (!value)` over explicit null/undefined comparisons only when no other falsey value is valid. Comment genuine edge cases.
- Group parameters into an object for user-facing functions; prefer positional parameters for small local helpers.
- Minimal casts that expand user-provided generic types are acceptable. Otherwise treat `as` as a potential design problem rather than hiding a mismatch.
- Add query and column semantics in `pqb`; attach ORM-only behavior during table/ORM assembly. Keep create-orm initialization in focused `lib/init/*` steps registered in deterministic serial order.
- Oxfmt uses single quotes and an 80-column width. Oxlint permits intentionally unused names only when `_`-prefixed.

## Important Files

- `package.json` — canonical commands and package aliases.
- `pnpm-workspace.yaml`, `turbo.json` — workspace membership and task orchestration.
- `tsconfig.json` — strict compiler settings and source-path mappings.
- `rolldown.utils.mjs`, `scripts/build.mjs` — CJS/ESM/declaration builds and generated declaration cleanup.
- `scripts/verify.ts` — changed-package test/type verification.
- `jest.config.mjs`, `jest-setup.ts`, `jest-load-env.cjs` — shared test configuration and environment.
- `packages/pqb/src/public.ts`, `packages/pqb/src/internal.ts` — public and first-party `pqb` boundaries.
- `docs/src/.vitepress/config.mts` — documentation navigation.
- `CONTRIBUTING.md` — contribution policy and development setup for people.
- `REVIEW.md` — guidelines for reviewers of a change.
- `.omp/RULES.md` — short, sticky requirements that must remain active throughout long agent sessions.

## Runtime/Tooling Preferences

- Node 24 (`.nvmrc`) and pnpm 10.32.1 are required. Bun is a supported adapter/test runtime, not the package manager.
- Keep dependency versions exact (`.npmrc`). Workspace packages are `packages/*` and `packages/schemaConfigs/*`; e2e and benchmarks are excluded.
- Turbo orchestrates package tasks. Rolldown emits CommonJS `.js`, ESM `.mjs`, declarations, and source maps. Do not edit build output or generated `.d.ts` files under source directories.
- Author docs in `docs/src/guide/`, not `docs/src/.vitepress/dist/`. Preserve `llm-include`, `llm-exclude`, and `prettier-ignore` directives. A `has JSDoc` marker requires the corresponding source JSDoc update; update `docs/src/.vitepress/config.mts` when guide navigation changes.
- Feature and bug-fix changes to published packages require `pnpm changeset` with a concise description and issue reference such as `(#123)`.
- Merging to `main` does not publish packages. To release all pending changesets, run the `Test and Release` workflow on `main` manually: `gh workflow run test-and-release.yml --repo romeerez/orchid-orm --ref main`.

## Testing & QA

All packages use Jest. Tests are colocated under `packages/**/src/**/*.test.ts` and may combine runtime results, exact generated SQL, and compile-time contracts.

- Reuse `packages/test-utils/src/test-utils.ts`: `useTestDatabase()` provides rollback isolation, `expectSql()` checks normalized SQL, and `assertType` verifies type mappings.
- Reuse `packages/test-utils/src/test-db.ts` and `packages/orm/src/test-utils/orm.test-utils.ts` instead of duplicating common database fixtures or ORM helpers.
- Database tests use `PG_URL`, `PG_GENERATE_URL`, and `ADAPTER`; `postgres-js` is the default adapter.
- CI additionally runs coverage, lint, formatting, workspace types, build, and built-package type checks.
- Tests must defend observable public SQL, runtime, migration, or type behavior. Avoid assertions tied only to internal implementation.
- Do not pass a newly constructed error with a `cause` to `toThrow`: under the Bun runtime it also compares engine-specific error properties and fails intermittently. Assert the class with `toBeInstanceOf` and the fields with `toMatchObject`; passing the thrown instance itself to `toThrow` is fine.

## Scope of Changes

Make the smallest change that correctly fixes the requested problem at its root cause. Do not add unrelated fixes, refactoring, or improvements.

When implementation or review uncovers another bug, check whether it reproduces on a clean `main`:

- If your change introduces the bug or makes it worse, fix it in the same PR. If the user decides to leave it, describe it in the PR.
- If the bug exists on `main` independently of your change, do not fix it. Report it as a separate issue, investigate it no further than the report needs, and return to the task.

Before reporting a bug, search the existing issues. If one already covers it, do not open another. Otherwise, include a minimal reproduction, the expected and actual results, the `main` commit you tested, and the note `Found by AI while working on #<number>` with the issue or PR you are working on, or `Found by AI` if there is none. Add the `found by ai` label if you have permission. Unless the user has allowed you to open issues, give them the draft instead.

A broader fix is acceptable when several bugs share the same root cause, or when the requested fix cannot work without it. Justify the scope in the PR description.

## Task Completion

After a code changing task is ready, run a verification:

```sh
pnpm verify
```

After successfully verifying a task, refresh the local GitNexus index if `.gitnexus/run.cjs` exists; otherwise skip this step silently:

```sh
node .gitnexus/run.cjs analyze
```

## Independent Review

Before submitting code written by AI, have it reviewed by a top-tier model from a different model family, with high reasoning or above where available. Another session or a subagent of the same model does not count.

- Give the reviewer the original task, and tell it to follow `REVIEW.md`.
- Investigate each finding instead of accepting it blindly. Fix the valid ones, and have the reviewer check the revision.
- Repeat until the reviewer has checked the latest fixes and no valid findings within the scope of the change remain, except those that the user decided to leave.
- If no such reviewer is available, tell the user that the review is still required. Never claim a review that did not happen.

See `CONTRIBUTING.md` for tools that can run the review.

## Code Review Rules

When you review a change, follow `REVIEW.md`.

## Pull Request Descriptions

- Follow `.github/pull_request_template.md`.
- Report the models, reasoning levels, significant review findings, and remaining disagreements accurately.
- Leave the motivation and the human check to the user: ask for them, and never invent them.
- Describe the problem or the need in the present tense, and the change as what happens with this PR.
- Show a change of behavior with an example of the code a user would write, rather than a bare sequence of internal calls. Keep it short, but include it even when the issue has one: the reviewer should see the change without opening the issue. Leave the full steps to reproduce in the issue. A refactor or a docs change may state its purpose directly.
- Comment the significant steps of an example: what a call does, what fails or what it returns, and why, with the SQL when it helps. Declare every instance the example uses, or refer to the issue that declares it.
- Check what each example claims: run it for runtime behavior, typecheck it for types. An example of a bug must reproduce it without this PR, and work with it. Name the drivers checked when the result differs between them.
- State the conditions an example depends on, such as timing or the driver, instead of claiming that it always fails.
- Keep sentences short, and give each idea its own paragraph.
- Do not list every added test. Mention a test only when it matters for understanding the PR, such as a test that guards a non-obvious case, or a changed assertion of existing tests.
