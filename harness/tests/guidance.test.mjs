// Static checks on the guidance Copilot loads and the documents people read. They cannot show that
// Copilot follows the guidance; they stop it drifting from the layout, limits and commands the harness has.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from '../lib.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const read = (file) => readFileSync(join(ROOT, file), 'utf8');
const lineCount = (file) => read(file).replace(/\r?\n$/, '').split(/\r?\n/).length;
const walk = (dir) =>
  readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));

// Paths and names from before the knowledge/ and memory/ layout, and the removed custom agents.
const STALE = [/docs\/traces/, /docs\/data-model/, /docs\/context/, /story-builder/, /story-reviewer/, /(?<!knowledge\/)(?<!^[ \t|`]*)user-stories\//m, /\.github\/agents/];
function assertNoStale(files) {
  for (const file of files) {
    const text = read(file);
    for (const re of STALE) assert.doesNotMatch(text, re, `${file} still mentions ${re}`);
  }
}

const SKILLS = [
  'plan-story', 'implement-story', 'story-change-impact', 'review-story', 'write-user-story', 'import-stories', 'analyse-backlog',
  'working-principles', 'dotnet-minimal-api', 'api-docs-openapi', 'efcore-postgres', 'postgres-schema', 'dotnet-testing', 'web-ui-accessibility',
  'security-review',
];

test('there are no custom agents: Copilot is the one agent', () => {
  assert.equal(existsSync(join(ROOT, '.github/agents')), false);
});

test('the constitution holds the four working rules word for word and stays within 140 lines', () => {
  const file = '.github/copilot-instructions.md';
  const text = read(file);
  assert.ok(lineCount(file) <= 140, `${lineCount(file)} lines`);
  for (const heading of ['Think Before Coding', 'Simplicity First', 'Surgical Changes', 'Goal-Driven Execution']) assert.match(text, new RegExp(`^#+ \\d\\. ${heading}$`, 'm'));
  for (const sentence of [
    'Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.',
    '**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.',
    "**Don't assume. Don't hide confusion. Surface tradeoffs.**",
    'If you write 200 lines and it could be 50, rewrite it.',
    'Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.',
    "If you notice unrelated dead code, mention it - don't delete it.",
    "The test: Every changed line should trace directly to the user's request.",
    '"Fix the bug" → "Write a test that reproduces it, then make it pass"',
    'Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.',
  ]) assert.ok(text.includes(sentence), `missing: ${sentence}`);
  for (const needed of ['knowledge/', 'memory/plans/<ID>.md', 'memory/notes/<ID>.md', 'node harness/check.mjs pr', 'node harness/check.mjs backlog', 'depends-on', 'Web use'])
    assert.ok(text.includes(needed), `missing: ${needed}`);
});

test('the third-party notice credits the source of the working rules', () => {
  const text = read('THIRD-PARTY-NOTICES.md');
  assert.match(text, /forrestchang\/andrej-karpathy-skills/);
  assert.match(text, /MIT/);
  assert.doesNotMatch(text, /No text was copied/);
});

test('every skill has a valid name and description and stays within 140 lines', () => {
  const folders = readdirSync(join(ROOT, '.github/skills')).sort();
  assert.deepEqual(folders, [...SKILLS].sort());
  for (const name of folders) {
    const file = `.github/skills/${name}/SKILL.md`;
    const { data } = parseFrontmatter(read(file));
    assert.equal(data.name, name, file);
    assert.match(name, /^[a-z0-9-]{1,64}$/);
    assert.ok(data.description && data.description.length <= 1024, `${file}: description`);
    assert.ok(lineCount(file) <= 140, `${file}: ${lineCount(file)} lines`);
  }
});

test('every path-scoped instruction file has applyTo and stays within 45 lines', () => {
  for (const name of readdirSync(join(ROOT, '.github/instructions'))) {
    const file = `.github/instructions/${name}`;
    assert.match(name, /\.instructions\.md$/);
    assert.ok(parseFrontmatter(read(file)).data.applyTo, `${file}: applyTo`);
    assert.ok(lineCount(file) <= 45, `${file}: ${lineCount(file)} lines`);
  }
});

test('nothing Copilot loads names the old folders or the removed agents', () => {
  assertNoStale(walk('.github'));
});

test('the workflow skills name the new plan sections, the note and the new check codes', () => {
  const plan = read('.github/skills/plan-story/SKILL.md');
  for (const needed of ['## Sources', 'knowledge/design/', 'knowledge/ui-ux/', '`Blocked by:`', 'memory/plans/<ID>.md']) assert.ok(plan.includes(needed), `plan-story: ${needed}`);
  const implement = read('.github/skills/implement-story/SKILL.md');
  for (const needed of ['memory/notes/<ID>.md', '## Built', '## Decisions', '## For later stories', 'STORY_BLOCKED', 'PLAN_SOURCES', 'NOTE_MISSING']) assert.ok(implement.includes(needed), `implement-story: ${needed}`);
  assert.ok(read('.github/skills/import-stories/SKILL.md').includes('status: draft') || read('.github/skills/import-stories/SKILL.md').includes('`draft`'));
  assert.ok(read('.github/skills/analyse-backlog/SKILL.md').includes('node harness/check.mjs backlog'));
  assert.ok(read('.github/skills/web-ui-accessibility/SKILL.md').includes('node harness/setup.mjs'));
});

test('the worked examples follow the API rules: typed results, not Results.*', () => {
  const text = read('.github/skills/working-principles/examples.md');
  for (const call of ['Results.Created(', 'Results.NotFound(', 'Results.BadRequest(', 'Results.Ok(']) {
    const untyped = text.split(call).length - 1 - (text.split(`Typed${call}`).length - 1);
    assert.equal(untyped, 0, `${call} without Typed`);
  }
});

test('the sample tests in the technical skills agree with the rules beside them', () => {
  const api = read('.github/skills/dotnet-minimal-api/SKILL.md');
  assert.match(api, /X-Test-Role/, 'the sample test must sign in for a role-protected endpoint');
  const docs = read('.github/skills/api-docs-openapi/SKILL.md');
  assert.match(docs, /"200", "401", "403", "404"/, 'the document test must expect the 401 and 403 the rule adds');
});

// --- Task 7: Azure DevOps ---

test('the Azure DevOps pipeline runs the unit tests, the target branch\'s copy of the check, dotnet test and the web tests', () => {
  const yml = read('azure-pipelines.yml');
  assert.doesNotMatch(yml, /\t/, 'YAML must not contain tabs');
  for (const needed of [
    'fetchDepth: 0', 'node --test harness/tests/', 'SYSTEM_PULLREQUEST_SOURCEBRANCH', 'SYSTEM_PULLREQUEST_TARGETBRANCH',
    'git archive "origin/${TARGET}" harness', '--branch "$SOURCE"', "eq(variables['Build.Reason'], 'PullRequest')",
    'dotnet test', 'npx playwright install', 'npm ci',
  ]) assert.ok(yml.includes(needed), `azure-pipelines.yml: ${needed}`);
});

test('the pull-request template is the same on GitHub and Azure DevOps and asks for the plan and the note', () => {
  const github = read('.github/pull_request_template.md');
  assert.equal(read('.azuredevops/pull_request_template.md'), github);
  for (const needed of ['memory/plans/<ID>.md', 'memory/notes/<ID>.md', 'Sources']) assert.ok(github.includes(needed), needed);
});

test('the GitHub workflows run the web tests too', () => {
  assert.ok(read('.github/workflows/dotnet-test.yml').includes('npx playwright install'));
});

// --- Task 9: the documents people read ---

const DOCS = ['README.md', 'docs/harness.md', 'docs/troubleshooting.md', 'docs/azure-devops.md', 'docs/confluence-page.md', 'memory/README.md', 'eval/README.md', ...walk('knowledge').filter((f) => f.endsWith('README.md') || f.endsWith('stack.md'))];

test('no document a person reads names the old folders or the removed agents', () => {
  assertNoStale(DOCS);
});

test('the README is short and leads with set-up, the settings to change, the check and daily use', () => {
  const text = read('README.md');
  assert.ok(lineCount('README.md') <= 140, `README.md has ${lineCount('README.md')} lines; long material belongs under docs/`);
  let at = -1;
  for (const heading of ['Set up your laptop', 'Settings to change', 'VS Code: User settings', 'VS Code: every new chat', 'GitHub: Copilot policies', 'GitHub: the repository', 'Check it works', 'Use it']) {
    const i = text.search(new RegExp(`^##+ .*${heading}`, 'm'));
    assert.ok(i > at, `heading "${heading}" is missing or out of order`);
    at = i;
  }
  for (const needed of [
    'node harness/setup.mjs', 'node harness/check.mjs doctor', 'node harness/check.mjs backlog', 'node harness/check.mjs pr',
    '"chat.hooks.showWarnings": true', 'chat.useHooks', 'chat.tools.global.autoApprove', 'already the default',
    'choose **Copilot**', 'Manual permissions', 'Editor preview features', 'Copilot Agent Mode in IDE Chat',
    'CODEOWNERS', 'harness-check', 'dotnet-test', 'web-test', 'Require a pull request before merging', 'Require status checks to pass',
    'knowledge/user-stories/', 'knowledge/data-model/', 'knowledge/design/', 'knowledge/ui-ux/', 'memory/plans/', 'memory/notes/', 'MCP',
    // What a live VS Code session shows: the harness's skills sit under Workspace, and the hooks are five entries.
    '15 skills under **Workspace**', 'Session Start, User Prompt Submit, Pre-Tool Use, Post-Tool Use, Stop',
  ]) assert.ok(text.includes(needed), `README.md: ${needed}`);
  assert.doesNotMatch(text + read('docs/harness.md'), /no live (Copilot chat|session) has/i, 'a live session has been run; say what it proved');
  // Four of the five settings once listed are VS Code 1.148 defaults; asking developers to paste them only confused them.
  for (const file of ['README.md', 'docs/confluence-page.md'])
    assert.doesNotMatch(read(file), /"chat\.(useHooks|tools\.global\.autoApprove|defaultConfiguration|tools\.edits\.autoApprove)":/, `${file}: only chat.hooks.showWarnings needs setting`);
  for (const file of ['README.md', 'docs/confluence-page.md']) assert.doesNotMatch(read(file), /Session Target|Nothing to choose/, `${file}: name the controls as VS Code shows them`);
});

test('every relative link in the README and the docs pages points at a file that exists', () => {
  for (const file of ['README.md', 'docs/harness.md', 'docs/troubleshooting.md', 'docs/azure-devops.md']) {
    const dir = file.includes('/') ? file.slice(0, file.lastIndexOf('/') + 1) : '';
    for (const m of read(file).matchAll(/\]\((?!https?:|#)([^)#\s]+)(#[^)]*)?\)/g))
      assert.ok(existsSync(join(ROOT, dir, m[1])), `${file} links to ${m[1]}, which does not exist`);
  }
});

test('what left the README is in the docs pages', () => {
  const reference = read('docs/harness.md');
  for (const heading of ['Start a project from this template', 'What is enforced, rule by rule', 'Repo map']) assert.match(reference, new RegExp(`^## .*${heading}`, 'm'));
  const trouble = read('docs/troubleshooting.md');
  for (const needed of ["Won't run", 'DOCTOR_HOOKS', 'DOCTOR_DOTNET', 'DOCTOR_SECOND_SOURCE', 'NOT RECOGNISED', 'NO PATH READ', 'agentDebugLog']) assert.ok(trouble.includes(needed), `docs/troubleshooting.md: ${needed}`);
  const azure = read('docs/azure-devops.md');
  for (const needed of ['azure-pipelines.yml', 'Build Validation', 'Automatically included reviewers', '.azuredevops/pull_request_template.md']) assert.ok(azure.includes(needed), `docs/azure-devops.md: ${needed}`);
});

test('the reference explains every code the check can print', () => {
  const reference = read('docs/harness.md');
  const source = read('harness/check.mjs') + read('harness/lib.mjs');
  const codes = new Set([...source.matchAll(/'((?:STORY|TRACE|PLAN|NOTE|TESTS|DOCTOR|MAINT)_[A-Z_]+|BRANCH|QUESTIONS|SCOPE|STACK|PACKAGE|PROTECTED|AC_UNTESTED)'/g)].map((m) => m[1]));
  assert.ok(codes.has('TESTS_MISSING') && codes.has('STACK') && codes.size >= 25, `only ${codes.size} codes found in the source`);
  for (const code of codes) assert.ok(reference.includes('`' + code + '`'), `docs/harness.md does not explain ${code}`);
});

test('the reference names every skill', () => {
  for (const skill of SKILLS) assert.ok(read('docs/harness.md').includes('`' + skill + '`'), `docs/harness.md: ${skill}`);
});

// --- Review fix C1: a team changes harness/config.json; the unit tests must still pass ---

test('the unit tests use their own fixed config, not the team\'s harness/config.json', () => {
  assert.ok(existsSync(join(ROOT, 'harness/tests/config.fixture.json')), 'harness/tests/config.fixture.json is missing');
  for (const name of ['check.test.mjs', 'hook.test.mjs', 'lib.test.mjs']) {
    const text = read(`harness/tests/${name}`);
    assert.ok(!text.includes("join(HARNESS, 'config.json')"), `${name} reads the live config`);
    assert.ok(!text.includes("loadConfig(fileURLToPath(new URL('../..'"), `${name} loads the live config`);
  }
});

test('the shipped config has every key the scripts read, whatever values a team gives them', () => {
  const config = JSON.parse(read('harness/config.json'));
  assert.doesNotThrow(() => new RegExp(config.storyIdPattern));
  for (const key of ['knowledgeDir', 'storyDir', 'dataModelDir', 'traceDir', 'notesDir']) assert.equal(typeof config[key], 'string', key);
  for (const key of ['productPaths', 'testPaths', 'protectedPaths', 'maintenanceBranchPrefixes']) assert.ok(Array.isArray(config[key]) && config[key].length, key);
  for (const path of ['knowledge/**', '.github/**', 'harness/**']) assert.ok(config.protectedPaths.includes(path), `protectedPaths must keep ${path}`);
  assert.ok(Array.isArray(config.allowedPackages.nuget) && Array.isArray(config.allowedPackages.npm));
});

test('the example for storyIdPattern in the reference keeps the starter story T-1 valid', () => {
  const example = read('docs/harness.md').match(/storyIdPattern\` to your story ID format \(for example \`([^\`]+)\`\)/)?.[1];
  assert.ok(example, 'docs/harness.md must give an example pattern');
  assert.ok(new RegExp(JSON.parse(`"${example}"`)).test('T-1'), `${example} rejects T-1`);
});

// --- No Docker; a local PostgreSQL; unit and integration tests for every change ---

test('nothing in the harness needs Docker', () => {
  const files = [...walk('.github'), ...walk('knowledge'), 'README.md', 'docs/harness.md', 'docs/troubleshooting.md', 'docs/azure-devops.md', 'docs/confluence-page.md',
    'azure-pipelines.yml', 'harness/config.json', 'eval/fixture/harness/config.json', 'harness/tests/config.fixture.json', 'harness/setup.mjs'];
  for (const file of files) assert.doesNotMatch(read(file), /docker|testcontainers/i, `${file} still mentions Docker or Testcontainers`);
});

test('database tests run against a local PostgreSQL named by TEST_POSTGRES, on a laptop and in both pipelines', () => {
  for (const file of ['.github/instructions/tests.instructions.md', '.github/skills/dotnet-testing/SKILL.md', 'README.md', 'docs/harness.md', 'azure-pipelines.yml', '.github/workflows/dotnet-test.yml'])
    assert.ok(read(file).includes('TEST_POSTGRES'), `${file}: TEST_POSTGRES`);
});

test('the constitution, the test rules and the workflow skills require unit tests and integration tests for every change', () => {
  assert.ok(read('.github/copilot-instructions.md').includes('**Every change is proven by unit tests and integration tests.**'));
  const rules = read('.github/instructions/tests.instructions.md');
  for (const needed of ['**Unit test**', '**Integration test**', 'UnitTests', 'IntegrationTests', 'dotnet test']) assert.ok(rules.includes(needed), `tests.instructions.md: ${needed}`);
  for (const skill of ['plan-story', 'implement-story', 'review-story', 'dotnet-testing']) {
    const text = read(`.github/skills/${skill}/SKILL.md`);
    assert.match(text, /unit test/i, `${skill}: unit test`);
    assert.match(text, /integration test/i, `${skill}: integration test`);
  }
  for (const file of ['.github/skills/plan-story/SKILL.md', 'memory/README.md', 'docs/harness.md'])
    assert.ok(read(file).includes('| AC | Integration test | Unit tests | Files |'), `${file}: the plan table names both kinds of test`);
  assert.match(read('harness/hook.mjs'), /unit tests and integration tests/, 'the session-start rules must say it too');
});

test('the starter story T-1 scaffolds a unit-test project and an integration-test project', () => {
  const story = read('knowledge/user-stories/T-1.md');
  assert.match(story, /unit-test project/);
  assert.match(story, /integration-test project/);
});

// --- TESTS_MISSING is explained wherever the rule is stated ---

test('the config names the code and test folders, and the guidance names the waiver and the code', () => {
  const config = JSON.parse(read('harness/config.json'));
  assert.deepEqual(config.codePaths, ['src/**']);
  assert.deepEqual(config.unitTestPaths, ['tests/*UnitTests/**']);
  assert.deepEqual(config.integrationTestPaths, ['tests/*IntegrationTests/**']);
  for (const file of ['.github/instructions/tests.instructions.md', '.github/skills/plan-story/SKILL.md', '.github/skills/review-story/SKILL.md', 'docs/harness.md'])
    assert.ok(read(file).includes('unit-tests: none'), `${file}: the waiver`);
  for (const file of ['.github/skills/implement-story/SKILL.md', 'docs/harness.md']) assert.ok(read(file).includes('TESTS_MISSING'), `${file}: TESTS_MISSING`);
  assert.doesNotMatch(read('docs/harness.md'), /no script can tell a unit test from an integration test/);
});

test('the eval fixture has a unit-test project and an integration-test project', () => {
  for (const file of ['eval/fixture/tests/Library.Api.UnitTests/Library.Api.UnitTests.csproj', 'eval/fixture/tests/Library.Api.IntegrationTests/Library.Api.IntegrationTests.csproj',
    'eval/fixture/tests/Library.Api.IntegrationTests/HealthTests.cs']) assert.ok(existsSync(join(ROOT, file)), file);
  assert.equal(existsSync(join(ROOT, 'eval/fixture/tests/Library.Api.Tests')), false);
});

// --- What a live Copilot run got wrong, said where Copilot will read it ---

test('the skills carry the corrections from the live run', () => {
  const plan = read('.github/skills/plan-story/SKILL.md');
  assert.match(plan, /never `harness\/config\.json`/, 'plan-story: config.json is not a source');
  assert.match(plan, /`lint-stories`, `backlog`, `hash`, `context`, `pr`, `usage` and `doctor`/, 'plan-story: the commands that exist');
  assert.match(plan, /Do not copy a name from an example/, 'plan-story: names the knowledge does not give');

  const build = read('.github/skills/implement-story/SKILL.md');
  assert.match(build, /target framework/, 'implement-story: do not change the build to suit the machine');
  assert.match(build, /warnings-as-errors/);
  assert.match(build, /`STACK`/, 'implement-story: the STACK code');
  assert.match(build, /Assert\.True\(true\)/, 'implement-story: no placeholder test');
  assert.match(build, /Quote the failing line/, 'implement-story: show the test failing');

  const review = read('.github/skills/review-story/SKILL.md');
  assert.match(review, /Stack and build settings/);
  assert.match(review, /warnings-as-errors/);
  assert.match(review, /Assert\.True\(true\)/);
  assert.match(review, /never recommend another format/, 'review-story: the AC token format is fixed');
  assert.match(review, /quote it from `\.github\/copilot-instructions\.md`/, 'review-story: cite rules by their text');
});

test('the story skills start from the context command, and the reference names it and the per-message hook', () => {
  for (const file of ['plan-story', 'implement-story', 'review-story', 'story-change-impact'])
    assert.ok(read(`.github/skills/${file}/SKILL.md`).includes('node harness/check.mjs context <ID>'), `${file}: the context command`);
  assert.match(read('.github/skills/plan-story/SKILL.md'), /seven commands and no others: `lint-stories`, `backlog`, `hash`, `context`, `pr`, `usage` and `doctor`/);
  const reference = read('docs/harness.md');
  for (const needed of ['**`userPromptSubmitted`**', '`context <ID>`', 'hook.mjs                  sessionStart, userPromptSubmitted, preToolUse, postToolUse, agentStop', '**`agentStop`**'])
    assert.ok(reference.includes(needed), `docs/harness.md: ${needed}`);
});

test('the reference and the README say what the live run proved', () => {
  const reference = read('docs/harness.md');
  assert.match(reference, /`skill`/, 'docs/harness.md: the skill tool name');
  assert.match(reference, /`STACK`/);
  assert.doesNotMatch(reference, /Not yet confirmed: that `postToolUse` output reaches the model/);
  assert.match(read('README.md'), /a whole story/);
  assert.doesNotMatch(read('README.md'), /Not yet proven live: building a whole story/);
});

test('what every model call carries stays inside its token budget', () => {
  // Copilot resends these with every call of every chat, so each token here is paid 40 to 60 times per story.
  const tokens = (chars) => Math.ceil(chars / 4);
  const constitution = read('.github/copilot-instructions.md').length;
  const skills = readdirSync(join(ROOT, '.github/skills')).reduce((sum, name) => {
    const { data } = parseFrontmatter(read(`.github/skills/${name}/SKILL.md`));
    return sum + name.length + String(data.description ?? '').length;
  }, 0);
  assert.ok(tokens(constitution) <= 1900, `constitution: ${tokens(constitution)} tokens`);
  assert.ok(tokens(skills) <= 1800, `skill names and descriptions: ${tokens(skills)} tokens`);
  // Story context with each message and at chat start: the limits the hook cuts at.
  const hook = read('harness/hook.mjs');
  assert.match(hook, /^const NOTES_LIMIT = 8000;/m);
  assert.match(hook, /^const PROMPT_LIMIT = 3600;/m);
});

// Copilot charges per model call, so every command a skill asks for and every test run costs the developer credits.
test('the story skills start with one command and the build skill runs the tests twice, not twice per AC', () => {
  for (const skill of ['plan-story', 'implement-story', 'story-change-impact']) {
    const text = read(`.github/skills/${skill}/SKILL.md`);
    for (const command of ['hash <ID>', 'backlog', 'lint-stories'])
      assert.ok(!text.includes(`node harness/check.mjs ${command}`), `${skill}: context already reports what ${command} does`);
    assert.ok(text.includes('`Story hash:`'), `${skill}: reads the hash from context`);
  }
  for (const skill of ['plan-story', 'story-change-impact']) assert.ok(read(`.github/skills/${skill}/SKILL.md`).includes('`Story file:`'), `${skill}: reads the story check from context`);
  const build = read('.github/skills/implement-story/SKILL.md');
  assert.ok(build.includes('`Blocked by:`'), 'implement-story: reads the blockers from context');
  assert.match(build, /## Write every test first/);
  assert.match(build, /Run the tests once and see every new test fail/);
  assert.match(build, /Do not run the tests after each AC/);
  assert.doesNotMatch(build, /## For each AC/);
});

test('the README says what credits are charged for and how to spend fewer', () => {
  const readme = read('README.md');
  assert.match(readme, /per model call/);
  assert.match(readme, /not by the size of the prompt/);
  assert.match(readme, /instead of Auto/);
  assert.doesNotMatch(readme, /each step costs? less/);
});
