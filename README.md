# Copilot agent harness

A template that makes GitHub Copilot in VS Code build your product one user story at a time, strictly from your project's knowledge: user stories, data model, design, UI/UX and stack. A check on every pull request enforces the same rules.

Copilot is the only agent. There is nothing to pick in an agent dropdown, and no MCP server is used.

## 1. Set up your laptop

Once per laptop, macOS or Windows. About ten minutes.

1. Install:
   - VS Code 1.143 or later
   - Node.js 20 or later (restart VS Code afterwards, so VS Code itself can find Node)
   - git
   - the .NET SDK **and runtime** of the version in `knowledge/stack.md`
   - PostgreSQL (the version in `knowledge/stack.md`), only for stories that use the database, with the environment variable `TEST_POSTGRES` set to its connection string
2. Clone the repository. In VS Code choose **File > Open Folder**, select the repository root, and trust the folder when asked. Use the menu: on a laptop with another editor installed, the `code` command may open that editor instead. Open it as a single folder, not as part of a multi-root workspace.
3. In a terminal at the repository root, run:

   ```
   node harness/setup.mjs
   ```

   It checks the tools above, restores the project's packages and installs the Playwright browsers. If something is missing it says what, and installs nothing.
4. Sign in to GitHub Copilot: hover the Copilot icon in the Status Bar and select **Use AI Features**.

## 2. Settings to change

### 2.1 VS Code: User settings

One setting. Command Palette (`Ctrl+Shift+P`, or `Cmd+Shift+P` on a Mac) > **Preferences: Open User Settings (JSON)**. Add this line straight after the opening brace `{`, then save:

```json
"chat.hooks.showWarnings": true,
```

It shows harness hook errors in the chat; without it a broken hook is silent.

Everything else the harness relies on is already the default in VS Code 1.148: hooks on (`chat.useHooks`), global auto-approve off (`chat.tools.global.autoApprove`), and new chats in Interactive mode with Manual permissions. If you changed any of these before, set them back.

### 2.2 VS Code: every new chat

| Below the chat box | Keep it on |
|--------------------|------------|
| The label a new chat shows | **Copilot**. If it shows anything else, click it and choose **Copilot**: only Copilot runs the hooks. |
| Permissions (after your first message) | **Manual permissions**. Never **Allow all**. |
| Mode (after your first message) | **Interactive**. Never **Autopilot**. |
| The **Agent** picker in the chat box | Leave it as it is. |
| The model picker | A model you chose, not **Auto**. See "Keep the cost down". |

When Copilot asks to run a command, choose **Allow Once**. Start a new chat after you change a setting or a file under `.github/`.

### 2.3 GitHub: Copilot policies

On a Copilot Business or Enterprise seat, an organisation owner sets these on GitHub, under the organisation's **Settings > Copilot > Policies**. On an individual plan there is nothing to change.

| Policy | Set it to | Why |
|--------|-----------|-----|
| **Copilot Agent Mode in IDE Chat** | Enabled | Without it Copilot cannot edit files or run commands. |
| **Editor preview features** | Enabled | The hooks are a preview feature. Without it they do not run. |
| **MCP servers in Copilot** | Disabled | The harness uses none. |

If preview features cannot be enabled, the harness still works: the pull-request check does not depend on the hooks.

### 2.4 GitHub: the repository

A repository administrator does this once. Until it is done, the checks report problems but do not block a merge.

1. In `.github/CODEOWNERS`, replace the owner with your team.
2. Open one pull request, so the checks run once. GitHub offers a check in the next step only after it has run.
3. In the repository, go to **Settings > Rules > Rulesets > New ruleset > New branch ruleset**. Set **Enforcement status** to **Active**, add the default branch as the target, and turn on:

| Rule | Setting |
|------|---------|
| **Require a pull request before merging** | 1 required approval, and **Require review from Code Owners** |
| **Require status checks to pass** | Add `harness-check`, `dotnet-test` and `web-test` |
| **Block force pushes** | On |

For a repository hosted on Azure DevOps, use [docs/azure-devops.md](docs/azure-devops.md) in place of this section.

## 3. Check it works

1. With a Copilot chat open, run Command Palette > **Chat: Open Customizations**. You should see `copilot-instructions.md` under Instructions, 15 skills under **Workspace** in Skills, and five hooks from `harness.json` under Hooks (Session Start, User Prompt Submit, Pre-Tool Use, Post-Tool Use, Stop), none with a **Won't run** badge. Instructions, skills and MCP servers from your own VS Code profile are listed too; none of them comes from this repository. Where MCP is not allowed, MCP Servers must be empty.
2. Delete `.harness/hook.log` if it exists. Start a new chat and send: `Read README.md and tell me its title`
3. In a terminal at the repository root, run:

   ```
   node harness/check.mjs doctor
   ```

   It must end with `PASS`, and `last hook call` must show the time of the prompt you just sent. If it prints a line starting `NOT RECOGNISED` or `NO PATH READ`, send that line to a code owner. A line starting `NOT PROTECTED` means section 2.4 is not done yet: a failing check does not block a merge.

