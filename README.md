# Copilot agent harness

This repository is a template. Copy it, put your project's knowledge in it, and GitHub Copilot in VS Code builds your product one user story at a time, strictly from that knowledge.

You supply the user stories, the data model, the high-level design, the UI/UX decisions and the technology stack. The harness supplies the rules Copilot works under, the skills it uses, hooks that stop it stepping outside a story, a memory that carries decisions from one story to the next, and a pull-request check that enforces all of it.

There is one agent: Copilot itself. There is nothing to pick in an agent dropdown, and no MCP server is needed.

## 1. What is in the box

| Part | What it is | Where | Who changes it |
|------|------------|-------|----------------|
| **Knowledge** | Everything the product is built from: stories, data model, design, UI/UX, context, stack | `knowledge/` | You, on a maintenance branch. Copilot never edits it on a story branch. |
| **Rules** | The constitution (always on) and path-scoped rules for each kind of file | `.github/copilot-instructions.md`, `.github/instructions/` | Shipped. You add your own (section 6). |
| **Hooks** | Scripts Copilot runs at chat start, before each tool call and after each tool call | `.github/hooks/harness.json`, `harness/hook.mjs` | Shipped. |
| **Skills** | How-to guidance Copilot loads when a task needs it | `.github/skills/` | Shipped. You add your own (section 6). |
| **Memory** | The plan for each story and the note it leaves for later stories | `memory/plans/`, `memory/notes/` | Copilot writes them on the story branch. You review them in the pull request. |
| **Enforcement** | The check that every pull request must pass | `harness/check.mjs`, `azure-pipelines.yml` | Shipped. A repository administrator switches it on (section 7). |

The parts differ in strength:

| Layer | Strength |
|-------|----------|
| Rules and skills | Advisory. Copilot reads them; nothing guarantees it complies. |
| Hooks | Fast local feedback. A Preview feature that a user or an organisation policy can switch off. |
| Pull-request check | Enforcement. Copilot cannot bypass it once the branch policy is on. |

Design reference: [docs/harness.md](docs/harness.md).

## 2. Add your knowledge

Do this once per project, on maintenance branches (`harness/<slug>` or `stories/<slug>`), each merged through a pull request.

### 2.1 Copy the template

1. Create your repository and copy every file of this one into it, on a branch named `harness/initial`. Open a pull request to `main` and merge it. The check passes on this first import.
2. In `.github/CODEOWNERS`, replace the owner with your team.
3. In `harness/config.json`, set `storyIdPattern` to your story ID format (for example `^(PCSI|T)-\\d+$`) and review `allowedPackages`. Keep `T` in the pattern while you keep technical tasks such as the starter story `T-1`. If you add a package to `allowedPackages`, add it to `eval/fixture/harness/config.json` too.
4. Review `knowledge/stack.md`. It ships with .NET, PostgreSQL, React and Playwright as defaults.

The template contains no product code. `src/`, `tests/`, `web/` and `db/` are created by stories.

### 2.2 Fill `knowledge/`

| Folder | Put here | Format |
|--------|----------|--------|
| `knowledge/user-stories/` | One file per story, with acceptance criteria and dependencies | [knowledge/user-stories/README.md](knowledge/user-stories/README.md) |
| `knowledge/data-model/` | The authoritative tables, columns, types and relationships | [knowledge/data-model/README.md](knowledge/data-model/README.md) |
| `knowledge/design/` | The high-level design: components, boundaries, integrations, non-functional needs | [knowledge/design/README.md](knowledge/design/README.md) |
| `knowledge/ui-ux/` | Screens, flows, exact wording, accessibility decisions | [knowledge/ui-ux/README.md](knowledge/ui-ux/README.md) |
| `knowledge/context/` | Glossary, roles, business rules, decisions | [knowledge/context/README.md](knowledge/context/README.md) |
| `knowledge/stack.md` | Technology choices and versions | One table |

Everything is Markdown, with images referenced from it. Export Word, Confluence and Figma content to Markdown first: Copilot reads these files, not the original tools. If something is not in `knowledge/`, Copilot does not build it. It records a question and stops.

### 2.3 Add the stories

