# Design

Put the high-level design here. The repository owner supplies it. Until then this folder holds only this file.

## What to put here

| File (suggested) | Content |
|------------------|---------|
| `architecture.md` | The components of the system, what each one is responsible for, and which may call which. |
| `integrations.md` | External systems, the direction of each call, and the contract (endpoint, message, file). |
| `security.md` | Sign-in, roles and what each role may do. |
| `non-functional.md` | Performance, availability, audit and retention needs that a story may have to meet. |

Use Markdown. Give each topic its own `##` heading so a plan can cite it, for example `knowledge/design/architecture.md#case-service`. Export diagrams as images, store them in this folder and reference them from the Markdown; describe in words what a diagram shows, because Copilot reads the text.

## What Copilot does with it

- `plan-story` reads the parts a story touches and lists them under `## Sources` in the plan.
- Code follows the component boundaries stated here. A story that seems to need something the design does not allow is a question, not a decision for Copilot.
- Copilot never edits this folder on a story branch.

## Who changes it

A code owner, on a `harness/<slug>` branch, through a pull request.
