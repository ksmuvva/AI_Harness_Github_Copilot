# Knowledge

Everything Copilot is allowed to build from lives in this folder. If something is not here, Copilot does not build it: it records a question and stops.

You fill this folder. Copilot reads it and never edits it on a story branch; the hook denies the edit and the pull-request check fails with `PROTECTED`.

| Put here | What it holds | Format |
|----------|---------------|--------|
| `knowledge/user-stories/` | One file per story, with its acceptance criteria. A backlog of 80 to 200 files is the intended shape. | `<ID>.md`, copied from `knowledge/user-stories/_TEMPLATE.md`. See `knowledge/user-stories/README.md`. |
| `data-model/` | The authoritative tables, columns, types and relationships. | `data-model.md` or `*.sql`. See `data-model/README.md`. |
| `design/` | The high-level design: components, boundaries, integrations, non-functional needs. | Markdown. See `design/README.md`. |
| `ui-ux/` | Screens, flows, wording and accessibility decisions. | Markdown, with images referenced from it. See `ui-ux/README.md`. |
| `context/` | Glossary, roles, business rules, decisions. | Markdown. See `context/README.md`. |
| `stack.md` | Technology choices and versions. | One table. Review it before the first story. |

## How to change it

1. Create a maintenance branch from `main`: `stories/<slug>` for stories, `harness/<slug>` for everything else.
2. Make the change and run `node harness/check.mjs lint-stories` and `node harness/check.mjs backlog`.
3. Open a pull request. A code owner reviews it.

## Bringing in a large backlog

Do not type 200 files by hand. On a `stories/<slug>` branch, paste or attach the exported backlog in a Copilot chat and ask: `Import these stories`. The `import-stories` skill writes one draft file per story. A person reviews each one and sets `status: ready`.

Word, Confluence and Figma content must be exported to Markdown first. Copilot reads the files in this folder, not the original tools.