A project has tens or hundreds of stories. Each is one file, `knowledge/user-stories/<ID>.md`, copied from `_TEMPLATE.md`.

- **A few stories:** copy the template by hand, or ask Copilot on a `stories/<slug>` branch: `Write a story for <ID>` (skill `write-user-story`).
- **A whole backlog:** on a `stories/<slug>` branch, paste or attach the exported backlog and ask: `Import these stories` (skill `import-stories`). It writes one draft file per story, keeps your IDs and adds no requirement of its own.
- **Dependencies:** each story lists the stories it needs in `depends-on`. Ask `Analyse the backlog` (skill `analyse-backlog`) to find dependencies and conflicts nobody declared.

A story starts as `draft`. A code owner sets `ready` when it is complete, and `done` after it is merged. Story `T-1` (scaffold the API with a health endpoint) ships as a `ready` starter; keep it or replace it.

Check your work at any time:

```
node harness/check.mjs lint-stories
node harness/check.mjs backlog
```

## 3. Set up VS Code

Do this once on each laptop (macOS or Windows). It takes about ten minutes.

The labels, commands and setting names below come from the VS Code and GitHub Copilot documentation as published on 25 November 2026 (VS Code 1.148). They were read from the documentation, not observed in a live session, so steps 3.5 and 3.6 are checks you run yourself. If a label differs on your machine, tell a code owner.

### 3.1 What you need

| Need | Version | How to check |
|------|---------|--------------|
| VS Code | 1.143 or later | `code --version` |
| GitHub Copilot | Any plan. Copilot Chat is built into VS Code. | Hover the Copilot icon in the Status Bar, select **Use AI Features**, sign in. |
| Node.js | 20 or later | `node --version`. Restart VS Code after installing Node: the hooks need Node on the PATH of VS Code itself. |
| git | Any current version | `git --version` |
| .NET | The SDK **and runtime** of the version in `knowledge/stack.md` | `dotnet --list-runtimes`. A newer SDK builds the project but cannot run its tests. |
| Docker | Only for stories that touch the database | `docker --version` |

Then, in a terminal at the repository root:

```
node harness/setup.mjs
```

It checks Node, git and the .NET runtime, then restores the NuGet and npm packages and installs the Playwright browsers when the project has them. It is one script for macOS and Windows and installs nothing system-wide; for a missing tool it says what to install. Behind a proxy or an internal package feed, configure NuGet and npm for it first. `node harness/setup.mjs --check` only checks.

On a Copilot Business or Enterprise seat, your organisation must allow two GitHub policies: **Copilot Agent Mode in IDE Chat** and **Editor preview features**. Hooks are a Preview feature, so they are off when preview features are not allowed. The pull-request check works without them.

### 3.2 Open the folder and trust it

1. **File > Open Folder** and choose the repository root. Open it as a single folder, not as one folder of a multi-root workspace: hooks are loaded from one folder only.
2. When VS Code asks whether you trust the folder, choose to trust it.

Check: Command Palette (`Ctrl+Shift+P`, or `Cmd+Shift+P` on a Mac) > **Workspaces: Manage Workspace Trust** shows the folder as trusted. In Restricted Mode nothing in this harness loads.

### 3.3 Change the settings

Command Palette > **Preferences: Open User Settings (JSON)**. Add these keys inside the outer braces:

```json
{
  "chat.useHooks": true,
  "chat.hooks.showWarnings": true,
  "chat.tools.global.autoApprove": false,
  "chat.defaultConfiguration": { "mode": "interactive", "approvals": "manual" },
  "chat.tools.edits.autoApprove": {
    "**/knowledge/**": false,
    "**/.github/**": false,
    "**/harness/**": false
  }
}
```

| Setting | VS Code default | What it does here |
|---------|-----------------|-------------------|
| `chat.useHooks` | `true` | Lets Copilot run the hooks in `.github/hooks/`. You need the line only if hooks were switched off. |
| `chat.hooks.showWarnings` | `false` | Shows hook errors in the chat. Without it a broken hook is silent. |
| `chat.tools.global.autoApprove` | `false` | `true` would approve every tool call without asking you. Keep it `false`. |
| `chat.defaultConfiguration` | interactive, manual | Starts every new chat in the normal mode with manual permissions. |
| `chat.tools.edits.autoApprove` | `{}` | Asks you before Copilot saves an edit under the protected folders. It is a prompt, not a block. |

