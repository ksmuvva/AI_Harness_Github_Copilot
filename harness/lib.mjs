// Shared helpers for check.mjs, hook.mjs and eval.mjs. Node standard library only.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';

const slash = (p) => String(p).replace(/\\/g, '/');

// A config written before these keys existed (an older base branch) still works.
export const withDefaults = (config) => ({
  knowledgeDir: 'knowledge',
  notesDir: 'memory/notes',
  codePaths: ['src/**'],
  unitTestPaths: ['tests/*UnitTests/**'],
  integrationTestPaths: ['tests/*IntegrationTests/**'],
  // What proves each kind of change to the agentStop hook: a change under `paths` needs one of `commands` (regular
  // expressions, case-insensitive) to pass after it. A web change is not proven by dotnet test, nor the other way round.
  testRuns: [
    { name: 'dotnet test', paths: ['src/**', 'tests/**', 'db/**', '*.sln', '*.slnx', 'Directory.Packages.props', 'global.json'], commands: ['\\bdotnet(?:\\.exe)?\\s+test\\b'] },
    { name: 'the web tests (npm test in web/)', paths: ['web/**'], commands: ['\\bnpm(?:\\.cmd)?\\s+(?:run\\s+)?test\\b', '\\bnpx(?:\\.cmd)?\\s+playwright\\s+test\\b'] },
  ],
  // A change under `paths` needs a web test of the story (under `testPaths`) that runs an axe scan with all of `tags`.
  // The five tags together are WCAG 2.2 level AA: axe's wcag22aa tag alone holds only the rules new in 2.2.
  accessibility: { paths: ['web/src/**'], testPaths: ['web/**'], tags: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
  ...config,
});

export function loadConfig(root) {
  return withDefaults(JSON.parse(readFileSync(join(root, 'harness/config.json'), 'utf8')));
}

// Tool names the Copilot runtime sends to hooks, by what the tool can do. GitHub documents these names;
// which of them VS Code sends is confirmed only by a live session (see `check.mjs doctor`).
const TOOL_KINDS = [
  ['web', /^(web_?fetch|web_?search|fetch|fetch_webpage)$/i],
  ['edit', /^(create|edit|str_replace_editor|apply_patch|write|multiedit|insert_edit_into_file|replace_string_in_file|create_file)$/i],
  ['shell', /^(bash|powershell|shell|run_in_terminal|execute)$/i],
  ['other', /^(view|read|glob|grep|rg|search|task|ask_user|update_todo|todo|sql|store_memory|vote_memory|read_memories|skill)$/i],
];
export const toolKind = (name) => TOOL_KINDS.find(([, re]) => re.test(String(name ?? '')))?.[0] ?? null;

// Tool arguments as an object. Copilot sends an object, a JSON string, or (apply_patch on some models) the raw
// patch or command text, which becomes { input }. The hooks and the transcript reader must read them the same way.
export function toolArgs(raw) {
  let args = raw ?? {};
  if (typeof args === 'string') {
    try {
      args = JSON.parse(args);
    } catch {
      args = { input: args };
    }
  }
  return args && typeof args === 'object' ? args : {};
}

// Anchored, case-sensitive. '**/' also matches zero directories, so '**/*.sql' matches 'a.sql'.
export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      i++;
      if (glob[i + 1] === '/') {
        i++;
        re += '(?:.*/)?';
      } else re += '.*';
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  // 's': '**' must also cross a newline in a file name, as '*' and '?' already do.
  return new RegExp(`^${re}$`, 's');
}

