# Contributing

To improve the docs only, skip the setup below and see [docs/README.md](./docs/README.md).

## Picking an issue

If you want to work on an existing issue that you haven't run into yourself, ask in the issue first and wait for a maintainer to reply.
It may be a part of larger ongoing work.

Please don't run an agent over our issue list and send us the output.
Checking such PRs often takes maintainers more time than fixing the problem.

## Keeping PRs focused

Prefer the smallest fix that solves the problem correctly.

Features of Orchid ORM interact in many ways, so while fixing one bug you may discover others.
If they exist on `main` and your changes don't make them worse, please report them as separate issues instead of fixing them in the same PR.
We appreciate these reports!

A broader fix is welcome when it's justified, for example when several bugs share the same root cause.

## Using AI

Using AI is welcome. We use it a lot ourselves.
However, a single model, even a very capable one, routinely misses edge cases and regressions in its own work here, even when all tests pass.

If AI wrote the code, it must be reviewed by a top-tier model from a different model family.
For example, if Claude Opus wrote a fix, have a flagship GPT model review it, or vice versa.
Fix the valid findings, have the reviewer check the fixes, and repeat as needed.

Any way of doing it is fine, including by hand. Tools such as these can help:

- [codex-plugin-cc](https://github.com/openai/codex-plugin-cc): Codex reviews the work of Claude Code.
- [cross-review](https://github.com/lploc94/cross-review): Claude Code, Codex, and Antigravity review each other's work.
- [agent-review](https://github.com/IlyaSemenov/agent-review-skill): Claude Code, Codex, OpenCode, or pi reviews the work of your agent.

[AGENTS.md](./AGENTS.md) and [REVIEW.md](./REVIEW.md) have the detailed rules for agents and reviewers.

We may close PRs that don't follow these guidelines without review.

## Development setup

You need Node.js 24, pnpm 10, and PostgreSQL 15 or newer with the PostGIS and pgvector extensions.

```sh
git clone https://github.com/romeerez/orchid-orm.git
cd orchid-orm

# provides the right version of pnpm
corepack enable

pnpm i
```

To run PostgreSQL with Docker:

```sh
docker compose -f docker-compose.pg.yml up -d

# install the extensions, needed once per container
docker compose -f docker-compose.pg.yml exec postgres sh -c 'apt-get update && apt-get install -y --no-install-recommends postgresql-$PG_MAJOR-postgis-3 postgresql-$PG_MAJOR-pgvector'
```

Copy `.env.example` to `.env`. If you don't use Docker, change the database URLs in it:

- `PG_URL` is the main database for tests.
- `PG_GENERATE_URL` is a prefix for empty databases that the tests of the migration generator use.

Create the databases and apply migrations:

```sh
pnpm db create
pnpm db migrate
```

## Running checks

```sh
# test and type-check the packages with uncommitted changes, and those that depend on them
# (needs Bun if you change database adapters)
pnpm verify

# run all tests of a package, or a single test file
pnpm pqb check
pnpm orm check src/relations/belongs-to/belongs-to.test.ts

# run a test file in watch mode
pnpm pqb test select.test

# check types of all packages, or of a single one
pnpm types
pnpm rake-db types
```

## Adding a changeset

If you add a feature or fix a bug in a published package, run `pnpm changeset`.
Select the packages that you changed and the type of the release, usually `patch`.
Describe the change briefly, with the issue number such as `(#123)`.
