#!/usr/bin/env node
// Runs the template's own checks, locally or in continuous integration, on any
// supported operating system: the hook tests under .scripts/tests with the
// runner built into Node, the prompt-plan skill tests among them as a separate step that a local run skips while
// the skills they read, .scripts/safe-fs.mjs, those tests, and the helpers they share have no uncommitted change,
// the adopted security-audit skill integrity, the documentation link, bug register, change register, Markdown structure and instruction-file checks,
// which fail on any report (the Markdown one runs check-markdown.mjs --all, which lints each whole .md file that Git lists and no attribute skips:
// vendored or generated unless `markdown-structure` is set, or `-markdown-structure`), the stack document check, which
// fails when a generated block of .docs/stack.md is out of date, the template manifest check, which fails when
// .agents/template-manifest.json is out of date, the copilot agents check, which fails when a Claude Code agent or a Codex
// role differs from what .scripts/copilot-agents.mjs generates from the sources under .agents/copilots/, the tool versions
// check, which fails when .agents/tool-versions.json is malformed, the junk files check, which fails when Git tracks a system junk file
// or the root .gitignore lacks a pattern of .scripts/junk-files.mjs, and the
// source-file limit, which receives the arguments given here, such as --base <revision>, but --only, --except and their values.
// The repeatable --only <prefix> narrows the test steps to the .scripts/tests/*.test.mjs files whose name starts with a prefix
// and runs the selected prompt-plan tests even without uncommitted changes; the repeatable --except <prefix>, which cannot be
// combined with it, leaves those files out without forcing any. Either one leaves every other step unchanged and ends with a
// PARTIAL line, so a run with it never closes a change. Exits with status 1 when any
// step fails, and with status 3 when the only problem is a step the environment
// blocked, such as a sandbox that denies writes under .git or .temp, which never
// ran and so neither passed nor failed (16-command-execution.md). On a system other than Windows, the hook tests other
// than the prompt-plan ones run a second time, in a step of their own that preloads .scripts/tests/simulate-windows.mjs,
// which makes WINDOWS of .scripts/tests/support.mjs true in the process that runs them and in no process they start, so
// that the tests that act as Windows run before the continuous integration of Windows does; the step takes the same --only
// or --except and the same git check as the first, and on Windows it is reported as SKIP, since that run already is Windows.

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The checks belong to the repository holding this script, whatever directory it starts in.
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
const all = readdirSync(join('.scripts', 'tests')).filter((name) => name.endsWith('.test.mjs'));
const prefixes = { '--only': [], '--except': [] };
const rest = [];
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (!Object.hasOwn(prefixes, args[i])) rest.push(args[i]);
  else if (args[i + 1]) prefixes[args[i]].push(args[++i]);
  else {
    console.error(`${args[i]} needs a test-file name prefix`);
    process.exit(1);
  }
}
const { '--only': only, '--except': except } = prefixes;
if (only.length && except.length) {
  console.error('--only and --except cannot be combined');
  process.exit(1);
}
const option = only.length ? '--only' : '--except';
const given = prefixes[option];
// A prefix only filters the folder listing and is never used as a path.
const unmatched = given.find((prefix) => !all.some((name) => name.startsWith(prefix)));
if (unmatched !== undefined) {
  console.error(`${option}: no test file starts with "${unmatched}"`);
  process.exit(1);
}
const matches = (name) => given.some((prefix) => name.startsWith(prefix));
const names = only.length ? all.filter(matches) : all.filter((name) => !matches(name));
const none = (kind) => (only.length ? `no ${kind} test file matches --only` : `no ${kind} test file is left by --except`);
const inTests = (list) => list.map((name) => join('.scripts', 'tests', name));
const planNames = names.filter((name) => name.startsWith('prompt-plan-'));
const hookNames = names.filter((name) => !planNames.includes(name));
const tests = inTests(hookNames);
// The prompt-plan skill tests take most of the run, so a local run skips them unless the prompt-plan skill, the prompt
// skill that its tests read, .scripts/safe-fs.mjs, which a script of the skill imports, those tests, or the helpers
// they share have uncommitted changes; a test that reads anything else is named plan-rules-* and runs with the rest.
// With CI=true, a run without --only or --except always runs them; continuous integration runs them in a job of their own,
// with --only.
// git reads the whole tests folder so that a deleted test counts, and the lines are filtered here.
const planStatus = spawnSync('git', ['--no-optional-locks', '--literal-pathspecs', 'status', '--porcelain',
  '--untracked-files=all', '--', '.agents/skills/prompt-plan', '.agents/skills/prompt', '.scripts/safe-fs.mjs',
  '.scripts/tests'], { encoding: 'utf8' });
