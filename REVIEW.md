# Review Guidelines

Follow these guidelines when reviewing a change to this repository, whether it is a local diff or a pull request.

## What to Check

- The approach: does the change fix the root cause in the code that owns the behavior, or only the reproducing case? Check other callers of the same code.
- Regressions: look for queries that work on `main` and fail, return other data, or change other records with this change.
- Interactions with other features, such as relations, nested writes, hooks, scopes, `with`, `union`, `json`, `selectSql`, column names, and transactions.
- Differences between the supported database adapters, when the change can depend on them.
- Tests: do they fail without the change, and do they prove the claimed public behavior?
- Types: does the public API stay fully type-safe?
- The pull request description, if there is one: are its claims and examples correct?

## Scope

Check whether each bug you find reproduces on `main` without the change:

- A part of the original problem that the change leaves unsolved is a finding, even though it reproduces on `main`.
- A bug that the change introduces or makes worse is a finding, even if a narrower version of it exists on `main`.
- Any other bug that exists on `main` independently of the change is not a finding and doesn't block the change. List it separately, with a short reproduction, and don't investigate it further.

Report unrelated fixes, refactoring, and improvements as findings. A broader fix is fine when it resolves several bugs with the same root cause, or when the main fix can't work without it.

## Findings

- For a bug, give an example that fails, with the expected and the actual result. For other findings, point to the exact place and explain the consequence.
- Confirm bugs by running the code when possible. Say which ones you did not confirm.
- Don't report formatting and other problems that automated checks catch.
- When reviewing a revision, check the fixes and what they could break. Don't repeat settled findings without new evidence.
- If you find nothing, say so. Don't invent findings.
