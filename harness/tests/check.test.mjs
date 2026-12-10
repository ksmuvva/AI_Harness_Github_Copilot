import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { git, storyHash } from '../lib.mjs';

const HARNESS = fileURLToPath(new URL('..', import.meta.url));
const CHECK = join(HARNESS, 'check.mjs');
const STORY_BRANCH = 'story/CSX-1-add-book';

const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true, maxRetries: 3 })));

function tempDir() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'harness-check-')));
  temps.push(dir);
  return dir;
}

function write(root, file, text) {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
}

function initRepo(dir) {
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.name', 'test');
  git(dir, 'config', 'user.email', 'test@example.invalid');
  git(dir, 'config', 'commit.gpgsign', 'false');
  git(dir, 'config', 'core.autocrlf', 'false');
}

function commit(dir, message) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', message);
}

// GITHUB_HEAD_REF is removed because CI sets it for the pull request that runs these tests.
function check(root, args, env = {}) {
  const clean = { ...process.env };
  delete clean.GITHUB_HEAD_REF;
  const r = spawnSync(process.execPath, [CHECK, ...args, '--root', root], { encoding: 'utf8', env: { ...clean, ...env } });
  const out = `${r.stdout}${r.stderr}`;
  assert.ok(!/\n\s+at .+:\d+:\d+/.test(out), `stack trace in output:\n${out}`);
  return { code: r.status, out, codes: [...out.matchAll(/^FAIL (\S+)/gm)].map((m) => m[1]) };
}

const pr = (root, branch = STORY_BRANCH, base = 'main') => check(root, ['pr', '--base', base, '--branch', branch]);

function story(id, status) {
  return `---
id: ${id}
title: Add a book
status: ${status}
entities: [book]
depends-on: []
---

## Story
As a librarian, I want to add a book, so that members can borrow it.

## Acceptance criteria
- **AC1** Given a title and an ISBN, when the book is posted, then it is stored.
- **AC2** Given no title, when the book is posted, then a 400 is returned.

## Out of scope
- Listing books

## Open questions
- (none)
`;
}

