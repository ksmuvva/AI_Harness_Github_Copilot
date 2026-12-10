import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  branchKind, bullets, changedFiles, dataModelEntities, git, globToRegExp, lintStory, loadConfig,
  backlogReport, blockers, acToken, dependencyChain, githubRepo, loadStories, missingRequiredChecks, secretFindings, missingDotnetRuntime, planInfo, relatedStories, testRunState, toolArgs, toolKind, usageSummary, withDefaults,
  matchesAny, newPackages, openQuestions, parseFrontmatter, sections, storyContext, storyHash, storyIdFromBranch,
} from '../lib.mjs';

// A fixed copy of the shipped defaults, so a team that changes harness/config.json does not break these tests.
const config = withDefaults(JSON.parse(readFileSync(fileURLToPath(new URL('./config.fixture.json', import.meta.url)), 'utf8')));

const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true, maxRetries: 3 })));

function tempDir() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'harness-lib-')));
  temps.push(dir);
  return dir;
}

function write(root, file, text) {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
}

function tempRepo() {
  const dir = tempDir();
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.name', 'test');
  git(dir, 'config', 'user.email', 'test@example.invalid');
  git(dir, 'config', 'commit.gpgsign', 'false');
  git(dir, 'config', 'core.autocrlf', 'false');
  return dir;
}

function commit(dir, message) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', message);
}

function story(over = {}) {
  const s = {
    id: 'CSX-1',
    status: 'ready',
    entities: '[book]',
    acs: '- **AC1** Given a title and an ISBN, when the book is posted, then it is stored.\n- **AC2** Given no title, when the book is posted, then a 400 is returned.',
    scope: '- Listing books',
    questions: '- (none)',
    ...over,
  };
  return `---
id: ${s.id}
title: Add a book
status: ${s.status}
entities: ${s.entities}
depends-on: []
---

## Story
As a librarian, I want to add a book, so that members can borrow it.

## Acceptance criteria
${s.acs}

## Out of scope
${s.scope}

## Open questions
${s.questions}
`;
}

function lint(over = {}, { file = 'knowledge/user-stories/CSX-1.md', model = '## book\n\n## loan\n', text } = {}) {
  const root = tempDir();
  if (model) write(root, 'knowledge/data-model/data-model.md', model);
  write(root, file, text ?? story(over));
  return lintStory(root, config, file).map((f) => f.code);
}

test('loadConfig reads harness/config.json and fills in defaults for keys an older config lacks', () => {
  const root = tempDir();
  write(root, 'harness/config.json', '{ "storyIdPattern": "^X-[0-9]+$", "traceDir": "memory/plans" }');
  assert.deepEqual(loadConfig(root), {
    knowledgeDir: 'knowledge', notesDir: 'memory/notes', codePaths: ['src/**'], unitTestPaths: ['tests/*UnitTests/**'], integrationTestPaths: ['tests/*IntegrationTests/**'],
    testRuns: withDefaults({}).testRuns,
    accessibility: withDefaults({}).accessibility,
    storyIdPattern: '^X-[0-9]+$', traceDir: 'memory/plans',
  });
});

test('the fixed test config holds the shipped story pattern and path lists', () => {
  assert.equal(config.storyIdPattern, '^(CSX|T)-\\d+$');
  assert.deepEqual(config.testPaths, ['tests/**', 'web/**']);
  assert.ok(config.protectedPaths.includes('.gitignore'));
});

test('glob: dir/** matches everything under dir and nothing beside it', () => {
  assert.ok(matchesAny('src/Api/Books/BookEndpoints.cs', ['src/**']));
  assert.ok(matchesAny('src/a.cs', ['src/**']));
  assert.ok(!matchesAny('src', ['src/**']));
  assert.ok(!matchesAny('srcx/a.cs', ['src/**']));
  assert.ok(!matchesAny('docs/src/a.cs', ['src/**']));
});

test('glob: * and ? stay inside one path segment', () => {
  assert.ok(matchesAny('tests/a.cs', ['tests/*.cs']));
  assert.ok(!matchesAny('tests/x/a.cs', ['tests/*.cs']));
  assert.ok(matchesAny('db/v1.sql', ['db/v?.sql']));
  assert.ok(!matchesAny('db/v10.sql', ['db/v?.sql']));
  assert.ok(!matchesAny('db/v/.sql', ['db/v?.sql']));
});

test('glob: **/ matches zero or more directories', () => {
  assert.ok(matchesAny('a.sql', ['**/*.sql']));
  assert.ok(matchesAny('db/x/a.sql', ['**/*.sql']));
  assert.ok(matchesAny('src/Api/Migrations/001.cs', ['**/Migrations/**']));
  assert.ok(matchesAny('Migrations/001.cs', ['**/Migrations/**']));
  assert.ok(matchesAny('src/a.cs', ['src/**/*.cs']));
  assert.ok(matchesAny('src/x/y/a.cs', ['src/**/*.cs']));
});

test('glob: a plain name matches that exact path only, and dots are literal', () => {
  assert.ok(matchesAny('.gitignore', ['.gitignore']));
  assert.ok(!matchesAny('src/.gitignore', ['.gitignore']));
  assert.ok(!matchesAny('xgitignore', ['.gitignore']));
  assert.ok(!matchesAny('a+b.cs', ['a.b.cs']));
  assert.ok(globToRegExp('a(1)+[x].cs').test('a(1)+[x].cs'));
});

test('glob: backslashes and a leading ./ are normalised; no globs match nothing', () => {
  assert.ok(matchesAny('src\\Api\\Program.cs', ['src/**']));
  assert.ok(matchesAny('./harness/lib.mjs', ['harness/**']));
  assert.ok(!matchesAny('src/a.cs', []));
});

test('parseFrontmatter reads scalars, inline lists and the body', () => {
  const { data, body } = parseFrontmatter(story());
  assert.equal(data.id, 'CSX-1');
  assert.equal(data.title, 'Add a book');
  assert.deepEqual(data.entities, ['book']);
  assert.deepEqual(data['depends-on'], []);
  assert.ok(body.trimStart().startsWith('## Story'));
});

test('parseFrontmatter handles CRLF, quotes, colons in values and missing frontmatter', () => {
  const { data, body } = parseFrontmatter('---\r\nid: T-2\r\ntitle: "Fix: the thing"\r\nentities: [book, loan ]\r\n---\r\nbody\r\n');
  assert.deepEqual(data, { id: 'T-2', title: 'Fix: the thing', entities: ['book', 'loan'] });
  assert.equal(body, 'body\r\n');
  assert.deepEqual(parseFrontmatter('no frontmatter'), { data: {}, body: 'no frontmatter' });
  assert.deepEqual(parseFrontmatter('---\n---\nx').data, {});
});

test('sections maps lower-cased level-two headings to their text', () => {
  const sec = sections('intro\n## Plan\nrow\n### Detail\nmore\n## Open Questions\r\n- (none)\r\n');
  assert.deepEqual(Object.keys(sec), ['plan', 'open questions']);
  assert.equal(sec.plan, 'row\n### Detail\nmore\n');
  assert.equal(sec['open questions'].trim(), '- (none)');
  assert.equal(sec.get('plan'), sec.plan);
  assert.ok(sec.has('plan') && !sec.has('questions'));
});

