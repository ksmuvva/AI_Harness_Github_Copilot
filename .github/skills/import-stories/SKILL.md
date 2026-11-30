---
name: import-stories
description: Turns a pasted or exported backlog (plain text, CSV, Markdown, a copied table of work items) into one draft user story file per story under knowledge/user-stories/, in this repository's format. Keeps the source IDs, never invents requirements, puts everything unclear under open questions and leaves every story as draft. Use on a maintenance branch (stories/...) when the user asks to import, load, convert or bring in many stories at once.
---

# Import a backlog

A project has 80 to 200 stories. Nobody should type them in by hand, and nobody should let an import quietly rewrite them. This skill moves the stories into files without changing what they say. A person still reviews each file and decides when it is `ready`.

## 1. Check where you are

Run `git branch --show-current`. Story files are created only on a maintenance branch such as `stories/<topic>`. On any other branch, stop and ask the user to switch.

## 2. Read the source and the format

- The source: text pasted into the chat, or a file the user points at. If it is a Word, Excel or PDF file you cannot read, ask for a text, CSV or Markdown export.
- The format: `knowledge/user-stories/_TEMPLATE.md` and `knowledge/user-stories/README.md`.
- The ID pattern: `storyIdPattern` in `harness/config.json`.
- The data model: entity names in `knowledge/data-model/`.

Before writing anything, tell the user how many stories you found and list their IDs and titles. If the count looks wrong to them, stop and sort that out first.

## 3. Write one file per story

For each story write `knowledge/user-stories/<ID>.md`.

| Field or section | Rule |
|------------------|------|
| `id` | The ID from the source, copied exactly. If it does not match `storyIdPattern`, stop and tell the user; do not rename it and do not make one up. |
| `title` | The source title, shortened only if it is a full sentence. |
| `status` | Always `draft`. Never `ready` or `done`, even if the source says so. |
| `entities` | Data-model entities the story clearly reads or writes. Names must exist in `knowledge/data-model/`; a missing one becomes an open question, not a new entity. |
| `depends-on` | Only links the source states (a "blocked by", "depends on" or predecessor link to another story in the import). Do not infer any; the `analyse-backlog` skill proposes those later. |
| Story | The source's "As a ..., I want ..., so that ..." sentence. |
| Acceptance criteria | One `- **AC<n>**` bullet per criterion in the source, in source order, numbered from 1. Keep the source's meaning. Reword into given / when / then only when that needs no new fact. |
| Out of scope | What the source says is excluded. If it says nothing, write `- (to be confirmed by the story owner)`. |
| Open questions | Every criterion you could not put into given / when / then without adding a fact; every value a test would need that the source does not give (route, status code, message, limit); every entity or column that is not in the data model. |

Rules that matter more than tidiness:

- **Do not add requirements.** No failure cases, validations or fields the source does not state. Suggest them as open questions.
- **Do not drop anything.** Text you cannot place goes under "Open questions" as `- Unplaced source text: "..."`.
- **Do not overwrite.** If `knowledge/user-stories/<ID>.md` already exists, leave it and list it for the user.
- **Do not split or merge stories.** One source story, one file.

For a large backlog work in batches of about 20 stories and report after each batch.

## 4. Check and hand back

Run:

```
node harness/check.mjs lint-stories
node harness/check.mjs backlog
```

Report: how many files were written; any skipped and why; lint findings; `STORY_DEPENDS` findings (a dependency on a story that was not in the import); and, per story, the number of open questions. Say that every story is `draft`, and that a code owner sets `ready` after the questions are answered. Change no file outside `knowledge/user-stories/`.