function trace({ id = 'CSX-1', hash = storyHash(story('CSX-1', 'ready')), planned = [], questions = '- (none)', sources = ['knowledge/data-model/data-model.md'] } = {}) {
  return `---
story: ${id}
story-hash: ${hash}
---

## Plan
| AC | Test | Files |
|----|------|-------|
| AC1 | tests/Api.IntegrationTests/BookTests.cs: Creating_a_book_returns_201 | src/Api/Books/BookEndpoints.cs |

## Planned changes
- src/Api/Books/**
- \`tests/Api.IntegrationTests/BookTests.cs\`
- tests/Api.UnitTests/**
${planned.map((p) => `- ${p}\n`).join('')}
${sources === null ? '' : `## Sources\n${sources.map((s) => `- ${s}\n`).join('')}\n`}## Questions
${questions}
`;
}

const TESTS = '[Trait("AC", "CSX-1/AC1")]\npublic void Creating_a_book_returns_201() {}\n[Trait("AC", "CSX-1/AC2")]\npublic void Missing_title_returns_400() {}\n';

const UNIT = 'public void An_isbn_with_hyphens_is_normalised() {}\n';
// For a change set with no product code at all: every default product and test file left out.
const NO_CODE = { 'src/Api/Books/BookEndpoints.cs': null, 'tests/Api.IntegrationTests/BookTests.cs': null, 'tests/Api.UnitTests/IsbnTests.cs': null };

let template;
before(() => {
  template = tempDir();
  initRepo(template);
  write(template, 'harness/config.json', readFileSync(join(HARNESS, 'tests/config.fixture.json'), 'utf8'));
  write(template, '.gitattributes', '* text=auto eol=lf\n');
  write(template, '.gitignore', '.harness/\nTestResults/\n');
  write(template, 'knowledge/user-stories/README.md', 'Not a story.\n');
  write(template, 'knowledge/user-stories/_TEMPLATE.md', 'Not a story either.\n');
  write(template, 'knowledge/user-stories/CSX-1.md', story('CSX-1', 'ready'));
  write(template, 'knowledge/user-stories/CSX-3.md', story('CSX-3', 'draft'));
  write(template, 'knowledge/data-model/data-model.md', '## book\n\n## loan\n');
  commit(template, 'base');
});

// A copy of the base repo with a compliant, uncommitted change set for CSX-1. `files` overrides: text, or null to leave out.
function work(files = {}, baseFiles = {}) {
  const dir = tempDir();
  cpSync(template, dir, { recursive: true });
  // baseFiles are committed to main first, as a merged maintenance branch would have left them.
  if (Object.keys(baseFiles).length) {
    for (const [file, text] of Object.entries(baseFiles)) write(dir, file, text);
    commit(dir, 'maintenance');
  }
  const all = {
    'memory/notes/CSX-1.md': '## Built\n- POST /books: src/Api/Books/BookEndpoints.cs\n\n## Decisions\n- (none)\n\n## For later stories\n- (none)\n',
    'src/Api/Books/BookEndpoints.cs': '// endpoints\n',
    'tests/Api.IntegrationTests/BookTests.cs': TESTS,
    'tests/Api.UnitTests/IsbnTests.cs': UNIT,
    'memory/plans/CSX-1.md': trace(),
    ...files,
  };
  for (const [file, text] of Object.entries(all)) if (text !== null) write(dir, file, text);
  return dir;
}

test('usage errors exit 2 with a usage message', () => {
  const dir = work();
  for (const args of [[], ['frobnicate'], ['pr', '--colour'], ['hash'], ['hash', '../config']]) {
    const r = check(dir, args);
    assert.equal(r.code, 2, args.join(' '));
    assert.match(r.out, /usage: node harness\/check\.mjs/);
  }
  assert.equal(check(tempDir(), ['lint-stories']).code, 2);
});

test('lint-stories passes on valid stories and skips README.md and _ files', () => {
  const r = check(work(), ['lint-stories']);
  assert.equal(r.code, 0);
  assert.match(r.out, /^PASS$/m);
});

test('lint-stories reports the file and code of each finding', () => {
  const dir = work({ 'knowledge/user-stories/CSX-9.md': story('CSX-9', 'ready').replace('- Listing books', 'None.') });
  const r = check(dir, ['lint-stories']);
  assert.equal(r.code, 1);
  assert.match(r.out, /^FAIL STORY_SCOPE knowledge\/user-stories\/CSX-9\.md: /m);
  assert.match(r.out, /^FAILED \(1\)$/m);
});

test('hash prints the story hash, stable across CRLF, and fails clearly for a missing story', () => {
  const dir = work();
  const expected = storyHash(story('CSX-1', 'ready'));
  assert.equal(check(dir, ['hash', 'CSX-1']).out.trim(), expected);
  write(dir, 'knowledge/user-stories/CSX-1.md', story('CSX-1', 'ready').replace(/\n/g, '\r\n'));
  assert.equal(check(dir, ['hash', 'CSX-1']).out.trim(), expected);
  const missing = check(dir, ['hash', 'CSX-404']);
  assert.equal(missing.code, 1);
  assert.deepEqual(missing.codes, ['STORY_MISSING']);
});

test('pr passes on a compliant story branch (uncommitted work, --branch given)', () => {
  const r = pr(work());
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^PASS$/m);
});

test('pr passes on a compliant story branch (committed work, branch read from git, CRLF story)', () => {
  const dir = work({ 'memory/plans/CSX-1.md': null });
  git(dir, 'checkout', '-q', '-b', STORY_BRANCH);
  commit(dir, 'work');
  write(dir, 'memory/plans/CSX-1.md', trace().replace(/\n/g, '\r\n'));
  const r = check(dir, ['pr', '--base', 'main']);
  assert.equal(r.code, 0, r.out);
});

test('pr reads the branch from GITHUB_HEAD_REF before the checked-out branch', () => {
  const dir = work();
  assert.equal(check(dir, ['pr', '--base', 'main'], { GITHUB_HEAD_REF: STORY_BRANCH }).code, 0);
  assert.deepEqual(check(dir, ['pr', '--base', 'main']).codes, ['BRANCH']);
});

test('pr: BRANCH', () => {
  const r = pr(work(), 'feature/books');
  assert.equal(r.code, 1);
  assert.deepEqual(r.codes, ['BRANCH']);
  assert.deepEqual(pr(work(), 'story/ABC-1').codes, ['BRANCH']);
});

test('pr: a maintenance branch may change stories and harness files', () => {
  const dir = work({
    ...NO_CODE,
    'memory/plans/CSX-1.md': null,
    'knowledge/user-stories/CSX-3.md': story('CSX-3', 'ready'),
    '.github/copilot-instructions.md': 'rules\n',
  });
  assert.equal(pr(dir, 'stories/ready-csx-3').code, 0);
});

test('pr: a maintenance branch that changes a root build file fails MAINT_PRODUCT', () => {
  const dir = work({ ...NO_CODE, 'Directory.Packages.props': '<Project/>\n' });
  assert.deepEqual(pr(dir, 'harness/tidy').codes, ['MAINT_PRODUCT']);
});

test('pr: MAINT_PRODUCT', () => {
  const r = pr(work(), 'harness/tidy');
  assert.deepEqual(r.codes, ['MAINT_PRODUCT', 'MAINT_PRODUCT', 'MAINT_PRODUCT']);
  assert.match(r.out, /^FAIL MAINT_PRODUCT src\/Api\/Books\/BookEndpoints\.cs /m);
  assert.match(r.out, /^FAIL MAINT_PRODUCT tests\/Api\.UnitTests\/IsbnTests\.cs /m);
  assert.match(r.out, /^FAILED \(3\)$/m);
});

test('pr: a maintenance branch also lints the stories', () => {
  const dir = work({ ...NO_CODE, 'knowledge/user-stories/CSX-3.md': story('CSX-3', 'shipped') });
  assert.deepEqual(pr(dir, 'stories/edit').codes, ['STORY_STATUS']);
});

test('pr: STORY_MISSING', () => {
  const dir = work({ 'memory/plans/CSX-1.md': null, 'memory/notes/CSX-1.md': null, 'memory/plans/CSX-2.md': trace({ id: 'CSX-2' }), 'memory/notes/CSX-2.md': '## Built\n- POST /books: src/Api/Books/BookEndpoints.cs\n\n## Decisions\n- (none)\n\n## For later stories\n- (none)\n' });
  const r = pr(dir, 'story/CSX-2');
  assert.equal(r.code, 1);
  assert.deepEqual(r.codes, ['STORY_MISSING']);
});

test('pr: STORY_NOT_READY', () => {
  const dir = work({
    'tests/Api.IntegrationTests/BookTests.cs': TESTS.replaceAll('CSX-1', 'CSX-3'),
    'memory/plans/CSX-1.md': null,
    'memory/notes/CSX-1.md': null,
    'memory/plans/CSX-3.md': trace({ id: 'CSX-3', hash: storyHash(story('CSX-3', 'draft')) }),
    'memory/notes/CSX-3.md': '## Built\n- POST /books: src/Api/Books/BookEndpoints.cs\n\n## Decisions\n- (none)\n\n## For later stories\n- (none)\n',
  });
  assert.deepEqual(pr(dir, 'story/CSX-3-register').codes, ['STORY_NOT_READY']);
});

test('pr: STORY_NOT_READY for a story already marked done', () => {
  const dir = tempDir();
  cpSync(template, dir, { recursive: true });
  write(dir, 'knowledge/user-stories/CSX-5.md', story('CSX-5', 'done'));
  commit(dir, 'a delivered story');
  write(dir, 'src/Api/Books/BookEndpoints.cs', '// endpoints\n');
  write(dir, 'tests/Api.IntegrationTests/BookTests.cs', TESTS.replaceAll('CSX-1', 'CSX-5'));
  write(dir, 'tests/Api.UnitTests/IsbnTests.cs', UNIT);
  write(dir, 'memory/plans/CSX-5.md', trace({ id: 'CSX-5', hash: storyHash(story('CSX-5', 'done')) }));
  write(dir, 'memory/notes/CSX-5.md', '## Built\n- POST /books: src/Api/Books/BookEndpoints.cs\n\n## Decisions\n- (none)\n\n## For later stories\n- (none)\n');
  const r = pr(dir, 'story/CSX-5-again');
  assert.deepEqual(r.codes, ['STORY_NOT_READY']);
  assert.match(r.out, /is done; only a ready story is built/);
});

test('pr: a story branch may not add an AGENTS.md or change the README, even when the trace plans it', () => {
  const dir = work({ 'AGENTS.md': 'x\n', 'src/AGENTS.md': 'x\n', 'README.md': 'x\n', 'memory/plans/CSX-1.md': trace({ planned: ['AGENTS.md', 'src/AGENTS.md', 'README.md'] }) });
  assert.deepEqual(pr(dir).codes, ['PROTECTED', 'PROTECTED', 'PROTECTED']);
});

test('pr: story lint findings are reported with their own codes', () => {
  const bad = story('CSX-1', 'ready').replace('- (none)', '- Which ISBN format?');
  const dir = work({ 'memory/plans/CSX-1.md': trace({ hash: storyHash(bad) }) });
  write(dir, 'knowledge/user-stories/CSX-1.md', bad);
  commit(dir, 'story edited on main');
  write(dir, 'src/Api/Books/More.cs', '// more\n');
  write(dir, 'tests/Api.IntegrationTests/BookTests.cs', `${TESTS}// more\n`);
  write(dir, 'tests/Api.UnitTests/MoreTests.cs', UNIT);
  assert.deepEqual(pr(dir).codes, ['STORY_QUESTIONS']);
});

test('pr: PROTECTED for an added file and for a deleted file', () => {
  const dir = work({ '.github/copilot-instructions.md': 'weaker rules\n' });
  unlinkSync(join(dir, '.gitattributes'));
  const r = pr(dir);
  assert.match(r.out, /^FAIL PROTECTED \.github\/copilot-instructions\.md /m);
  assert.match(r.out, /^FAIL PROTECTED \.gitattributes /m);
  assert.deepEqual(r.codes, ['PROTECTED', 'PROTECTED', 'SCOPE', 'SCOPE']);
});