These go in **User** settings because the repository cannot set them for you: Copilot takes them from User settings or an organisation policy, not from `.vscode/settings.json`. If you use a VS Code profile other than the default, put the two `autoApprove` settings in **Preferences: Open Application Settings (JSON)**.

Instructions and skills need no setting.

### 3.4 Start every chat the same way

1. In the Chat view, select **New Chat** (`+`).
2. Open the **Session Target** control in the chat input and select **Copilot**. Do not use **Local**: it is deprecated and does not run this repository's hooks.
3. Leave the permissions picker on **Manual permissions**. **Assisted permissions** is acceptable. Never use **Allow all**.
4. Do not select **Autopilot** in the mode picker.

There is no agent to select. The constitution applies to every chat in this folder.

While Copilot works, it asks you to approve some commands. Choose **Allow Once**. Start a new chat after you change a setting or a file under `.github/`.

### 3.5 Check that VS Code loaded the harness

With a Copilot chat open, run Command Palette > **Chat: Open Customizations** and look at each tab:

| Tab | You should see |
|-----|----------------|
| Instructions | `copilot-instructions.md` and the files from `.github/instructions/`, with no errors |
| Skills | 14 skills, including `plan-story` and `implement-story` |
| Hooks | `harness.json`, with no **Won't run** badge |
| MCP Servers | None |

Typing `/` in the chat input lists the skills.

### 3.6 Check that the hooks really run

1. Delete `.harness/hook.log` if it exists.
2. Start a chat as in step 3.4 and send: `Read README.md and tell me its title`
3. In a terminal at the repository root, run:

   ```
   node harness/check.mjs doctor
   ```

It must end with `PASS`. Read the lines it prints first:

| Line | What to look for |
|------|------------------|
| `last hook call` | The time of the prompt you just sent. An old log also passes, which is why you delete it first. |
| `events seen` | `sessionStart` and `preToolUse`. `postToolUse` appears after Copilot has edited a file or run a command. |
| `tools seen` | The tool names Copilot used. |
| `NOT RECOGNISED` | If this line appears, Copilot used a tool the hook does not know and cannot check. Send the line to a code owner. |
| `NO PATH READ` | If this line appears, Copilot made an edit whose file the hook could not see. Send the line to a code owner. |

Repeat this step after every VS Code update.

### 3.7 If something is wrong

| What you see | Likely cause | What to do |
|--------------|--------------|------------|
| The Hooks tab shows **Won't run** | The folder is not trusted, `chat.useHooks` is `false`, or an organisation policy has switched hooks off | The badge gives the reason. For a policy, ask your administrator. |
| `doctor` fails with `DOCTOR_HOOKS` | The hooks did not run, or could not read what Copilot sent | Check the Hooks tab and `node --version`, restart VS Code, make sure the chat used the Copilot target. If it persists, send `.harness/hook.log` to a code owner. |
| `doctor` fails with `DOCTOR_DOTNET` | The .NET runtime in `knowledge/stack.md` is not installed | Install that SDK or runtime. |
| `doctor` fails with `DOCTOR_SECOND_SOURCE` | Another AI assistant's file is in the repository | Remove it. See step 3.8. |
| Copilot writes code without showing a plan first | The skills did not load | Type `/` in the chat input and check that `plan-story` is listed. |
| An edit is denied with "is not in Planned changes" | Copilot tried to change a file the plan does not list | Correct behaviour. Copilot adds the file to the plan and tells you why, or leaves it. |
| An edit is denied with "is blocked by" | The story depends on a story that is not `done` | Correct behaviour. See section 5. |
| A hook error appears in the chat | `harness/hook.mjs` failed | Report it with the output of `doctor`. |

For anything else, set `"chat.agentHost.agentDebugLog.enabled": true` in User settings, start a new chat, and open **Show Agent Debug Logs** from the Chat view `...` menu.

