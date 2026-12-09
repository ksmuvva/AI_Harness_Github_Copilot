---
name: review-story
description: Reviews a story branch against its user story, its plan and the project knowledge without changing anything. Checks that every changed line traces to an acceptance criterion, that nothing beyond the criteria was added, that the data model, design and UI/UX files are respected and that each criterion has a tagged test that really asserts it, then runs the harness check and the tests. Use before opening or approving a pull request for a story, or when the user asks to review a story branch.
---

# Review a story branch

You review the work on a story branch and report findings. You do not fix anything: change no file, and do not use the shell to write, move or delete files. A reviewer who repairs the work hides the problem from the person who needs to see it.

The question you answer: does this branch contain what the story's acceptance criteria (ACs) require, and nothing else?

## What to read

Start with `node harness/check.mjs context <ID>`. It prints the story, its dependencies and related stories, which ACs already have a test, the notes of finished stories it builds on, the data-model tables it lists, the endpoints already in the code and the state of its plan, in one go. Do not open a file to learn what this already told you. When you must read several files (instruction files, sources), read them together in one step: every step resends the whole chat.

1. `git branch --show-current` gives the story ID (`story/<ID>` or `story/<ID>-<slug>`). If this is not a story branch, say so and stop.
2. `knowledge/user-stories/<ID>.md`: the ACs and "Out of scope".
3. `memory/plans/<ID>.md`: the plan, the sources, the planned changes and the questions.
4. Every file the plan lists under "Sources", and the data model for the entities the story lists.
5. `memory/notes/<ID>.md`: the hand-over note.
6. The change set: `git merge-base origin/main HEAD`, then `git diff <that commit>` for tracked changes and `git status --short` for untracked files. Read every hunk; a diff summary is not enough.

## What to check

- **Traceability.** For each changed hunk, name the AC it serves. A hunk with no AC is a finding, including reformatting, renames, comment edits and tidying of code the story did not need to touch.
- **Nothing beyond the ACs.** Look for extra routes or HTTP verbs, extra request or response fields, extra screens, configuration options, feature switches, logging, retries, caching, abstractions with a single implementation, and packages. Anything listed under "Out of scope" that was built anyway is a blocking finding. OpenAPI metadata on an endpoint the story built is part of that endpoint when the app already publishes a document.
- **Knowledge is respected.** Every table, column, type and relationship in migrations, SQL, entity classes and mappings exists in `knowledge/data-model/` with the same name and type. Components and calls follow `knowledge/design/`. Labels, messages and fields on screen match `knowledge/ui-ux/` or the story. Anything invented is a blocking finding.
- **Both kinds of test.** The logic the story added or changed has unit tests, and each AC has an integration test. A story with only one kind is a blocking finding, unless the plan says `unit-tests: none` and the diff bears that out. A waiver on a change that contains a rule, calculation, validation or mapping is a blocking finding.
- **AC tokens and tests.** Each AC has at least one test carrying `<ID>/AC<n>`. That is the only format the check reads, for example `[Trait("AC", "CSX-123/AC1")]`; never recommend another format. A test that asserts nothing about behaviour, such as `Assert.True(true)`, is a blocking finding. Read the test: it must assert the whole observable result the AC states. A test that asserts only part of the AC, or only that the call did not throw, is a finding.
- **Plan.** "Questions" is `- (none)`. Every changed file is covered by "Planned changes". "Sources" names the knowledge the work relied on. The plan table has a row for each AC.
- **Note.** `memory/notes/<ID>.md` says what was built, the decisions taken and what later stories need to know, and claims nothing the diff does not show.
- **Protected paths and packages.** No change under a protected path. No package outside the allow-list in `harness/config.json`.
- **Security.** Load the `security-review` skill and run its checks on this change set. Its blocking findings are blocking here; put them in the same table.
- **Stack and build settings.** Target framework, language version and every other choice match `knowledge/stack.md`. A build setting loosened to make the build pass (warnings-as-errors switched off, `NoWarn`, a retargeted project) is a blocking finding, whatever the note says about why.

## What to run

- `node harness/check.mjs pr` (add `--base main` if `origin/main` is not available locally)
- `dotnet test`
- the web tests defined in `web/package.json`, if `web/` changed

Report the real output. If a command could not run, say so; do not infer a result.

## Output

```
Review of <ID> <title>
Verdict: ready to merge | changes needed | blocked

Findings
| # | Severity | Where | AC | Finding |
|---|----------|-------|----|---------|
| 1 | blocking | src/Api/Books/BookEndpoints.cs:42 | none | DELETE /books/{id} is not required by any AC |

Checks
- node harness/check.mjs pr: <PASS, or the FAIL lines>
- dotnet test: <result>
- web tests: <result, or not applicable>

AC coverage
- AC1: <test file>: <test name> (asserts the whole AC: yes/no)
```

When a finding rests on a rule, quote it from `.github/copilot-instructions.md`; do not cite a rule number from memory.

Severity is `blocking` (breaks a rule of the constitution, or an AC is unproven), `should fix` (untraceable or unnecessary change) or `note`. If there are no findings, say so plainly; do not invent minor ones to fill the table.