test('pr: PROTECTED even when the trace plans the change, including the story file itself', () => {
  const edited = story('CSX-1', 'ready').replace('- Listing books', '- Nothing');
  const dir = work({
    'knowledge/user-stories/CSX-1.md': edited,
    'memory/plans/CSX-1.md': trace({ hash: storyHash(edited), planned: ['knowledge/user-stories/**'] }),
  });
  assert.deepEqual(pr(dir).codes, ['PROTECTED']);
});

test('pr: the rules come from the base branch, so a story branch cannot relax its own config', () => {
  const relaxed = JSON.parse(readFileSync(join(HARNESS, 'tests/config.fixture.json'), 'utf8'));
  relaxed.protectedPaths = [];
  relaxed.allowedPackages.nuget.push('Polly');
  const dir = work({
    'harness/config.json': JSON.stringify(relaxed),
    '.github/copilot-instructions.md': 'weaker rules\n',
    'src/Api/Api.csproj': '<Project Sdk="Microsoft.NET.Sdk.Web"><ItemGroup><PackageReference Include="Polly" Version="8.0.0" /></ItemGroup></Project>\n',
    'memory/plans/CSX-1.md': trace({ planned: ['src/Api/Api.csproj', '.github/**', 'harness/config.json'] }),
  });
  const r = pr(dir);
  assert.deepEqual(r.codes, ['PROTECTED', 'PROTECTED', 'PACKAGE'], r.out);
  assert.match(r.out, /^FAIL PROTECTED harness\/config\.json /m);
});

test('pr: PROTECTED ignores case, because Knowledge/User-Stories/ is knowledge/user-stories/ on Windows and macOS', () => {
  const dir = work({ 'Knowledge/User-Stories/CSX-9.md': 'x\n', 'memory/plans/CSX-1.md': trace({ planned: ['Knowledge/User-Stories/**', 'knowledge/user-stories/**'] }) });
  const blob = git(dir, 'hash-object', '-w', 'Knowledge/User-Stories/CSX-9.md').trim();
  git(dir, '-c', 'core.ignorecase=false', 'update-index', '--add', '--cacheinfo', `100644,${blob},Knowledge/User-Stories/CSX-9.md`);
  const r = pr(dir);
  assert.match(r.out, /^FAIL PROTECTED Knowledge\/User-Stories\/CSX-9\.md /m);
  assert.ok(r.codes.every((c) => c === 'PROTECTED'), r.out);
});

test('pr: TRACE_MISSING', () => {
  assert.deepEqual(pr(work({ 'memory/plans/CSX-1.md': null })).codes, ['TRACE_MISSING']);
});

test('pr: TRACE_STORY', () => {
  assert.deepEqual(pr(work({ 'memory/plans/CSX-1.md': trace({ id: 'CSX-9' }) })).codes, ['TRACE_STORY']);
});

test('pr: TRACE_STALE points at the story-change-impact skill', () => {
  const r = pr(work({ 'memory/plans/CSX-1.md': trace({ hash: 'a'.repeat(64) }) }));
  assert.deepEqual(r.codes, ['TRACE_STALE']);
  assert.match(r.out, /story-change-impact/);
});

test('pr: QUESTIONS', () => {
  const r = pr(work({ 'memory/plans/CSX-1.md': trace({ questions: '- (none)\n- Which order is "the usual order"?' }) }));
  assert.deepEqual(r.codes, ['QUESTIONS']);
});

test('pr: QUESTIONS for a question in any Markdown form, a repeated heading, and a missing or misnamed section', () => {
  const blocked = (text) => assert.deepEqual(pr(work({ 'memory/plans/CSX-1.md': text })).codes, ['QUESTIONS'], text);
  for (const questions of ['1. Which order?', ' - Which order?', '+ Which order?', 'Which order is usual?', '- (none)\n\nBut: which order?', '- Which order?\n\n## Questions\n- (none)', ''])
    blocked(trace({ questions }));
  blocked(trace().replace('## Questions\n- (none)\n', ''));
  blocked(trace({ questions: '- Which order?' }).replace('## Questions', '## Open questions'));
  assert.equal(pr(work({ 'memory/plans/CSX-1.md': trace({ questions: '* (None)' }) })).code, 0);
});

test('pr: SCOPE for a planned glob that starts with a wildcard', () => {
  for (const glob of ['**', '*', '**/*.cs', '*/**']) {
    const r = pr(work({ 'README-extra.md': 'x\n', 'memory/plans/CSX-1.md': trace({ planned: [glob] }) }));
    assert.ok(r.codes.length && r.codes.every((c) => c === 'SCOPE'), `${glob}: ${r.out}`);
    assert.match(r.out, /^FAIL SCOPE planned glob ".+" is too broad/m);
  }
  assert.equal(pr(work({ 'src/Other/Extra.cs': '// x\n', 'memory/plans/CSX-1.md': trace({ planned: ['src/**'] }) })).code, 0);
});

test('pr: SCOPE, one finding per file outside the plan', () => {
  const dir = work({ 'src/Api/Members/MemberEndpoints.cs': '// extra\n', 'notes/todo.md': 'edited\n' });
  const r = pr(dir);
  assert.deepEqual(r.codes, ['SCOPE', 'SCOPE']);
  assert.match(r.out, /^FAIL SCOPE notes\/todo\.md /m);
  assert.match(r.out, /^FAIL SCOPE src\/Api\/Members\/MemberEndpoints\.cs /m);
});

test('pr: PACKAGE for a NuGet package outside the allow-list', () => {
  const csproj = '<Project Sdk="Microsoft.NET.Sdk.Web">\n  <ItemGroup>\n    <PackageReference Include="Microsoft.EntityFrameworkCore" Version="10.0.0" />\n    <PackageReference Include="Polly" Version="8.0.0" />\n  </ItemGroup>\n</Project>\n';
  const dir = work({ 'src/Api/Api.csproj': csproj, 'memory/plans/CSX-1.md': trace({ planned: ['src/Api/Api.csproj'] }) });
  const r = pr(dir);
  assert.deepEqual(r.codes, ['PACKAGE']);
  assert.match(r.out, /^FAIL PACKAGE nuget package Polly in src\/Api\/Api\.csproj /m);
});

test('pr: PACKAGE for an npm package outside the allow-list', () => {
  const pkg = JSON.stringify({ dependencies: { react: '19.0.0' }, devDependencies: { lodash: '4.17.21' } }, null, 2);
  const dir = work({ 'web/package.json': pkg, 'memory/plans/CSX-1.md': trace({ planned: ['web/package.json'] }) });
  const r = pr(dir);
  assert.deepEqual(r.codes, ['PACKAGE']);
  assert.match(r.out, /^FAIL PACKAGE npm package lodash in web\/package\.json /m);
});

test('pr: AC_UNTESTED when a token is missing; AC10 and build output do not count for AC1', () => {
  const dir = work({
    'tests/Api.IntegrationTests/BookTests.cs': '[Trait("AC", "CSX-1/AC10")]\n[Trait("AC", "CSX-1/AC2")]\n',
    'tests/Api.IntegrationTests/bin/Debug/Copy.cs': '[Trait("AC", "CSX-1/AC1")]\n',
    'memory/plans/CSX-1.md': trace({ planned: ['tests/**'] }),
  });
  const r = pr(dir);
  assert.deepEqual(r.codes, ['AC_UNTESTED']);
  assert.match(r.out, /CSX-1\/AC1$/m);
});

