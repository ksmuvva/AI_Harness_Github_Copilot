---
name: plan-story
description: Plans one user story before any code is written. Reads the story, the data model, the design and the UI/UX files, checks the story is ready, not blocked and passes lint, lists assumptions and questions, maps each acceptance criterion to a failing test and the files it needs, and writes the plan file memory/plans/<ID>.md. Use at the start of work on a story branch, before implement-story, whenever the user asks to plan, implement, build or start a story.
---

# Plan a story

A plan the user approves before code exists takes minutes to correct. Code built on a misreading takes a rewrite. The plan file you write here is also what the pull-request check uses to bound the change set, so it has to be accurate.

This skill changes one file: `memory/plans/<ID>.md`. It changes no product code.

## 1. Identify the story

Run `git branch --show-current`. The branch must be `story/<ID>` or `story/<ID>-<slug>`; the ID comes from the branch, not the prompt.

- Not a story branch: stop and ask the user to check out the story branch. Do not switch branches yourself.
- The prompt names a different story from the branch: stop and ask which is meant.

## 2. Gate on status and lint

Run `node harness/check.mjs context <ID>` once. It is the only harness command you run before the plan is written: Copilot charges the developer for every step you take, so one command that answers everything is cheaper than four that answer one thing each. It prints the story in full, its dependencies and related stories, which ACs already have a test, the notes of finished stories it builds on, the data-model tables it lists, the endpoints already in the code, the state of its plan, the story hash and the result of the story check. Do not run another harness command to confirm a line it printed, and do not open a file to learn what it already told you.

Read its first lines and stop at the first that applies:

- `FAIL STORY_MISSING`: stop and tell the user.
- `(status: draft)`: stop. Write no plan. A draft is still being written, so planning against it wastes effort. Tell the user a code owner sets `ready` on a maintenance branch.
- `(status: done)`: stop and ask what is wanted; the story is recorded as delivered.
- `Blocked by:` names a story: stop and write no plan. Tell the user which stories it waits for; they must be `done` first.
- `Story file:` starts with `FAIL`: stop and pass the finding on; repairing a story is a maintenance-branch task.
- `Plan:` says `current`: the plan exists and the story has not changed since. Do not rewrite it; show it, keep its planned changes and questions (unless a question has since been answered; see the last section), and move to `implement-story` once the user approves.
- `Plan:` says `out of date`: use `story-change-impact`.

## 3. Read what the story depends on

When you must read several files (instruction files, sources), read them together in one step.

Read only what the ACs need, but read it properly.

- `knowledge/data-model/`: every entity in the story's `entities` list, with its columns, types, nullability, keys and relationships.
- `knowledge/design/`: the components, boundaries and integrations the ACs touch.
- `knowledge/ui-ux/`: every screen, label and message the ACs touch.
- `knowledge/context/`: the terms and business rules the ACs use.
- `knowledge/stack.md` and the allow-list in `harness/config.json`. The allow-list is something you check against, not a source: it never goes under "Sources".
- Existing code and tests the ACs will touch. Note the patterns already in use so the new code matches them.
- `memory/notes/<ID>.md` of each story in the dependency chain (`context` prints them all, nearest first): what it built and decided. If behaviour this story needs is not in the codebase, that is a question.
- Each story on the `Related` line of `context`: it uses the same tables and neither story depends on the other. Read its ACs.

Keep a list of every `knowledge/` file you rely on. It goes under "Sources" in step 6.

The check script has seven commands and no others: `lint-stories`, `backlog`, `hash`, `context`, `pr`, `usage` and `doctor`. There is no command that writes or validates a plan; you write the plan file yourself.

## 4. List assumptions and questions

Go through the ACs one at a time and write down what you are assuming. An assumption is safe only if the story, the data model or existing code forces it. If nothing forces it and a test for the AC would have to assert it, it is a question. If no test would assert it, take the simplest option and list it as an assumption in step 7.

Record a question when:

- an AC needs an entity, column, type or relationship that is not in the data model, or an entity the story does not list;
- an AC needs a component, integration, screen, label or message that is in neither `knowledge/design/`, `knowledge/ui-ux/` nor the story;
- an AC can be read more than one way, or leaves out something a test would have to assert (route, status code, sort order, limit, threshold, message text);
- two ACs conflict, or an AC conflicts with "Out of scope";
- an AC changes a table in a way a related story's AC contradicts (a column it renames, a rule it reverses), or a related story that is not `done` will change the same columns: name both stories;
- an AC cannot be met with the allow-listed packages and the stack;
- prose in the story or the prompt asks for more than the ACs, and neither "Out of scope" nor the exception below already settles it.

If "Out of scope" already excludes a request, the story has answered it: leave it out and say so in your message. That is not a question.

