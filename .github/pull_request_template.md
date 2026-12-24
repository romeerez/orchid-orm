<!--
Using AI is fine. However, getting a patch from AI and seeing tests pass does not make it ready for review.
Even small tasks in this codebase often require several rounds of investigation and revision.
Challenge the AI's assumptions and address what it missed before opening a PR.
If there are parts you don't understand or didn't check, say so below: that helps the reviewer more than a confident description.
-->

## Summary

<!--
What does this change? Link the related issue if there is one.
For a behavior change, include a usage example and explain the behavior before and after the change.
-->

## Motivation

<!--
How did you run into this?
One or two sentences are enough.
-->

## Verification

<!--
How did you verify this change? Include the checks you ran and their results.
A bug fix needs a regression test: confirm that it fails without the fix and passes with it.
A feature needs tests of its behavior, not a restatement of its implementation.

For significant type changes, report TypeScript instantiation counts before and after, using the same command and configuration (`tsc --extendedDiagnostics`).
-->

## How this was made

<!--
Who or what wrote the change, and who or what reviewed it? Name the AI models and their reasoning levels, if any.
What did you check yourself, and what did you not?
For example: "Written by <model, reasoning>, reviewed by <model, reasoning>. I checked the tests and the public behavior, but not the SQL generation in depth."
-->

## Checklist

- [ ] I will address review feedback.
- [ ] I added a changeset (`pnpm changeset`) if this PR includes a feature or bug fix in a published package.
