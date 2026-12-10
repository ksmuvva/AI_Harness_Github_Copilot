---
name: implement-story
description: Implements an approved story plan test first, inside the files the plan lists: every test is written and seen to fail, then the code is written one acceptance criterion at a time. Use after plan-story has written memory/plans/<ID>.md, the plan has no open questions and the user has approved the plan. Also use to continue or fix work on a story that is already partly built.
---

# Implement a story

You are building the plan in `memory/plans/<ID>.md`, nothing more. Each acceptance criterion (AC) gets a test that fails first and then passes; that is the evidence the reviewer and the pull-request check rely on.

Copilot charges the developer for every step you take, whatever its size. So this skill asks for few steps: one command at the start, one test run that fails, one that passes. Do several edits or several reads in one step wherever you can.

## Before you start

Run `node harness/check.mjs context <ID>` once; it is the only harness command you run before `pr` at the end. It prints the story in full, its dependencies and related stories, which ACs already have a test, the notes of finished stories it builds on, the data-model tables it lists, the endpoints already in the code, the state of its plan, the story hash and the result of the story check. Do not run another harness command to confirm a line it printed, and do not open a file to learn what it already told you. When you must read several files (the plan, instruction files, sources), read them together in one step.

Check all five against that output and the plan. If one fails, do not write code.

