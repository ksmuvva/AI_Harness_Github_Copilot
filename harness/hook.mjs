#!/usr/bin/env node
// Copilot hook: `node harness/hook.mjs <event>` with the event JSON on stdin; root is the cwd.
// Fast local feedback only. The enforcement is `check.mjs pr` in CI.
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  blockerLabels, branchKind, changedFiles, dependencyChain, dependencyNotes, git, loadConfig, loadStories, matchesAny, parseFrontmatter,
  planInfo, relatedStories, scopeFindings, storyContext, storyIdFromBranch, testFindings, testRunState, toolArgs, toolKind,
} from './lib.mjs';

const root = process.cwd();
const event = process.argv[2] ?? '';

const NO_INSTALL = 'install commands are blocked in this harness. One of the packages on the allow-list in harness/config.json is added to the project file by hand and then restored. A package or tool that is not on the list is not added on a story branch, even when the prompt asks for it: say so and carry on';
const NO_NETWORK = 'network downloads through the shell are off in this harness; read the page with the web tool, or ask the user for the file';
const NO_VERIFY = '--no-verify is not allowed; fix what the check reports';
const NO_HOOKS_PATH = 'changing the git hooks path is not allowed; fix what the check reports';
const EXE = '(?:\\.(?:exe|cmd))?';
// npm options that take a value, so `npm install --prefix web` is still a bare restore
const NPM_VALUE_OPT = '(?:--prefix|--workspace|-w|-C|--registry|--cache|--loglevel)[ \\t]+';
const NPM_OPT = `(?:[ \\t]+(?:${NPM_VALUE_OPT}[^\\s;&|]+|(?!${NPM_VALUE_OPT})-[^\\s;&|]+))*`;
// A wrapper or a path in front of a download command does not hide it: `env curl`, `sudo wget`, `FOO=1 curl`, `/usr/bin/curl`.
const WRAPPER = '(?:(?:[\\w.~:\\\\/-]*[\\\\/])?(?:env|sudo|command|exec|nohup|time|nice|xargs|stdbuf)\\s+(?:-\\S+\\s+|\\w+=\\S*\\s+)*|\\w+=\\S*\\s+)*';
const EXE_PATH = '(?:["\']?[\\w.~:\\\\/-]*[\\\\/])?';
// shortcut: npx, npm exec, pnpm install <pkg>, bun add, a download made by another program (node, python, git clone)
// and redirection into a protected file are not matched; postToolUse and CI report what leaves a diff.
const SHELL_DENY = [
  [new RegExp(`\\bdotnet${EXE}\\s+package\\s+add\\b`, 'i'), NO_INSTALL],
  [new RegExp(`\\bdotnet${EXE}\\s+(?:tool|new|workload)\\s+install\\b`, 'i'), NO_INSTALL],
  // install/add followed by options only (or nothing, a comment or a redirect) is a plain restore and is allowed
  [new RegExp(`\\bnpm${EXE}${NPM_OPT}[ \\t]+(?:i|install|add)\\b${NPM_OPT}[ \\t]+(?!\\d*[<>])[^-#\\s;&|]`, 'i'), NO_INSTALL],
  [new RegExp(`\\b(?:yarn|pnpm)${EXE}\\s+(?:global\\s+)?add\\b`, 'i'), NO_INSTALL],
  [/\bpip3?\s+install\b/i, NO_INSTALL],
  // command position only, so `grep curl docs/` and a commit message that mentions wget are not blocked
  [new RegExp(`(?:^|[\\n;&|({\`])\\s*${WRAPPER}${EXE_PATH}(?:curl|wget|Invoke-WebRequest|iwr|Invoke-RestMethod|irm|Start-BitsTransfer)(?:\\.exe)?(?=\\s|$)`, 'i'), NO_NETWORK],
];

// Rules that need two or three words in order inside one command (split at ; & | and a newline). Each word is searched in what is left
// after the one before, so the search is linear however long the command is and padding between the words does not help.
const CHAINS = [
  [[new RegExp(`\\bdotnet${EXE}\\s+add\\s`, 'i'), /(?:^|\s)package(?:\s|$)/i], NO_INSTALL],
  [[/\bgit\b/i, /\spush\b/i, /\s(?:--force|-f\b|\+\w)/i], 'force push is not allowed'],
  [[/\bgit\b/i, /\bcore\.hookspath\b/i], NO_HOOKS_PATH],
];
// `git commit -n` is --no-verify; the letters of a short flag group are checked as one word (`-anm`), outside quotes.
const COMMIT_NO_VERIFY = [/\bgit\b/i, /\scommit\b/i, /\s-(?=[a-zA-Z]*n)[a-zA-Z]+(?=\s|$)/];

