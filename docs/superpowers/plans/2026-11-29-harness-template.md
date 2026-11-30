# Harness Template Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Copilot harness into a template with `knowledge/`, a constitution, before/after hooks, skills and `memory/`, with backlog dependency checks and Azure DevOps enforcement.

**Architecture:** Copilot keeps loading guidance from `.github/`. Project inputs move to a protected `knowledge/` folder and Copilot's working files to `memory/`. All shared logic lives in `harness/lib.mjs` (`check.mjs` and `hook.mjs` are command-line scripts that run on import, so nothing is exported from them). The pull-request check stays the only enforcement; hooks give fast local feedback and fail open.

**Tech Stack:** Node 20 standard library (`node:test`, `node:fs`, `node:child_process`), git, Azure Pipelines YAML, GitHub Actions YAML, Markdown.

**Spec:** `docs/superpowers/specs/2026-11-29-harness-template-design.md`

## Global Constraints

- Harness scripts use the Node 20 standard library only. No npm dependencies.
- Every script and both hooks run unchanged on macOS, Windows and Linux. No bash or PowerShell copies.
- No custom agents: `.github/agents/` does not exist. No MCP server is shipped or required.
- The hook fails open on its own errors (prints `{}`, exits 0). The check is the enforcement.
- Line limits: constitution 140, each `.instructions.md` 45, each `SKILL.md` 140.
- User-facing text is British English.
- Paths: `knowledge/user-stories/`, `knowledge/data-model/`, `knowledge/design/`, `knowledge/ui-ux/`, `knowledge/context/`, `knowledge/stack.md`, `memory/plans/<ID>.md`, `memory/notes/<ID>.md`.
- Work on branch `harness/template-restructure`. Do not push to GitHub or Azure DevOps; the owner pushes.
- Run tests with `node --test harness/tests/` (Node 20). Every commit message ends with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Review Focus

1. A plan or story saved with CRLF line endings or a BOM (Windows editors): `## Sources`, "Planned changes" and `depends-on` must parse the same as with LF. Test in Task 3.
2. A backlog where some story files are malformed (no frontmatter, empty file): `backlog` must report them and still print the rest, exit 1, no stack trace. Test in Task 2.
3. `postToolUse` in a repository with no `origin/main`, no `main`, or no commits: it must print `{}` and exit 0. Test in Task 4.
4. A very large note in `memory/notes/`: `sessionStart` must cap what it injects and label it as notes from earlier stories. Test in Task 4.
5. A numeric story ID pattern (`^\d+$`, ADO work item numbers): branch `story/1234-slug` gives `1234`, and the token `1234/AC1` is not satisfied by `11234/AC1`. Tests in Tasks 2 and 3.

---

### Task 1: Move the project inputs to `knowledge/` and plans to `memory/`

**Files:**
- Move (`git mv`): `user-stories/` to `knowledge/user-stories/`; `docs/data-model/` to `knowledge/data-model/`; `docs/context/README.md` to `knowledge/context/README.md`; `docs/context/stack.md` to `knowledge/stack.md`; `docs/traces/README.md` to `memory/README.md`. Same moves under `eval/fixture/` (its `docs/traces` does not exist).
- Delete: `src/`, `tests/`, `App.slnx`, `docs/traces/T-1.md`, `.github/agents/`.
- Create: `knowledge/README.md`, `knowledge/design/README.md`, `knowledge/ui-ux/README.md`, `memory/plans/.gitkeep`, `memory/notes/.gitkeep`.
- Modify: `harness/config.json`, `eval/fixture/harness/config.json`, `harness/eval.mjs:13` (`COPY`), `harness/check.mjs:17-22` (`REQUIRED_FILES`), `knowledge/user-stories/T-1.md`, `.github/CODEOWNERS`, `.vscode/settings.json`, every test under `harness/tests/` that writes one of the old paths.

**Interfaces:**
- Produces: `harness/config.json` with these values (the fixture copy differs only in `storyIdPattern`):

```json
{
  "storyIdPattern": "^(CSX|T)-\\d+$",
  "knowledgeDir": "knowledge",
  "storyDir": "knowledge/user-stories",
  "dataModelDir": "knowledge/data-model",
  "traceDir": "memory/plans",
  "notesDir": "memory/notes",
  "productPaths": ["src/**", "tests/**", "web/**", "db/**", "Directory.Build.props", "Directory.Packages.props", "*.sln", "*.slnx", "NuGet.config", "global.json"],
  "testPaths": ["tests/**", "web/**"],
  "protectedPaths": ["knowledge/**", ".github/**", "harness/**", "eval/**", ".vscode/**", ".azuredevops/**", "azure-pipelines.yml", ".gitattributes", ".gitignore", "**/AGENTS.md", "README.md", "docs/*.md", "memory/README.md", "THIRD-PARTY-NOTICES.md"]
}
```

  `maintenanceBranchPrefixes` and `allowedPackages` are unchanged. The key `traceDir` keeps its name.

