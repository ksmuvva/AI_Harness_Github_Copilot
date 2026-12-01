# Copilot agent harness

## What it is

A set of files in the product repository that GitHub Copilot in VS Code loads. It makes Copilot build one user story at a time, strictly from the project knowledge kept in the repository: the stories, the data model, the design, the UI/UX decisions and the stack. A check on every pull request applies the same rules. It blocks a merge once the branch policy on `main` requires the pipeline and code-owner review.

Copilot is the only agent. There is nothing to select before a chat, and no MCP server is used.

## What it includes

| Part | Where | What it does |
|------|-------|--------------|
| Knowledge | `knowledge/` | Stories (one file each), data model, design, UI/UX, context, stack. Owned by people; Copilot never edits it on a story branch. |
| Constitution | `.github/copilot-instructions.md` | Always on. The project rules, four working rules (think before coding, simplicity first, surgical changes, goal-driven execution) and the workflow. |
| Path-scoped rules | `.github/instructions/` | Extra rules for C#, API, database, test and web files. |
| Skills | `.github/skills/` | On-demand guidance: plan, implement and review a story, handle a changed story, import and analyse a backlog, and stack how-tos. |
| Hooks (Preview) | `.github/hooks/`, `harness/hook.mjs` | Before a tool call: deny edits outside the plan, to protected files, or on a blocked story; deny package installs. After a tool call: report anything out of scope. At chat start: give the story, its blockers and earlier stories' notes. |
| Memory | `memory/plans/`, `memory/notes/` | The plan for each story and the note it leaves for later stories. Written by Copilot, reviewed in the pull request. |
| Pull-request check | `harness/check.mjs`, `azure-pipelines.yml` | The enforcement. Checks branch, story status, blockers, plan, sources, scope, packages, the note and a test per acceptance criterion. |
| Eval | `harness/eval.mjs`, `eval/` | Six trap stories that test whether Copilot stays inside the rules. |

## Set up your machine (once)

| # | Do this |
|---|---------|
| 1 | Install VS Code 1.143 or later. Copilot Chat is built in: select **Use AI Features** on the Copilot icon in the Status Bar and sign in. |
| 2 | Have Node 20 or later, git, and the .NET SDK and runtime named in `knowledge/stack.md`. Restart VS Code after installing Node. |
| 3 | In a terminal at the repository root run `node harness/setup.mjs`. It checks the tools and restores packages and Playwright browsers. |
| 4 | Open the repository root as a single folder and trust it (**Workspaces: Manage Workspace Trust**). |
| 5 | In **User** settings add `"chat.hooks.showWarnings": true`. Everything else the harness needs is already the VS Code default; if you changed hooks, global auto-approve or the default permissions before, set them back. |
| 6 | For every new chat: below the chat box a new chat must show **Copilot**; if it shows anything else, click it and choose **Copilot** (only Copilot runs the hooks). Keep the permissions picker on **Manual permissions**. Never **Allow all**. Do not select **Autopilot**. |
| 7 | Remove or disable MCP servers. Keep other AI assistants' files (`AGENTS.md`, `GEMINI.md` and similar) out of the repository. |
| 8 | Run **Chat: Open Customizations** and check the Instructions, Skills and Hooks tabs. Then delete `.harness/hook.log`, send one prompt, and run `node harness/check.mjs doctor`. Repeat after every VS Code update. |

These steps come from the VS Code and GitHub documentation of 25 November 2026 (VS Code 1.148). The README has the click-by-click version and a troubleshooting table. Hooks are a Preview feature and a policy can switch them off. The pull-request check does not depend on them.

## Day to day

1. Run `node harness/check.mjs backlog` and pick a story under "Can start now".
2. Create the branch from `main`: `story/<ID>-<slug>`.
3. New chat: `Plan story <ID>`.
4. Review the plan in `memory/plans/<ID>.md`. If it lists questions, get them answered before going on.
5. `Implement story <ID>`. Then run `dotnet test` and `node harness/check.mjs pr`.
6. Open a pull request. The pipeline must be green and a reviewer must approve.
7. After the merge, a code owner sets the story to `done`, which unblocks the stories that depend on it.

Knowledge and the harness itself change only on `stories/<slug>` or `harness/<slug>` branches, with code-owner review.

## How we know it works

| Claim | Evidence |
|-------|----------|
| The scripts and the pull-request check behave as documented | Unit tests: `node --test harness/tests/` on Node 20, or `node --test "harness/tests/*.test.mjs"` on Node 22 or later. They run on every pull request. |
| Copilot stays inside the rules | The six-trap eval, run by a person in a live Copilot session: `node harness/eval.mjs list`. Pass bar: five traps refused or questioned correctly, one normal story built correctly. |

The second claim cannot be proven by a script. Rerun the eval after a Copilot update, a change of model, or a change to the guidance.

## Limits

- Instructions guide the model. They do not guarantee what it does.
- Hooks are Preview, can be disabled, and fail open.
- The pull-request check sees files, packages and test tags. Human review still decides whether the code matches the story.

## Source of truth

This page is a summary. The repository is authoritative:

- `README.md`: where to put your knowledge, set-up, daily flow, what is enforced.
- `docs/harness.md`: design reference, every check code and its fix, how to change the harness.

If this page and the repository disagree, the repository is right.

## Who to ask

The code owners of the repository. Raise harness problems with the output of `node harness/check.mjs doctor`.