const planChanged = new RegExp('\\.agents/skills/prompt(?:-plan)?/'
  + '|\\.scripts/safe-fs\\.mjs"?(?=\\s|$)'
  + '|\\.scripts/tests/(?:support\\.mjs|prompt-plan-[^/"\\n]*\\.mjs)"?(?=\\s|$)');
const planSkip = given.length && !planNames.length ? none('prompt-plan')
  : !only.length && process.env.CI !== 'true' && planStatus.status === 0 && !planChanged.test(planStatus.stdout)
  ? 'no uncommitted change in .agents/skills/prompt, .agents/skills/prompt-plan, .scripts/safe-fs.mjs, '
    + '.scripts/tests/support.mjs or .scripts/tests/prompt-plan-*.mjs; CI=true runs them'
  : null;

// The hook tests build throwaway git repositories under .temp; where they cannot write there, as in a read-only
// sandbox, or git cannot create one, as under a sandbox that denies writes under .git, every one of them would fail.
function gitBlocked() {
  let probe;
  try {
    mkdirSync('.temp', { recursive: true });
    probe = mkdtempSync(resolve('.temp', 'git-probe-'));
  } catch (error) {
    return `cannot write under .temp (${error.code ?? error.message})`;
  }
  const init = spawnSync('git', ['init', '-q', probe], { encoding: 'utf8' });
  rmSync(probe, { recursive: true, force: true, maxRetries: 5 });
  return init.status === 0 ? null
    : `git cannot create a repository here (${(init.stderr || String(init.error ?? '')).trim().split('\n')[0]}); ` +
      'under the Claude Code sandbox, run the command alone from the repository root (.readme/91-agent-sandbox.md)';
}
const gitBlock = gitBlocked();

// The preload marks only the process that runs the tests, never the ones they start; on Windows the normal step already is Windows.
const simulated = pathToFileURL(resolve('.scripts', 'tests', 'simulate-windows.mjs')).href;
const noHookTests = given.length && !tests.length ? none('hook') : null;

const steps = [
  ['hook tests', ['--test', ...tests], (run) => run.status === 0, noHookTests, gitBlock],
  ['hook tests (simulated Windows)', ['--import', simulated, '--test', ...tests], (run) => run.status === 0,
    process.platform === 'win32' ? 'the hook tests above already run as Windows' : noHookTests, gitBlock],
  ['prompt-plan skill tests', ['--test', ...inTests(planNames)], (run) => run.status === 0, planSkip, gitBlock],
  ['security-audit skill integrity', [join('.scripts', 'check-security-skill.mjs')], (run) => run.status === 0],
  ['documentation links', [join('.scripts', 'check-doc-links.mjs')], (run) => run.status === 0 && run.stdout.trim() === ''],
  ['bug register', [join('.scripts', 'check-bugs.mjs')], (run) => run.status === 0 && run.stdout.trim() === ''],
  ['change register', [join('.scripts', 'check-changes.mjs')], (run) => run.status === 0 && run.stdout.trim() === ''],
  ['markdown structure', [join('.scripts', 'check-markdown.mjs'), '--all'], (run) => run.status === 0 && run.stdout.trim() === ''],
  ['instruction files', [join('.scripts', 'check-instructions.mjs')], (run) => run.status === 0 && run.stdout.trim() === ''],
  ['stack document', [join('.scripts', 'update-stack-doc.mjs'), '--check'], (run) => run.status === 0],
  ['tool versions', [join('.scripts', 'tool-versions.mjs'), '--check'], (run) => run.status === 0],
  ['template manifest', [join('.scripts', 'template-manifest.mjs'), '--check'], (run) => run.status === 0],
  ['copilot agents', [join('.scripts', 'copilot-agents.mjs'), '--check'], (run) => run.status === 0],
  ['junk files', [join('.scripts', 'check-junk-files.mjs')], (run) => run.status === 0 && run.stdout.trim() === ''],
  ['source-file limit', [join('.scripts', 'check-file-length.mjs'), ...rest], (run) => run.status === 0],
];

let failed = false;
let blocked = false;
for (const [name, args, passes, skip, block] of steps) {
  if (skip) {
    console.log(`SKIP ${name}: ${skip}`);
    continue;
  }
  if (block) {
    console.log(`BLOCKED ${name}: ${block}`);
    blocked = true;
    continue;
  }
  const run = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  process.stdout.write(run.stdout ?? '');
  process.stderr.write(run.stderr ?? '');
  const ok = passes(run);
  failed ||= !ok;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
}
if (given.length) {
  console.log(`PARTIAL: selected ${names.length} of ${all.length} test files; run without ${option} before closing a change`);
}
process.exit(failed ? 1 : blocked ? 3 : 0);