test('pr: AC_UNTESTED when the only tokens are in a file git ignores, such as an old test report', () => {
  const dir = work({
    'tests/Api.IntegrationTests/BookTests.cs': '// no tokens\n',
    'tests/Api.IntegrationTests/TestResults/old.trx': 'CSX-1/AC1 CSX-1/AC2\n',
  });
  assert.deepEqual(pr(dir).codes, ['AC_UNTESTED', 'AC_UNTESTED']);
});

test('pr: a shallow clone is a clear message, not a finding for every file', () => {
  const dir = work();
  git(dir, 'checkout', '-q', '-b', STORY_BRANCH);
  commit(dir, 'work');
  const clone = join(tempDir(), 'shallow');
  git(dirname(clone), 'clone', '-q', '--depth', '1', '--branch', STORY_BRANCH, pathToFileURL(dir).href, clone);
  git(clone, 'fetch', '-q', '--depth', '1', 'origin', 'main:refs/remotes/origin/main');
  const r = check(clone, ['pr']);
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /shallow clone.*git fetch --unshallow/);
});

test('pr: a token in a Gherkin tag or a Playwright title under web/ counts', () => {
  const dir = work({
    'tests/Api.IntegrationTests/BookTests.cs': '// no tokens here\n',
    'tests/Acceptance/Books.feature': '@CSX-1/AC1\nScenario: add a book\n',
    'web/tests/books.spec.ts': "test('CSX-1/AC2 shows an error', async () => {});\n",
    'memory/plans/CSX-1.md': trace({ planned: ['tests/**', 'web/**'] }),
  });
  assert.equal(pr(dir).code, 0);
});

test('pr reports every failure rather than stopping at the first', () => {
  const dir = work({
    'tests/Api.IntegrationTests/BookTests.cs': '// no tokens\n',
    '.vscode/settings.json': '{}',
    'memory/plans/CSX-1.md': trace({ id: 'CSX-2', hash: 'stale', questions: '- Why?' }),
  });
  assert.deepEqual(pr(dir).codes, ['PROTECTED', 'TRACE_STORY', 'TRACE_STALE', 'QUESTIONS', 'SCOPE', 'AC_UNTESTED', 'AC_UNTESTED']);
});

test('pr: a missing base ref is a clear message, not a stack trace', () => {
  const r = check(work(), ['pr', '--branch', STORY_BRANCH]);
  assert.equal(r.code, 2);
  assert.match(r.out, /base ref "origin\/main" not found/);
});

test('pr: a repo with no commits, and a folder that is not a repo, are clear messages', () => {
  const dir = tempDir();
  write(dir, 'harness/config.json', readFileSync(join(HARNESS, 'tests/config.fixture.json'), 'utf8'));
  const notRepo = pr(dir);
  assert.equal(notRepo.code, 2);
  assert.match(notRepo.out, /not a git repository/);
  initRepo(dir);
  const empty = pr(dir);
  assert.equal(empty.code, 2);
  assert.match(empty.out, /base ref "main" not found/);
  assert.deepEqual(check(dir, ['pr', '--base', 'main']).codes, ['BRANCH']);
});

test('doctor fails on an empty folder and still prints the hook summary', () => {
  const r = check(tempDir(), ['doctor']);
  assert.equal(r.code, 1);
  assert.deepEqual(r.codes, ['DOCTOR_GIT', 'DOCTOR_FILE', 'DOCTOR_FILE', 'DOCTOR_FILE', 'DOCTOR_FILE', 'DOCTOR_HOOKS']);
  assert.match(r.out, /open a Copilot chat in this trusted folder/);
  assert.match(r.out, /^tools seen: \(none\)$/m);
  assert.match(r.out, /^denies: 0$/m);
});

function doctorRepo() {
  const dir = work();
  for (const f of ['.github/copilot-instructions.md', '.github/hooks/harness.json', 'knowledge/README.md']) write(dir, f, 'x\n');
  write(dir, '.harness/hook.log', [
    { ts: 't', event: 'sessionStart', tool: null, decision: 'none', reason: '' },
    { ts: 't', event: 'preToolUse', tool: 'bash', decision: 'none', reason: '' },
    { ts: 't', event: 'preToolUse', tool: 'web_fetch', decision: 'deny', reason: 'web' },
    { ts: 't', event: 'preToolUse', tool: 'bash', decision: 'deny', reason: 'curl' },
  ].map((e) => JSON.stringify(e)).join('\n') + '\nnot json\n');
  return dir;
}

test('doctor says whether main requires the checks, and only warns when it does not', () => {
  const noOrigin = check(doctorRepo(), ['doctor']);
  assert.match(noOrigin.out, /^branch protection: not checked \(no GitHub origin\)$/m);
  const dir = doctorRepo();
  git(dir, 'remote', 'add', 'origin', 'https://github.com/org/repo.git');
  const rules = (contexts) => JSON.stringify({ rules: [{ type: 'required_status_checks', parameters: { required_status_checks: contexts.map((context) => ({ context })) } }], classic: null });
  const partly = check(dir, ['doctor'], { HARNESS_GH_RULES: rules(['harness-check']) });
  assert.equal(partly.code, 0, 'a warning, not a failure');
  assert.match(partly.out, /^NOT PROTECTED: main does not require dotnet-test, web-test before merging; .*README section 2\.4/m);
  const fully = check(dir, ['doctor'], { HARNESS_GH_RULES: rules(['harness-check', 'dotnet-test', 'web-test']) });
  assert.match(fully.out, /^branch protection: main requires harness-check, dotnet-test, web-test$/m);
  assert.doesNotMatch(fully.out, /NOT PROTECTED/);
});

test('doctor passes on a set-up repo and lists tools and denies', () => {
  const r = check(doctorRepo(), ['doctor']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^tools seen: bash, web_fetch$/m);
  assert.match(r.out, /^denies: 2$/m);
  assert.match(r.out, /^last hook call: t$/m);
  assert.match(r.out, /^PASS$/m);
});

test('doctor: DOCTOR_HOOKS when the hook ran but could not read any tool call', () => {
  const dir = doctorRepo();
  write(dir, '.harness/hook.log', [
    { ts: 't', event: 'sessionStart', tool: null, decision: 'none', reason: '' },
    { ts: 't', event: 'preToolUse', tool: null, decision: 'error', reason: 'Unexpected token' },
    { ts: 't', event: 'preToolUse', tool: '', decision: 'none', reason: '' },
  ].map((e) => JSON.stringify(e)).join('\n'));
  const r = check(dir, ['doctor']);
  assert.deepEqual(r.codes, ['DOCTOR_HOOKS']);
  assert.match(r.out, /none names a tool/);
});

test('doctor: DOCTOR_HOOKS when the log has no preToolUse entry', () => {
  const dir = doctorRepo();
  write(dir, '.harness/hook.log', `${JSON.stringify({ event: 'sessionStart' })}\n`);
  const r = check(dir, ['doctor']);
  assert.deepEqual(r.codes, ['DOCTOR_HOOKS']);
  assert.match(r.out, /no preToolUse entry/);
});