Repeat this after every VS Code update. If something fails, see [docs/troubleshooting.md](docs/troubleshooting.md).

## 4. Use it

### Put your project in `knowledge/`

| Folder | Put here |
|--------|----------|
| `knowledge/user-stories/` | One file per story, with acceptance criteria and the stories it depends on |
| `knowledge/data-model/` | The authoritative tables, columns, types and relationships |
| `knowledge/design/` | The high-level design |
| `knowledge/ui-ux/` | Screens, flows and exact wording |
| `knowledge/context/` | Glossary, roles, business rules |
| `knowledge/stack.md` | Technology choices and versions |

Each folder has a README with the format. Everything is Markdown. Knowledge changes on a `stories/<slug>` or `harness/<slug>` branch, through a pull request. To bring in a whole backlog, paste it into a chat on a `stories/<slug>` branch and ask: `Import these stories`. Starting a new project from this template is covered in [docs/harness.md](docs/harness.md), section 15.

### Build a story

1. Run `node harness/check.mjs backlog` and pick a story under "Can start now".
2. Create the branch from `main`: `git switch -c story/CSX-123-create-case main`
3. In a new chat, send: `Plan story CSX-123`. Copilot writes `memory/plans/CSX-123.md` and stops.
4. Review the plan. If it lists questions, get them answered by the story owner. Do not let Copilot guess.
5. Send: `Implement story CSX-123`, in the same chat, or in a new one if you come back later: the plan is on disk, so a new chat loses nothing. Copilot writes the tests for every acceptance criterion, sees them fail, writes the code until they pass, and leaves a note in `memory/notes/CSX-123.md` for later stories.
6. Run `dotnet test` (every change needs unit tests and integration tests: the check fails with `TESTS_MISSING` without both, and both must pass on your machine) and `node harness/check.mjs pr`, then open a pull request to `main`. A story that changes the web client also needs a WCAG 2.2 AA scan in its Playwright tests (`A11Y_UNTESTED` without one). A package with a known high or critical vulnerability stops the build with `NU1903` or `NU1904`: upgrade it, or the package that pulls it in.
7. After the merge, a code owner sets the story to `done`, which unblocks the stories that depend on it.

### Keep the cost down

Copilot charges credits per model call, at a rate set by the model and not by the size of the prompt. Every step Copilot takes (a read, an edit, a command) is one call. In the runs measured for this template, each call on one model cost the same whether the prompt was 35,000 tokens or 133,000: 0.33 credits on the cheapest model used, 1.00 on the models **Auto** chose. So a story costs *calls x rate*, and a shorter prompt saves nothing. `node harness/check.mjs usage` shows the credits and calls of each chat opened in this folder. These figures come from Copilot's own session log; the usage page of your plan on GitHub is the authority.

- Choose the model yourself, in the model picker below the chat box, instead of Auto: the lowest-rate model that does the job. Planning and building one story measured 13 to 19 credits at rate 0.33, and 26 to 50 at rate 1.00.
- Say everything in one message. Each follow-up starts another round of calls.
- Do not ask Copilot to run the tests again or to double-check a result. The skills ask for one harness command at the start and two test runs per story; `dotnet test` and `node harness/check.mjs pr` cost nothing when you run them yourself in the terminal.
- One story per chat; planning and building can share it. A long chat does not cost more per call, but Copilot starts to forget the early part of it. Review a story in a new chat, so the reviewer does not inherit the builder's reasoning.
- Do not ask for verbose test output; the default says what failed.

## More

- [docs/harness.md](docs/harness.md): how the harness works, every check code and its fix, what is enforced rule by rule, adding your own rules and skills, the trap eval, limits and known gaps.
- [docs/troubleshooting.md](docs/troubleshooting.md): what to do when a set-up check fails.
- [docs/azure-devops.md](docs/azure-devops.md): the pipeline and branch policy for a repository on Azure DevOps.
- [knowledge/README.md](knowledge/README.md) and [memory/README.md](memory/README.md): what goes in those folders. Attribution for the working rules: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Proven in live Copilot chats (VS Code 1.148, Windows, Claude Haiku 4.5, 30 November 2026): sections 1 to 3 above, the Session Start, Pre-Tool Use and Post-Tool Use hooks, every denial, a blocked story, and a whole story planned, built, reviewed and changed with the eight story skills. On 1 December 2026: the User Prompt Submit hook (Copilot answered a story's acceptance criteria from it without reading a file) and the Stop hook (Copilot said it was done without running a test; the hook sent it back, it ran `dotnet test`, and the hook let it finish once a run after the edit passed). On 9 December 2026 (VS Code 1.150, MAI Code 2 Flash): three chained stories in a row. The second reused the first story's validator from its note; the third built a web form with four Playwright tests, and the Stop hook held it until `npm test` passed. Not yet proven live: the EF Core and PostgreSQL skills on a real database, macOS, and models beyond these two. For those, rely on the pull-request check.
