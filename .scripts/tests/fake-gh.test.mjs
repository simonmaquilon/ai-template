import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { HOST_WINDOWS, ROOT, run } from './support.mjs';
import { fakeGh, withEnv } from './fake-gh.mjs';

// The directory that comes first on PATH under the variables a fakeGh gives, where its gh executable lives.
const binOf = (vars) => Object.entries(vars).find(([name]) => name.toLowerCase() === 'path')[1].split(delimiter)[0];

test('every fakeGh of a process puts the same single gh executable first on PATH', (t) => {
  const first = fakeGh(t, { runs: [] });
  const second = fakeGh(t, { runs: [] });
  assert.equal(binOf(first.vars), binOf(second.vars));
  assert.deepEqual(readdirSync(binOf(first.vars)), [HOST_WINDOWS ? 'gh.exe' : 'gh']);
});

test('each fakeGh answers and records its own calls although they share the executable', (t) => {
  const passed = [{ status: 'completed', conclusion: 'success' }];
  const failed = [{ status: 'completed', conclusion: 'failure' }];
  const green = fakeGh(t, { runs: passed });
  const red = fakeGh(t, { runs: failed, fail: ['workflow list'] });
  const ask = (gh, ...args) => withEnv(gh.vars, () => run('gh', args));
  assert.equal(ask(green, 'run', 'list').stdout, JSON.stringify(passed));
  assert.equal(ask(red, 'run', 'list').stdout, JSON.stringify(failed));
  assert.equal(ask(red, 'workflow', 'list').status, 1);
  assert.equal(ask(green, 'workflow', 'list').status, 0);
  assert.deepEqual(green.calls(), [['run', 'list'], ['workflow', 'list']]);
  assert.deepEqual(red.calls(), [['run', 'list'], ['workflow', 'list']]);
});

const CHILD = `const { fakeGh } = await import(process.argv[1]);
const hooks = [];
const t = { after: (fn) => hooks.push(fn) };
const vars = [fakeGh(t).vars, fakeGh(t).vars];
hooks.forEach((fn) => fn());
console.log(JSON.stringify(vars));`;

test('a process that used fakeGh leaves no gh executable or folder behind when it exits', () => {
  const child = run(process.execPath, ['--input-type=module', '-e', CHILD, pathToFileURL(join(ROOT, '.scripts', 'tests', 'fake-gh.mjs')).href]);
  assert.equal(child.status, 0, child.stderr);
  for (const vars of JSON.parse(child.stdout)) {
    assert.equal(existsSync(binOf(vars)), false, `${binOf(vars)} was left behind`);
    assert.equal(existsSync(vars.FAKE_GH_DIR), false, `${vars.FAKE_GH_DIR} was left behind`);
  }
});