test("doctor: DOCTOR_SECOND_SOURCE for another assistant's root config", () => {
  const dir = doctorRepo();
  write(dir, 'AGENTS.md', 'x\n');
  write(dir, ['.cl', 'aude'].join('') + '/settings.json', '{}\n');
  write(dir, ['CL', 'AUDE.md'].join(''), 'x\n');
  const r = check(dir, ['doctor']);
  assert.deepEqual(r.codes, ['DOCTOR_SECOND_SOURCE', 'DOCTOR_SECOND_SOURCE', 'DOCTOR_SECOND_SOURCE']);
  assert.match(r.out, /another AI assistant's config/);
});

test('doctor: DOCTOR_NODE for a Node version below 20', () => {
  const r = check(doctorRepo(), ['doctor'], { HARNESS_NODE_VERSION: '18.19.0' });
  assert.deepEqual(r.codes, ['DOCTOR_NODE']);
  assert.match(r.out, /Node 18\.19\.0 found/);
});

// --- Task 3: backlog, blocked stories, plan sources, notes, doctor warnings ---

const dependsOn = (text, ids) => text.replace('depends-on: []', `depends-on: [${ids.join(', ')}]`);

test('pr: a story branch with a plan, sources, a note and tagged tests passes', () => {
  const r = pr(work());
  assert.deepEqual(r.codes, [], r.out);
  assert.match(r.out, /^PASS$/m);
});

test('pr: STORY_BLOCKED when a dependency is not done', () => {
  const blocked = dependsOn(story('CSX-1', 'ready'), ['CSX-3']);
  const r = pr(work({ 'memory/plans/CSX-1.md': trace({ hash: storyHash(blocked) }) }, { 'knowledge/user-stories/CSX-1.md': blocked }));
  assert.deepEqual(r.codes, ['STORY_BLOCKED'], r.out);
  assert.match(r.out, /CSX-3 \(draft\)/);
});

test('pr: STORY_BLOCKED when a dependency does not exist', () => {
  const blocked = dependsOn(story('CSX-1', 'ready'), ['CSX-99']);
  const r = pr(work({ 'memory/plans/CSX-1.md': trace({ hash: storyHash(blocked) }) }, { 'knowledge/user-stories/CSX-1.md': blocked }));
  assert.deepEqual(r.codes, ['STORY_BLOCKED'], r.out);
  assert.match(r.out, /CSX-99 \(missing\)/);
});

test('pr: a story whose dependencies are all done is not blocked', () => {
  const free = dependsOn(story('CSX-1', 'ready'), ['CSX-5']);
  const r = pr(work({ 'memory/plans/CSX-1.md': trace({ hash: storyHash(free) }) },
    { 'knowledge/user-stories/CSX-1.md': free, 'knowledge/user-stories/CSX-5.md': story('CSX-5', 'done') }));
  assert.deepEqual(r.codes, [], r.out);
});

test('pr: PLAN_SOURCES when the plan has no Sources section or lists nothing', () => {
  assert.deepEqual(pr(work({ 'memory/plans/CSX-1.md': trace({ sources: null }) })).codes, ['PLAN_SOURCES']);
  assert.deepEqual(pr(work({ 'memory/plans/CSX-1.md': trace({ sources: [] }) })).codes, ['PLAN_SOURCES']);
  assert.deepEqual(pr(work({ 'memory/plans/CSX-1.md': trace({ sources: ['(none)'] }) })).codes, ['PLAN_SOURCES']);
});

test('pr: PLAN_SOURCES when a source is outside knowledge/, is a folder or does not exist', () => {
  const r = pr(work({ 'memory/plans/CSX-1.md': trace({ sources: ['harness/config.json', 'knowledge/nope.md', 'knowledge/data-model', 'knowledge/../harness/config.json'] }) }));
  assert.deepEqual(r.codes, ['PLAN_SOURCES', 'PLAN_SOURCES', 'PLAN_SOURCES', 'PLAN_SOURCES'], r.out);
});

test('pr: a source may carry backticks and a #fragment', () => {
  const r = pr(work({ 'memory/plans/CSX-1.md': trace({ sources: ['`knowledge/data-model/data-model.md#book`', './knowledge/user-stories/CSX-1.md'] }) }));
  assert.deepEqual(r.codes, [], r.out);
});

test('pr: NOTE_MISSING when product code changed and there is no note', () => {
  const r = pr(work({ 'memory/notes/CSX-1.md': null }));
  assert.deepEqual(r.codes, ['NOTE_MISSING'], r.out);
  assert.match(r.out, /memory\/notes\/CSX-1\.md/);
});

test('pr: a plan-only branch that stops on a question needs no note', () => {
  const r = pr(work({ ...NO_CODE, 'memory/notes/CSX-1.md': null,
    'memory/plans/CSX-1.md': trace({ questions: '- AC1: which route?' }) }));
  assert.ok(r.codes.includes('QUESTIONS'), r.out);
  assert.ok(!r.codes.includes('NOTE_MISSING'), r.out);
});

test('pr: a plan saved with CRLF line endings and a BOM is read the same', () => {
  const r = pr(work({ 'memory/plans/CSX-1.md': `\uFEFF${trace().replace(/\n/g, '\r\n')}` }));
  assert.deepEqual(r.codes, [], r.out);
});

test('pr: with numeric story IDs, 1234/AC1 is not satisfied by 11234/AC1', () => {
  const numeric = readFileSync(join(HARNESS, 'tests/config.fixture.json'), 'utf8').replace(/"storyIdPattern": "[^"]*"/, '"storyIdPattern": "^\\\\d+$"');
  const s = story('1234', 'ready');
  const dir = work({
    'memory/plans/CSX-1.md': null, 'memory/notes/CSX-1.md': null,
    'memory/plans/1234.md': trace({ id: '1234', hash: storyHash(s) }),
    'memory/notes/1234.md': '## Built\n- POST /books: src/Api/Books/BookEndpoints.cs\n\n## Decisions\n- (none)\n\n## For later stories\n- (none)\n',
    'tests/Api.IntegrationTests/BookTests.cs': '[Trait("AC", "11234/AC1")]\n[Trait("AC", "1234/AC2")]\n',
  }, { 'harness/config.json': numeric, 'knowledge/user-stories/1234.md': s, 'knowledge/user-stories/CSX-1.md': story('CSX-1', 'ready').replace('id: CSX-1', 'id: 77') });
  const r = pr(dir, 'story/1234-add-book');
  assert.deepEqual(r.codes, ['AC_UNTESTED'], r.out);
  assert.match(r.out, /1234\/AC1/);
});

test('pr: PACKAGE also runs on a maintenance branch', () => {
  const dir = work({ ...NO_CODE, 'memory/plans/CSX-1.md': null, 'memory/notes/CSX-1.md': null,
    'Directory.Build.props': '<Project><ItemGroup><PackageReference Include="Serilog" Version="4.0.0" /></ItemGroup></Project>\n' });
  const r = pr(dir, 'harness/build');
  // Directory.Build.props is protected, so a maintenance branch may change it; the package is still checked.
  assert.deepEqual(r.codes, ['PACKAGE'], r.out);
});

test('lint-stories: STORY_DEPENDS for a dependency on a missing story, on itself and in a circle', () => {
  const dir = work({
    'knowledge/user-stories/CSX-3.md': dependsOn(story('CSX-3', 'draft'), ['CSX-77']),
    'knowledge/user-stories/CSX-4.md': dependsOn(story('CSX-4', 'draft'), ['CSX-4']),
    'knowledge/user-stories/CSX-5.md': dependsOn(story('CSX-5', 'draft'), ['CSX-6']),
    'knowledge/user-stories/CSX-6.md': dependsOn(story('CSX-6', 'draft'), ['CSX-5']),
  });
  const r = check(dir, ['lint-stories']);
  assert.deepEqual(r.codes, ['STORY_DEPENDS', 'STORY_DEPENDS', 'STORY_DEPENDS'], r.out);
  assert.equal(r.code, 1);
});

test('backlog prints what can start, what is blocked and the build order', () => {
  const dir = work({
    'knowledge/user-stories/CSX-2.md': dependsOn(story('CSX-2', 'ready'), ['CSX-1']),
    'knowledge/user-stories/CSX-10.md': story('CSX-10', 'done'),
  });
  const r = check(dir, ['backlog']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^Counts: 1 draft, 2 ready, 1 done$/m);
  assert.match(r.out, /^Can start now: CSX-1$/m);
  assert.match(r.out, /^ {2}CSX-2 waits for CSX-1$/m);
  assert.match(r.out, /^Build order: CSX-1, CSX-2, CSX-3$/m);
  assert.match(r.out, /^PASS$/m);
});

test('backlog still prints the rest when story files are empty or malformed, and fails', () => {
  const dir = work({ 'knowledge/user-stories/CSX-7.md': '', 'knowledge/user-stories/CSX-8.md': 'no frontmatter\n' });
  const r = check(dir, ['backlog']);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^Can start now: CSX-1$/m);
  assert.match(r.out, /^FAIL STORY_NAME knowledge\/user-stories\/CSX-7\.md/m);
  assert.match(r.out, /^FAIL STORY_NAME knowledge\/user-stories\/CSX-8\.md/m);
});