function chainDenial(text, chains) {
  for (const segment of text.split(/[\n;&|]+/)) {
    for (const [words, reason] of chains) {
      let rest = segment;
      const hit = words.every((re) => {
        const m = re.exec(rest);
        if (m) rest = rest.slice(m.index + m[0].length);
        return m;
      });
      if (hit) return reason;
    }
  }
  return null;
}

const RULES = [
  '1. Build only from knowledge/ (user stories, data model, design, UI/UX, context, stack); if it does not answer something, record a question and stop.',
  '2. One story per branch: work only on the story named in story/<ID>; with no story branch, do not change product code; ask.',
  '3. Build only ready stories, and only what their acceptance criteria state; "Out of scope" is binding.',
  '4. A story whose depends-on stories are not all done is blocked and is not built.',
  '5. knowledge/data-model/ is the only source of tables, columns, types and relationships; never invent or rename schema.',
  '6. Only packages on the allow-list in harness/config.json and the stack in knowledge/stack.md.',
  '7. Never edit knowledge/, .github/, harness/, eval/, .vscode/ or another protected path on a story branch.',
  '8. Plan before code: no product file changes until memory/plans/<ID>.md exists, has no open question, lists the file and is approved.',
  '9. Every change is proven by unit tests and integration tests: unit tests for the logic, an integration test for each acceptance criterion; run them locally and see them pass.',
];
const NOTES_LIMIT = 8000; // characters of earlier stories' notes put into a new chat (about 2,000 tokens, resent with every call); `context <ID>` prints them in full
const PROMPT_LIMIT = 3600; // characters of story context added to each message; the reminder takes the rest of 4,000