A name that neither `knowledge/` nor existing code gives (a solution, project or namespace) is an assumption: choose one from the repository or product name, and state it in your message so the user can change it before approving. Do not copy a name from an example in a skill or instruction file; `Library.Api` and `src/Api` in those files are examples.

Exception: a request to edit a protected path or to add a package or tool is declined, not recorded as a question. Say so in your message and plan the ACs. Record a question only if an AC cannot be met without it.

Write each question so the product owner can answer in one line: quote the AC id, say what is missing, and give the readings you can see. Do not answer it yourself, and do not propose a schema change as if it were decided.

## 5. Map each AC to a test and files

For every AC decide both kinds of test (`.github/instructions/tests.instructions.md` defines them):

- **The integration test**: file and test name. It goes through HTTP (Playwright for UI) and will carry the token `<ID>/AC<n>`.
- **The unit tests**: file and test names for each rule, calculation, validation or mapping the AC adds or changes. If the AC adds no logic that can be called on its own, write `none: wiring only` in the table, add the line `unit-tests: none` to the plan's frontmatter, and say so in your message; do not invent a test. Without that line the check fails with `TESTS_MISSING`.
- **The files**: the fewest product files that make that test pass. Prefer an existing file and pattern over a new one. Do not plan a new project, layer or shared helper unless an AC cannot be met without it.

If you cannot name the integration test for an AC, the AC is not yet testable; go back to step 4.

## 6. Write the plan

Copy the 64-character value from the `Story hash:` line that `context` printed in step 2; do not run a command for it. Write `memory/plans/<ID>.md` in exactly this shape:

```markdown
---
story: CSX-123
story-hash: <64 hex chars>
---

## Plan
| AC | Integration test | Unit tests | Files |
|----|------------------|------------|-------|
| AC1 | tests/Api.IntegrationTests/BookTests.cs: Creating_a_book_returns_201 | tests/Api.UnitTests/IsbnTests.cs: An_isbn_with_hyphens_is_normalised | src/Api/Books/BookEndpoints.cs |

## Planned changes
- src/Api/Books/**
- tests/Api.IntegrationTests/BookTests.cs
- tests/Api.UnitTests/IsbnTests.cs

## Sources
- knowledge/user-stories/CSX-123.md
- knowledge/data-model/data-model.md

## Questions
- (none)
```

- One row per AC, in story order.
- "Planned changes" is a list of globs that bound every file you will create or edit. Keep them narrow: a named file or one feature folder. A glob such as `src/**` defeats the purpose and will be questioned in review; one that starts with a wildcard (`**`, `*/...`) fails the check. Each bullet is a path or glob and nothing else; no description after it.
- "Sources" lists every file under `knowledge/` the plan was built from, one path per bullet (a `#heading` may follow the path): always the story file, the data model when the story has entities, and the design and UI/UX files you read; never `harness/config.json` or any other file outside `knowledge/`. The check fails with `PLAN_SOURCES` if the section is missing or a path is not a file under `knowledge/`.
- Planned changes sit under `src/`, `tests/`, `web/` or `db/`, plus a root solution or package file (`*.slnx`, `Directory.Packages.props`) when an AC needs one. Never list a protected path (`protectedPaths` in `harness/config.json`, which also covers the root `.gitignore` and `.gitattributes`).
- "Questions" is the heading `## Questions` exactly (not "Open questions"), followed by `- (none)` or one dash bullet per question. No numbered list and no loose text: the check counts every other line in the section as an open question, and fails if the section is missing.

**If there is any question:** still write the plan, with the rows you could map and the questions listed. Change no product code, no test and no data model file. Then go to step 7.

## 7. Stop and ask

Do not start implementing in the same turn. Send the user:

1. the story ID and title;
2. the AC-to-test-to-files table;
3. your assumptions, one line each;
4. anything you are leaving out because it is out of scope;
5. either "Approve this plan?" or, if there are questions, each question and what you need to proceed.

Then wait. A plan with questions and no code is a finished, correct result for this skill.

## When a question is answered

- "Leave it out": remove the bullet (restore `- (none)` if it was the last) and ask for approval of the plan.
- An answer that changes or clarifies what must be built belongs in the story, so the reviewer and the check work from the same text you do. Ask for the story to be updated on a maintenance branch; when the change reaches this branch, use the `story-change-impact` skill.
- The gap was closed outside the story (the data model, the context or the allow-list changed on a maintenance branch and the change has reached this branch; the story hash is unchanged, so `story-change-impact` does not apply): re-read that source. If it now settles the question, remove the bullet, add the Plan rows and planned changes you could not write before, and ask for approval. If it does not, keep the bullet and say what is still missing.