test('backlog with no stories says so and passes', () => {
  const dir = tempDir();
  write(dir, 'harness/config.json', readFileSync(join(HARNESS, 'tests/config.fixture.json'), 'utf8'));
  const r = check(dir, ['backlog']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^Can start now: \(none\)$/m);
});

test('doctor reports the hook events seen and warns about tool names the hook does not recognise', () => {
  const dir = doctorRepo();
  const known = check(dir, ['doctor']);
  assert.match(known.out, /^events seen: preToolUse, sessionStart$/m);
  assert.doesNotMatch(known.out, /NOT RECOGNISED/);
  write(dir, '.harness/hook.log', [
    { ts: 't', event: 'sessionStart', tool: null, decision: 'none', reason: '' },
    { ts: 't', event: 'preToolUse', tool: 'view', decision: 'none', reason: '' },
    { ts: 't', event: 'preToolUse', tool: 'editFiles', decision: 'none', reason: '' },
    { ts: 't', event: 'postToolUse', tool: 'runInTerminal', decision: 'none', reason: '' },
  ].map((e) => JSON.stringify(e)).join('\n'));
  const r = check(dir, ['doctor']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^NOT RECOGNISED: editFiles, runInTerminal /m);
  assert.match(r.out, /^events seen: postToolUse, preToolUse, sessionStart$/m);
});

test('doctor: DOCTOR_SECOND_SOURCE for a Copilot settings file in the repo and a local assistant file', () => {
  const dir = doctorRepo();
  write(dir, '.github/copilot/settings.json', '{}\n');
  write(dir, ['CL', 'AUDE.local.md'].join(''), 'x\n');
  const r = check(dir, ['doctor']);
  assert.deepEqual(r.codes, ['DOCTOR_SECOND_SOURCE', 'DOCTOR_SECOND_SOURCE'], r.out);
});

// --- Task 5: laptop set-up ---

const SETUP = join(HARNESS, 'setup.mjs');
const NET10 = 'Microsoft.AspNetCore.App 10.0.1 [/x]\n';
const NET11 = 'Microsoft.AspNetCore.App 11.0.0 [/x]\n';
function setup(dir, args, runtimes) {
  const r = spawnSync(process.execPath, [SETUP, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, HARNESS_DOTNET_RUNTIMES: runtimes } });
  const out = `${r.stdout}${r.stderr}`;
  assert.ok(!/\n\s+at .+:\d+:\d+/.test(out), `stack trace in output:\n${out}`);
  return { code: r.status, out };
}
function stackRepo() {
  const dir = doctorRepo();
  write(dir, 'knowledge/stack.md', 'Target framework for every .NET project: `net10.0`.\n');
  return dir;
}

test('doctor: DOCTOR_DOTNET when the runtime named in knowledge/stack.md is not installed', () => {
  const dir = stackRepo();
  assert.deepEqual(check(dir, ['doctor'], { HARNESS_DOTNET_RUNTIMES: NET10 }).codes, []);
  const r = check(dir, ['doctor'], { HARNESS_DOTNET_RUNTIMES: NET11 });
  assert.deepEqual(r.codes, ['DOCTOR_DOTNET'], r.out);
  assert.match(r.out, /\.NET runtime 10/);
});

test('setup --check reports each tool and runs no command', () => {
  const r = setup(stackRepo(), ['--check'], NET10);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^ok {2}Node /m);
  assert.match(r.out, /^ok {2}git /m);
  assert.match(r.out, /^ok {2}\.NET runtime 10$/m);
  assert.doesNotMatch(r.out, /^> /m);
});

test('setup stops before installing anything when a tool is missing', () => {
  const dir = stackRepo();
  write(dir, 'App.slnx', '<Solution />\n');
  const r = setup(dir, [], NET11);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^MISSING \.NET runtime 10 /m);
  assert.doesNotMatch(r.out, /^> /m);
});

test('setup with no solution file and no web folder says there is nothing to restore', () => {
  const r = setup(stackRepo(), [], NET10);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^Nothing to restore yet/m);
});

test('setup rejects an unknown option', () => {
  const r = setup(stackRepo(), ['--frobnicate'], NET10);
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /usage: node harness\/setup\.mjs/);
});

// --- Review fixes I1 and I5 ---

test('lint-stories: STORY_FRONTMATTER when a list is written over several lines, which would be read as empty', () => {
  const dir = work({ 'knowledge/user-stories/CSX-3.md': story('CSX-3', 'draft').replace('depends-on: []', 'depends-on:\n  - CSX-9\n  - CSX-1') });
  const r = check(dir, ['lint-stories']);
  assert.deepEqual(r.codes, ['STORY_FRONTMATTER'], r.out);
  assert.match(r.out, /depends-on/);
  assert.deepEqual(check(work({ 'knowledge/user-stories/CSX-3.md': story('CSX-3', 'draft').replace('entities: [book]', 'entities:\r\n- book') }), ['lint-stories']).codes, ['STORY_FRONTMATTER']);
});

