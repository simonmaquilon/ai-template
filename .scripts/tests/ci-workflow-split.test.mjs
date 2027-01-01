import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';

// Continuous integration splits the test files between two independent jobs of template-checks.yml: checks leaves out one
// prefix with --except and prompt-plan runs that prefix with --only (run-checks.mjs). A changed prefix, a lost job or a
// system missing from a matrix would leave tests that no longer run with every job still green, so the workflow is read
// here as text, without a YAML parser, and what is wrong with it is listed.
const WORKFLOW = readFileSync(join(ROOT, '.github', 'workflows', 'template-checks.yml'), 'utf8');
const LAUNCHER = 'node .scripts/run-checks.mjs';
const PREFIX = 'prompt-plan-';
const BASE = '--base ${{ github.event.pull_request.base.sha || github.event.before }}';
const APPIUM = [
  'node .scripts/tool-versions.mjs --add appium-mcp --repository https://github.com/appium/appium-mcp',
  'node .scripts/mobile-server.mjs --check',
];
// The run commands of each job, in order.
const COMMANDS = {
  checks: [`${LAUNCHER} --except ${PREFIX} ${BASE}`, ...APPIUM],
  'prompt-plan': [`${LAUNCHER} --only ${PREFIX}`],
};
const SYSTEMS = 'macos-15,ubuntu-24.04,windows-2025';
const REQUIRED = {
  'fail-fast: false': /^ {6}fail-fast: false$/m,
  'runs-on of the matrix system': /^ {4}runs-on: \$\{\{ matrix\.os \}\}$/m,
  'the is_template condition': /^ {4}if: github\.event\.repository\.is_template$/m,
  'a job time limit': /^ {4}timeout-minutes: \d+$/m,
  // Without the whole history the prompt-plan migration tests skip themselves and --base does not resolve, all in green.
  'the whole history in its checkout': /^ {10}fetch-depth: 0$/m,
};
const FORBIDDEN = {
  'a dependency on another job': /^ {4}needs:/m,
  'a matrix that excludes or includes entries': /^ {8}(?:exclude|include):/m,
  'a conditional step': /^(?: {6}- | {8})if:/m,
  'a failure allowed to pass': /continue-on-error:/,
};

// Each job's lines under its name, comments left out so that a commented line never counts.
function jobs(text) {
  const lines = text.split('\n').filter((line) => !/^\s*#/.test(line));
  const found = {};
  let name;
  for (const line of lines.slice(lines.indexOf('jobs:') + 1)) {
    if (/^\S/.test(line)) break;
    const head = /^ {2}([\w-]+):\s*$/.exec(line);
    if (head) found[(name = head[1])] = '';
    else if (name) found[name] += `${line}\n`;
  }
  return found;
}

function problems(text) {
  const found = jobs(text);
  const names = Object.keys(found).sort().join(', ');
  const list = names === 'checks, prompt-plan' ? [] : [`the jobs are "${names}", not "checks, prompt-plan"`];
  for (const [job, expected] of Object.entries(COMMANDS)) {
    const body = found[job];
    if (body === undefined) continue;
    const systems = /^ {8}os: \[([^\]]*)\]$/m.exec(body)?.[1].split(',').map((os) => os.trim()).sort().join();
    if (systems !== SYSTEMS) list.push(`${job}: the matrix systems are ${systems}, not ${SYSTEMS}`);
    for (const [what, pattern] of Object.entries(REQUIRED)) if (!pattern.test(body)) list.push(`${job}: lacks ${what}`);
    for (const [what, pattern] of Object.entries(FORBIDDEN)) if (pattern.test(body)) list.push(`${job}: has ${what}`);
    const commands = [...body.matchAll(/^(?: {6}- | {8})run: (.+)$/gm)].map((match) => match[1]);
    if (JSON.stringify(commands) !== JSON.stringify(expected)) {
      list.push(`${job}: runs ${JSON.stringify(commands)}, not ${JSON.stringify(expected)}`);
    }
  }
  return list;
}

test('template-checks.yml splits the test files between two independent jobs on the three systems', () => {
  assert.deepEqual(problems(WORKFLOW), []);
});

// Each change is made to the real workflow in memory, so the check above is seen to catch it.
const replaceLast = (text, part, by) => {
  const at = text.lastIndexOf(part);
  return at < 0 ? text : text.slice(0, at) + by + text.slice(at + part.length);
};
const without = (text, job) => text.replace(new RegExp(`^ {2}${job}:\\n(?:(?: {4}.*)?\\n)*`, 'm'), '');
const CHANGES = {
  'another prefix left out by checks': (text) => text.replace(`--except ${PREFIX}`, `--except ${PREFIX}c`),
  'another prefix run by prompt-plan': (text) => text.replace(`--only ${PREFIX}`, `--only ${PREFIX}c`),
  'a system missing from the first job': (text) => text.replace('windows-2025, ', ''),
  'a system missing from the last job': (text) => replaceLast(text, 'windows-2025, ', ''),
  'the checks job lost': (text) => without(text, 'checks'),
  'the prompt-plan job lost': (text) => without(text, 'prompt-plan'),
  'a shallow checkout in the first job': (text) => text.replace('          fetch-depth: 0\n', ''),
  'a shallow checkout in the last job': (text) => replaceLast(text, '          fetch-depth: 0\n', ''),
};

test('the workflow check catches a changed prefix, a missing system, a lost job and a shallow checkout', () => {
  assert.deepEqual(problems(WORKFLOW), [], 'the unchanged workflow has no problem');
  for (const [name, change] of Object.entries(CHANGES)) {
    const changed = change(WORKFLOW);
    assert.notEqual(changed, WORKFLOW, `${name}: the change applies to the workflow`);
    assert.notDeepEqual(problems(changed), [], `${name} is not caught`);
  }
});
