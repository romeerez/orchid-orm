<!--
Before opening a PR, please read CONTRIBUTING.md. In short:

- If AI wrote the code, it MUST be reviewed by a top-tier model from a different model family.
  Use a skill (see the examples in CONTRIBUTING.md) or do it by hand.
- Keep the PR to the smallest correct fix. Report other bugs as separate issues.

We may close PRs that don't follow the guidelines without review.
-->

## Summary

<!--
What does this change? Link the related issue if there is one.
For a behavior change, show it in a nutshell: a short usage example with the behavior before and after.
The full steps to reproduce can stay in the issue.
If the change goes beyond the original issue, explain why.
Link the separate issues that you reported while working on it.
-->

## Motivation

<!--
How did you run into this? If you found it by browsing open issues, say so.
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

- Written by:
- Reviewed by:
- Human check:

<!--
Name the exact AI models and their reasoning levels, if any.
For the review, describe what it found, what you changed, and what you disagreed with.
For the human check, describe what you checked yourself, and what you did not.
If there are parts you don't understand, say so: that helps the reviewer more than a confident description.
-->

## Checklist

- [ ] I looked through the final diff and this description myself.
- [ ] If AI wrote the code, a top-tier model from a different model family reviewed it, including the fixes made after the review.
- [ ] I will address review feedback.
- [ ] I added a changeset (`pnpm changeset`) if this PR includes a feature or bug fix in a published package.