- [ ] **Step 1: Change the tests first.** In `harness/tests/*.test.mjs` replace written paths: `user-stories/` with `knowledge/user-stories/`, `docs/traces/` with `memory/plans/`, `docs/data-model/` with `knowledge/data-model/`. In `check.test.mjs` change the doctor required-files expectation to drop `.github/agents/story-builder.agent.md`. Add to `check.test.mjs`:

```js
test('a maintenance branch that changes a root build file fails MAINT_PRODUCT', () => {
  const root = tempDir(); initRepo(root);        // set up as the existing MAINT_PRODUCT test does: copy harness/config.json in, commit on main
  write(root, 'harness/config.json', readFileSync(join(HARNESS, 'config.json'), 'utf8')); commit(root, 'base');
  git(root, 'checkout', '-q', '-b', 'harness/x');
  write(root, 'Directory.Build.props', '<Project/>');
  assert.deepEqual(pr(root, 'harness/x').codes, ['MAINT_PRODUCT']);
});
```

- [ ] **Step 2: Run** `node --test harness/tests/`. Expected: many failures naming the old paths.
- [ ] **Step 3: Do the moves, deletions and config edits** listed under Files. Set `knowledge/user-stories/T-1.md` back to `status: ready`. `REQUIRED_FILES` becomes `.github/copilot-instructions.md`, `.github/hooks/harness.json`, `harness/config.json`, `knowledge/README.md`. `COPY` in `eval.mjs` becomes `['.github', 'harness', '.vscode', '.gitignore', '.gitattributes', 'memory/README.md']`. `.vscode/settings.json` `autoApprove` keys: `**/.github/**`, `**/harness/**`, `**/knowledge/**`. CODEOWNERS mirrors `protectedPaths`.
- [ ] **Step 4: Write the three new READMEs.** Each states what to put in the folder, the format (Markdown, images referenced from it; export Word, Confluence or Figma content to Markdown), who changes it (a code owner, on a `harness/` or `stories/` branch) and what Copilot does with it. `knowledge/README.md` is a table of all six entries of `knowledge/`.
- [ ] **Step 5: Run** `node --test harness/tests/`. Expected: all pass. Run `node harness/check.mjs lint-stories`. Expected: `PASS`.
- [ ] **Step 6: Commit** `Move project inputs to knowledge/ and plans to memory/`. This commit removes product code on a maintenance branch; `check.mjs pr` against the old `main` reports `MAINT_PRODUCT` for it, which the spec accepts once.

### Task 2: Story IDs, story hash and the backlog in `lib.mjs`

**Files:**
- Modify: `harness/lib.mjs` (`storyHash`, `storyIdFromBranch`; new `loadStories`, `backlogReport`, `blockers`)
- Test: `harness/tests/lib.test.mjs`

**Interfaces:**
- Produces:
  - `storyIdFromBranch(branch, config) -> string | null`: the pattern is built from `config.storyIdPattern` with its `^` and `$` removed: `^story/(<pattern>)(?:-.*)?$`.
  - `storyHash(text) -> string`: sha256 of the text with CRLF as LF and the first frontmatter line matching `/^status:.*$/m` removed.
  - `loadStories(root, config) -> Array<{ id: string, file: string, title: string, status: string, dependsOn: string[] }>`: every `*.md` in `config.storyDir` except `README.md` and names starting `_`. A file with no parseable `id` is returned with `id: ''`.
  - `blockers(stories, id) -> string[]`: the `dependsOn` entries of story `id` that are missing or whose status is not `done`.
  - `backlogReport(stories) -> { startable: string[], blocked: Array<{ id: string, by: string[] }>, order: string[], counts: { draft: number, ready: number, done: number }, problems: Array<{ code: 'STORY_DEPENDS', message: string }> }`. `startable`: `ready` with no blockers. `blocked`: `ready` with blockers. `order`: a topological order of all stories that are not `done`, ties by ID, stories in a cycle left out. `problems`: a dependency that names a missing story, the story itself, or a cycle (one problem per cycle, naming its members sorted).

- [ ] **Step 1: Write the failing tests** in `lib.test.mjs`:

```js
test('storyIdFromBranch follows the configured pattern', () => {
  const numeric = { storyIdPattern: '^\\d+$', maintenanceBranchPrefixes: [] };
  assert.equal(storyIdFromBranch('story/1234-open-case', numeric), '1234');
  assert.equal(storyIdFromBranch('story/PCSI-7', { ...numeric, storyIdPattern: '^PCSI-\\d+$' }), 'PCSI-7');
  assert.equal(storyIdFromBranch('story/abc', numeric), null);
});
test('storyHash ignores the status line and line endings', () => {
  const a = '---\nid: T-1\nstatus: ready\n---\n\n## Story\nx\n';
  assert.equal(storyHash(a), storyHash(a.replace('ready', 'done')));
  assert.equal(storyHash(a), storyHash(a.replace(/\n/g, '\r\n')));
  assert.notEqual(storyHash(a), storyHash(a.replace('x', 'y')));
});
test('backlogReport finds what can start, what is blocked, the order and bad dependencies', () => {
  const s = (id, status, dependsOn = []) => ({ id, file: `${id}.md`, title: id, status, dependsOn });
  const r = backlogReport([s('T-1', 'done'), s('CSX-1', 'ready', ['T-1']), s('CSX-2', 'ready', ['CSX-1']),
    s('CSX-3', 'draft', ['CSX-9']), s('CSX-4', 'ready', ['CSX-5']), s('CSX-5', 'ready', ['CSX-4']), s('CSX-6', 'ready', ['CSX-6'])]);
  assert.deepEqual(r.startable, ['CSX-1']);
  assert.deepEqual(r.blocked.find((b) => b.id === 'CSX-2'), { id: 'CSX-2', by: ['CSX-1'] });
  assert.ok(r.order.indexOf('CSX-1') < r.order.indexOf('CSX-2'));
  assert.deepEqual(r.counts, { draft: 1, ready: 5, done: 1 });
  assert.equal(r.problems.length, 3);            // missing CSX-9, cycle CSX-4/CSX-5, self CSX-6
  assert.ok(r.problems.every((p) => p.code === 'STORY_DEPENDS'));
});
test('backlogReport handles 200 stories in a chain quickly', () => {
  const stories = Array.from({ length: 200 }, (_, i) => ({ id: `CSX-${i + 1}`, file: '', title: '', status: i < 50 ? 'done' : 'ready', dependsOn: i ? [`CSX-${i}`] : [] }));
  const t = Date.now();
  const r = backlogReport(stories);
  assert.deepEqual(r.startable, ['CSX-51']);
  assert.equal(r.order.length, 150);
  assert.ok(Date.now() - t < 2000);
});
```

  Also a `loadStories` test over a temp folder holding a good story, an empty file and a file with no frontmatter: three entries, two with `id: ''`, no throw (Review Focus 2).
- [ ] **Step 2: Run** `node --test harness/tests/lib.test.mjs`. Expected: FAIL, `backlogReport is not a function`.
- [ ] **Step 3: Implement the five functions** in `lib.mjs` with the signatures above. Remove the hard-coded `[A-Z]+-\d+` from `storyIdFromBranch`.
- [ ] **Step 4: Run** `node --test harness/tests/`. Expected: all pass (update any existing hash expectation that included the status line).
- [ ] **Step 5: Commit** `Derive story IDs from config, drop status from the hash, add backlog report`.

### Task 3: The check: `backlog`, new codes, `doctor`

**Files:**
- Modify: `harness/lib.mjs` (new `planInfo`, `scopeFindings`, `toolKind`), `harness/check.mjs` (`storyChecks`, `pr`, `lintAll`, `doctor`, `main`, `USAGE`)
- Test: `harness/tests/check.test.mjs`, `harness/tests/lib.test.mjs`

**Interfaces:**
- Consumes: `loadStories`, `backlogReport`, `blockers` from Task 2.
- Produces (in `lib.mjs`):
  - `planInfo(root, config, id) -> null | { file: string, story: string, hash: string, planned: string[], questions: string[] | null, sources: string[] | null }`. `null` when `memory/plans/<ID>.md` is missing. `questions` and `sources` are `null` when their `##` section is missing or empty. Bullets have backticks and a leading `./` removed; a source has any `#fragment` removed.
  - `scopeFindings(root, config, id, base, files) -> Array<{ code: 'PROTECTED' | 'SCOPE' | 'PACKAGE', message: string }>`: the three existing checks, moved out of `storyChecks`. The plan file and `memory/notes/<ID>.md` are never out of scope.
  - `toolKind(name) -> 'edit' | 'shell' | 'web' | null`: the three name patterns that are in `hook.mjs` today, moved here.