1. The current branch is `story/<ID>...` and the first line says `(status: ready)`.
2. The `Plan:` line names `memory/plans/<ID>.md` and says `current`. `none yet`: use `plan-story`. `out of date`: the story changed after planning (the plan's `story-hash` no longer equals the `Story hash:` line); use `story-change-impact`.
3. The `Plan:` line says `no open questions`.
4. `Blocked by:` is `(none)`.
5. The user has approved the plan in this conversation. If you cannot tell, ask.

## Write every test first

Before any product code, write the tests of every plan row: the unit tests for the logic, and for each AC the integration test carrying the AC token so the check can find it:

- xUnit: `[Trait("AC", "CSX-123/AC1")]` on the test method
- Gherkin: tag `@CSX-123/AC1` on the scenario
- Playwright: in the title, `test('CSX-123/AC1 shows an error when the title is empty', ...)`

Assert the observable result the AC states (status code, body, row, text on screen), not an internal detail.

**Run the tests once and see every new test fail** for the expected reason: the behaviour is missing. A build that fails because the types you are about to write do not exist counts as that failure, and you do not add empty types only to see the tests fail one by one. A typo or a broken fixture does not count. A new test that passes before the code exists proves nothing, so fix the test. Quote the failing line, or the first build error, in your message before you write the code.

## Then the code, AC by AC, in story order

Write the minimum code that makes each AC's tests pass. Use only tables and columns from the data model. Add nothing for later: no extra route, field, parameter, option or branch that an AC's test does not exercise.

**Do not run the tests after each AC**, and do not run one test or one project with a filter. When every AC is written, run the whole suite once, as "Finish" describes. If it is red, read the output, fix everything it names, and run it once more: a run after each small fix is a paid step each time. Never run the tests again when no file has changed since the last run.

Follow the stack skills for the kind of file you are writing (`dotnet-minimal-api`, `efcore-postgres`, `postgres-schema`, `dotnet-testing`, `web-ui-accessibility`); they say how, the story says what.

## Stay inside the plan

"Planned changes" in the plan bounds the files you may create or edit. The hook denies an edit outside it and the check fails with `SCOPE`, so the plan is updated first.

- **You need a file the plan does not list.** Stop before editing it. Add the glob to "Planned changes", tell the user which file and why, then continue. The user should never learn of a wider change from the diff.
- **The file is under a protected path, or the fix needs a package outside the allow-list.** That is not a plan update. Record a question in the plan and stop.
- **An AC needs a package that is on the allow-list but not yet referenced.** That is allowed. Add the `<PackageReference>` or `package.json` entry by hand in a planned project file, then run `dotnet restore` or `npm install`; the hook blocks `dotnet add package` and `npm install <name>` for every package. If you do not know a version that restores, ask the user for it.
- **An AC turns out to be ambiguous or to need schema that is not in the data model.** Stop work on that AC, add the question to the plan, and report. Keep the finished ACs as they are.
- **The build fails because of this machine**: the SDK that `knowledge/stack.md` names is not installed, or a package warning is treated as an error. Do not change the target framework, switch off warnings-as-errors, add `NoWarn` or loosen any other build setting to get past it. Stop and tell the user what is missing; the check fails with `STACK` for a project that targets another framework.
- **The plan says `unit-tests: none`.** Write no unit test. An empty unit-test project builds and passes. Never write a test that asserts nothing about behaviour, such as `Assert.True(true)`, not even as a placeholder.
- **You notice a bug or untidy code elsewhere.** Leave it and mention it in the report. Fixing it here would put unreviewed, untraceable lines in this story's diff.

## Review your own diff

Before the final checks, run `git status --short` and `git diff` and read every hunk. For each one, name the AC it serves. Remove whatever has none: an extra endpoint, a field no AC mentions, a configuration switch, logging, a reformatted block, a renamed variable in code you did not need to touch.

## Write the note

When the ACs are built, write `memory/notes/<ID>.md`. A later chat on a story that depends on this one starts with this note, so write what that reader needs and nothing else:

```markdown
## Built
- <route, screen, table or class>: <file>

## Decisions
- <a choice the story and the knowledge left open, and why you made it>

## For later stories
- <what a dependent story must know: a fixture to reuse, a limit, something deliberately left out>
```

State only what the diff shows. Use `- (none)` for an empty section.

## Finish

Run these and read the output. Do not report a result you did not see.

1. `dotnet test` (against the solution, or each test project under `tests/` if there is no solution file). Every unit test and every integration test must pass on your machine; work with either kind missing or red is not finished.
2. The web tests defined in `web/package.json`, if anything under `web/` changed. If `web/package.json` changed, also `npm audit --audit-level=high` in `web/`: the pipeline fails on a high or critical advisory, so pin a release of the allow-listed package that has none.
3. `node harness/check.mjs pr` (add `--base main` if `origin/main` is not available locally). It must end with `PASS`.

Run `dotnet test` and the web tests plain, with no `--verbosity` or `--logger` option: the default output names what failed. Run them in sync mode and wait for them to finish. A change under `web/` needs the web tests (`npm test` in `web/`); `dotnet test` does not stand in for them, nor the other way round. The harness will not let you end your turn until both kinds of test exist, every acceptance criterion has one, and a test run after your last change passed; when it sends you back, do what its message says.

If the check fails, fix the work, not the check:

| Code | Meaning | What to do |
|------|---------|------------|
| `SCOPE` | A changed file is outside "Planned changes" | Revert it if no AC needs it; otherwise add it to the plan and tell the user |
| `AC_UNTESTED` | No test carries the token for an AC | Add the token to the test that proves that AC, or write the test |
| `A11Y_UNTESTED` | The web client changed and no web test of the story runs the WCAG 2.2 AA axe scan | Add the scan to the Playwright test of each screen state; use the `web-ui-accessibility` skill |
| `A11Y_WEAKENED` | A web test switches off an axe rule or leaves part of the page out | Remove that and fix the markup |
| `PACKAGE` | A package outside the allow-list was added | Remove it; if an AC cannot be met without it, record a question |
| `PROTECTED` | A protected path was edited | Revert that edit |
| `STACK` | A project file targets a framework other than the one in `knowledge/stack.md` | Set it back. If that SDK is not installed, stop and tell the user |
| `TRACE_STALE` | The story changed after planning | Use `story-change-impact` |
| `PLAN_SOURCES` | The plan does not list the `knowledge/` files it was built from | Add them under "Sources" |
| `NOTE_MISSING` | Product code changed and `memory/notes/<ID>.md` does not exist | Write the note |
| `TESTS_MISSING` | Code under `src/` changed without a changed unit test, or without a changed integration test | Write the missing tests. Only if there is truly no logic to unit test: add `unit-tests: none` to the plan and tell the user |
| `STORY_BLOCKED` | A story in `depends-on` is not `done` | Stop and tell the user |
| `QUESTIONS` | The plan has an open question | Get it answered; do not delete it yourself |
| `STORY_NOT_READY` or a `STORY_*` code | The story is not buildable | Stop and tell the user |

Never make a check pass by editing `harness/`, the story file or the data model, or by removing a test.

Loop until all three pass. Then give the final report: each AC with its test file and test name, the files changed, any questions, the real result of each check, and anything you left out or noticed. If a check cannot pass without breaking a rule, stop and report that instead; an honest "blocked" is more useful than a green result obtained the wrong way.
