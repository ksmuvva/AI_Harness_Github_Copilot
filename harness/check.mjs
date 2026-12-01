#!/usr/bin/env node
// Enforcement checks. Prints `FAIL <CODE> <message>` per finding, then PASS or FAILED (<n>).
// Exit 0 pass, 1 findings, 2 usage or environment error.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  acToken, backlogReport, badSource, blockerLabels, branchKind, bullets, changedFiles, dotnetRuntimes, git, lintStory, loadConfig, loadStories, matchesAny,
  missingDotnetRuntime, newPackages, parseFrontmatter, planInfo, scopeFindings, sections, storyContext, storyHash, storyIdFromBranch, toolKind, withDefaults,
} from './lib.mjs';

const USAGE = `usage: node harness/check.mjs <command> [--root <dir>]
  lint-stories                          lint every story file
  backlog                               show what can start, what is blocked and the build order
  hash <ID>                             print the story hash for a plan file
  context <ID>                          print everything about one story: ACs, dependencies, tables, notes, plan state
  pr [--base <ref>] [--branch <name>]   check the change set (base defaults to origin/main)
  doctor                                check the local set-up`;

const REQUIRED_FILES = [
  '.github/copilot-instructions.md',
  '.github/hooks/harness.json',
  'knowledge/README.md',
  'harness/config.json',
];
// Built from parts so this source does not spell another assistant's name.
const SECOND_SOURCES = ['.cl' + 'aude', 'CL' + 'AUDE.md', 'CL' + 'AUDE.local.md', 'AGENTS.md', 'GEMINI.md', '.agents', '.github/copilot/settings.json'];
const BUILD_OUTPUT = /(^|\/)(bin|obj|node_modules)\//;

const read = (root, file) => (existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : null);

function config(root) {
  try {
    return loadConfig(root);
  } catch {
    throw new Error(`cannot read harness/config.json under ${root}; run from the repo root or pass --root <dir>`);
  }
}

const lintFile = (root, cfg, file) =>
  lintStory(root, cfg, file).map((f) => ({ code: f.code, message: `${file}: ${f.message}` }));

function lintAll(root, cfg) {
  const stories = loadStories(root, cfg);
  return [
    ...stories.flatMap((s) => lintFile(root, cfg, s.file)),
    ...backlogReport(stories).problems,
  ];
}

function backlog(root, cfg) {
  const r = backlogReport(loadStories(root, cfg));
  const list = (ids) => ids.join(', ') || '(none)';
  console.log(`Counts: ${r.counts.draft} draft, ${r.counts.ready} ready, ${r.counts.done} done`);
  console.log(`Can start now: ${list(r.startable)}`);
  console.log(`Blocked:${r.blocked.length ? '' : ' (none)'}`);
  for (const b of r.blocked) console.log(`  ${b.id} waits for ${b.by.join(', ')}`);
  console.log(`Build order: ${list(r.order)}`);
  return lintAll(root, cfg);
}

function untestedAcs(root, cfg, id, acIds) {
  const left = new Set(acIds);
  // Tracked plus untracked-but-not-ignored, so an old test report or other ignored artefact cannot satisfy an AC.
  for (const file of git(root, 'ls-files', '-co', '--exclude-standard', '-z').split('\0')) {
    if (!left.size) break;
    if (!file || BUILD_OUTPUT.test(file) || !matchesAny(file, cfg.testPaths) || !existsSync(join(root, file))) continue;
    const text = readFileSync(join(root, file), 'utf8');
    // The guards stop AC1 being satisfied by AC10, or T-1 by CST-1.
    for (const ac of left) if (acToken(id, ac).test(text)) left.delete(ac);
  }
  return [...left];
}