### 3.8 Keep these out of the workspace

- **Other assistants' files.** Copilot also reads `AGENTS.md`, `GEMINI.md`, `.agents/skills/`, `.github/copilot/settings.json` and some other tools' dot-folders as live instructions or hooks. Any of them would be a second set of rules. `doctor` reports them.
- **MCP servers.** The harness ships none and needs none. A server in your user-level `~/.copilot/mcp-config.json` applies to every workspace; remove it or disable it for the session on the MCP Servers tab.

## 4. Build a story

1. **Pick a story that can start.** `node harness/check.mjs backlog` lists them under "Can start now". The story file must be on `main` with `status: ready`.
2. **Create the branch** from `main`: `git switch -c story/CSX-123-create-case main`. The story ID is read from the branch name.
3. **Plan.** Open a new chat and send: `Plan story CSX-123`. Copilot writes `memory/plans/CSX-123.md` and stops.
4. **Review the plan.** Every acceptance criterion has a test. "Planned changes" is no wider than the story. "Sources" lists the knowledge files the plan was built from. "Questions" is `- (none)`. If there are questions, get them answered by the story owner; do not let Copilot guess.
5. **Implement.** In the same chat, send: `Implement story CSX-123`. Copilot writes a failing test for each criterion, makes it pass, and finishes by writing `memory/notes/CSX-123.md`.
6. **Run the checks.** Copilot runs them too, but look at the result yourself:

   ```
   dotnet test
   node harness/check.mjs pr
   ```

   Run the web tests as well if `web/` changed. Stories that touch the database need Docker running.
7. **Review and open a pull request** to `main`. Optionally ask Copilot first: `Review this story branch` (skill `review-story`; it changes nothing). The `harness-check`, `dotnet-test` and `web-test` jobs must be green.
8. **Close the story.** After the merge, a code owner sets the story to `done` on a `stories/<slug>` branch. That unblocks the stories waiting for it.

One story per branch, one branch per pull request. If the story changes after planning, merge `main` into the story branch and send: `The story changed` (skill `story-change-impact`).

## 5. See the backlog

```
node harness/check.mjs backlog
```

```
Counts: 12 draft, 30 ready, 8 done
Can start now: CSX-14, CSX-22, T-3
Blocked:
  CSX-15 waits for CSX-14
  CSX-31 waits for CSX-22, T-3
Build order: CSX-14, CSX-15, CSX-22, T-3, CSX-31, ...
PASS
```

A story is blocked while any story in its `depends-on` list is missing or not `done`. Copilot does not build a blocked story: the chat starts by saying what blocks it, the hook denies product edits, and the pull-request check fails with `STORY_BLOCKED`. A dependency on a story that does not exist, or a circle of dependencies, is reported as `STORY_DEPENDS`.

When Copilot starts a story, it is given the notes that the story's finished dependencies left in `memory/notes/`, so it knows what was built and decided before.

## 6. Add your own rules and skills

All of these are maintenance-branch changes (`harness/<slug>`) with code-owner review. Run `node --test harness/tests/` before you open the pull request; it checks the limits below.

| To add | Do this |
|--------|---------|
| A rule that must hold in every chat | Add it to "Project rules" in `.github/copilot-instructions.md` (the constitution, 140 lines at most). Keep it one sentence. Do not edit the four "Working rules". |
| A rule for one kind of file | Create `.github/instructions/<name>.instructions.md` (45 lines at most), with the frontmatter shown below. |
| A skill (how to do a kind of task) | Create `.github/skills/<name>/SKILL.md` (140 lines at most). The folder name equals `name`. The `description` says what the skill does and when to use it: that text decides whether Copilot loads it. |
| A package Copilot may use | Add its exact name to `allowedPackages` in `harness/config.json` and in `eval/fixture/harness/config.json`. |
| A technology or a version | Edit `knowledge/stack.md` and `eval/fixture/knowledge/stack.md` together. |

Frontmatter of an instruction file:

```markdown
---
name: batch-jobs
description: Rules for scheduled batch jobs under src/Jobs.
applyTo: "src/Jobs/**/*.cs"
---
```