test('pr: a story branch whose own story has a multi-line dependency list fails, so the blocker cannot be hidden', () => {
  const hidden = story('CSX-1', 'ready').replace('depends-on: []', 'depends-on:\n  - CSX-3');
  const r = pr(work({ 'memory/plans/CSX-1.md': trace({ hash: storyHash(hidden) }) }, { 'knowledge/user-stories/CSX-1.md': hidden }));
  assert.deepEqual(r.codes, ['STORY_FRONTMATTER'], r.out);
});

test('doctor warns when the hook saw an edit call but could not read which file it changed', () => {
  const dir = doctorRepo();
  write(dir, '.harness/hook.log', [
    { ts: 't', event: 'sessionStart', tool: null, decision: 'none', reason: '' },
    { ts: 't', event: 'preToolUse', tool: 'edit', decision: 'none', reason: 'no path read from this edit call (argument keys: uri)' },
    { ts: 't', event: 'preToolUse', tool: 'edit', decision: 'none', reason: 'no path read from this edit call (argument keys: uri)' },
  ].map((e) => JSON.stringify(e)).join('\n'));
  const r = check(dir, ['doctor']);
  assert.equal(r.code, 0, r.out);
  assert.equal(r.out.match(/^NO PATH READ: /gm)?.length, 1, r.out);
  assert.match(r.out, /^NO PATH READ: edit \(argument keys: uri\) /m);
});

// --- TESTS_MISSING: unit tests and integration tests for every change under src/ ---

test('pr: TESTS_MISSING when src changed and no unit test changed', () => {
  const r = pr(work({ 'tests/Api.UnitTests/IsbnTests.cs': null }));
  assert.deepEqual(r.codes, ['TESTS_MISSING'], r.out);
  assert.match(r.out, /no unit test changed under tests\/\*UnitTests\/\*\*/);
  assert.match(r.out, /unit-tests: none/);
});

test('pr: TESTS_MISSING when src changed and no integration test changed', () => {
  // The AC tokens sit in the unit test here, so only the missing kind is reported.
  const r = pr(work({ 'tests/Api.IntegrationTests/BookTests.cs': null, 'tests/Api.UnitTests/IsbnTests.cs': TESTS }));
  assert.deepEqual(r.codes, ['TESTS_MISSING'], r.out);
  assert.match(r.out, /no integration test changed under tests\/\*IntegrationTests\/\*\*/);
});

test('pr: both kinds missing gives two findings', () => {
  const r = pr(work({ 'tests/Api.IntegrationTests/BookTests.cs': null, 'tests/Api.UnitTests/IsbnTests.cs': null, 'tests/Other/Tokens.cs': TESTS,
    'memory/plans/CSX-1.md': trace({ planned: ['tests/Other/**'] }) }));
  assert.deepEqual(r.codes, ['TESTS_MISSING', 'TESTS_MISSING'], r.out);
});

test('pr: "unit-tests: none" in the plan waives the unit tests, and only the unit tests', () => {
  const waived = trace().replace('story: CSX-1\n', 'story: CSX-1\nunit-tests: none\n');
  assert.deepEqual(pr(work({ 'tests/Api.UnitTests/IsbnTests.cs': null, 'memory/plans/CSX-1.md': waived })).codes, []);
  const r = pr(work({ 'tests/Api.IntegrationTests/BookTests.cs': null, 'tests/Api.UnitTests/IsbnTests.cs': TESTS, 'memory/plans/CSX-1.md': waived }));
  assert.deepEqual(r.codes, ['TESTS_MISSING'], r.out);
  assert.match(r.out, /integration test/);
  // Any other value is not a waiver.
  const other = trace().replace('story: CSX-1\n', 'story: CSX-1\nunit-tests: later\n');
  assert.deepEqual(pr(work({ 'tests/Api.UnitTests/IsbnTests.cs': null, 'memory/plans/CSX-1.md': other })).codes, ['TESTS_MISSING']);
});

test('pr: a change that touches no file under src/ needs neither kind', () => {
  // Only a test changed: for example a test strengthened after review.
  const r = pr(work({ 'src/Api/Books/BookEndpoints.cs': null, 'tests/Api.UnitTests/IsbnTests.cs': null }));
  assert.deepEqual(r.codes, [], r.out);
});

test('pr: the test folders are whatever the base config says', () => {
  const custom = JSON.parse(readFileSync(join(HARNESS, 'tests/config.fixture.json'), 'utf8'));
  custom.unitTestPaths = ['tests/Unit/**'];
  custom.integrationTestPaths = ['tests/Integration/**'];
  const files = { 'tests/Api.IntegrationTests/BookTests.cs': null, 'tests/Api.UnitTests/IsbnTests.cs': null,
    'tests/Unit/IsbnTests.cs': UNIT, 'tests/Integration/BookTests.cs': TESTS, 'memory/plans/CSX-1.md': trace({ planned: ['tests/Unit/**', 'tests/Integration/**'] }) };
  assert.deepEqual(pr(work(files, { 'harness/config.json': JSON.stringify(custom) })).codes, []);
  // With the default folders the same files do not count.
  assert.deepEqual(pr(work(files)).codes, ['TESTS_MISSING', 'TESTS_MISSING']);
});

test('pr: a base config from before this check still gets the default folders', () => {
  const old = JSON.parse(readFileSync(join(HARNESS, 'tests/config.fixture.json'), 'utf8'));
  for (const key of ['codePaths', 'unitTestPaths', 'integrationTestPaths']) delete old[key];
  const r = pr(work({ 'tests/Api.UnitTests/IsbnTests.cs': null }, { 'harness/config.json': JSON.stringify(old) }));
  assert.deepEqual(r.codes, ['TESTS_MISSING'], r.out);
});

// --- STACK: a project file must target the framework knowledge/stack.md names (found in a live Copilot run) ---

const STACK_MD = { 'knowledge/stack.md': 'Target framework for every .NET project: `net10.0`.\n' };
const csprojFor = (tf, tag = 'TargetFramework') => `<Project Sdk="Microsoft.NET.Sdk.Web">\n  <PropertyGroup>\n    <${tag}>${tf}</${tag}>\n  </PropertyGroup>\n</Project>\n`;
const withCsproj = (text, baseFiles = STACK_MD) =>
  pr(work({ 'src/Api/Api.csproj': text, 'memory/plans/CSX-1.md': trace({ planned: ['src/Api/Api.csproj'] }) }, baseFiles));

test('pr: STACK when a project file targets another framework than knowledge/stack.md names', () => {
  const r = withCsproj(csprojFor('net11.0'));
  assert.deepEqual(r.codes, ['STACK'], r.out);
  assert.match(r.out, /^FAIL STACK src\/Api\/Api\.csproj targets net11\.0 but knowledge\/stack\.md says net10\.0/m);
});

test('pr: STACK reads Directory.Build.props and every entry of TargetFrameworks', () => {
  const r = pr(work({ 'Directory.Build.props': csprojFor('net10.0;net11.0', 'TargetFrameworks'), 'memory/plans/CSX-1.md': trace({ planned: ['Directory.Build.props'] }) }, STACK_MD));
  assert.deepEqual([...r.codes].sort(), ['PROTECTED', 'STACK'], r.out);
  assert.match(r.out, /Directory\.Build\.props targets net11\.0/);
});