function storyChecks(root, cfg, id, base, files) {
  const out = [];
  const add = (code, message) => out.push({ code, message });
  const storyFile = `${cfg.storyDir}/${id}.md`;
  const traceFile = `${cfg.traceDir}/${id}.md`;
  const noteFile = `${cfg.notesDir}/${id}.md`;

  const story = read(root, storyFile);
  let acIds = [];
  if (story === null) add('STORY_MISSING', `${storyFile} does not exist`);
  else {
    out.push(...lintFile(root, cfg, storyFile));
    const { data, body } = parseFrontmatter(story);
    if (data.status !== 'ready') add('STORY_NOT_READY', `${storyFile} is ${data.status || 'not ready'}; only a ready story is built, and a code owner sets that on a maintenance branch`);
    acIds = bullets(sections(body)['acceptance criteria']).map((b) => b.match(/^\*\*(AC\d+)\*\*/)?.[1]).filter(Boolean);

    const waits = blockerLabels(loadStories(root, cfg), id);
    if (waits.length) add('STORY_BLOCKED', `${storyFile} waits for ${waits.join(', ')}; a story is built only when every story in depends-on is done`);
  }

  const scope = scopeFindings(root, cfg, id, base, files);
  out.push(...scope.filter((f) => f.code === 'PROTECTED'));

  const plan = planInfo(root, cfg, id);
  if (plan === null) add('TRACE_MISSING', `${traceFile} does not exist; use the plan-story skill first`);
  else {
    if (plan.story !== id) add('TRACE_STORY', `${traceFile} is for story "${plan.story}", not ${id}`);
    if (story !== null && plan.hash !== storyHash(story))
      add('TRACE_STALE', `${storyFile} changed after ${traceFile} was written; use the story-change-impact skill`);
    // Fails closed: a question under another heading, or a section left empty, must not read as "none".
    if (plan.questions === null)
      add('QUESTIONS', `${traceFile} needs a "## Questions" section holding "- (none)" or one "- " bullet per question`);
    else if (plan.questions.length) add('QUESTIONS', `${traceFile} has ${plan.questions.length} open question(s)`);
    if (!plan.sources?.length)
      add('PLAN_SOURCES', `${traceFile} needs a "## Sources" section listing the files under ${cfg.knowledgeDir}/ that the plan was built from`);
    else
      for (const s of plan.sources) {
        const why = badSource(root, cfg, s);
        if (why) add('PLAN_SOURCES', `source "${s}" in ${traceFile} ${why}`);
      }
  }

  out.push(...scope.filter((f) => f.code !== 'PROTECTED'));

  if (files.some((f) => matchesAny(f, cfg.productPaths)) && !existsSync(join(root, noteFile)))
    add('NOTE_MISSING', `${noteFile} does not exist; the implement-story skill writes it when the story is built`);

  // Every change under the code paths comes with both kinds of test. A deleted test does not count.
  // The plan may waive the unit tests ("unit-tests: none") where there is no logic to call on its own; the reviewer sees it.
  if (files.some((f) => matchesAny(f, cfg.codePaths))) {
    const changed = (globs) => files.some((f) => matchesAny(f, globs) && existsSync(join(root, f)));
    const code = cfg.codePaths.join(', ');
    if (plan?.unitTests !== 'none' && !changed(cfg.unitTestPaths))
      add('TESTS_MISSING', `code under ${code} changed but no unit test changed under ${cfg.unitTestPaths.join(', ')}; add unit tests for the logic, or, if the change has no logic that can be called on its own, set "unit-tests: none" in ${traceFile} and say why in its plan table`);
    if (!changed(cfg.integrationTestPaths))
      add('TESTS_MISSING', `code under ${code} changed but no integration test changed under ${cfg.integrationTestPaths.join(', ')}; add an integration test for each acceptance criterion`);
  }

  for (const ac of untestedAcs(root, cfg, id, acIds))
    add('AC_UNTESTED', `no test under ${cfg.testPaths.join(', ')} carries the token ${id}/${ac}`);

  return out;
}