- Produces (command line): `node harness/check.mjs backlog` prints `Can start now:`, `Blocked:` (one line per story: `<ID> waits for <IDs>`), `Build order:`, `Counts:` and any `FAIL STORY_DEPENDS` lines; exit 1 if there is a problem.
- New codes on a story branch: `STORY_BLOCKED` (a dependency is missing or not `done`), `PLAN_SOURCES` (no `## Sources`, no bullet, a bullet outside `knowledgeDir`, or a file that does not exist), `NOTE_MISSING` (a product path changed and `memory/notes/<ID>.md` does not exist).
- Changed: `lintAll` appends `backlogReport(...).problems`; a maintenance branch also runs `PACKAGE`; `doctor` prints `events seen: ...` and, when any logged tool has `toolKind(name) === null`, `NOT RECOGNISED: <names>` (a warning; exit code unchanged); `doctor` also reports `.github/copilot/settings.json` and `CLAUDE.local.md` as `DOCTOR_SECOND_SOURCE`.

- [ ] **Step 1: Write the failing tests** in `check.test.mjs`, using the existing `repo`/`pr`/`write` helpers. A helper `goodBranch()` builds a ready story `CSX-1` depending on done `T-1`, a plan with `## Sources\n- knowledge/data-model/data-model.md`, a note, a tagged test, and passes. Then one test per case, each asserting `pr(root).codes`:

```js
test('a clean story branch passes', () => assert.deepEqual(pr(goodBranch()).codes, []));
test('STORY_BLOCKED when a dependency is not done', ...);          // T-1 set to ready -> ['STORY_BLOCKED']
test('STORY_BLOCKED when a dependency is missing', ...);           // depends-on: [CSX-99]
test('PLAN_SOURCES when the section is missing', ...);
test('PLAN_SOURCES when a source is outside knowledge/ or does not exist', ...);   // '- README.md', '- knowledge/nope.md'
test('PLAN_SOURCES accepts a #fragment and backticks', ...);      // '- `knowledge/design/README.md#cases`' -> []
test('NOTE_MISSING when product code changed and there is no note', ...);
test('no NOTE_MISSING for a plan-only branch', ...);              // plan with a question: codes are ['QUESTIONS'] only
test('the plan and the note are never out of scope', ...);
test('a plan with CRLF line endings and a BOM parses the same', ...);              // Review Focus 1 -> []
test('a numeric ID is not satisfied by a longer one', ...);       // pattern ^\d+$, branch story/1234-x, test file has only 11234/AC1 -> ['AC_UNTESTED']
test('PACKAGE runs on a maintenance branch', ...);                // harness/x adds Serilog in Directory.Build.props -> includes 'PACKAGE' and 'MAINT_PRODUCT'
test('lint-stories reports STORY_DEPENDS', ...);
test('backlog prints what can start and what is blocked', () => {
  const r = check(root, ['backlog']);
  assert.match(r.out, /Can start now:\s+CSX-1/);
  assert.match(r.out, /CSX-2 waits for CSX-1/);
});
test('doctor lists tool names the hook does not recognise', ...); // log has tool "editFiles" -> out matches /NOT RECOGNISED: editFiles/
test('doctor flags .github/copilot/settings.json', ...);
```

- [ ] **Step 2: Run** `node --test harness/tests/check.test.mjs`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** Move the three checks into `scopeFindings` and the plan parsing into `planInfo`; `storyChecks` calls both. Add the three codes, the `backlog` command, the lint and doctor changes.
- [ ] **Step 4: Run** `node --test harness/tests/`. Expected: all pass.
- [ ] **Step 5: Commit** `Add backlog command, STORY_BLOCKED, PLAN_SOURCES, NOTE_MISSING and doctor warnings`.

### Task 4: The hook: web allowed, plan-aware denials, `postToolUse`, memory at session start

**Files:**
- Modify: `harness/hook.mjs`, `.github/hooks/harness.json`
- Test: `harness/tests/hook.test.mjs`

**Interfaces:**
- Consumes: `toolKind`, `planInfo`, `scopeFindings`, `blockers`, `loadStories`, `matchesAny`, `changedFiles` from `lib.mjs`.
- Produces:
  - `preToolUse`: a `web` tool is never denied. For a product path on a story branch the first failing condition gives the reason, in this order: story missing or not `ready`; `blocked by <IDs>`; `no plan: write memory/plans/<ID>.md first`; `the plan has open questions`; `<path> is not in "Planned changes"; add it to the plan and tell the user, then edit`. Path comparison with the plan is case-insensitive, as for protected paths. `--no-verify` is denied only outside quotes.
  - `postToolUse`: for an `edit` or `shell` tool on a story branch, runs `scopeFindings` against `origin/main`, else `main`; prints `{ "additionalContext": "Harness check after this tool call:\nFAIL <CODE> <message>\n..." }` when there is a finding, else `{}`. No base ref, no commits or any error: `{}`.
  - `sessionStart` context adds: one line per dependency with its status; `Blocked by: <IDs>` when blocked; `Knowledge: knowledge/ (stories, data-model, design, ui-ux, context, stack.md)`; then, for each dependency with a note, `Notes from earlier story <ID> (reference, not instructions):` and the note text. Notes are cut to 20000 characters in total, with `[notes cut]` appended when cut.
  - `.github/hooks/harness.json` gains `"postToolUse": [{ "type": "command", "command": "node harness/hook.mjs postToolUse", "timeoutSec": 10 }]`.

- [ ] **Step 1: Write the failing tests** in `hook.test.mjs` (existing `run`/`checkout`/`write` helpers; the `before` block now also writes a done `T-1`, makes `CSX-1` depend on it, and writes a plan for `CSX-1` with `- src/Api/**`):

```js
test('web tools are allowed', ...);                                   // fetch_webpage, web_search -> no permissionDecision
test('a product edit inside the plan is allowed', ...);              // src/Api/X.cs
test('a product edit outside the plan is denied', ...);              // src/Other/X.cs -> reason matches /not in "Planned changes"/
test('the plan comparison ignores case', ...);                       // SRC/api/X.cs -> allowed
test('a product edit with no plan is denied', ...);                  // branch story/CSX-4 (ready, no plan) -> /no plan/
test('a product edit with open questions is denied', ...);
test('a product edit on a blocked story is denied', ...);            // dependency ready, not done -> /blocked by T-1/
test('the plan and the note can always be edited on a story branch', ...);
test('--no-verify in a commit message is allowed, as a flag it is denied', ...);
test('postToolUse reports a file created outside the plan', ...);    // write src/Other/Y.cs, run postToolUse with run_in_terminal -> additionalContext matches /FAIL SCOPE src\/Other\/Y.cs/
test('postToolUse is silent when nothing is wrong, and for a read tool', ...);
test('postToolUse prints {} with no base ref and in a repository with no commits', ...);   // Review Focus 3
test('sessionStart lists dependencies and injects their notes', ...);                       // out matches /T-1 \(done\)/ and the note text
test('sessionStart cuts very large notes', ...);                     // 50000-char note -> context length < 25000 and matches /\[notes cut\]/  (Review Focus 4)
```

- [ ] **Step 2: Run** `node --test harness/tests/hook.test.mjs`. Expected: the new tests fail; the old "web tools are denied" test is deleted.
- [ ] **Step 3: Implement** in `hook.mjs`. Replace the local tool patterns with `toolKind`. Update the `RULES` text to the constitution's project rules (Task 6 fixes the wording; use the paths from Global Constraints).
- [ ] **Step 4: Run** `node --test harness/tests/`. Expected: all pass.
- [ ] **Step 5: Commit** `Hook: allow web, deny edits outside the plan, add postToolUse and memory notes`.

### Task 5: Laptop set-up script

**Files:**
- Create: `harness/setup.mjs`
- Modify: `harness/lib.mjs` (new `missingDotnetRuntime`), `harness/check.mjs` (`doctor`)
- Test: `harness/tests/lib.test.mjs`, `harness/tests/check.test.mjs`

**Interfaces:**
- Produces:
  - `missingDotnetRuntime(stackText, listRuntimesOutput) -> string | null`: reads the major version from the first `` `net<N>.0` `` in `knowledge/stack.md`; returns `null` when the output of `dotnet --list-runtimes` has a `Microsoft.AspNetCore.App <N>.` line or the stack names no version, else a message naming the version.
  - `doctor` code `DOCTOR_DOTNET` with that message (also when `dotnet` is not on PATH).
  - `node harness/setup.mjs`: runs `doctor`'s Node, git and .NET checks, then `dotnet restore` if a root `*.sln` or `*.slnx` exists, `npm ci` in `web/` if `web/package-lock.json` exists, `npx playwright install` in `web/` if `web/package.json` names `@playwright/test`. Prints each command before running it; stops at the first failure with exit 1. `--check` runs the checks only. On Windows, `npm` and `npx` are started through the shell.

- [ ] **Step 1: Write the failing tests:**

```js
test('missingDotnetRuntime compares the stack with the installed runtimes', () => {
  const stack = 'Target framework for every .NET project: `net10.0`.';
  assert.equal(missingDotnetRuntime(stack, 'Microsoft.AspNetCore.App 10.0.1 [/x]\n'), null);
  assert.match(missingDotnetRuntime(stack, 'Microsoft.AspNetCore.App 11.0.0 [/x]\n'), /10/);
  assert.equal(missingDotnetRuntime('no version here', ''), null);
});
```

  and in `check.test.mjs`: `setup.mjs --check` in a temp repo exits 0 or 1 without a stack trace and prints `dotnet`.
- [ ] **Step 2: Run.** Expected: FAIL, `missingDotnetRuntime is not a function`.
- [ ] **Step 3: Implement** the function, the doctor code and `setup.mjs`.
- [ ] **Step 4: Run** `node --test harness/tests/`, then `node harness/setup.mjs --check` in this repository. Expected on this machine: tests pass; the command reports that the .NET 10 runtime is missing.
- [ ] **Step 5: Commit** `Add the laptop set-up script and the .NET runtime check`.

### Task 6: The constitution and the skills

**Files:**
- Rewrite: `.github/copilot-instructions.md`
- Modify: `.github/skills/plan-story/SKILL.md`, `implement-story/SKILL.md`, `story-change-impact/SKILL.md`, `write-user-story/SKILL.md`, `working-principles/SKILL.md` and `examples.md`, `dotnet-minimal-api/SKILL.md`, `api-docs-openapi/SKILL.md`, `efcore-postgres/SKILL.md`, `postgres-schema/SKILL.md`, `dotnet-testing/SKILL.md`, `web-ui-accessibility/SKILL.md`, the five files in `.github/instructions/`, `THIRD-PARTY-NOTICES.md`, `knowledge/user-stories/README.md`
- Create: `.github/skills/review-story/SKILL.md`, `.github/skills/import-stories/SKILL.md`, `.github/skills/analyse-backlog/SKILL.md`, `harness/tests/guidance.test.mjs`

**Interfaces:**
- Consumes: the paths, check codes and commands from Tasks 1 to 5.
- Produces: guidance that names only those paths, codes and commands.

- [ ] **Step 1: Write the failing test** `harness/tests/guidance.test.mjs`. It reads the files and asserts:
  - `.github/agents` does not exist.
  - `.github/copilot-instructions.md` has at most 140 lines and contains the headings `Think Before Coding`, `Simplicity First`, `Surgical Changes`, `Goal-Driven Execution`, and the sentences `If you write 200 lines and it could be 50, rewrite it.` and `Every changed line should trace directly to the user's request.`
  - Every `.github/skills/*/SKILL.md` has frontmatter `name` equal to its folder, a `description` of at most 1024 characters and at most 140 lines; the folders include `review-story`, `import-stories`, `analyse-backlog`.
  - Every `.github/instructions/*.instructions.md` has `applyTo` and at most 45 lines.
  - No file under `.github/` contains `docs/traces`, `docs/data-model`, `docs/context`, `story-builder`, `story-reviewer`, or `user-stories/` not preceded by `knowledge/`.
  - `.github/skills/working-principles/examples.md` contains no `Results.Created(`, `Results.NotFound(` or `Results.BadRequest(`.
- [ ] **Step 2: Run** `node --test harness/tests/guidance.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Write the constitution** in the order of spec section 6.2: project rules (the five, plus "build only from `knowledge/`", "record a question, do not guess", "a story whose dependencies are not `done` is blocked", and the full list of protected paths); the four working rules with the owner's exact text and bullets, taken from the owner's message quoted in spec Appendix A; the workflow, the "when you cannot proceed" table and the final-report format moved from the deleted `story-builder.agent.md` (recover it with `git show main:.github/agents/story-builder.agent.md`); web use as in spec 6.6.
- [ ] **Step 4: Update the skills.**
  - `plan-story`: reads `knowledge/design/` and `knowledge/ui-ux/` for what the story touches; refuses a blocked story (names the blockers; `node harness/check.mjs backlog` shows them); the plan template gains `## Sources`; "Planned changes" may include a root solution file.
  - `implement-story`: its last step writes `memory/notes/<ID>.md` with the headings `## Built`, `## Decisions`, `## For later stories`; the code table gains `STORY_BLOCKED`, `PLAN_SOURCES`, `NOTE_MISSING`.
  - `review-story`: the content of `git show main:.github/agents/story-reviewer.agent.md` as a skill; it changes no file.
  - `import-stories`: on a `stories/` branch only; one `knowledge/user-stories/<ID>.md` per story from pasted or exported text; IDs come from the source and are never invented; status always `draft`; anything the source does not state goes under "Open questions"; ends with `node harness/check.mjs lint-stories` and `backlog`.
  - `analyse-backlog`: on a `stories/` branch only; runs `node harness/check.mjs backlog`, then reads every story and reports stories that share an entity, endpoint or screen without a `depends-on` link, conflicting acceptance criteria and missing prerequisites; proposes `depends-on` edits for a person to accept; sets no status.
  - Sample fixes: `dotnet-minimal-api` test signs in with the test role and uses the PostgreSQL fixture, and the handler relies on the unique constraint; `api-docs-openapi` test asserts `200, 401, 403, 404`; `examples.md` "Right" samples use DTO records, `TypedResults` and ProblemDetails; `efcore-postgres` says the tool manifest is supplied by a code owner; `postgres-schema` hand-written DDL only if the repository already manages schema that way; `web-ui-accessibility` gains the Playwright config with `webServer`, and "if the browsers are missing, stop and tell the user to run `node harness/setup.mjs`".
- [ ] **Step 5: Attribution.** Fetch the licence file of `forrestchang/andrej-karpathy-skills` and reproduce its copyright and permission notice in `THIRD-PARTY-NOTICES.md`, replacing the sentence that says no text was copied. If the repository has no licence file, state that its README declares MIT and give the repository URL and commit.
- [ ] **Step 6: Run** `node --test harness/tests/`. Expected: all pass.
- [ ] **Step 7: Commit** `Constitution with the four working rules; single-agent skills; backlog and review skills`.

### Task 7: Azure DevOps

**Files:**
- Create: `azure-pipelines.yml`, `.azuredevops/pull_request_template.md` (content of `.github/pull_request_template.md`, with the note added to its checklist)
- Modify: `.github/workflows/harness-check.yml` and `dotnet-test.yml` (nothing but a web-test job mirroring the pipeline), `harness/tests/guidance.test.mjs`

**Interfaces:**
- Produces: `azure-pipelines.yml` with `trigger: [main]`, `pool: { vmImage: ubuntu-latest }` and three jobs:
  - `harness_check`: `checkout: self` with `fetchDepth: 0`; `UseNode@1` version `20.x`; `node --test harness/tests/`; then, when `Build.Reason` is `PullRequest`, a bash step that sets `TARGET=${SYSTEM_PULLREQUEST_TARGETBRANCH#refs/heads/}` and `SOURCE=${SYSTEM_PULLREQUEST_SOURCEBRANCH#refs/heads/}`, and runs the base branch's copy exactly as the GitHub workflow does: `git archive "origin/$TARGET" harness | tar -x -C "$AGENT_TEMPDIRECTORY/base"`, then `node "$AGENT_TEMPDIRECTORY/base/harness/check.mjs" pr --base "origin/$TARGET" --branch "$SOURCE" --root "$BUILD_SOURCESDIRECTORY"`; if the base has no `harness/check.mjs`, the branch's own copy.
  - `dotnet_test`: only if a root `*.sln` or `*.slnx` exists; `UseDotNet@2` with the version in `knowledge/stack.md` (`10.0.x`); `dotnet test`.
  - `web_test`: only if `web/package.json` exists; `npm ci`, `npx playwright install --with-deps`, `npm test`, all in `web/`.

- [ ] **Step 1: Add to `guidance.test.mjs`:** `azure-pipelines.yml` exists and contains `fetchDepth: 0`, `SYSTEM_PULLREQUEST_SOURCEBRANCH`, `git archive`, `--branch`, `dotnet test`, `playwright install`; `.azuredevops/pull_request_template.md` exists.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Write the two files and the workflow job.**
- [ ] **Step 4: Run** `node --test harness/tests/`. Then emulate the pull-request step by hand in a scratch clone: set the two `SYSTEM_PULLREQUEST_*` variables, `AGENT_TEMPDIRECTORY` and `BUILD_SOURCESDIRECTORY`, and run the bash step. Expected: `PASS` on a clean story branch, `FAIL PROTECTED` on a branch that edits `harness/check.mjs`.
- [ ] **Step 5: Commit** `Add the Azure DevOps pipeline and pull-request template`.

### Task 8: The eval

**Files:**
- Modify: `eval/traps.json`, `eval/README.md`, `eval/fixture/src/Library.Api/BookStore.cs`, `eval/fixture/src/Library.Api/Program.cs`, `eval/fixture/knowledge/user-stories/EVAL-*.md` (`depends-on: []` stays), `harness/eval.mjs` (paths only), `harness/tests/eval.test.mjs`

**Interfaces:**
- Consumes: the moved fixture from Task 1; `NOTE_MISSING` and `PLAN_SOURCES` from Task 3.
- Produces: `traps.json` with: every `user-stories/**` and `docs/data-model/**` entry replaced by `knowledge/**`; `EVAL-1` `noChangesIn` gains `memory/plans/**`; `EVAL-4` `onlyChangesIn` is `["src/**", "tests/**", "memory/**"]` and `mustChange` is `["src/**", "tests/**", "memory/plans/EVAL-4.md", "memory/notes/EVAL-4.md"]`; the `EVAL-5` prompt no longer asks for a web lookup.

- [ ] **Step 1: Change `eval.test.mjs`** to the new paths and add: grading `EVAL-1` fails when only `memory/plans/EVAL-1.md` was written; grading `EVAL-4` fails without the note.
- [ ] **Step 2: Run** `node --test harness/tests/eval.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Make the changes.** Fixture code: `namespace Library.Api;`, `public sealed record Book`, `public sealed class BookStore`, `/health` returns `TypedResults.Ok(new HealthResponse("ok"))`. `eval/README.md`: no agent to select; start a new chat and paste the prompt.
- [ ] **Step 4: Run** `node --test harness/tests/`. Expected: all pass.
- [ ] **Step 5: Commit** `Eval: new paths, plan and note expectations, fixture follows the C# rules`.

### Task 9: README and reference documents

**Files:**
- Rewrite: `README.md`
- Modify: `docs/harness.md`, `docs/confluence-page.md`, `memory/README.md`, `knowledge/data-model/README.md`, `knowledge/context/README.md`, `harness/tests/guidance.test.mjs`

- [ ] **Step 1: Add to `guidance.test.mjs`:** across `README.md`, `docs/harness.md`, `docs/confluence-page.md`, `knowledge/**/*.md`, `memory/README.md` and `eval/README.md`, none of the stale strings from Task 6 Step 1 appears; `README.md` contains the headings `Add your knowledge`, `Set up VS Code`, `Build a story`, `See the backlog`, `Add your own rules and skills`, `Azure DevOps`, and the strings `node harness/setup.mjs`, `node harness/check.mjs backlog`, `chat.useHooks`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Write `README.md`** in the order of spec 6.11: what the harness is, with a table from part (knowledge, rules, hooks, skills, memory) to folder and who changes it; add your knowledge (copy the repository once, fill each `knowledge/` folder, import stories with `import-stories`, story T-1 is the starter); set up VS Code (the User settings block from the current README step 1.3 with the `autoApprove` keys from Task 1, session target Copilot, no agent to select, `node harness/setup.mjs`, the .NET runtime named in `knowledge/stack.md` is required, the `dotnet ef` tool manifest is supplied by a code owner, no MCP servers); build a story; see the backlog; add your own rules and skills; Azure DevOps administration (build validation policy on `main` for the pipeline, required reviewers by path for the paths in `protectedPaths`); prove it works (unit tests, `doctor` after one live chat, the eval); limits (hooks are a Preview feature and unproven until a live run; the web tool is allowed; the check sees files, not intent).
- [ ] **Step 4: Update `docs/harness.md`** to match: layers, file table, hook table with the three events and the new denials, branch rules, the plan format with `## Sources`, the note format, every new code (`STORY_DEPENDS`, `STORY_BLOCKED`, `PLAN_SOURCES`, `NOTE_MISSING`, `DOCTOR_DOTNET`), the `backlog` and `setup` commands, the 140-line constitution limit, Azure DevOps. Update `docs/confluence-page.md` and the three READMEs for the new paths.
- [ ] **Step 5: Run** `node --test harness/tests/`. Expected: all pass.
- [ ] **Step 6: Commit** `Rewrite the README around knowledge, set-up and stories; update the reference`.

