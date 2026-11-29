#!/usr/bin/env node
// Laptop set-up, the same on macOS, Windows and Linux: `node harness/setup.mjs [--check]` from the repo root.
// Checks the tools a developer needs, then restores the project's packages and the Playwright browsers.
// It installs nothing system-wide: for Node, git and .NET it says what is missing and stops.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dotnetRuntimes, git, loadConfig, missingDotnetRuntime } from './lib.mjs';

const USAGE = `usage: node harness/setup.mjs [--check]
  (no option)   check the tools, then restore NuGet and npm packages and install the Playwright browsers
  --check       check the tools only; run no command`;

const root = process.cwd();
const read = (file) => (existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : null);

// Each check returns [name, problem or null].
function checks(config) {
  const node = process.versions.node;
  let gitVersion = null;
  try {
    gitVersion = git(root, '--version').trim();
  } catch {
    // reported below
  }
  const stack = read(`${config.knowledgeDir}/stack.md`);
  const major = stack?.match(/`net(\d+)\.0`/)?.[1];
  return [
    [`Node ${node}`, Number(node.split('.')[0]) < 20 ? `Node 20 or later is needed; ${node} found` : null],
    [gitVersion ?? 'git', gitVersion ? null : 'git is not on PATH'],
    [major ? `.NET runtime ${major}` : `.NET runtime (no version named in ${config.knowledgeDir}/stack.md)`, missingDotnetRuntime(stack, dotnetRuntimes())],
  ];
}

// The restore commands this repository needs today. A fresh template needs none.
function steps() {
  const out = [];
  if (readdirSync(root).some((f) => /\.slnx?$/i.test(f))) out.push(['dotnet restore', root]);
  const web = join(root, 'web');
  if (existsSync(join(web, 'package-lock.json'))) out.push(['npm ci', web]);
  if ((read('web/package.json') ?? '').includes('"@playwright/test"')) out.push(['npx playwright install', web]);
  return out;
}

function main(argv) {
  const unknown = argv.find((a) => a !== '--check');
  if (unknown) throw new Error(`unknown option ${unknown}\n${USAGE}`);
  let config;
  try {
    config = loadConfig(root);
  } catch {
    throw new Error(`cannot read harness/config.json under ${root}; run from the repository root\n${USAGE}`);
  }

  const results = checks(config);
  for (const [name, problem] of results) console.log(problem ? `MISSING ${problem}` : `ok  ${name}`);
  if (results.some(([, problem]) => problem)) {
    console.log('Install what is missing, then run this again. Nothing was installed.');
    return 1;
  }
  if (argv.includes('--check')) return 0;

  const todo = steps();
  if (!todo.length) console.log('Nothing to restore yet: there is no solution file at the root and no web/ folder. Run this again after the first story adds them.');
  for (const [command, cwd] of todo) {
    console.log(`> ${command}`);
    // The commands are fixed strings. The shell is needed because npm and npx are .cmd files on Windows.
    const r = spawnSync(command, { cwd, stdio: 'inherit', shell: true });
    if (r.status !== 0) {
      console.log(`FAILED: ${command} (exit ${r.status ?? 'unknown'}). Behind a proxy or an internal package feed, configure NuGet and npm for it first.`);
      return 1;
    }
  }
  console.log('Set-up finished. After your first Copilot chat in this folder, run: node harness/check.mjs doctor');
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  console.error(`setup: ${err.message}`);
  process.exitCode = 2;
}