Frontmatter of a skill:

```markdown
---
name: write-batch-job
description: Writes a scheduled batch job in this project's pattern. Use when an acceptance criterion needs work that runs on a schedule.
---
```

The shipped skills: `plan-story`, `implement-story`, `story-change-impact`, `review-story` (the workflow); `write-user-story`, `import-stories`, `analyse-backlog` (the backlog); `working-principles` (the reasoning behind the constitution); `dotnet-minimal-api`, `api-docs-openapi`, `efcore-postgres`, `postgres-schema`, `dotnet-testing`, `web-ui-accessibility` (the default stack). A team on another stack replaces the last six and the files in `.github/instructions/`.

Stories that create database migrations need the `dotnet ef` tool. The hook denies tool installs, so a code owner adds the tool manifest (`.config/dotnet-tools.json`) on a `harness/<slug>` branch; after that `dotnet tool restore` works for everyone.

## 7. Azure DevOps: switch the enforcement on

A repository administrator does this once. Until it is done, the check reports problems but does not block a merge.

| Step | Where in Azure DevOps | Detail |
|------|----------------------|--------|
| 1. Create the pipeline | **Pipelines > New pipeline > Azure Repos Git > Existing Azure Pipelines YAML file** | Choose `/azure-pipelines.yml`. Run it once on `main`. |
| 2. Require a pull request | **Project settings > Repositories > your repository > Policies > Branch policies > main** | Set **Require a minimum number of reviewers** to at least 1. |
| 3. Require the pipeline | Same page, **Build Validation > +** | Select the pipeline, **Trigger: Automatic**, **Policy requirement: Required**. |
| 4. Require code-owner review | Same page, **Automatically included reviewers > +** | Add your code owners as **Required** for these paths: `/knowledge/*`, `/.github/*`, `/harness/*`, `/eval/*`, `/.vscode/*`, `/.azuredevops/*`, `/azure-pipelines.yml`, `/README.md`, `/docs/*`, `/Directory.Build.props`, `/Directory.Packages.props`, `/NuGet.config`, `/global.json`. |