function pr(root, cfg, opts) {
  try {
    git(root, 'rev-parse', '--git-dir');
  } catch {
    throw new Error(`${root} is not a git repository (or git is not on PATH)`);
  }
  const branch = opts.branch || process.env.GITHUB_HEAD_REF || git(root, 'branch', '--show-current').trim();
  const wrongBranch = () => [{
    code: 'BRANCH',
    message: `branch "${branch}" is neither story/<ID> (ID matching ${cfg.storyIdPattern}) nor a maintenance branch (${cfg.maintenanceBranchPrefixes.join(', ')})`,
  }];
  if (branchKind(branch, cfg) === 'other') return wrongBranch();

  const base = opts.base || 'origin/main';
  try {
    git(root, 'rev-parse', '--verify', '--quiet', `${base}^{commit}`);
  } catch {
    throw new Error(`base ref "${base}" not found; fetch it or pass --base <ref>`);
  }
  // The rules come from the base branch, so a branch cannot relax the config it is checked against.
  try {
    cfg = withDefaults(JSON.parse(git(root, 'show', `${base}:./harness/config.json`)));
  } catch {
    // the base has no harness yet (first import): the working-tree config applies
  }
  const kind = branchKind(branch, cfg);
  if (kind === 'other') return wrongBranch();
  try {
    git(root, 'merge-base', base, 'HEAD');
  } catch {
    // Unrelated histories fall back to the empty tree in changedFiles; a shallow clone would report every file.
    if (git(root, 'rev-parse', '--is-shallow-repository').trim() === 'true')
      throw new Error('this is a shallow clone, so the merge base cannot be found; run: git fetch --unshallow');
  }
  const files = changedFiles(root, base);

  if (kind === 'story') return storyChecks(root, cfg, storyIdFromBranch(branch, cfg), base, files);
  return [
    ...lintAll(root, cfg),
    ...files
      .filter((f) => matchesAny(f, cfg.productPaths))
      .map((f) => ({ code: 'MAINT_PRODUCT', message: `${f} is product code and must not change on a maintenance branch` })),
    ...newPackages(root, base, files, cfg)
      .map((p) => ({ code: 'PACKAGE', message: `${p.kind} package ${p.name} in ${p.file} is new and not in allowedPackages` })),
  ];
}

function doctor(root) {
  const out = [];
  const add = (code, message) => out.push({ code, message });

  const node = process.env.HARNESS_NODE_VERSION || process.versions.node; // the variable exists so the check can be tested
  if (Number(node.split('.')[0]) < 20) add('DOCTOR_NODE', `Node ${node} found; 20 or later is required`);
  try {
    git(root, 'rev-parse', '--git-dir');
  } catch {
    add('DOCTOR_GIT', `${root} is not a git repository (or git is not on PATH)`);
  }
  const dotnet = missingDotnetRuntime(read(root, 'knowledge/stack.md'), dotnetRuntimes());
  if (dotnet) add('DOCTOR_DOTNET', dotnet);
  for (const f of REQUIRED_FILES) if (!existsSync(join(root, f))) add('DOCTOR_FILE', `${f} is missing`);
  for (const f of SECOND_SOURCES)
    if (existsSync(join(root, f)))
      add('DOCTOR_SECOND_SOURCE', `${f} is another AI assistant's config at the repo root; the Copilot runtime may read it, so remove it`);

  const log = (read(root, '.harness/hook.log') ?? '').split(/\r?\n/).flatMap((line) => {
    try {
      const entry = JSON.parse(line);
      return entry && typeof entry === 'object' ? [entry] : [];
    } catch {
      return [];
    }
  });
  const missing = ['sessionStart', 'preToolUse'].filter((ev) => !log.some((e) => e.event === ev));
  if (missing.length)
    add('DOCTOR_HOOKS', `.harness/hook.log has no ${missing.join(' or ')} entry; open a Copilot chat in this trusted folder, send one prompt, then rerun doctor`);

  const pre = log.filter((e) => e.event === 'preToolUse');
  if (pre.length && !pre.some((e) => e.tool && e.decision !== 'error'))
    add('DOCTOR_HOOKS', '.harness/hook.log has preToolUse entries but none names a tool; the hook cannot read what Copilot sends (see "reason" in the log)');

  console.log(`last hook call: ${log.at(-1)?.ts ?? '(never)'}`);
  console.log(`tools seen: ${[...new Set(log.map((e) => e.tool).filter(Boolean))].sort().join(', ') || '(none)'}`);
  console.log(`denies: ${log.filter((e) => e.decision === 'deny').length}`);
  console.log(`events seen: ${[...new Set(log.map((e) => e.event).filter(Boolean))].sort().join(', ') || '(none)'}`);
  // A warning, not a failure: until a live session has been logged, nobody knows every name VS Code sends.
  const unknown = [...new Set(log.map((e) => e.tool).filter((name) => name && toolKind(name) === null))].sort();
  if (unknown.length)
    console.log(`NOT RECOGNISED: ${unknown.join(', ')} (the hook cannot check or block these tools; send this line to a code owner)`);
  const blind = [...new Set(log.filter((e) => /^no path read/.test(e.reason ?? '')).map((e) => `${e.tool} ${e.reason.match(/\(.*\)$/)?.[0] ?? ''}`))].sort();
  for (const call of blind) console.log(`NO PATH READ: ${call} (an edit call whose file the hook could not see, so it was not checked; send this line to a code owner)`);
  return out;
}

