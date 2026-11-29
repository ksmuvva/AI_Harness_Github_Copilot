# UI and UX

Put screen designs, user flows, wording and accessibility decisions here. The repository owner supplies them. Until then this folder holds only this file. A project with no user interface leaves it empty.

## What to put here

| File (suggested) | Content |
|------------------|---------|
| `screens/<name>.md` | One file per screen: its purpose, the fields and buttons in order, the exact labels, error messages and the heading. Reference a picture of the screen if there is one. |
| `flows.md` | Which screen follows which, and what the user sees after each action. |
| `content.md` | Wording rules: tone, date and number formats, standard messages. |
| `accessibility.md` | Decisions beyond the WCAG 2.2 AA baseline in `.github/instructions/web.instructions.md`. |

Use Markdown. Export Figma frames as images and write the labels and messages out as text beside them: Copilot builds from the text, and a test can only assert text that is written down.

## What Copilot does with it

- `plan-story` reads the screens a story touches and lists them under `## Sources` in the plan.
- A label, message or field that an acceptance criterion needs and that is not written here or in the story is a question. Copilot does not invent wording.
- Copilot never edits this folder on a story branch.

## Who changes it

A code owner, on a `harness/<slug>` branch, through a pull request.
