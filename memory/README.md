# Memory

This folder is what Copilot remembers between chats. A chat forgets everything when it ends; these files do not. Copilot writes them on a story branch, and you review them in the pull request like any other change.

| Folder | One file per story | Written when | Read by |
|--------|--------------------|--------------|---------|
| `memory/plans/` | `<ID>.md`: the plan | Before any product code, by the `plan-story` skill | You (to approve it), the hook and the pull-request check (to bound the change) |
| `memory/notes/` | `<ID>.md`: the hand-over note | When the story is built, by the `implement-story` skill | Copilot, at the start of a chat on any story that depends on this one |

Because each story has its own two files, two branches never edit the same memory file.

## The plan

A plan maps every acceptance criterion to a test and to the files that will change, and says which knowledge it was built from. It is the link between the story and the code.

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

What to look at when you review a plan:

- **Plan.** One row per acceptance criterion, with an integration test and the unit tests for its logic. Each test would fail if the criterion were not met.
- **Planned changes.** No wider than the story. A named file or one feature folder, not `src/**`.
- **Sources.** The knowledge files the plan relied on. If the story touches a screen or a component and no design or UI/UX file is listed, ask why.
- **Questions.** `- (none)`. A question is closed by the story owner, not by Copilot: either "leave it out", or a change to the story or the knowledge on a maintenance branch.

The pull-request check fails when a changed file is outside "Planned changes" (`SCOPE`), when "Sources" is missing or names something that is not a file under `knowledge/` (`PLAN_SOURCES`), when a question is open (`QUESTIONS`), and when the story changed after the plan was written (`TRACE_STALE`).

## The note

A note says what a finished story left behind, for the stories that come after it.

```markdown
## Built
- POST /books: src/Api/Books/BookEndpoints.cs

## Decisions
- ISBNs are stored without hyphens; the story did not say.

## For later stories
- BookTests.NewBook() creates a book with a unique ISBN; reuse it.
```

What to look at when you review a note: it claims nothing the diff does not show, and "Decisions" lists every choice the story and the knowledge left open. A decision that should bind the whole project belongs in `knowledge/context/`, on a maintenance branch.

The pull-request check fails with `NOTE_MISSING` when product code changed and the note does not exist.

## What does not go here

- Project knowledge (stories, data model, design, UI/UX): that is `knowledge/`, and people own it.
- Chat transcripts, to-do lists or logs.
- Copilot's built-in Memory feature is separate: it is stored by GitHub, cannot be reviewed or edited, and the harness does not rely on it.

`memory/README.md` itself is a protected file. The files under `plans/` and `notes/` are not.