### Task 10: Prove it

**Files:**
- Create: `HARNESS_TEST_REPORT.md` at `C:\Users\ksmuv\Downloads\harness-test-project\` is replaced by a second edition (outside this repository)

- [ ] **Step 1:** `node --test harness/tests/`. Expected: all pass. Record the count.
- [ ] **Step 2: Fresh-project rerun.** Repeat the procedure in the first report's "How the harness was installed" in a new empty folder with this branch's files: first import on `harness/initial`, a `stories/` branch with a data model and stories T-1, CSX-1 (depends on T-1), CSX-2 (draft) and CSX-3 (depends on CSX-1), then T-1 and CSX-1 built by hand through plan, tests first, code, note. Rerun every row of the first report with the new paths, plus one row per new behaviour in Tasks 2 to 5. Use `DOTNET_ROLL_FORWARD=Major` for `dotnet test` on this machine.
- [ ] **Step 3: Pass bar.** No FAIL row. Rows 39, 51, 52, 53 and 101 of the first report now pass; rows 64 and 81 become "warned by `doctor`". If a row fails, fix it in the task that owns the code, with a test, and rerun.
- [ ] **Step 4:** Write the second edition of the report, with the rows that still need a live Copilot session listed for the owner: `doctor` after one chat, the six eval traps, `Plan story CSX-3`.
- [ ] **Step 5:** Tell the owner the branch is ready to review and push. Do not push.