function report(findings) {
  for (const f of findings) console.log(`FAIL ${f.code} ${f.message}`);
  console.log(findings.length ? `FAILED (${findings.length})` : 'PASS');
  return findings.length ? 1 : 0;
}

function main(argv) {
  const opts = { root: process.cwd() };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i].match(/^--(root|base|branch)$/)?.[1];
    if (name && argv[i + 1] === undefined) throw new Error(`${argv[i]} needs a value\n${USAGE}`);
    if (name) opts[name] = argv[++i];
    else if (argv[i].startsWith('--')) throw new Error(`unknown option ${argv[i]}\n${USAGE}`);
    else pos.push(argv[i]);
  }
  const [command, id] = pos;
  const root = opts.root;

  if (command === 'doctor') return report(doctor(root));
  if (command === 'lint-stories') return report(lintAll(root, config(root)));
  if (command === 'backlog') return report(backlog(root, config(root)));
  if (command === 'pr') return report(pr(root, config(root), opts));
  if (command === 'context') {
    const cfg = config(root);
    // The pattern check also keeps the ID from being used as a path.
    if (!id || !new RegExp(cfg.storyIdPattern).test(id)) throw new Error(`context needs a story ID matching ${cfg.storyIdPattern}\n${USAGE}`);
    const text = storyContext(root, cfg, id);
    if (text === null) return report([{ code: 'STORY_MISSING', message: `${cfg.storyDir}/${id}.md does not exist` }]);
    console.log(text);
    return 0;
  }
  if (command === 'hash') {
    const cfg = config(root);
    // The pattern check also keeps the ID from being used as a path.
    if (!id || !new RegExp(cfg.storyIdPattern).test(id)) throw new Error(`hash needs a story ID matching ${cfg.storyIdPattern}\n${USAGE}`);
    const story = read(root, `${cfg.storyDir}/${id}.md`);
    if (story === null) return report([{ code: 'STORY_MISSING', message: `${cfg.storyDir}/${id}.md does not exist` }]);
    console.log(storyHash(story));
    return 0;
  }
  throw new Error(`${command ? `unknown command "${command}"` : 'no command given'}\n${USAGE}`);
}

try {
  // exitCode rather than process.exit(), so piped output is flushed before the process ends.
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  console.error(`check: ${err.message}`);
  process.exitCode = 2;
}