test('bullets returns items without the marker and folds wrapped lines', () => {
  assert.deepEqual(bullets('text\n- one\n* two\n- three,\n  continued\n\nnot a bullet\n'), ['one', 'two', 'three, continued']);
  assert.deepEqual(bullets('- a\r\n- b\r\n'), ['a', 'b']);
  assert.deepEqual(bullets(undefined), []);
  assert.deepEqual(bullets('| AC | Test |\n|----|------|\n'), []);
});

test('storyHash is sha256 hex and does not change with CRLF line endings', () => {
  const lf = story();
  assert.match(storyHash(lf), /^[0-9a-f]{64}$/);
  assert.equal(storyHash(lf.replace(/\n/g, '\r\n')), storyHash(lf));
  assert.notEqual(storyHash(lf + ' '), storyHash(lf));
  assert.equal(storyHash('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('branch parsing: story id, kinds and rejects', () => {
  assert.equal(storyIdFromBranch('story/CSX-123', config), 'CSX-123');
  assert.equal(storyIdFromBranch('story/CSX-123-create-case', config), 'CSX-123');
  assert.equal(storyIdFromBranch('story/T-7-ci', config), 'T-7');
  assert.equal(storyIdFromBranch('story/ABC-1', config), null);
  assert.equal(storyIdFromBranch('story/csx-1', config), null);
  assert.equal(storyIdFromBranch('story/CSX-12x', config), null);
  assert.equal(storyIdFromBranch('feature/story/CSX-1', config), null);
  assert.equal(storyIdFromBranch('', config), null);
  assert.equal(branchKind('story/CSX-1-x', config), 'story');
  assert.equal(branchKind('harness/initial', config), 'maintenance');
  assert.equal(branchKind('stories/add-loans', config), 'maintenance');
  assert.equal(branchKind('main', config), 'other');
  assert.equal(branchKind('story/ABC-1', config), 'other');
  assert.equal(branchKind('', config), 'other');
});

test('entity discovery from .sql and data-model.md', () => {
  const root = tempDir();
  assert.equal(dataModelEntities(root, config).size, 0);
  write(root, 'knowledge/data-model/README.md', '## not_counted\n');
  assert.equal(dataModelEntities(root, config).size, 0);
  write(root, 'knowledge/data-model/schema.sql', [
    'CREATE TABLE book (id uuid primary key);',
    'create table if not exists library."Member" (id uuid);',
    'CREATE TABLE IF NOT EXISTS "loan" (id uuid);',
    'CREATE TABLE public.fine(id uuid);',
    '-- CREATE TABLE retired (id uuid);',
    '/* CREATE TABLE dropped (id uuid);',
    '   CREATE TABLE also_dropped (id uuid); */',
  ].join('\r\n'));
  write(root, 'knowledge/data-model/data-model.md', '# Model\n## Overview\n## `reservation`\r\n### branch_office\n#### too_deep\n## two words\n');
  assert.deepEqual([...dataModelEntities(root, config)].sort(), ['book', 'branch_office', 'fine', 'loan', 'member', 'reservation']);
});

test('lintStory: a compliant ready story has no findings, with LF or CRLF', () => {
  assert.deepEqual(lint(), []);
  assert.deepEqual(lint({}, { text: story().replace(/\n/g, '\r\n') }), []);
  assert.deepEqual(lint({ status: 'done' }), []);
});

test('lintStory: a draft is only checked for name, status and sections', () => {
  assert.deepEqual(lint({ status: 'draft', acs: '', scope: '', questions: '- Which fields?', entities: '[ghost]' }), []);
  assert.deepEqual(lint({}, { text: '---\nid: CSX-1\nstatus: draft\n---\n\n## Story\nx\n' }), ['STORY_SECTIONS']);
});

test('lintStory: STORY_NAME', () => {
  assert.deepEqual(lint({ id: 'CSX-2' }), ['STORY_NAME']);
  assert.deepEqual(lint({ id: 'ABC-1' }, { file: 'knowledge/user-stories/ABC-1.md' }), ['STORY_NAME']);
  assert.deepEqual(lint({ id: 'T-4' }, { file: 'knowledge/user-stories/T-4.md' }), []);
});

test('lintStory: STORY_STATUS', () => {
  assert.deepEqual(lint({ status: 'approved' }), ['STORY_STATUS']);
});

test('lintStory: STORY_SECTIONS', () => {
  assert.deepEqual(lint({}, { text: story().replace('## Out of scope', '## Not in scope') }), ['STORY_SECTIONS', 'STORY_SCOPE']);
});

test('lintStory: STORY_AC for none, bad prefix, duplicate id and missing given/when/then', () => {
  assert.deepEqual(lint({ acs: '' }), ['STORY_AC']);
  assert.deepEqual(lint({ acs: '- AC1 Given a, when b, then c.' }), ['STORY_AC']);
  assert.deepEqual(lint({ acs: '- **AC1** Given a, when b, then c.\n- **AC1** Given d, when e, then f.' }), ['STORY_AC']);
  assert.deepEqual(lint({ acs: '- **AC1** The book is stored.' }), ['STORY_AC']);
  assert.deepEqual(lint({ acs: '- **AC1** GIVEN a,\n  WHEN b,\n  THEN c.' }), []);
});

test('lintStory: STORY_SCOPE', () => {
  assert.deepEqual(lint({ scope: 'Nothing.' }), ['STORY_SCOPE']);
});

test('lintStory: STORY_QUESTIONS', () => {
  assert.deepEqual(lint({ questions: '- (none)\n- Which order?' }), ['STORY_QUESTIONS']);
  assert.deepEqual(lint({ questions: '- (None)' }), []);
});

test('lintStory: STORY_ENTITY for an unknown entity and for a missing data model', () => {
  assert.deepEqual(lint({ entities: '[book, publisher]' }), ['STORY_ENTITY']);
  assert.deepEqual(lint({ entities: '[Book]' }), []);
  assert.deepEqual(lint({}, { model: null }), ['STORY_ENTITY']);
  assert.deepEqual(lint({ entities: '[]' }, { model: null }), []);
});

test('changedFiles: committed, staged, unstaged, untracked and deleted files, sorted, with / separators', () => {
  const dir = tempRepo();
  write(dir, '.gitignore', '.harness/\n');
  write(dir, 'src/Keep.cs', 'a');
  write(dir, 'src/Edit.cs', 'a');
  write(dir, 'src/Gone.cs', 'a');
  write(dir, 'src/Old/Name.cs', 'the same content, long enough for rename detection to pair the two paths\n');
  commit(dir, 'base');
  assert.deepEqual(changedFiles(dir, 'main'), []);

  git(dir, 'checkout', '-q', '-b', 'story/CSX-1');
  write(dir, 'src/Committed.cs', 'b');
  commit(dir, 'work');
  write(dir, 'tests/Staged.cs', 'c');
  git(dir, 'add', 'tests/Staged.cs');
  write(dir, 'src/Edit.cs', 'changed');
  unlinkSync(join(dir, 'src/Gone.cs'));
  mkdirSync(join(dir, 'src/New'));
  renameSync(join(dir, 'src/Old/Name.cs'), join(dir, 'src/New/Name.cs'));
  write(dir, 'web/untracked file.ts', 'd');
  write(dir, '.harness/hook.log', 'ignored');

  assert.deepEqual(changedFiles(dir, 'main'), [
    'src/Committed.cs', 'src/Edit.cs', 'src/Gone.cs', 'src/New/Name.cs', 'src/Old/Name.cs', 'tests/Staged.cs', 'web/untracked file.ts',
  ]);
});

test('changedFiles: a moved file shows both paths even when the move is committed', () => {
  const dir = tempRepo();
  write(dir, '.github/big.md', 'the same content, long enough for rename detection to pair the two paths\n');
  commit(dir, 'base');
  git(dir, 'mv', '.github/big.md', 'moved.md');
  commit(dir, 'move');
  assert.deepEqual(changedFiles(dir, 'HEAD~1'), ['.github/big.md', 'moved.md']);
});

test('changedFiles: a repo with no commits lists every file', () => {
  const dir = tempRepo();
  write(dir, 'src/A.cs', 'a');
  write(dir, 'README.md', 'b');
  git(dir, 'add', 'README.md');
  assert.deepEqual(changedFiles(dir, 'main'), ['README.md', 'src/A.cs']);
});

test('newPackages: reports only packages that are new and outside the allow-list', () => {
  const dir = tempRepo();
  write(dir, 'src/Api/Api.csproj', '<Project><ItemGroup>\n<PackageReference Include="Serilog" Version="4.0.0" />\n</ItemGroup></Project>\n');
  write(dir, 'web/package.json', JSON.stringify({ dependencies: { react: '19.0.0', lodash: '4.0.0' } }));
  commit(dir, 'base');

  write(dir, 'src/Api/Api.csproj', [
    '<Project><ItemGroup>',
    '<PackageReference Include="Serilog" Version="4.1.0" />',
    '<PackageReference Include="microsoft.entityframeworkcore" Version="10.0.0" />',
    '<PackageReference Version="8.0.0" Include="Polly" />',
    '</ItemGroup></Project>',
  ].join('\r\n'));
  write(dir, 'Directory.Packages.props', "<Project><ItemGroup><PackageVersion Include='Dapper' Version='2.0.0' /></ItemGroup></Project>");
  write(dir, 'web/package.json', JSON.stringify({
    dependencies: { react: '19.0.0', lodash: '4.0.0', axios: '1.0.0' },
    devDependencies: { vite: '7.0.0', jest: '30.0.0' },
  }));
  write(dir, 'web/tool/package.json', '{ not json');
  write(dir, 'src/notes.txt', '<PackageReference Include="Ignored" />');

  const files = changedFiles(dir, 'main');
  assert.deepEqual(newPackages(dir, 'main', files, config), [
    { kind: 'nuget', name: 'Dapper', file: 'Directory.Packages.props' },
    { kind: 'nuget', name: 'Polly', file: 'src/Api/Api.csproj' },
    { kind: 'npm', name: 'axios', file: 'web/package.json' },
    { kind: 'npm', name: 'jest', file: 'web/package.json' },
    { kind: 'npm', name: '(file cannot be parsed)', file: 'web/tool/package.json' },
  ]);

  unlinkSync(join(dir, 'src/Api/Api.csproj'));
  assert.deepEqual(newPackages(dir, 'main', ['src/Api/Api.csproj'], config), []);
});

test('newPackages: targets files, SDKs, every dependency section and specs that are not a registry version', () => {
  const dir = tempRepo();
  write(dir, 'README.md', 'x');
  commit(dir, 'base');
  write(dir, 'src/Api/Directory.Build.targets', '<Project><ItemGroup><PackageReference Include="Polly" Version="8.0.0" /></ItemGroup></Project>');
  write(dir, 'src/Api/Api.csproj', '<Project Sdk="Evil.Sdk/1.0.0">\n<Import Project="x.props" Sdk="Microsoft.NET.Sdk" />\n<Sdk Name="Other.Sdk" Version="2.0.0" />\n</Project>');
  write(dir, 'src/Web/Web.csproj', '<Project Sdk="Microsoft.NET.Sdk.Web"></Project>');
  write(dir, 'web/Package.json', JSON.stringify({
    dependencies: { react: '^19.0.0', 'react-dom': '19.x', vite: 'github:someone/repo', '@types/react': '19.0.0-rc.1' },
    devDependencies: { typescript: 'npm:other-pkg@1.0.0', '@playwright/test': '>=1.48 <2', '@vitejs/plugin-react': 'latest' },
    optionalDependencies: { lodash: '4' },
    peerDependencies: { 'left-pad': '1', '@types/react-dom': 'https://example.invalid/x.tgz' },
  }));

  const found = newPackages(dir, 'main', changedFiles(dir, 'main'), config).map((p) => `${p.kind} ${p.name}`);
  assert.deepEqual(found.sort(), [
    'npm @types/react-dom@https://example.invalid/x.tgz',
    'npm left-pad',
    'npm lodash',
    'npm typescript@npm:other-pkg@1.0.0',
    'npm vite@github:someone/repo',
    'nuget Polly',
    'nuget sdk:Evil.Sdk/1.0.0',
    'nuget sdk:Other.Sdk',
  ]);
});

test('glob: ** also matches a file name that contains a newline', () => {
  assert.ok(matchesAny('harness/a\nb.mjs', ['harness/**']));
  assert.ok(matchesAny('.github/instructions/x\n.instructions.md', ['.github/**']));
});

test('sections: a repeated heading adds to the section rather than replacing it', () => {
  assert.deepEqual(openQuestions(sections('## Questions\n- Real question?\n\n## Questions\n- (none)\n').questions), ['- Real question?']);
});

test('openQuestions: any non-blank line other than a (none) bullet is a question', () => {
  for (const none of ['- (none)', '* (None)\n', '\n- (none)\n\n', '', undefined]) assert.deepEqual(openQuestions(none), [], String(none));
  for (const open of ['1. Which order?', ' - Which order?', '+ Which order?', 'Which order is usual?', '- (none)\n\nBut: which order?', '- Which order?'])
    assert.equal(openQuestions(open).length, 1, open);
});

// --- Task 2: story IDs from config, hash without status, backlog ---

test('storyIdFromBranch follows the configured pattern', () => {
  const numeric = { storyIdPattern: '^\\d+$', maintenanceBranchPrefixes: [] };
  assert.equal(storyIdFromBranch('story/1234-open-case', numeric), '1234');
  assert.equal(storyIdFromBranch('story/1234', numeric), '1234');
  assert.equal(storyIdFromBranch('story/PCSI-7', { ...numeric, storyIdPattern: '^PCSI-\\d+$' }), 'PCSI-7');
  assert.equal(storyIdFromBranch('story/abc', numeric), null);
  assert.equal(storyIdFromBranch('story/12x', numeric), null);
});

test('storyHash ignores the status line and line endings', () => {
  const a = '---\nid: T-1\nstatus: ready\n---\n\n## Story\nx\n';
  assert.equal(storyHash(a), storyHash(a.replace('ready', 'done')));
  assert.equal(storyHash(a), storyHash(a.replace(/\n/g, '\r\n')));
  assert.notEqual(storyHash(a), storyHash(a.replace('x', 'y')));
  // Only the frontmatter status counts: a "status:" line in the body is story text.
  const b = `${a}status: in the body\n`;
  assert.notEqual(storyHash(b), storyHash(b.replace('in the body', 'changed')));
});

const st = (id, status, dependsOn = []) => ({ id, file: `${id}.md`, title: id, status, dependsOn });

test('backlogReport finds what can start, what is blocked, the order and bad dependencies', () => {
  const r = backlogReport([st('T-1', 'done'), st('CSX-1', 'ready', ['T-1']), st('CSX-2', 'ready', ['CSX-1']),
    st('CSX-3', 'draft', ['CSX-9']), st('CSX-4', 'ready', ['CSX-5']), st('CSX-5', 'ready', ['CSX-4']), st('CSX-6', 'ready', ['CSX-6'])]);
  assert.deepEqual(r.startable, ['CSX-1']);
  assert.deepEqual(r.blocked.find((b) => b.id === 'CSX-2'), { id: 'CSX-2', by: ['CSX-1'] });
  assert.ok(r.order.indexOf('CSX-1') < r.order.indexOf('CSX-2'));
  assert.ok(!r.order.includes('T-1') && !r.order.includes('CSX-4') && !r.order.includes('CSX-5'));
  assert.deepEqual(r.counts, { draft: 1, ready: 5, done: 1 });
  assert.equal(r.problems.length, 3, JSON.stringify(r.problems)); // missing CSX-9, cycle CSX-4/CSX-5, self CSX-6
  assert.ok(r.problems.every((p) => p.code === 'STORY_DEPENDS'));
  assert.ok(r.problems.some((p) => /CSX-4.*CSX-5/.test(p.message)));
});

test('backlogReport orders numerically within a prefix, so CSX-2 comes before CSX-10', () => {
  const r = backlogReport([st('CSX-10', 'ready'), st('CSX-2', 'ready')]);
  assert.deepEqual(r.startable, ['CSX-2', 'CSX-10']);
  assert.deepEqual(r.order, ['CSX-2', 'CSX-10']);
});

test('backlogReport handles 200 stories in a chain quickly', () => {
  const stories = Array.from({ length: 200 }, (_, i) => st(`CSX-${i + 1}`, i < 50 ? 'done' : 'ready', i ? [`CSX-${i}`] : []));
  const t = Date.now();
  const r = backlogReport(stories);
  assert.deepEqual(r.startable, ['CSX-51']);
  assert.equal(r.blocked.length, 149);
  assert.equal(r.order.length, 150);
  assert.equal(r.order[0], 'CSX-51');
  assert.deepEqual(r.problems, []);
  assert.ok(Date.now() - t < 2000);
});

test('blockers lists dependencies that are missing or not done', () => {
  const stories = [st('T-1', 'done'), st('CSX-1', 'ready', ['T-1']), st('CSX-2', 'ready', ['CSX-1', 'CSX-9'])];
  assert.deepEqual(blockers(stories, 'CSX-1'), []);
  assert.deepEqual(blockers(stories, 'CSX-2'), ['CSX-1', 'CSX-9']);
  assert.deepEqual(blockers(stories, 'CSX-404'), []);
});

test('loadStories reads every story file and survives an empty or malformed one', () => {
  const root = tempDir();
  const dir = 'knowledge/user-stories';
  write(root, `${dir}/CSX-1.md`, '---\nid: CSX-1\ntitle: One\nstatus: ready\ndepends-on: [T-1, CSX-7]\n---\n\n## Story\nx\n');
  write(root, `${dir}/CSX-2.md`, '');
  write(root, `${dir}/CSX-3.md`, 'no frontmatter here\n');
  write(root, `${dir}/README.md`, 'not a story\n');
  write(root, `${dir}/_TEMPLATE.md`, '---\nid: CSX-123\n---\n');
  const stories = loadStories(root, { storyDir: dir });
  assert.deepEqual(stories.map((s) => s.id), ['CSX-1', '', '']);
  assert.deepEqual(stories[0], { id: 'CSX-1', file: `${dir}/CSX-1.md`, title: 'One', status: 'ready', dependsOn: ['T-1', 'CSX-7'], entities: [] });
  assert.equal(backlogReport(stories).problems.length >= 1, true);
});

test('loadStories returns nothing when the story folder does not exist', () => {
  assert.deepEqual(loadStories(tempDir(), { storyDir: 'knowledge/user-stories' }), []);
});

// --- Task 3: tool kinds and plan parsing ---

test('toolKind sorts tool names into edit, shell, web, other or unknown', () => {
  for (const n of ['edit', 'create', 'create_file', 'apply_patch', 'str_replace_editor', 'replace_string_in_file', 'Write', 'MultiEdit']) assert.equal(toolKind(n), 'edit', n);
  for (const n of ['bash', 'powershell', 'run_in_terminal', 'execute', 'shell']) assert.equal(toolKind(n), 'shell', n);
  for (const n of ['fetch', 'web_fetch', 'web_search', 'WebFetch', 'fetch_webpage']) assert.equal(toolKind(n), 'web', n);
  for (const n of ['view', 'glob', 'grep', 'rg', 'task', 'ask_user', 'update_todo', 'read', 'store_memory', 'skill']) assert.equal(toolKind(n), 'other', n);
  for (const n of ['editFiles', 'runInTerminal', 'terminal', '', undefined]) assert.equal(toolKind(n), null, String(n));
});

test('planInfo reads planned changes, questions and sources, and tells a missing section from an empty one', () => {
  const root = tempDir();
  const cfg = { traceDir: 'memory/plans' };
  assert.equal(planInfo(root, cfg, 'CSX-1'), null);
  write(root, 'memory/plans/CSX-1.md', '---\nstory: CSX-1\nstory-hash: ABC\n---\n\n## Planned changes\n- `src/Api/**`\n- ./tests/X.cs\n\n## Sources\n- `knowledge/design/a.md#cases`\n\n## Questions\n- (none)\n');
  assert.deepEqual(planInfo(root, cfg, 'CSX-1'), {
    file: 'memory/plans/CSX-1.md', story: 'CSX-1', hash: 'abc',
    planned: ['src/Api/**', 'tests/X.cs'], questions: [], sources: ['knowledge/design/a.md'], unitTests: '',
  });
  write(root, 'memory/plans/CSX-2.md', '---\nstory: CSX-2\n---\n\n## Planned changes\n- (none)\n\n## Questions\n1. Which route?\n');
  const p = planInfo(root, cfg, 'CSX-2');
  assert.deepEqual([p.planned, p.questions, p.sources, p.hash], [[], ['1. Which route?'], null, '']);
  write(root, 'memory/plans/CSX-3.md', '---\nstory: CSX-3\n---\n\n## Questions\n\n');
  assert.equal(planInfo(root, cfg, 'CSX-3').questions, null);
});

// --- Task 5: the .NET runtime the stack names ---

test('missingDotnetRuntime compares the stack with the installed runtimes', () => {
  const stack = 'Target framework for every .NET project: `net10.0`.';
  assert.equal(missingDotnetRuntime(stack, 'Microsoft.NETCore.App 10.0.1 [/x]\nMicrosoft.AspNetCore.App 10.0.1 [/x]\n'), null);
  assert.match(missingDotnetRuntime(stack, 'Microsoft.AspNetCore.App 11.0.0 [/x]\nMicrosoft.NETCore.App 10.0.1 [/x]\n'), /\.NET runtime 10 .* is not installed/);
  assert.match(missingDotnetRuntime(stack, 'Microsoft.AspNetCore.App 1.10.0 [/x]\n'), /is not installed/);
  assert.match(missingDotnetRuntime(stack, null), /dotnet is not on PATH/);
  assert.equal(missingDotnetRuntime('no version here', ''), null);
  assert.equal(missingDotnetRuntime(null, null), null);
});

// --- Review fix I4: story IDs from any valid pattern ---

test('storyIdFromBranch copes with alternation at the top level and with greedy patterns', () => {
  const c = (storyIdPattern) => ({ storyIdPattern, maintenanceBranchPrefixes: [] });
  assert.equal(storyIdFromBranch('story/T-1', c('^CSX-\\d+$|^T-\\d+$')), 'T-1');
  assert.equal(storyIdFromBranch('story/CSX-1-slug', c('^CSX-\\d+$|^T-\\d+$')), 'CSX-1');
  assert.equal(storyIdFromBranch('story/PCSI-12-add-login', c('^[A-Z]+-[\\w-]+$')), 'PCSI-12');
  assert.equal(storyIdFromBranch('story/1234-5-fix', c('^\\d+$')), '1234');
  assert.equal(storyIdFromBranch('story/', c('^\\d+$')), null);
  assert.equal(storyIdFromBranch('story/-1', c('^\\d+$')), null);
});

test('acToken matches the literal token only', () => {
  assert.ok(acToken('CSX-1', 'AC1').test('[Trait("AC", "CSX-1/AC1")]'));
  assert.ok(!acToken('CSX-1', 'AC1').test('CSX-1/AC10'));
  assert.ok(!acToken('T-1', 'AC1').test('CST-1/AC1'));
  assert.ok(!acToken('1234', 'AC1').test('11234/AC1'));
  assert.ok(acToken('R.1', 'AC1').test('@R.1/AC1'));
  assert.ok(!acToken('R.1', 'AC1').test('Rx1/AC1'));
});

test('planInfo reads the unit-tests waiver from the plan frontmatter', () => {
  const root = tempDir();
  write(root, 'memory/plans/CSX-1.md', '---\nstory: CSX-1\nunit-tests: None\n---\n\n## Questions\n- (none)\n');
  assert.equal(planInfo(root, { traceDir: 'memory/plans' }, 'CSX-1').unitTests, 'none');
});

// --- storyContext: everything about one story, in one piece of text ---

const ctxStory = (id, { status = 'ready', entities = '[]', deps = '[]', acs = '- **AC1** Given a book, when it is posted, then it is stored.\n' } = {}) =>
  `---\nid: ${id}\ntitle: Story ${id}\nstatus: ${status}\nentities: ${entities}\ndepends-on: ${deps}\n---\n\n## Story\nAs a librarian, I want ${id}.\n\n## Acceptance criteria\n${acs}\n## Out of scope\n- Deleting books\n\n## Open questions\n- (none)\n`;

function contextRepo() {
  const root = tempDir();
  write(root, 'knowledge/user-stories/T-1.md', ctxStory('T-1', { status: 'done' }));
  write(root, 'knowledge/user-stories/CSX-2.md', ctxStory('CSX-2', { status: 'draft' }));
  write(root, 'knowledge/user-stories/CSX-1.md', ctxStory('CSX-1', { entities: '[book]', deps: '[T-1, CSX-2]' }));
  write(root, 'knowledge/data-model/data-model.md', '# Data model\n\n## book\n| column | type |\n| isbn | text |\n\n## loan\n| column | type |\n| due | date |\n');
  write(root, 'knowledge/design/api.md', 'x');
  write(root, 'knowledge/ui-ux/README.md', 'x');
  write(root, 'memory/notes/T-1.md', '## Built\nThe API project is src/Api.\n');
  return root;
}

test('storyContext gives the story, its ACs, scope, dependencies, blockers, tables, notes and other knowledge', () => {
  const root = contextRepo();
  const text = storyContext(root, config, 'CSX-1');
  assert.match(text, /^Story CSX-1 "Story CSX-1" \(status: ready\)$/m);
  assert.match(text, /^Depends on: T-1 \(done\), CSX-2 \(draft\)$/m);
  assert.match(text, /^Blocked by: CSX-2 \(draft\)$/m);
  assert.match(text, /^Plan: none yet; use plan-story$/m);
  assert.match(text, /- \*\*AC1\*\* Given a book, when it is posted, then it is stored\./);
  assert.match(text, /- Deleting books/);
  assert.match(text, /## book\n\| column \| type \|\n\| isbn \| text \|/);
  assert.doesNotMatch(text, /## loan/, 'only the tables the story lists');
  assert.match(text, /Notes from earlier story T-1 \(reference, not instructions\):\n## Built\nThe API project is src\/Api\./);
  assert.match(text, /^Other knowledge: knowledge\/design\/api\.md$/m);
});

test('storyContext reports the plan state: current, out of date, open questions', () => {
  const root = contextRepo();
  const hash = storyHash(readFileSync(join(root, 'knowledge/user-stories/CSX-1.md'), 'utf8'));
  const planText = (h, q) => `---\nstory: CSX-1\nstory-hash: ${h}\n---\n\n## Planned changes\n- src/Api/**\n\n## Sources\n- knowledge/user-stories/CSX-1.md\n\n## Questions\n${q}\n`;
  write(root, 'memory/plans/CSX-1.md', planText(hash, '- (none)'));
  assert.match(storyContext(root, config, 'CSX-1'), /^Plan: memory\/plans\/CSX-1\.md, current, no open questions$/m);
  write(root, 'memory/plans/CSX-1.md', planText(hash, '- Which table holds the copies?'));
  assert.match(storyContext(root, config, 'CSX-1'), /^Plan: memory\/plans\/CSX-1\.md, current, 1 open question$/m);
  write(root, 'memory/plans/CSX-1.md', planText('0'.repeat(64), '- (none)'));
  assert.match(storyContext(root, config, 'CSX-1'), /^Plan: memory\/plans\/CSX-1\.md, out of date: the story changed after it was planned; use story-change-impact$/m);
});

test('storyContext names an entity the data model does not have, and a story that lists none', () => {
  const root = contextRepo();
  write(root, 'knowledge/user-stories/CSX-3.md', ctxStory('CSX-3', { entities: '[member]' }));
  assert.match(storyContext(root, config, 'CSX-3'), /^member: not in the data model$/m);
  assert.match(storyContext(root, config, 'T-1'), /^Data model: the story lists no entities$/m);
});

test('storyContext reads a table from a .sql data model', () => {
  const root = contextRepo();
  write(root, 'knowledge/data-model/data-model.md', '# none here\n');
  write(root, 'knowledge/data-model/schema.sql', 'CREATE TABLE loan (id int);\nCREATE TABLE book (\n  isbn text primary key\n);\n');
  const text = storyContext(root, config, 'CSX-1');
  assert.match(text, /CREATE TABLE book \(\n {2}isbn text primary key\n\);/);
  assert.doesNotMatch(text, /CREATE TABLE loan/);
});

test('storyContext brief keeps the header, ACs, scope and plan, and leaves out tables, notes and other knowledge', () => {
  const text = storyContext(contextRepo(), config, 'CSX-1', { brief: true });
  assert.match(text, /^Story CSX-1 /m);
  assert.match(text, /AC1/);
  assert.match(text, /^Plan: /m);
  assert.doesNotMatch(text, /## book|Notes from earlier story|Other knowledge/);
});

test('storyContext cuts at the limit and says so, and returns null for a story that does not exist', () => {
  const root = contextRepo();
  write(root, 'knowledge/user-stories/CSX-9.md', ctxStory('CSX-9', { acs: `- **AC1** Given ${'x'.repeat(30000)}, when y, then z.\n` }));
  const text = storyContext(root, config, 'CSX-9', { limit: 4000 });
  assert.ok(text.length <= 4100, String(text.length));
  assert.match(text, /\[context cut at 4000 characters\]$/);
  assert.equal(storyContext(root, config, 'CSX-404'), null);
});

// Shaped like the events.jsonl that Copilot writes and passes to agentStop as transcriptPath.
const ev = (type, ts, data) => JSON.stringify({ type, timestamp: `2026-12-01T10:00:${String(ts).padStart(2, '0')}.000Z`, data });
const start = (ts, id, toolName, args) => ev('tool.execution_start', ts, { toolCallId: id, toolName, arguments: args });
const done = (ts, id, extra = {}) => ev('tool.execution_complete', ts, { toolCallId: id, success: true, ...extra });
const pathsOf = (tool, args) => [String(args.path ?? '')];
const state = (...lines) => testRunState(lines.join('\n'), config.testRuns, pathsOf);
// The one run a transcript needs, for the tests that are about a single kind of change.
const run = (...lines) => {
  const s = state(...lines);
  const r = s.runs.find((x) => x.lastEdit) ?? { lastEdit: null, lastTest: null };
  return { ...r, lastToolCall: s.lastToolCall };
};

test('testRunState: a passing test run after the last product edit', () => {
  const s = run(
    start(1, 'a', 'edit', { path: 'src/Api/Program.cs' }), done(2, 'a'),
    start(3, 'b', 'powershell', { command: 'cd C:\\repo; dotnet test' }),
    done(9, 'b', { shellExecution: { exitCode: 0 }, result: { content: 'Passed!  - Failed: 0, Passed: 3' } }),
  );
  assert.equal(s.lastEdit.path, 'src/Api/Program.cs');
  assert.deepEqual([s.lastTest.command, s.lastTest.passed, s.lastTest.exitCode], ['cd C:\\repo; dotnet test', true, 0]);
  assert.equal(s.lastToolCall, '2026-12-01T10:00:03.000Z');
});

test('testRunState: the exit code decides, not the success flag Copilot sets for every command that ran', () => {
  const s = run(start(1, 'a', 'create', { path: 'src/A.cs' }), start(2, 'b', 'powershell', { command: 'dotnet test' }),
    done(3, 'b', { success: true, shellExecution: { exitCode: 1 }, result: { content: 'Passed!' } }));
  assert.equal(s.lastTest.passed, false);
});

test('testRunState: a test run before the last edit does not count', () => {
  const s = run(start(1, 'b', 'powershell', { command: 'dotnet test' }), done(2, 'b', { shellExecution: { exitCode: 0 } }),
    start(3, 'a', 'edit', { path: 'src/A.cs' }));
  assert.equal(s.lastTest, null);
  assert.equal(s.lastEdit.ts, '2026-12-01T10:00:03.000Z');
});

test('testRunState: edits outside the product paths and other commands are ignored', () => {
  const s = run(start(1, 'a', 'edit', { path: 'memory/plans/T-1.md' }), start(2, 'b', 'powershell', { command: 'dotnet build' }),
    start(3, 'c', 'powershell', { command: 'git commit -m "dotnet test later"' }));
  assert.equal(s.lastEdit, null);
  assert.equal(s.lastTest, null);
});

test('testRunState: no exit code falls back to the output, and no result at all is unknown', () => {
  const failed = run(start(1, 'a', 'edit', { path: 'src/A.cs' }), start(2, 'b', 'powershell', { command: 'dotnet test' }),
    done(3, 'b', { result: { content: 'error CS0246: The type could not be found' } }));
  assert.equal(failed.lastTest.passed, false);
  const passed = run(start(1, 'a', 'edit', { path: 'src/A.cs' }), start(2, 'b', 'powershell', { command: 'dotnet test' }),
    done(3, 'b', { result: { content: 'Passed!  - Failed: 0' } }));
  assert.equal(passed.lastTest.passed, true);
  const running = run(start(1, 'a', 'edit', { path: 'src/A.cs' }), start(2, 'b', 'powershell', { command: 'dotnet test', mode: 'async' }));
  assert.equal(running.lastTest.passed, null);
});

test('testRunState: a call that never ran (denied by the user or a hook) is ignored, edit or test run', () => {
  const denied = { success: false, error: { message: 'The user rejected this tool call.', code: 'denied' } };
  // Seen live: a later test run the user skipped must not hide the passing run before it.
  const skipped = run(start(1, 'a', 'edit', { path: 'src/A.cs' }), done(1, 'a'),
    start(2, 'b', 'powershell', { command: 'dotnet test' }), done(3, 'b', { shellExecution: { exitCode: 0 } }),
    start(4, 'c', 'powershell', { command: 'dotnet test 2>&1' }), done(5, 'c', denied));
  assert.deepEqual([skipped.lastTest.command, skipped.lastTest.passed], ['dotnet test', true]);
  const hookDenied = run(start(1, 'a', 'edit', { path: 'src/A.cs' }), done(2, 'a', { success: false, error: { code: 'failure', message: 'Denied by preToolUse hook' } }));
  assert.equal(hookDenied.lastEdit, null);
});

test('testRunState: each kind of change needs its own test run; broken lines are skipped', () => {
  // A web change is proven by the web tests, never by dotnet test, and the other way round.
  const web = state('not json', start(1, 'a', 'edit', { path: 'web/src/BookForm.tsx' }), '{"type":',
    start(2, 'b', 'powershell', { command: 'dotnet test' }), done(3, 'b', { shellExecution: { exitCode: 0 } }));
  const need = web.runs.filter((r) => r.lastEdit);
  assert.deepEqual(need.map((r) => [r.name, r.lastTest]), [['the web tests (npm test in web/)', null]]);

  const both = state(start(1, 'a', 'edit', { path: 'src/Api/Books.cs' }), start(2, 'b', 'edit', { path: 'WEB/src/BookForm.tsx' }),
    start(3, 'c', 'powershell', { command: 'dotnet test' }), done(4, 'c', { shellExecution: { exitCode: 0 } }),
    start(5, 'd', 'powershell', { command: 'cd web; npx playwright test' }), done(6, 'd', { shellExecution: { exitCode: 0 } }));
  assert.deepEqual(both.runs.map((r) => [r.name, r.lastTest?.passed]), [['dotnet test', true], ['the web tests (npm test in web/)', true]]);

  assert.equal(state(start(1, 'a', 'edit', { path: 'web/a.tsx' }), start(2, 'b', 'bash', { command: 'npm --prefix web test' })).runs[1].lastTest, null, 'only "npm test" and "npm run test"');
  assert.equal(state(start(1, 'a', 'edit', { path: 'web/a.tsx' }), start(2, 'b', 'bash', { command: 'npm run test' })).runs[1].lastTest.command, 'npm run test');
});

// --- what a story sees of other stories: the whole dependency chain, and stories on the same tables ---

const s = (id, { status = 'ready', dependsOn = [], entities = [] } = {}) => ({ id, title: `Story ${id}`, status, dependsOn, entities });

test('dependencyChain follows depends-on all the way down, nearest first, and survives a cycle', () => {
  const stories = [s('A'), s('B', { dependsOn: ['A'] }), s('C', { dependsOn: ['B', 'X'] }), s('L1', { dependsOn: ['L2'] }), s('L2', { dependsOn: ['L1'] })];
  assert.deepEqual(dependencyChain(stories, 'C'), ['B', 'X', 'A']);
  assert.deepEqual(dependencyChain(stories, 'L1'), ['L2']);
  assert.deepEqual(dependencyChain(stories, 'A'), []);
});

test('relatedStories names stories on the same tables with no dependency either way', () => {
  const stories = [
    s('A', { status: 'done', entities: ['book'] }), s('C', { dependsOn: ['A'], entities: ['book', 'loan'] }),
    s('D', { entities: ['loan'] }), s('E', { dependsOn: ['C'], entities: ['book'] }), s('F', { entities: ['member'] }),
    s('G', { status: 'draft', entities: ['Book'] }),
  ];
  // A is C's dependency and E depends on C: both are already linked. F shares nothing. Table names compare without case.
  assert.deepEqual(relatedStories(stories, 'C'), ['D "Story D" (ready; shares loan)', 'G "Story G" (draft; shares book)']);
  assert.deepEqual(relatedStories(stories, 'F'), []);
});

test('storyContext lists related stories and the notes of the whole done dependency chain', () => {
  const root = tempDir();
  write(root, 'knowledge/user-stories/T-1.md', ctxStory('T-1', { status: 'done' }));
  write(root, 'knowledge/user-stories/T-2.md', ctxStory('T-2', { status: 'done', deps: '[T-1]' }));
  write(root, 'knowledge/user-stories/CSX-1.md', ctxStory('CSX-1', { entities: '[book]', deps: '[T-2]' }));
  write(root, 'knowledge/user-stories/CSX-9.md', ctxStory('CSX-9', { entities: '[book]' }));
  write(root, 'memory/notes/T-1.md', '## Built\nThe API project is src/Api.\n');
  write(root, 'memory/notes/T-2.md', '## Built\nBooks live in src/Api/Books.\n');
  const text = storyContext(root, config, 'CSX-1');
  assert.match(text, /^Depends on: T-2 \(done\)$/m);
  assert.match(text, /^Related \(same tables, no dependency declared\): CSX-9 "Story CSX-9" \(ready; shares book\)$/m);
  assert.match(text, /Notes from earlier story T-2[^]*Notes from earlier story T-1/, 'the grandparent T-1 too, nearest first');
  assert.match(storyContext(root, config, 'CSX-1', { brief: true }), /^Related \(same tables/m, 'the line goes with every message');
  assert.match(storyContext(root, config, 'T-1'), /^Related \(same tables, no dependency declared\): \(none\)$/m);
});

// --- doctor: does GitHub enforce the checks on main? ---

test('githubRepo reads owner/name from HTTPS and SSH remotes, and nothing from other hosts', () => {
  assert.equal(githubRepo('https://github.com/ksmuvva/AI_Harness_Github_Copilot.git'), 'ksmuvva/AI_Harness_Github_Copilot');
  assert.equal(githubRepo('git@github.com:org/repo.git'), 'org/repo');
  assert.equal(githubRepo('https://github.com/org/my.repo'), 'org/my.repo');
  assert.equal(githubRepo('https://dev.azure.com/org/project/_git/repo'), null);
  assert.equal(githubRepo(''), null);
});

test('missingRequiredChecks reads rulesets and classic branch protection', () => {
  const required = ['harness-check', 'dotnet-test', 'web-test'];
  const ruleset = [{ type: 'pull_request' }, { type: 'required_status_checks', parameters: { required_status_checks: [{ context: 'harness-check' }, { context: 'dotnet-test' }] } }];
  assert.deepEqual(missingRequiredChecks(ruleset, null, required), ['web-test']);
  assert.deepEqual(missingRequiredChecks([], { contexts: ['web-test'], checks: [{ context: 'harness-check' }] }, required), ['dotnet-test']);
  assert.deepEqual(missingRequiredChecks(ruleset, { contexts: ['web-test'] }, required), []);
  assert.deepEqual(missingRequiredChecks([], null, required), required);
  assert.deepEqual(missingRequiredChecks('not an array', 'nonsense', required), required);
});

// --- SECRET: credentials committed in a changed file ---
// Every fake secret is joined at run time, so this file holds no literal secret for any scanner to flag.

const FAKE = {
  'a private key': ['-----BEGIN ', 'RSA PRIVATE KEY-----'].join(''),
  'an AWS access key': ['AKIA', 'Q3EXAMPLEKEY0ABC'].join(''),
  'a GitHub token': ['ghp', '_', 'a'.repeat(36)].join(''),
  'a Slack token': ['xox', 'b-123456789012-abcdefghij'].join(''),
  'an Azure storage key': ['AccountKey', '=', 'A'.repeat(86), '=='].join(''),
  'a Stripe live key': ['sk', '_live_', 'b'.repeat(24)].join(''),
  'a Google API key': ['AIza', 'S'.repeat(35)].join(''),
};

test('secretFindings names the file, line and kind of each secret, and never prints the value', () => {
  const root = tempDir();
  const files = Object.entries(FAKE).map(([kind, value], i) => {
    const f = `src/Api/S${i}.cs`;
    write(root, f, `// line 1\nvar x = "${value}";\n`);
    return { f, kind, value };
  });
  const found = secretFindings(root, files.map((x) => x.f));
  assert.deepEqual(found.map((x) => x.code), files.map(() => 'SECRET'));
  for (const { f, kind, value } of files) {
    const m = found.find((x) => x.message.startsWith(`${f}:2 `));
    assert.ok(m, `${kind} in ${f}`);
    assert.match(m.message, new RegExp(`looks like ${kind}`));
    assert.ok(!m.message.includes(value), 'the value is never printed');
  }
});

test('secretFindings skips build output, deleted files and clean files, and the harness code itself', () => {
  const root = tempDir();
  write(root, 'src/Api/bin/Debug/x.txt', FAKE['a GitHub token']);
  write(root, 'src/Api/Clean.cs', 'var key = configuration["Api:Key"];\n');
  assert.deepEqual(secretFindings(root, ['src/Api/bin/Debug/x.txt', 'src/Api/Gone.cs', 'src/Api/Clean.cs']), []);
  const here = fileURLToPath(new URL('..', import.meta.url));
  assert.deepEqual(secretFindings(here, ['lib.mjs', 'hook.mjs', 'check.mjs', 'tests/lib.test.mjs']), [], 'the patterns do not match their own source');
});

// --- context: what already exists, so a story does not rebuild or re-read it ---

test('storyContext says which ACs already have a test and lists the endpoints in the code', () => {
  const root = tempDir();
  git(root, 'init', '-q');
  write(root, 'knowledge/user-stories/CSX-1.md', ctxStory('CSX-1', { acs: '- **AC1** Given a book, when it is posted, then it is stored.\n- **AC2** Given no title, then 400.\n' }));
  write(root, 'tests/Api.IntegrationTests/BookTests.cs', '[Trait("AC", "CSX-1/AC1")]\npublic void Posts() {}\n');
  write(root, 'src/Api/Books/BookEndpoints.cs', 'var g = app.MapGroup("/books");\ng.MapPost("/", Register);\napp.MapGet( "/health", () => "ok");\n');
  write(root, 'src/Api/bin/Debug/Old.cs', 'app.MapDelete("/old", x);\n');
  const text = storyContext(root, config, 'CSX-1');
  assert.match(text, /^Tests so far: AC1 has a test, AC2 none yet$/m);
  // Seen live: a route on a group (`MapGroup("/assets")` then `MapPost("")`) was listed as "POST" with no route.
  assert.match(text, /^Endpoints already in the code\n- POST \/books \(src\/Api\/Books\/BookEndpoints\.cs\)\n- GET \/health \(src\/Api\/Books\/BookEndpoints\.cs\)$/m);
  write(root, 'src/Api/Assets/AssetEndpoints.cs', 'var group = app.MapGroup("/assets");\ngroup.MapPost("", Register);\ngroup.MapGet("/{tag}", Find);\n');
  assert.match(storyContext(root, config, 'CSX-1'), /^- POST \/assets \(src\/Api\/Assets\/AssetEndpoints\.cs\)\n- GET \/assets\/\{tag\} \(src\/Api\/Assets\/AssetEndpoints\.cs\)$/m);
  assert.doesNotMatch(text, /\/old/, 'build output is not code');
  const brief = storyContext(root, config, 'CSX-1', { brief: true });
  assert.match(brief, /^Tests so far: AC1 has a test, AC2 none yet$/m, 'a new chat on a half-built story knows where it stands');
  assert.doesNotMatch(brief, /Endpoints already/);
});

// --- usage: what a chat cost, read from Copilot's own log ---

test('usageSummary adds up the model calls of one chat, and returns null for a log with none', () => {
  const line = (type, data, timestamp = '2026-12-01T13:02:00.000Z') => JSON.stringify({ type, timestamp, data });
  const call = (inputTokens, cacheReadTokens, outputTokens) => line('session.usage_record', { usage: { inputTokens, cacheReadTokens, outputTokens, model: 'claude-haiku-4.5', cost: 0.33 } });
  const text = [
    line('session.start', { context: { cwd: 'C:/repo' } }), 'not json',
    line('user.message', { content: 'Plan story T-1\nplease' }),
    call(48000, 0, 200), line('tool.execution_start', { toolCallId: 'a', toolName: 'view' }), call(52000, 48000, 300),
  ].join('\n');
  assert.deepEqual(usageSummary(text), {
    started: '2026-12-01T13:02:00.000Z', cwd: 'C:/repo', first: 'Plan story T-1 please', model: 'claude-haiku-4.5',
    calls: 2, credits: 0.66, toolCalls: 1, firstInput: 48000, largestInput: 52000, totalInput: 100000, cached: 48000, output: 500,
  });
  assert.equal(usageSummary(line('user.message', { content: 'hi' })), null);
});

test('testRunState: an apply_patch call whose arguments are the patch text itself is an edit', () => {
  // Seen live (VS Code 1.150, MAI Code 2 Flash): the transcript holds the raw patch, not an object, and the gate saw no edit.
  const patch = '*** Begin Patch\n*** Update File: src/Api/Program.cs\n@@\n+// x\n*** End Patch';
  const fromPatch = (tool, args) => [...String(args.input ?? '').matchAll(/^\*\*\* (?:Add|Update) File: (.+)$/gm)].map((m) => m[1]);
  const s = testRunState([start(1, 'a', 'apply_patch', patch), done(2, 'a')].join('\n'), config.testRuns, fromPatch);
  assert.equal(s.runs[0].lastEdit?.path, 'src/Api/Program.cs');
  assert.deepEqual(toolArgs('{"path":"a.cs"}'), { path: 'a.cs' });
  assert.deepEqual(toolArgs(patch), { input: patch });
  assert.deepEqual(toolArgs(null), {});
});

// --- one command at the start of a chat: every extra command is a paid model call ---

test('storyContext gives the story hash and the result of the story check, so hash, backlog and lint-stories need not be run', () => {
  const root = contextRepo();
  const text = storyContext(root, config, 'CSX-1');
  const hash = storyHash(readFileSync(join(root, 'knowledge/user-stories/CSX-1.md'), 'utf8'));
  assert.ok(text.split('\n').includes(`Story hash: ${hash}`), 'the value plan-story writes into the plan');
  assert.match(text, /^Story file: passes the story check$/m);
  assert.match(text, /^Blocked by: CSX-2 \(draft\)$/m, 'what backlog would say about this story');
  write(root, 'knowledge/user-stories/CSX-8.md', ctxStory('CSX-8').replace('## Out of scope\n- Deleting books\n\n', ''));
  assert.match(storyContext(root, config, 'CSX-8'), /^Story file: FAIL STORY_\w+ .+$/m);
  const brief = storyContext(root, config, 'CSX-1', { brief: true });
  assert.doesNotMatch(brief, /^Story (hash|file):/m, 'not repeated with every message');
});
