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
const STALE = [/docs\/traces/, /docs\/data-model/, /docs\/context/, /story-builder/, /story-reviewer/, /(?<!knowledge\/)user-stories\//, /\.github\/agents/];
function assertNoStale(files) {
  for (const file of files) {
    const text = read(file);
    for (const re of STALE) assert.doesNotMatch(text, re, `${file} still mentions ${re}`);
  }
}

const SKILLS = [
  'plan-story', 'implement-story', 'story-change-impact', 'review-story', 'write-user-story', 'import-stories', 'analyse-backlog',
  'working-principles', 'dotnet-minimal-api', 'api-docs-openapi', 'efcore-postgres', 'postgres-schema', 'dotnet-testing', 'web-ui-accessibility',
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
  for (const needed of ['## Sources', 'knowledge/design/', 'knowledge/ui-ux/', 'node harness/check.mjs backlog', 'memory/plans/<ID>.md']) assert.ok(plan.includes(needed), `plan-story: ${needed}`);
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