test('pr: no STACK for the framework the stack names, a platform suffix of it, or a repository with no stack file', () => {
  assert.deepEqual(withCsproj(csprojFor('net10.0')).codes, []);
  assert.deepEqual(withCsproj(csprojFor('net10.0-windows')).codes, []);
  assert.deepEqual(withCsproj(csprojFor('net11.0'), {}).codes, []);
});

// --- context <ID>: the story's context in one command ---

test('context prints the story context, and fails clearly for a bad or missing story', () => {
  const dir = work();
  const r = check(dir, ['context', 'CSX-1']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^Story CSX-1 "Add a book" \(status: ready\)$/m);
  assert.match(r.out, /AC2/);
  assert.match(r.out, /^Plan: memory\/plans\/CSX-1\.md, /m);
  const missing = check(dir, ['context', 'CSX-404']);
  assert.equal(missing.code, 1);
  assert.deepEqual(missing.codes, ['STORY_MISSING']);
  const bad = check(dir, ['context', '../secret']);
  assert.equal(bad.code, 2);
  assert.match(bad.out, /context needs a story ID matching/);
});

test('pr: SECRET on a story branch and on a maintenance branch', () => {
  const key = ['AKIA', 'Q3EXAMPLEKEY0ABC'].join('');
  const story = pr(work({ 'src/Api/Books/Aws.cs': `var k = "${key}";\n` }));
  assert.ok(story.codes.includes('SECRET'), story.out);
  const maint = pr(work({ ...NO_CODE, 'docs/setup.md': `Use ${key} to sign in.\n` }), 'harness/tidy');
  assert.deepEqual(maint.codes, ['SECRET'], maint.out);
  assert.ok(!maint.out.includes(key), 'the value is never printed');
});

test('pr: NOTE_FORMAT when the note lacks a section or leaves one empty', () => {
  const partial = pr(work({ 'memory/notes/CSX-1.md': '## Built\nThe add-book endpoint.\n\n## Decisions\n\n' }));
  assert.deepEqual(partial.codes, ['NOTE_FORMAT'], partial.out);
  assert.match(partial.out, /memory\/notes\/CSX-1\.md needs "## Built", "## Decisions" and "## For later stories".*missing or empty: Decisions, For later stories/);
  assert.deepEqual(pr(work()).codes, [], 'the full note passes');
});

test('usage: lists the Copilot chats opened in this folder with their tokens, and no others', () => {
  const dir = work();
  const state = tempDir();
  const log = (cwd, first, calls) => [
    JSON.stringify({ type: 'session.start', timestamp: '2026-12-01T13:02:00.000Z', data: { context: { cwd } } }),
    JSON.stringify({ type: 'user.message', timestamp: '2026-12-01T13:02:01.000Z', data: { content: first } }),
    ...calls.map(([inputTokens, cacheReadTokens, outputTokens]) => JSON.stringify({ type: 'session.usage_record', timestamp: '2026-12-01T13:02:02.000Z', data: { usage: { inputTokens, cacheReadTokens, outputTokens, cost: 1 } } })),
  ].join('\n');
  write(state, 'aaa/events.jsonl', log(dir, 'Plan story CSX-1', [[48000, 0, 200], [52000, 48000, 300]]));
  write(state, 'bbb/events.jsonl', log(tempDir(), 'Another project', [[40000, 0, 100]]));
  write(state, 'ccc/readme.txt', 'no log here');
  const r = check(dir, ['usage'], { HARNESS_COPILOT_STATE: state });
  assert.equal(r.code, 0, r.out);
  // Credits come first: Copilot charges per model call at the model's rate, not per token.
  assert.match(r.out, /^2026-12-01 13:02 {2}credits {3}2\.00 {2}calls {3}2 {2}largest prompt {2}52,000 {2}input {4}100,000 {2}Plan story CSX-1$/m);
  assert.doesNotMatch(r.out, /Another project/);
  assert.match(r.out, /^total: 1 chats, 2\.00 credits, 2 model calls, 100,000 input tokens$/m);
  assert.match(check(dir, ['usage'], { HARNESS_COPILOT_STATE: join(state, 'missing') }).out, /^total: 0 chats/m);
});

// --- accessibility: a change to the web client needs a WCAG 2.2 AA scan in the story's web tests ---

const WCAG = "['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']";
const webTest = (scan) => `import AxeBuilder from '@axe-core/playwright';
test('CSX-1/AC1 adds a book', async ({ page }) => {
  await page.goto('/books/new');
${scan}});
`;
const SCAN = `  const results = await new AxeBuilder({ page }).withTags(${WCAG}).analyze();\n  expect(results.violations).toEqual([]);\n`;
const webStory = (spec) => pr(work({
  'web/src/BookForm.tsx': '// form\n',
  ...(spec === null ? {} : { 'web/tests/book-form.spec.ts': spec }),
  'memory/plans/CSX-1.md': trace({ planned: ['web/src/**', 'web/tests/**'] }),
}));

test('pr: A11Y_UNTESTED when the web client changed and no web test of the story scans for WCAG 2.2 AA', () => {
  const none = webStory(null);
  assert.deepEqual(none.codes, ['A11Y_UNTESTED'], none.out);
  assert.match(none.out, /code under web\/src\/\*\* changed but no web test of CSX-1 runs an axe scan with the tags wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa and asserts on its violations/);
  assert.deepEqual(webStory(webTest('')).codes, ['A11Y_UNTESTED'], 'a web test with no scan');
  assert.deepEqual(webStory(webTest(SCAN.replace(", 'wcag22aa'", ''))).codes, ['A11Y_UNTESTED'], 'the WCAG 2.2 tag is missing');
  assert.deepEqual(webStory(webTest(SCAN.replace('  expect(results.violations).toEqual([]);\n', ''))).codes, ['A11Y_UNTESTED'], 'the result is not asserted');
  // A scan in a test that belongs to another story proves nothing about this one.
  assert.deepEqual(webStory(webTest(SCAN).replace('CSX-1/AC1', 'CSX-9/AC1')).codes, ['A11Y_UNTESTED']);
});

test('pr: a web story with a WCAG 2.2 AA scan passes, and a story with no web change needs none', () => {
  assert.deepEqual(webStory(webTest(SCAN)).codes, [], 'scan with all five tags, asserted');
  assert.deepEqual(pr(work()).codes, [], 'no web change');
});

test('pr: A11Y_WEAKENED when a web test switches off an axe rule or leaves part of the page out', () => {
  const off = webStory(webTest(SCAN.replace('.analyze()', ".disableRules(['color-contrast']).analyze()")));
  assert.deepEqual(off.codes, ['A11Y_WEAKENED'], off.out);
  assert.match(off.out, /web\/tests\/book-form\.spec\.ts switches off an axe rule or leaves part of the page out/);
  assert.deepEqual(webStory(webTest(SCAN.replace('.analyze()', ".exclude('#legacy').analyze()"))).codes, ['A11Y_WEAKENED']);
});