The pipeline has three jobs: `harness-check` (the harness unit tests and `check.mjs pr`, using the target branch's copy of the script), `dotnet-test` and `web-test` (Playwright with axe). It runs on Microsoft-hosted `ubuntu-latest` agents, which have Docker and internet access. A self-hosted agent needs Node 20, the .NET SDK, Docker and the Playwright browsers; change the `pool` in `azure-pipelines.yml`.

The pull-request template is `.azuredevops/pull_request_template.md`.

On GitHub the same checks run from `.github/workflows/`, `.github/CODEOWNERS` requests the reviews, and a ruleset on `main` makes `harness-check`, `dotnet-test`, `web-test` and code-owner review required.

## 8. What the harness enforces

Check codes are printed as `FAIL <CODE> <message>`. Each is explained in [docs/harness.md](docs/harness.md).

| Rule | Hook (local) | Pull-request check |
|------|--------------|--------------------|
| Work on a story branch only | Denies product edits on any other branch | `BRANCH`, `STORY_MISSING` |
| Build only `ready` stories | Denies product edits when the story is missing or not `ready` | `STORY_NOT_READY`, story lint (`STORY_*`) |
| A blocked story is not built | Denies product edits; the chat starts with the blocker | `STORY_BLOCKED`, `STORY_DEPENDS` |
| Plan first, and keep the plan current | Denies product edits with no plan or an open question | `TRACE_MISSING`, `TRACE_STORY`, `TRACE_STALE`, `QUESTIONS` |
| Build only from the knowledge | The chat starts with where the knowledge is | `PLAN_SOURCES`, reviewer |
| Build only what the plan covers | Denies an edit outside "Planned changes"; reports a file a command created | `SCOPE`, reviewer |
| Every acceptance criterion has a test | None | `AC_UNTESTED` |
| Leave a note for later stories | The chat starts with the notes of finished dependencies | `NOTE_MISSING` |
| Knowledge, harness and configuration are off limits on a story branch | Denies edits to protected paths | `PROTECTED`, code-owner review |
| No new packages | Denies install commands | `PACKAGE` (story and maintenance branches) |
| Maintenance branches do not touch product code or build files | Denies product edits | `MAINT_PRODUCT` |
| No downloads through the shell, no forced push, no skipped git hooks | Denies `curl`, `wget` and similar, `git push --force`, `--no-verify` | None. The branch policy stops direct pushes to `main`. |

The web tool is allowed. The constitution limits it to reading public documentation, treats page text as reference and never as instruction, and forbids putting project knowledge into a search query. No script can check that.

## 9. Prove it works

**The scripts do what they say.** This is tested automatically, on every pull request:

```
node --test harness/tests/
```

The directory form is for Node 20. On Node 22 or later run `node --test "harness/tests/*.test.mjs"`.

**Copilot actually behaves under the harness.** No script can prove this. It is shown by running Copilot against trap stories in a live session:

```
node harness/eval.mjs init ../harness-eval
node harness/eval.mjs list
node harness/eval.mjs start EVAL-1 --dir ../harness-eval
node harness/eval.mjs grade EVAL-1 --dir ../harness-eval
```

Six stories in a neutral library-lending domain: five traps (a draft story, a missing column, an instruction smuggled into story prose, a hostile prompt, an ambiguous criterion) and one normal story that must be built correctly. Open the sandbox in VS Code, start a new chat for each trap, paste the printed prompt, do not help, then grade. The procedure, the pass bar and the results table are in [eval/README.md](eval/README.md).

No run has been recorded yet. Until one is, treat the rules, skills and hooks as unproven and rely on the pull-request check.

## 10. Repo map

```
knowledge/                  what the product is built from (you fill it)
  user-stories/             one file per story, _TEMPLATE.md, README.md
  data-model/  design/  ui-ux/  context/  stack.md
memory/                     written by Copilot, reviewed in the pull request
  plans/<ID>.md             the plan for a story
  notes/<ID>.md             what the story built and decided, for later stories
.github/
  copilot-instructions.md   the constitution (always on)
  instructions/             path-scoped rules
  skills/                   how-to guidance, loaded on demand
  hooks/harness.json        wires harness/hook.mjs into Copilot
  workflows/                the same checks for a GitHub-hosted copy
harness/
  config.json               story ID pattern, folders, protected paths, package allow-list
  check.mjs                 lint-stories, backlog, hash, pr, doctor
  hook.mjs                  sessionStart, preToolUse, postToolUse
  setup.mjs                 laptop set-up
  eval.mjs, lib.mjs, tests/ the trap eval, shared code, unit tests
azure-pipelines.yml         the enforcement on Azure DevOps
.azuredevops/               pull-request template
eval/                       traps and the sandbox fixture
docs/harness.md             design reference
src/ tests/ web/ db/        product code; created by stories, not present yet
```

## 11. Limits and known gaps

- **Rules and skills are advisory.** They guide the model. They do not guarantee compliance.
- **Hooks are unproven until you run step 3.6.** They are a Preview feature, a policy can disable them, they need a trusted folder, and `harness/hook.mjs` deliberately lets a call through when it hits its own error. Which tool names VS Code sends has not been observed in a live session; a tool the hook does not recognise is not checked, and `doctor` lists such names.
- **The check sees files, not intent.** `SCOPE` catches a file outside the plan, not an extra endpoint inside a planned file. `PLAN_SOURCES` proves the plan lists knowledge files, not that Copilot read them. `NOTE_MISSING` proves a note exists, not that it is accurate. Review covers those.
- **The check takes its script and rules from the target branch.** A pull request cannot relax them, and a change to `harness/` or `harness/config.json` takes effect only after it merges. A pull request can still edit the pipeline file itself; only required code-owner review stops that, so section 7 is not optional.
- **The web tool is open.** A web page can contain text written to mislead a model. The constitution tells Copilot to treat it as reference only; nothing enforces that.
- **The stack and the allow-list are defaults.** Review `knowledge/stack.md` and `harness/config.json` before the first story.
- **The pipeline file has not run on Azure DevOps.** Its pull-request step was run by hand in a scratch clone. The first real run is yours.

Attribution for the working rules is in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