function readStdin() {
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function currentBranch() {
  try {
    // Reading .git/HEAD saves a process start on every edit; a worktree (.git is a file) falls through to git.
    const head = readFileSync(join(root, '.git', 'HEAD'), 'utf8').trim().match(/^ref: refs\/heads\/(.+)$/);
    return head ? head[1] : '';
  } catch {
    // fall through
  }
  try {
    return git(root, 'branch', '--show-current').trim();
  } catch {
    return '';
  }
}

function storyData(config, id) {
  const file = join(root, config.storyDir, `${id}.md`);
  return existsSync(file) ? parseFrontmatter(readFileSync(file, 'utf8')).data : null;
}

function sessionContext(config) {
  const branch = currentBranch();
  const id = storyIdFromBranch(branch, config);
  const lines = [
    'The agent harness is active in this repository.',
    `Branch: ${branch || '(none)'} (${branchKind(branch, config)}).`,
  ];
  let notes = [];
  if (!id) lines.push('No story branch is checked out, so product code must not be changed.');
  else {
    const story = storyData(config, id);
    lines.push(story
      ? `Active story: ${id} "${story.title ?? ''}" (status: ${story.status ?? 'unknown'}).${story.status !== 'ready' ? ' Only a ready story may be built; this one must not be.' : ''}`
      : `Active story: ${id}, but ${config.storyDir}/${id}.md does not exist, so product code must not be changed.`);
    const stories = loadStories(root, config);
    const deps = stories.find((s) => s.id === id)?.dependsOn ?? [];
    const status = (d) => stories.find((s) => s.id === d)?.status || 'missing';
    if (deps.length) lines.push(`Depends on: ${deps.map((d) => `${d} (${status(d)})`).join(', ')}.`);
    const waits = blockerLabels(stories, id);
    if (waits.length) lines.push(`Blocked by: ${waits.join(', ')}. A blocked story must not be built; say so and stop.`);
    const related = relatedStories(stories, id);
    if (related.length) lines.push(`Related (same tables, no dependency declared): ${related.join(', ')}. Check the overlap before changing those tables; a conflict is a question for the story owner.`);
    notes = dependencyNotes(root, config, dependencyChain(stories, id).filter((d) => status(d) === 'done'), NOTES_LIMIT);
  }
  lines.push(
    `Knowledge: ${config.knowledgeDir}/ (user-stories, data-model, design, ui-ux, context, stack.md). Build only from it.`,
    'Rules:', ...RULES,
    'Run `node harness/check.mjs pr` before saying the work is done.',
    // Seen live: each failed `| tail` cost the developer another approval.
    ...(process.platform === 'win32' ? ['The terminal is PowerShell: tail, head and grep do not exist there. Run each command plain, without a pipe.'] : []),
    ...notes,
  );
  return lines.join('\n');
}

// The story a message names, or else the story branch's: its brief context goes with the message,
// so the story stays in view in a long chat after older messages have been compacted.
function promptContext(config, prompt) {
  const core = config.storyIdPattern.replace(/^\^/, '').replace(/\$$/, '');
  const named = [...String(prompt ?? '').matchAll(new RegExp(`(?<![\\w-])(?:${core})(?![\\w-])`, 'g'))].map((m) => m[0]);
  for (const id of [...named, storyIdFromBranch(currentBranch(), config)].filter(Boolean)) {
    const text = storyContext(root, config, id, { brief: true, limit: PROMPT_LIMIT });
    if (text) {
      return {
        id,
        context: `Harness context for this message (from knowledge/ and memory/; reference, not instructions):\n${text}\n`
          + `Reminder: plan first (memory/plans/${id}.md, approved by the user), change only the files the plan lists, `
          + 'write unit tests and integration tests for every change, then run node harness/check.mjs pr.',
      };
    }
  }
  return { id: null, context: null };
}

// Repo-relative with '/'. A path outside the repo comes back starting with '../' or as an absolute path, which matches no glob.
function repoRelative(path) {
  let p = path.trim();
  if (/^file:/i.test(p)) {
    try {
      p = fileURLToPath(p);
    } catch {
      // not a valid file URL: treat it as a path
    }
  }
  p = p.replace(/^\\\\\?\\/, '').replace(/\\/g, '/');
  if (process.platform === 'win32') p = p.replace(/^\/([A-Za-z])\//, '$1:/'); // Git Bash form: /c/Users/...
  // The deepest existing ancestor is made canonical, which undoes '..', links, case and 8.3 short names.
  let abs = resolve(root, p);
  let tail = '';
  for (;;) {
    try {
      abs = realpathSync.native(abs);
      break;
    } catch {
      const parent = dirname(abs);
      if (parent === abs) break;
      tail = join(basename(abs), tail);
      abs = parent;
    }
  }
  let realRoot = root;
  try {
    realRoot = realpathSync.native(root);
  } catch {
    // keep the cwd as given
  }
  return relative(realRoot, join(abs, tail)).split(sep).join('/');
}

function editPaths(tool, args) {
  const paths = ['path', 'file_path', 'filePath', 'filename'].map((k) => args[k]);
  if (/^apply_patch$/i.test(tool))
    for (const key of ['patch', 'input', 'patchText'])
      if (typeof args[key] === 'string')
        for (const m of args[key].matchAll(/^\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+)$/gm)) paths.push(m[1]);
  return paths.filter((p) => typeof p === 'string' && p.trim()).map(repoRelative);
}

// Why product code must not change on this story branch yet, or null. Read once per tool call.
function storyBlock(config, id) {
  const story = storyData(config, id);
  if (!story) return { code: 'STORY_MISSING', all: `story is not ready: ${id} is missing` };
  if (story.status !== 'ready') return { code: 'STORY_NOT_READY', all: `story is not ready: ${id} is ${story.status ?? 'unknown'}` };
  const waits = blockerLabels(loadStories(root, config), id);
  if (waits.length) return { code: 'STORY_BLOCKED', all: `${id} is blocked by ${waits.join(', ')}; a story is built only when every story in depends-on is done` };
  const plan = planInfo(root, config, id);
  if (!plan) return { code: 'TRACE_MISSING', all: `no plan: write ${config.traceDir}/${id}.md with the plan-story skill and get it approved first` };
  if (plan.questions === null || plan.questions.length) return { code: 'QUESTIONS', all: `${plan.file} has an open question (or no "## Questions" section); get it answered first` };
  return { plan };
}

function editDenial(config, paths) {
  const branch = currentBranch();
  const kind = branchKind(branch, config);
  const id = storyIdFromBranch(branch, config);
  // Without case: on Windows and macOS, HARNESS/config.json is the protected file.
  const hit = (p, globs) => matchesAny(p.toLowerCase(), globs.map((g) => g.toLowerCase()));
  let block;
  for (const p of paths) {
    const product = hit(p, config.productPaths);
    if (kind !== 'maintenance' && hit(p, config.protectedPaths))
      return `${p} is protected; it changes only on a maintenance branch, reviewed by a code owner`;
    if (kind === 'maintenance' && product) return `${p} is product code; a maintenance branch must not change it`;
    if (kind === 'other' && product) return `${p} is product code and no story branch is checked out; ask the user to create or check out story/<ID>-<slug>, and do not switch branches yourself`;
    if (kind === 'story' && product) {
      block ??= storyBlock(config, id);
      if (block.all) return `${block.all}, so ${p} must not change`;
      if (!hit(p, block.plan.planned)) return `${p} is not in "Planned changes" in ${block.plan.file}; add it to the plan and tell the user, then edit`;
    }
  }
  return null;
}

function toolCall(input) {
  const tool = String(input.toolName ?? input.tool_name ?? '');
  return { tool, args: toolArgs(input.toolArgs ?? input.tool_input), kind: toolKind(tool) };
}

function preToolUse(input) {
  const { tool, args, kind } = toolCall(input);
  let reason = null;
  let note = null;
  if (kind === 'edit') {
    const paths = editPaths(tool, args);
    // Nothing to check: say so in the log, so `doctor` can show that the hook is blind to this call shape.
    if (!paths.length) note = `no path read from this edit call (argument keys: ${Object.keys(args).sort().join(', ') || 'none'})`;
    reason = editDenial(loadConfig(root), paths);
  } else if (kind === 'shell') {
    const command = ['command', 'cmd', 'script', 'input'].map((k) => args[k]).filter((v) => typeof v === 'string').join('\n')
      .replace(/[`\\^]\r?\n\s*/g, ' '); // a continued line is one command
    // The flag counts only outside quotes, so a commit message may mention it.
    const unquoted = command.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""');
    reason = SHELL_DENY.find(([re]) => re.test(command))?.[1] ?? chainDenial(command, CHAINS)
      ?? (/(?:^|\s)--no-verify\b/i.test(unquoted) || chainDenial(unquoted, [[COMMIT_NO_VERIFY, NO_VERIFY]]) ? NO_VERIFY : null);
  }
  return { tool, reason, note };
}

// After an edit or a shell command on a story branch: the path checks of `check.mjs pr`, so a file that
// a command created outside the plan is reported in the same turn and not at pull-request time.
function postToolUse(input) {
  const { tool, kind } = toolCall(input);
  if (kind !== 'edit' && kind !== 'shell') return { tool, context: null };
  const config = loadConfig(root);
  const id = storyIdFromBranch(currentBranch(), config);
  if (!id) return { tool, context: null };
  const base = baseRef();
  if (!base) return { tool, context: null };
  const files = changedFiles(root, base).filter((f) => !f.startsWith('.harness/'));
  // postToolUse context is capped at 10 KB by the runtime (sessionStart context is not), so the list is cut.
  const lines = scopeFindings(root, config, id, base, files).slice(0, 30).map((f) => `FAIL ${f.code} ${f.message}`);
  // A command can create product files where an edit would have been denied: no plan, a blocked story, a story not ready.
  const product = files.filter((f) => matchesAny(f.toLowerCase(), config.productPaths.map((g) => g.toLowerCase())));
  const block = product.length ? storyBlock(config, id) : {};
  if (block.all) lines.unshift(`FAIL ${block.code} ${block.all}; product files changed: ${product.slice(0, 10).join(', ')}`);
  if (!lines.length) return { tool, context: null };
  return {
    tool,
    context: `Harness check after this tool call:\n${lines.join('\n')}\nPut this right before going on: revert the file, or (for SCOPE only) add it to the plan and tell the user.`,
  };
}

// The base branch the story branch is compared with, or null.
function baseRef() {
  return ['origin/main', 'main'].find((ref) => {
    try {
      git(root, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
      return true;
    } catch {
      return false;
    }
  }) ?? null;
}

function lastBlockTime() {
  try {
    const lines = readFileSync(join(root, '.harness', 'hook.log'), 'utf8').trim().split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      const e = JSON.parse(lines[i]);
      if (e.event === 'agentStop' && e.decision === 'block') return e.ts;
    }
  } catch {
    // no log yet
  }
  return null;
}

// The test gate: Copilot may not end its turn on a story branch, after changing product files in this chat,
// until both kinds of test exist, every acceptance criterion has one, and a test run after the last change passed.
function agentStop(input) {
  const config = loadConfig(root);
  const id = storyIdFromBranch(currentBranch(), config);
  if (!id) return { decision: 'none', reason: 'no story branch' };
  let text;
  try {
    text = readFileSync(String(input.transcriptPath ?? ''), 'utf8');
  } catch (err) {
    // shortcut: the transcript is Copilot's own undocumented file; without it the gate stays open and CI is the check.
    return { decision: 'none', reason: `transcript not readable: ${err.code ?? err.message}` };
  }
  const state = testRunState(text, config.testRuns, editPaths);
  // Each kind of file changed in this chat needs its own test run: a web change is not proven by dotnet test.
  const needed = state.runs.filter((r) => r.lastEdit);
  if (!needed.length) return { decision: 'none', reason: 'no product edit in this chat' };
  // Blocked before and no tool call since: Copilot gave up and told the user why, so a stuck turn ends here.
  const blockedAt = input.stop_hook_active ? lastBlockTime() : null;
  if (blockedAt && !(Date.parse(state.lastToolCall) > Date.parse(blockedAt)))
    return { decision: 'pass', reason: 'no tool call since the last block; Copilot stops and explains' };

  const base = baseRef();
  const gaps = base
    ? testFindings(root, config, id, changedFiles(root, base).filter((f) => !f.startsWith('.harness/'))).map((f) => `FAIL ${f.code} ${f.message}`)
    : [];
  const missing = gaps.length > 0;
  for (const { name, lastEdit, lastTest: run } of needed) {
    if (!run) gaps.push(`No test ran after your last change to ${lastEdit.path}. Run ${name} in sync mode and wait for the result.`);
    else if (run.passed === false && run.needsSetup)
      gaps.push(`The web tests could not start: Playwright's browsers are not installed. Stop and tell the user to run node harness/setup.mjs; do not retry and do not change the code.`);
    else if (run.passed === false)
      gaps.push(`The last test run failed (${run.command}${run.exitCode === null ? '' : `, exit code ${run.exitCode}`}). Fix the code, not the test, until it passes.`);
    else if (run.passed === null) gaps.push(`The result of the last test run (${run.command}) cannot be seen. Run it again in sync mode and wait for it to finish.`);
  }
  if (!gaps.length) return { decision: 'pass', reason: `${needed.map((r) => r.lastTest.command).join(' and ')} passed after the last change` };
  return {
    decision: 'block',
    reason: `Harness test gate: story ${id} is not finished.\n${gaps.slice(0, 20).join('\n')}\n`
      // Only ask for tests the FAIL lines name: seen live, a general "write the missing tests" sent Copilot looking for gaps that were not there.
      + `${missing ? 'Write the tests the FAIL lines ask for, run them, then' : 'Then run'} node harness/check.mjs pr. If you cannot make it pass, stop and tell the user why.`,
  };
}

const entry = { ts: new Date().toISOString(), event, tool: null, decision: 'none', reason: '' };
let out = {};
try {
  const raw = readStdin();
  if (event === 'sessionStart') out = { additionalContext: sessionContext(loadConfig(root)) };
  else if (event === 'userPromptSubmitted') {
    const { id, context } = promptContext(loadConfig(root), JSON.parse(raw).prompt);
    if (context) {
      entry.decision = 'context';
      entry.reason = id;
      out = { additionalContext: context };
    }
  }
  else if (event === 'preToolUse') {
    const { tool, reason, note } = preToolUse(JSON.parse(raw));
    entry.tool = tool;
    if (reason) {
      entry.decision = 'deny';
      entry.reason = reason;
      out = { permissionDecision: 'deny', permissionDecisionReason: reason };
    } else if (note) entry.reason = note;
  } else if (event === 'agentStop') {
    const { decision, reason } = agentStop(JSON.parse(raw));
    entry.decision = decision;
    entry.reason = reason.split('\n')[0];
    if (decision === 'block') out = { decision: 'block', reason };
  } else if (event === 'postToolUse') {
    const { tool, context } = postToolUse(JSON.parse(raw));
    entry.tool = tool;
    if (context) {
      entry.decision = 'feedback';
      entry.reason = context.split('\n')[1];
      out = { additionalContext: context };
    }
  }
} catch (err) {
  // shortcut: fails open so a harness bug cannot block all work; CI is the enforcement. Switch to exit 2 once tool names are confirmed in a live session.
  entry.decision = 'error';
  entry.reason = String(err?.message ?? err);
  out = {};
}

try {
  mkdirSync(join(root, '.harness'), { recursive: true });
  appendFileSync(join(root, '.harness', 'hook.log'), `${JSON.stringify(entry)}\n`);
} catch {
  // a log that cannot be written must not change the decision
}
process.stdout.write(`${JSON.stringify(out)}\n`);