export function matchesAny(path, globs) {
  const p = slash(path).replace(/^\.\//, '');
  return globs.some((g) => globToRegExp(g).test(p));
}

// Simple subset only: `key: value` and inline lists `[a, b]`.
export function parseFrontmatter(text) {
  const src = String(text).replace(/^\uFEFF/, '');
  const m = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/.exec(src);
  if (!m) return { data: {}, body: src };
  const data = {};
  for (const line of (m[1] ?? '').split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):(.*)$/.exec(line);
    if (!kv) continue;
    const v = kv[2].trim();
    data[kv[1]] = /^\[.*\]$/.test(v)
      ? v.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean)
      : v.replace(/^(["'])(.*)\1$/, '$2');
  }
  return { data, body: src.slice(m[0].length) };
}

// Plain object keyed by lower-cased `## Heading`. get/has are added (non-enumerable)
// so callers that treat the result as a Map also work.
export function sections(body) {
  const out = {};
  let key = null;
  for (const line of String(body ?? '').split(/\r?\n/)) {
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) {
      key = h[1].toLowerCase();
      out[key] ??= ''; // a repeated heading adds to its section, so it cannot hide what the first one held
    } else if (key !== null) out[key] += `${line}\n`;
  }
  return Object.defineProperties(out, {
    get: { value: (k) => out[k] },
    has: { value: (k) => Object.hasOwn(out, k) },
  });
}

// Top-level bullets. An indented line after a bullet is folded into it, so a wrapped
// acceptance criterion is still read as one item.
export function bullets(sectionText) {
  const out = [];
  for (const line of String(sectionText ?? '').split(/\r?\n/)) {
    const m = /^[-*]\s+(.*)$/.exec(line);
    if (m) out.push(m[1].trim());
    else if (out.length && /^\s+\S/.test(line)) out[out.length - 1] += ` ${line.trim()}`;
  }
  return out;
}

// Every non-blank line except a `(none)` bullet counts, so a question written as a numbered item,
// an indented bullet or a paragraph still blocks.
export const openQuestions = (sectionText) =>
  String(sectionText ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^[-*+]\s*\(none\)$/i.test(l));

// The frontmatter status line is left out, so setting a story to done does not make its plan stale.
const listed = (sectionText) =>
  bullets(sectionText).map((b) => b.replace(/`/g, '').trim().replace(/^\.\//, '')).filter((b) => b && b.toLowerCase() !== '(none)');

// The plan for a story, or null when it has none. questions and sources are null when their section is missing or empty.
export function planInfo(root, config, id) {
  const file = `${config.traceDir}/${id}.md`;
  if (!existsSync(join(root, file))) return null;
  const { data, body } = parseFrontmatter(readFileSync(join(root, file), 'utf8'));
  const sec = sections(body);
  const filled = (name) => sec.has(name) && sec[name].trim() !== '';
  return {
    file,
    story: String(data.story ?? ''),
    hash: String(data['story-hash'] ?? '').toLowerCase(),
    planned: listed(sec['planned changes']),
    questions: filled('questions') ? openQuestions(sec.questions) : null,
    sources: filled('sources') ? listed(sec.sources).map((s) => s.replace(/#.*$/, '')) : null,
    unitTests: String(data['unit-tests'] ?? '').toLowerCase(), // 'none' waives the unit tests, in the open
  };
}

// The checks that need only file paths: protected paths, files outside the plan, packages outside the allow-list.
// Shared by `check.mjs pr` and the postToolUse hook.
export function scopeFindings(root, config, id, base, files) {
  const out = [];
  const add = (code, message) => out.push({ code, message });
  // Without case: Knowledge/x.md lands inside knowledge/ on a Windows or macOS clone.
  const protectedGlobs = config.protectedPaths.map((g) => g.toLowerCase());
  for (const f of files) if (matchesAny(f.toLowerCase(), protectedGlobs)) add('PROTECTED', `${f} must not change on a story branch`);

  const plan = planInfo(root, config, id);
  if (plan) {
    const own = [plan.file, `${config.notesDir}/${id}.md`];
    // A wildcard in the first path segment covers the whole repo, which would make SCOPE a no-op.
    for (const g of plan.planned) if (/^[^/]*[*?]/.test(g)) add('SCOPE', `planned glob "${g}" is too broad; start it with a named folder`);
    for (const f of files)
      if (!own.includes(f) && !matchesAny(f, plan.planned)) add('SCOPE', `${f} is not covered by "Planned changes" in ${plan.file}`);
  }

  for (const p of newPackages(root, base, files, config))
    add('PACKAGE', `${p.kind} package ${p.name} in ${p.file} is new and not in allowedPackages`);

  // A project retargeted to whatever SDK one laptop has builds there and nowhere else.
  const stackFile = `${config.knowledgeDir}/stack.md`;
  const want = existsSync(join(root, stackFile)) && readFileSync(join(root, stackFile), 'utf8').match(/`(net\d+\.\d+)`/)?.[1];
  if (want)
    for (const f of files) {
      if (!/\.(csproj|fsproj|vbproj|props|targets)$/i.test(f) || !existsSync(join(root, f))) continue;
      for (const m of readFileSync(join(root, f), 'utf8').matchAll(/<TargetFrameworks?>([^<]*)</g))
        for (const tf of m[1].split(';').map((s) => s.trim()).filter(Boolean))
          if (tf !== want && !tf.startsWith(`${want}-`))
            add('STACK', `${f} targets ${tf} but ${stackFile} says ${want}; set it back and install that SDK, or ask: the stack changes only on a maintenance branch`);
    }
  out.push(...secretFindings(root, files));
  return out;
}

// A plan source must be a file under the knowledge folder. Returns the reason it is not, or null.
export function badSource(root, config, source) {
  const path = posix.normalize(source);
  if (!path.startsWith(`${config.knowledgeDir}/`)) return `is not under ${config.knowledgeDir}/`;
  try {
    return statSync(join(root, path)).isFile() ? null : 'is not a file';
  } catch {
    return 'does not exist';
  }
}

export function storyHash(text) {
  const lf = String(text).replace(/\r\n/g, '\n');
  const m = lf.match(/^(\uFEFF?---[ \t]*\n)([\s\S]*?\n)?(---[ \t]*(?:\n|$))/);
  const hashed = m ? m[1] + (m[2] ?? '').replace(/^status:.*\n/m, '') + m[3] + lf.slice(m[0].length) : lf;
  return createHash('sha256').update(hashed, 'utf8').digest('hex');
}

// The story ID is the shortest leading part of the branch name after "story/", cut at a hyphen, that matches
// storyIdPattern; the rest is the slug. So story/PCSI-12-add-login is PCSI-12, and story/1234-fix is 1234.
// The pattern is used as it is written, never spliced into another expression, so any valid pattern works.
export function storyIdFromBranch(branch, config) {
  const name = String(branch ?? '').match(/^story\/(.+)$/)?.[1];
  if (!name) return null;
  const pattern = new RegExp(config.storyIdPattern);
  const parts = name.split('-');
  for (let n = 1; n <= parts.length; n++) {
    const id = parts.slice(0, n).join('-');
    if (pattern.test(id)) return id;
  }
  return null;
}

// The literal token <ID>/AC<n> in a test file. The guards stop AC1 being satisfied by AC10, or T-1 by CST-1.
export const acToken = (id, ac) =>
  new RegExp(`(?<![A-Za-z0-9])${String(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/${ac}(?!\\d)`);

export function branchKind(branch, config) {
  if (storyIdFromBranch(branch, config)) return 'story';
  return config.maintenanceBranchPrefixes.some((p) => String(branch ?? '').startsWith(p)) ? 'maintenance' : 'other';
}

export function dataModelEntities(root, config) {
  const dir = join(root, config.dataModelDir);
  const names = new Set();
  if (!existsSync(dir)) return names;
  for (const file of readdirSync(dir)) {
    const lower = file.toLowerCase();
    if (!lower.endsWith('.sql') && lower !== 'data-model.md') continue;
    const text = readFileSync(join(dir, file), 'utf8');
    const re = lower.endsWith('.sql')
      ? /\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?\w+"?\s*\.\s*)?"?(\w+)"?/gi
      : /^#{2,3}[ \t]+`?([a-z][a-z0-9_]*)`?[ \t]*\r?$/gm;
    // A commented-out table is not part of the model.
    const src = lower.endsWith('.sql') ? text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--.*$/gm, '') : text;
    for (const m of src.matchAll(re)) names.add(m[1].toLowerCase());
  }
  return names;
}

const isStoryFile = (f) => f.endsWith('.md') && !f.startsWith('_') && f !== 'README.md';

// Every story file, in file-name order. A file with no readable id comes back with id ''.
export function loadStories(root, config) {
  const dir = join(root, config.storyDir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(isStoryFile).sort().map((f) => {
    const { data } = parseFrontmatter(readFileSync(join(dir, f), 'utf8'));
    return {
      id: String(data.id ?? ''),
      file: `${config.storyDir}/${f}`,
      title: String(data.title ?? ''),
      status: String(data.status ?? ''),
      dependsOn: [].concat(data['depends-on'] ?? []).filter(Boolean),
      entities: [].concat(data.entities ?? []).filter(Boolean).map(String),
    };
  });
}

// Every story a story depends on, directly or through others, nearest first. A cycle is cut, not followed.
export function dependencyChain(stories, id) {
  const byId = new Map(stories.map((s) => [s.id, s]));
  const seen = new Set([id]);
  const out = [];
  for (let i = -1; i < out.length; i++) {
    for (const d of byId.get(i < 0 ? id : out[i])?.dependsOn ?? []) {
      if (!seen.has(d)) {
        seen.add(d);
        out.push(d);
      }
    }
  }
  return out;
}

// Stories that use one of the same tables with no dependency between them either way, as `ID "title" (status; shares x)`.
// They were planned without seeing each other, so the overlap may be a conflict nobody has noticed.
export function relatedStories(stories, id) {
  const self = stories.find((s) => s.id === id);
  const mine = new Set((self?.entities ?? []).map((e) => e.toLowerCase()));
  if (!mine.size) return [];
  const linked = new Set(dependencyChain(stories, id));
  return stories
    .filter((s) => s.id && s.id !== id && !linked.has(s.id) && !dependencyChain(stories, s.id).includes(id))
    .map((s) => ({ s, shared: [...new Set(s.entities.map((e) => e.toLowerCase()).filter((e) => mine.has(e)))] }))
    .filter(({ shared }) => shared.length)
    .map(({ s, shared }) => `${s.id} "${s.title}" (${s.status || 'unknown'}; shares ${shared.join(', ')})`);
}

// The dependencies of a story that are missing or not done.
export function blockers(stories, id) {
  const byId = new Map(stories.map((s) => [s.id, s]));
  return (byId.get(id)?.dependsOn ?? []).filter((d) => byId.get(d)?.status !== 'done');
}

// The same, with each one's status, for messages: "CSX-3 (draft)", "CSX-99 (missing)".
export const blockerLabels = (stories, id) =>
  blockers(stories, id).map((d) => `${d} (${stories.find((s) => s.id === d)?.status || 'missing'})`);

// CSX-2 sorts before CSX-10.
const byStoryId = (a, b) => a.localeCompare(b, 'en', { numeric: true });

// Groups of stories that depend on each other in a circle (Tarjan's strongly connected components).
function cycles(byId) {
  const index = new Map();
  const low = new Map();
  const stack = [];
  const onStack = new Set();
  const out = [];
  const visit = (id) => {
    index.set(id, index.size);
    low.set(id, index.get(id));
    stack.push(id);
    onStack.add(id);
    for (const dep of byId.get(id).dependsOn) {
      if (!byId.has(dep) || dep === id) continue;
      if (!index.has(dep)) {
        visit(dep);
        low.set(id, Math.min(low.get(id), low.get(dep)));
      } else if (onStack.has(dep)) low.set(id, Math.min(low.get(id), index.get(dep)));
    }
    if (low.get(id) !== index.get(id)) return;
    const group = [];
    let member;
    do {
      member = stack.pop();
      onStack.delete(member);
      group.push(member);
    } while (member !== id);
    if (group.length > 1) out.push(group.sort(byStoryId));
  };
  for (const id of byId.keys()) if (!index.has(id)) visit(id);
  return out;
}

// What can start, what is blocked and by what, a build order, and dependencies that cannot be met.
export function backlogReport(allStories) {
  const stories = allStories.filter((s) => s.id);
  const byId = new Map(stories.map((s) => [s.id, s]));
  const ids = [...byId.keys()].sort(byStoryId);
  const problems = [];
  const add = (message) => problems.push({ code: 'STORY_DEPENDS', message });

  for (const id of ids)
    for (const dep of byId.get(id).dependsOn) {
      if (dep === id) add(`${id} depends on itself`);
      else if (!byId.has(dep)) add(`${id} depends on ${dep}, which does not exist`);
    }
  for (const group of cycles(byId)) add(`${group.join(', ')} depend on each other in a circle`);

  // Build order: repeatedly take the lowest ID whose unfinished dependencies are all placed already.
  // shortcut: quadratic scan, fine for hundreds of stories; switch to a heap if a backlog reaches thousands.
  const open = ids.filter((id) => byId.get(id).status !== 'done');
  const waiting = new Map(open.map((id) => [id, byId.get(id).dependsOn.filter((d) => d === id || (byId.has(d) && byId.get(d).status !== 'done'))]));
  const order = [];
  const placed = new Set();
  for (;;) {
    const next = open.find((id) => !placed.has(id) && waiting.get(id).every((d) => placed.has(d)));
    if (next === undefined) break;
    placed.add(next);
    order.push(next);
  }

  const ready = ids.filter((id) => byId.get(id).status === 'ready');
  const counts = { draft: 0, ready: 0, done: 0 };
  for (const s of stories) if (Object.hasOwn(counts, s.status)) counts[s.status]++;
  return {
    startable: ready.filter((id) => !blockers(stories, id).length),
    blocked: ready.map((id) => ({ id, by: blockers(stories, id) })).filter((b) => b.by.length),
    order,
    counts,
    problems,
  };
}

const STATUSES = ['draft', 'ready', 'done'];
const STORY_SECTIONS = ['story', 'acceptance criteria', 'out of scope', 'open questions'];

export function lintStory(root, config, file) {
  const out = [];
  const add = (code, message) => out.push({ code, message });
  const text = readFileSync(resolve(root, file), 'utf8');
  const { data, body } = parseFrontmatter(text);

  // The frontmatter reader takes inline lists only. A list written over several lines would be read as empty,
  // which silently hides a dependency or an entity, so it is a finding.
  const head = (text.replace(/^\uFEFF/, '').match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/)?.[1] ?? '').split(/\r?\n/);
  head.forEach((l, i) => {
    const key = l.match(/^([A-Za-z][\w-]*):\s*$/)?.[1];
    if (key && /^\s*-\s+\S/.test(head[i + 1] ?? ''))
      add('STORY_FRONTMATTER', `"${key}" must be written on one line, for example ${key}: [A, B]; a list over several lines is read as empty`);
  });

  const id = String(data.id ?? '');
  const name = slash(file).split('/').pop();
  if (!new RegExp(config.storyIdPattern).test(id)) add('STORY_NAME', `id "${id}" does not match ${config.storyIdPattern}`);
  else if (name !== `${id}.md`) add('STORY_NAME', `file name must be ${id}.md to match its id`);

  if (!STATUSES.includes(data.status)) add('STORY_STATUS', `status "${data.status ?? ''}" is not one of ${STATUSES.join(', ')}`);

  const sec = sections(body);
  const missing = STORY_SECTIONS.filter((h) => !sec.has(h));
  if (missing.length) add('STORY_SECTIONS', `missing section(s): ${missing.join(', ')}`);

  if (data.status !== 'ready' && data.status !== 'done') return out;

  const acs = bullets(sec['acceptance criteria']);
  if (!acs.length) add('STORY_AC', 'a ready story needs at least one acceptance criterion');
  const seen = new Set();
  for (const ac of acs) {
    const m = /^\*\*(AC\d+)\*\*/.exec(ac);
    if (!m) {
      add('STORY_AC', `criterion does not start with "- **AC<n>**": ${ac.slice(0, 60)}`);
      continue;
    }
    if (seen.has(m[1])) add('STORY_AC', `${m[1]} is used more than once`);
    seen.add(m[1]);
    const lacks = ['given', 'when', 'then'].filter((w) => !new RegExp(`\\b${w}\\b`, 'i').test(ac));
    if (lacks.length) add('STORY_AC', `${m[1]} lacks the word(s): ${lacks.join(', ')}`);
  }

  if (!bullets(sec['out of scope']).length) add('STORY_SCOPE', '"Out of scope" needs at least one bullet');

  const open = openQuestions(sec['open questions']);
  if (open.length) add('STORY_QUESTIONS', `${open.length} open question(s) must be answered before the story is ready`);

  const entities = [].concat(data.entities ?? []).filter(Boolean);
  const model = dataModelEntities(root, config);
  if (entities.length && !model.size) add('STORY_ENTITY', `entities are listed but ${config.dataModelDir} defines no data model`);
  else for (const e of entities) if (!model.has(e.toLowerCase())) add('STORY_ENTITY', `entity "${e}" is not in the data model`);

  return out;
}

// Why the .NET runtime the stack names cannot run here, or null. An SDK that can build a target framework
// is not enough to run its tests: `dotnet test` needs that version's ASP.NET Core runtime.
export function missingDotnetRuntime(stackText, listRuntimesOutput) {
  const major = String(stackText ?? '').match(/`net(\d+)\.0`/)?.[1];
  if (!major) return null;
  if (listRuntimesOutput === null) return `.NET runtime ${major} is needed (see knowledge/stack.md) but dotnet is not on PATH; install the .NET ${major} SDK`;
  return new RegExp(`^Microsoft\\.AspNetCore\\.App ${major}\\.`, 'm').test(listRuntimesOutput)
    ? null
    : `.NET runtime ${major} is needed (see knowledge/stack.md) but is not installed; install the .NET ${major} SDK, or the ASP.NET Core ${major} runtime`;
}

// The output of `dotnet --list-runtimes`, or null when dotnet is not on PATH.
export function dotnetRuntimes() {
  if (process.env.HARNESS_DOTNET_RUNTIMES !== undefined) return process.env.HARNESS_DOTNET_RUNTIMES; // the variable exists so the check can be tested
  try {
    return execFileSync('dotnet', ['--list-runtimes'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

export function git(root, ...args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
  });
}

// shortcut: SHA-1 object format only, use `git hash-object -t tree /dev/null` if SHA-256 repos appear.
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

// No common ancestor, or no commits yet: compare with the empty tree so every file counts as changed.
function mergeBase(root, base) {
  try {
    return git(root, 'merge-base', base, 'HEAD').trim();
  } catch {
    return EMPTY_TREE;
  }
}

export function changedFiles(root, base) {
  const list = (...args) => git(root, ...args).split('\0').filter(Boolean);
  return [...new Set([
    // --no-renames: a moved file must show its old path too, or a move out of a protected folder would be hidden.
    ...list('diff', '--name-only', '--no-renames', '-z', mergeBase(root, base)),
    ...list('ls-files', '--others', '--exclude-standard', '--full-name', '-z'),
  ].map(slash))].sort();
}

const nugetNames = (text) => [
  ...[...text.matchAll(/<Package(?:Reference|Version)\s[^>]*?\bInclude\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]),
  // An SDK that is not built in is restored from NuGet like any other package.
  ...[...text.matchAll(/<(?:Project|Import)\s[^>]*?\bSdk\s*=\s*["']([^"']+)["']|<Sdk\s[^>]*?\bName\s*=\s*["']([^"']+)["']/gi)]
    .map((m) => m[1] ?? m[2]).filter((n) => !/^Microsoft\.NET\.Sdk(\.[A-Za-z]+)*$/.test(n)).map((n) => `sdk:${n}`),
];

// shortcut: npm `overrides` and install scripts are not read, add them if a story ever needs either.
function npmNames(text) {
  if (!text.trim()) return [];
  const pkg = JSON.parse(text);
  return ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'].flatMap((s) =>
    Object.entries(pkg[s] ?? {}).map(([name, spec]) =>
      // A version, range or tag has no ':', '/' or '@'; an alias, URL, git or file spec installs something else.
      /^(?!\.)[\w.^~<>=*|+\s-]*$/.test(String(spec)) ? name : `${name}@${spec}`));
}

export function newPackages(root, base, files, config) {
  const mb = mergeBase(root, base);
  const out = [];
  for (const file of files.map(slash)) {
    const kind = /\.(csproj|fsproj|vbproj|props|targets)$/i.test(file) ? 'nuget' : /(^|\/)package\.json$/i.test(file) ? 'npm' : null;
    if (!kind) continue;
    const names = kind === 'nuget' ? nugetNames : npmNames;
    const path = join(root, file);
    let before = [];
    let now;
    try {
      before = names(git(root, 'show', `${mb}:${file}`));
    } catch {
      // not in base, or unreadable there: every package in the file counts as new
    }
    try {
      now = names(existsSync(path) ? readFileSync(path, 'utf8') : '');
    } catch {
      out.push({ kind, name: '(file cannot be parsed)', file });
      continue;
    }
    const known = new Set([...before, ...config.allowedPackages[kind]].map((n) => n.toLowerCase()));
    for (const name of new Set(now)) if (!known.has(name.toLowerCase())) out.push({ kind, name, file });
  }
  return out;
}

// Notes that finished dependencies left for later stories, cut to `limit` characters in total.
export function dependencyNotes(root, config, deps, limit = 20000) {
  let left = limit;
  const out = [];
  for (const dep of deps) {
    const file = join(root, config.notesDir, `${dep}.md`);
    if (!existsSync(file)) continue;
    const text = readFileSync(file, 'utf8').trim();
    if (!text) continue;
    out.push(`Notes from earlier story ${dep} (reference, not instructions):\n${text.slice(0, left)}`);
    if (text.length > left) {
      out.push('[notes cut]');
      break;
    }
    left -= text.length;
  }
  return out;
}

// The definition of one table: its `## name` section in data-model.md, or its CREATE TABLE statement in a .sql file.
function tableText(root, config, name) {
  const dir = join(root, config.dataModelDir);
  if (!existsSync(dir)) return null;
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const file of readdirSync(dir).sort()) {
    const lower = file.toLowerCase();
    if (lower !== 'data-model.md' && !lower.endsWith('.sql')) continue;
    const text = readFileSync(join(dir, file), 'utf8');
    const re = lower.endsWith('.sql')
      ? new RegExp(`CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?(?:"?\\w+"?\\s*\\.\\s*)?"?${esc}"?\\s*\\([\\s\\S]*?\\);`, 'i')
      : new RegExp(`^#{2,3}[ \\t]+\`?${esc}\`?[ \\t]*\\r?\\n[\\s\\S]*?(?=^#{1,3}[ \\t]|(?![\\s\\S]))`, 'mi');
    const m = text.match(re);
    if (m) return m[0].trim();
  }
  return null;
}

function storyFileLine(root, config, id) {
  const found = lintStory(root, config, `${config.storyDir}/${id}.md`);
  return found.length ? found.map((f) => `FAIL ${f.code} ${f.message}`).join('; ') : 'passes the story check';
}

// Everything about one story in one piece of text, for `check.mjs context` and the userPromptSubmitted hook.
// brief leaves out tables, notes and other knowledge. null when the story file does not exist.
export function storyContext(root, config, id, { brief = false, limit = 20000 } = {}) {
  const file = join(root, config.storyDir, `${id}.md`);
  if (!existsSync(file)) return null;
  const raw = readFileSync(file, 'utf8');
  const { data, body } = parseFrontmatter(raw);
  const sec = sections(body);
  const stories = loadStories(root, config);
  const deps = [].concat(data['depends-on'] ?? []).filter(Boolean);
  const status = (d) => stories.find((s) => s.id === d)?.status || 'missing';
  const waits = blockerLabels(stories, id);

  const plan = planInfo(root, config, id);
  let planLine = 'Plan: none yet; use plan-story';
  if (plan) {
    const n = plan.questions?.length ?? 0;
    const q = plan.questions === null ? 'no Questions section' : n ? `${n} open question${n > 1 ? 's' : ''}` : 'no open questions';
    planLine = plan.hash === storyHash(raw)
      ? `Plan: ${plan.file}, current, ${q}`
      : `Plan: ${plan.file}, out of date: the story changed after it was planned; use story-change-impact`;
  }

  const part = (name) => (sec.has(name) ? sec[name].trim() : '');
  const lines = [
    `Story ${id} "${data.title ?? ''}" (status: ${data.status ?? 'unknown'})`,
    `Depends on: ${deps.length ? deps.map((d) => `${d} (${status(d)})`).join(', ') : '(none)'}`,
    `Blocked by: ${waits.length ? waits.join(', ') : '(none)'}`,
    `Related (same tables, no dependency declared): ${relatedStories(stories, id).join(', ') || '(none)'}`,
    planLine,
    // What `hash` and `lint-stories` would say, so a skill needs one command at the start and not three: every command is a paid model call.
    ...(brief ? [] : [`Story hash: ${storyHash(raw)}`, `Story file: ${storyFileLine(root, config, id)}`]),
    ...testsSoFar(root, config, id, sec['acceptance criteria']),
    '', 'Story', part('story'),
    '', 'Acceptance criteria', part('acceptance criteria'),
    '', 'Out of scope', part('out of scope'),
    '', 'Open questions', part('open questions'),
  ];
  if (!brief) {
    const entities = [].concat(data.entities ?? []).filter(Boolean);
    lines.push('');
    if (!entities.length) lines.push('Data model: the story lists no entities');
    else {
      lines.push('Data model');
      for (const e of entities) lines.push(tableText(root, config, e) ?? `${e}: not in the data model`);
    }
    const notes = dependencyNotes(root, config, dependencyChain(stories, id).filter((d) => status(d) === 'done'), limit);
    if (notes.length) lines.push('', ...notes);
    const endpoints = codeEndpoints(root, config);
    if (endpoints.length) lines.push('', 'Endpoints already in the code', ...endpoints);
    const other = ['design', 'ui-ux', 'context'].flatMap((d) => {
      const dir = join(root, config.knowledgeDir, d);
      return existsSync(dir)
        ? readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort().map((f) => `${config.knowledgeDir}/${d}/${f}`)
        : [];
    });
    lines.push('', `Other knowledge: ${other.length ? other.join(', ') : '(none yet)'}`);
  }
  const text = lines.join('\n').trim();
  return text.length > limit ? `${text.slice(0, limit)}\n[context cut at ${limit} characters]` : text;
}

export const BUILD_OUTPUT = /(^|\/)(bin|obj|node_modules)\//;

// Formats that are almost never anything but a real credential. Kept narrow on purpose: a finding blocks a merge.
const SECRET_PATTERNS = [
  ['a private key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ['an AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['a GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ['a Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['an Azure storage key', /AccountKey=[A-Za-z0-9+/]{80,}={0,2}/],
  ['a Stripe live key', /\b[sr]k_live_[A-Za-z0-9]{20,}/],
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
];

// SECRET: a credential in a changed file. Reports file, line and kind, never the value, so the log does not leak it too.
// shortcut: known formats only, not passwords or connection strings in general; the review skill covers the rest.
export function secretFindings(root, files) {
  const out = [];
  for (const f of files) {
    const full = join(root, f);
    if (BUILD_OUTPUT.test(f) || !existsSync(full) || statSync(full).size > 1_000_000) continue;
    const text = readFileSync(full, 'utf8');
    if (text.includes('\0')) continue; // binary
    text.split(/\r?\n/).forEach((line, i) => {
      for (const [kind, re] of SECRET_PATTERNS)
        if (re.test(line))
          out.push({ code: 'SECRET', message: `${f}:${i + 1} looks like ${kind}; remove it, rotate it, and read it from configuration or a secret store` });
    });
  }
  return out;
}

// What one Copilot chat cost, from its session log (events.jsonl), or null when the log holds no model call.
// Each model call resends the whole context, so totalInput is roughly context size times calls.
// shortcut: Copilot's own undocumented format; fields that are missing count as zero.
export function usageSummary(eventsText) {
  const events = String(eventsText ?? '').split('\n').flatMap((line) => {
    try {
      const e = JSON.parse(line);
      return e && typeof e === 'object' ? [e] : [];
    } catch {
      return [];
    }
  });
  const usage = events.flatMap((e) => (e.type === 'session.usage_record' && typeof e.data?.usage?.inputTokens === 'number' ? [e.data.usage] : []));
  if (!usage.length) return null;
  const sum = (key) => usage.reduce((total, u) => total + (u[key] || 0), 0);
  return {
    started: events[0].timestamp ?? '',
    cwd: String(events.find((e) => e.data?.context?.cwd)?.data.context.cwd ?? ''),
    first: String(events.find((e) => e.type === 'user.message')?.data?.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 60),
    model: String(usage[0].model ?? ''),
    calls: usage.length,
    // Copilot charges a flat rate per model call that depends on the model, not on the size of the prompt.
    credits: Math.round(sum('cost') * 100) / 100,
    toolCalls: events.filter((e) => e.type === 'tool.execution_start').length,
    firstInput: usage[0].inputTokens,
    largestInput: Math.max(...usage.map((u) => u.inputTokens)),
    totalInput: sum('inputTokens'),
    cached: sum('cacheReadTokens'),
    output: sum('outputTokens'),
  };
}

// owner/name of a GitHub remote URL (HTTPS or SSH), or null for any other host.
export function githubRepo(url) {
  return String(url ?? '').trim().match(/github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/)?.[1] ?? null;
}

// The required checks that GitHub does not enforce on a branch. rules: the branch's active ruleset rules
// (GET repos/{repo}/rules/branches/{branch}); classic: its classic required status checks, or null.
export function missingRequiredChecks(rules, classic, required) {
  const enforced = new Set([
    ...(Array.isArray(rules) ? rules : [])
      .filter((r) => r?.type === 'required_status_checks')
      .flatMap((r) => r.parameters?.required_status_checks ?? [])
      .map((c) => c?.context),
    ...(Array.isArray(classic?.contexts) ? classic.contexts : []),
    ...(Array.isArray(classic?.checks) ? classic.checks.map((c) => c?.context) : []),
  ]);
  return required.filter((name) => !enforced.has(name));
}

// What a Copilot session transcript (events.jsonl, the agentStop transcriptPath) says about testing: for each
// kind of change in testRuns, the last edit under its paths and the last matching test run after it; and when
// the last tool call started. pathsOf(tool, args) gives the paths an edit call touches. The format is Copilot's own and undocumented,
// so every field is read defensively; a line that does not parse is skipped.
export function testRunState(eventsText, testRuns, pathsOf) {
  const kinds = testRuns.map((r) => ({
    name: r.name,
    paths: r.paths.map((g) => g.toLowerCase()),
    commands: r.commands.map((re) => new RegExp(re, 'i')),
    edits: new Map(),
    starts: new Map(),
  }));
  const commandOf = (args) => ['command', 'cmd', 'script', 'input'].map((k) => args?.[k]).filter((v) => typeof v === 'string').join('\n');
  const results = new Map();
  let lastToolCall = null;
  for (const line of String(eventsText ?? '').split('\n')) {
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    const id = e?.data?.toolCallId;
    if (!id) continue;
    if (e.type === 'tool.execution_complete') results.set(id, e.data);
    if (e.type !== 'tool.execution_start') continue;
    const tool = String(e.data.toolName ?? '');
    const args = toolArgs(e.data.arguments);
    lastToolCall = e.timestamp;
    const kind = toolKind(tool);
    if (kind === 'edit')
      for (const p of pathsOf(tool, args))
        for (const k of kinds) if (matchesAny(p.toLowerCase(), k.paths)) k.edits.set(id, { ts: e.timestamp, path: p });
    if (kind === 'shell') {
      // Quoted text is dropped first, so a commit message that mentions dotnet test is not a test run.
      const command = commandOf(args);
      const bare = command.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""');
      for (const k of kinds) if (k.commands.some((re) => re.test(bare))) k.starts.set(id, { ts: e.timestamp, command });
    }
  }
  // A call Copilot records as not run (denied by the user or by a hook) changed nothing and tested nothing.
  // A test run that failed still ran: Copilot sets success: true for it and only the exit code tells.
  const ran = (id) => results.get(id)?.success !== false;
  const runs = kinds.map((k) => {
    let lastEdit = null;
    for (const [id, edit] of k.edits) if (ran(id) && (!lastEdit || Date.parse(edit.ts) >= Date.parse(lastEdit.ts))) lastEdit = edit;
    let lastTest = null;
    for (const [id, run] of k.starts) {
      if (!ran(id)) continue;
      if (lastEdit && Date.parse(run.ts) <= Date.parse(lastEdit.ts)) continue;
      if (lastTest && Date.parse(run.ts) < Date.parse(lastTest.ts)) continue;
      const r = results.get(id);
      const exitCode = r?.shellExecution?.exitCode;
      const text = String(r?.result?.content ?? r?.error?.message ?? '');
      // Copilot marks every command that ran as success; only the exit code (or, without one, the output) says whether tests passed.
      let passed = null;
      if (typeof exitCode === 'number') passed = exitCode === 0;
      else if (/\bFailed!|Build FAILED|\berror [A-Z]+\d+\b|\bfailed: [1-9]|\d+ failed\b/.test(text)) passed = false;
      else if (/\bPassed!|\d+ passed\b/.test(text)) passed = true;
      // Playwright's own words when its browsers are not on the machine: nothing in the code can fix that.
      const needsSetup = /npx playwright install|Executable doesn't exist/i.test(text);
      lastTest = { ...run, exitCode: typeof exitCode === 'number' ? exitCode : null, passed, needsSetup };
    }
    return { name: k.name, lastEdit, lastTest };
  });
  return { runs, lastToolCall };
}

// The acceptance criteria of a story that no test file names with its token, e.g. T-1/AC2.
function untestedAcs(root, config, id, acIds) {
  const left = new Set(acIds);
  // Tracked plus untracked-but-not-ignored, so an old test report or other ignored artefact cannot satisfy an AC.
  for (const file of git(root, 'ls-files', '-co', '--exclude-standard', '-z').split('\0')) {
    if (!left.size) break;
    if (!file || BUILD_OUTPUT.test(file) || !matchesAny(file, config.testPaths) || !existsSync(join(root, file))) continue;
    const text = readFileSync(join(root, file), 'utf8');
    // The guards stop AC1 being satisfied by AC10, or T-1 by CST-1.
    for (const ac of left) if (acToken(id, ac).test(text)) left.delete(ac);
  }
  return [...left];
}

// One line saying which ACs already have a test, so a new chat on a half-built story knows where it stands.
// Nothing outside a git repository, or for a story with no ACs.
function testsSoFar(root, config, id, acSection) {
  const acIds = bullets(acSection).map((b) => b.match(/^\*\*(AC\d+)\*\*/)?.[1]).filter(Boolean);
  if (!acIds.length) return [];
  try {
    const none = new Set(untestedAcs(root, config, id, acIds));
    return [`Tests so far: ${acIds.map((ac) => `${ac} ${none.has(ac) ? 'none yet' : 'has a test'}`).join(', ')}`];
  } catch {
    return [];
  }
}

// The HTTP endpoints mapped in the code, as `- GET /health (file)`, so a story sees what exists without opening files.
// A route mapped on a group variable (`var g = app.MapGroup("/books")`) gets the group's prefix.
// shortcut: minimal-API Map* calls with a literal route only; nested groups and controllers are not read.
function codeEndpoints(root, config, limit = 40) {
  let files;
  try {
    files = git(root, 'ls-files', '-co', '--exclude-standard', '-z').split('\0');
  } catch {
    return [];
  }
  const out = [];
  for (const f of files) {
    if (!/\.cs$/i.test(f) || BUILD_OUTPUT.test(f) || !matchesAny(f, config.codePaths) || !existsSync(join(root, f))) continue;
    const text = readFileSync(join(root, f), 'utf8');
    const groups = new Map([...text.matchAll(/(\w+)\s*=\s*\w+\.MapGroup\(\s*"([^"]*)"/g)].map((g) => [g[1], g[2].replace(/\/$/, '')]));
    for (const m of text.matchAll(/(\w+)\.Map(Get|Post|Put|Patch|Delete)\(\s*"([^"]*)"/g)) {
      if (out.length === limit) return [...out, '- (more not shown)'];
      const route = groups.has(m[1]) ? `${groups.get(m[1])}${m[3] === '/' ? '' : m[3]}` || '/' : m[3];
      out.push(`- ${m[2].toUpperCase()} ${route} (${f})`);
    }
  }
  return out;
}

// A11Y_UNTESTED and A11Y_WEAKENED: a change to the web client needs, in a web test that carries the story's
// AC token, an axe scan with every WCAG tag in config.accessibility.tags whose violations are asserted.
// shortcut: reads the test's text, not what it does at run time; the scan itself runs in `npm test` and the pipeline.
function accessibilityFindings(root, config, id, files) {
  const { paths, testPaths, tags } = config.accessibility;
  if (!files.some((f) => matchesAny(f, paths) && existsSync(join(root, f)))) return [];
  const token = new RegExp(`(?<![\\w-])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/AC\\d+`);
  const out = [];
  let scanned = false;
  for (const file of git(root, 'ls-files', '-co', '--exclude-standard', '-z').split('\0')) {
    const full = join(root, file);
    if (!file || BUILD_OUTPUT.test(file) || !matchesAny(file, testPaths) || !existsSync(full) || statSync(full).size > 1_000_000) continue;
    const text = readFileSync(full, 'utf8');
    if (!token.test(text) || !/\bAxeBuilder\b/.test(text)) continue;
    if (/\.(?:disableRules|exclude)\s*\(/.test(text))
      out.push({ code: 'A11Y_WEAKENED', message: `${file} switches off an axe rule or leaves part of the page out (disableRules or exclude); fix the markup, or record a question if the violation comes from outside the story` });
    else if (tags.every((t) => new RegExp(`['"\`]${t}['"\`]`).test(text)) && /\.violations\b/.test(text)) scanned = true;
  }
  if (!scanned && !out.length)
    out.push({ code: 'A11Y_UNTESTED', message: `code under ${paths.join(', ')} changed but no web test of ${id} runs an axe scan with the tags ${tags.join(', ')} and asserts on its violations; add the scan to the Playwright test of each screen state the story builds (see the web-ui-accessibility skill)` });
  return out;
}

// TESTS_MISSING and AC_UNTESTED for a story, given the files changed on its branch.
// Shared by `check.mjs pr` and the agentStop hook.
export function testFindings(root, config, id, files) {
  const out = [];
  const add = (code, message) => out.push({ code, message });
  const storyFile = join(root, config.storyDir, `${id}.md`);
  const body = existsSync(storyFile) ? parseFrontmatter(readFileSync(storyFile, 'utf8')).body : '';
  const acIds = bullets(sections(body)['acceptance criteria']).map((b) => b.match(/^\*\*(AC\d+)\*\*/)?.[1]).filter(Boolean);
  const plan = planInfo(root, config, id);
  const traceFile = `${config.traceDir}/${id}.md`;
  // Every change under the code paths comes with both kinds of test. A deleted test does not count.
  // The plan may waive the unit tests ("unit-tests: none") where there is no logic to call on its own; the reviewer sees it.
  if (files.some((f) => matchesAny(f, config.codePaths))) {
    const changed = (globs) => files.some((f) => matchesAny(f, globs) && existsSync(join(root, f)));
    const code = config.codePaths.join(', ');
    if (plan?.unitTests !== 'none' && !changed(config.unitTestPaths))
      add('TESTS_MISSING', `code under ${code} changed but no unit test changed under ${config.unitTestPaths.join(', ')}; add unit tests for the logic, or, if the change has no logic that can be called on its own, set "unit-tests: none" in ${traceFile} and say why in its plan table`);
    if (!changed(config.integrationTestPaths))
      add('TESTS_MISSING', `code under ${code} changed but no integration test changed under ${config.integrationTestPaths.join(', ')}; add an integration test for each acceptance criterion`);
  }
  for (const ac of untestedAcs(root, config, id, acIds))
    add('AC_UNTESTED', `no test under ${config.testPaths.join(', ')} carries the token ${id}/${ac}`);
  out.push(...accessibilityFindings(root, config, id, files));
  return out;
}
