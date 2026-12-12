// The check of stray files in the Stop hook check-turn-close.mjs: it lists the untracked, not ignored files of the
// repository and warns through systemMessage about those that look like stray output (a base name null, nul, undefined
// or core, or an extension .log, .tmp, .orig or .rej), citing the .temp/ rule of AGENTS.md. It only warns: no decision,
// exit status 0. Which files count by their modification time is the case of check-turn-close-stray-mark.test.mjs.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT, makeRepo, run } from './support.mjs';
import { SCRIPT, closed, message, silent, startTurn, stop, task } from './check-turn-close-fixture.mjs';

const RULE = 'Keep temporary and ad-hoc artifacts in `.temp/`';

// The hook never blocks on strays: its status is 0 and it never prints a decision.
function checked(result) {
  assert.equal(result.status, 0, `the hook never fails: ${result.stderr}`);
  if (result.stdout !== '') assert.equal(JSON.parse(result.stdout).decision, undefined);
  return result;
}

for (const [name, text] of [['null', 'x\n'], ['debug.log', 'x\n'], ['x.tmp', 'x\n'], ['a.orig', 'x\n'], ['b.rej', 'x\n']]) {
  test(`an untracked ${name} warns with its path, the .temp/ rule of AGENTS.md, and no decision`, (t) => {
    const repo = makeRepo(t);
    startTurn(repo);
    repo.write(name, text);
    const warning = message(stop(repo));
    assert.ok(warning.includes(name), warning);
    assert.ok(warning.includes(RULE), warning);
    assert.ok(warning.includes('AGENTS.md'), warning);
  });
}

for (const name of ['nul', 'undefined', 'core', 'sub/dir/null']) {
  test(`an untracked file whose base name is ${name} warns`, (t) => {
    const repo = makeRepo(t);
    startTurn(repo);
    repo.write(name, 'x\n');
    assert.ok(message(stop(repo)).includes(name));
  });
}

test('a normal untracked file stays silent', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  repo.write('notes.txt', 'x\n');
  repo.write('src/main.go', 'package main\n');
  silent(stop(repo), 'nothing stray');
});

test('a .log ignored by .gitignore, and what sits under .temp/, stay silent', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  repo.write('.gitignore', '.temp/\n*.log\n');
  repo.write('debug.log', 'x\n');
  repo.write('.temp/empty.tmp', '');
  repo.write('.temp/null', 'x\n');
  silent(stop(repo), 'ignored files are not stray');
});

test('a tracked .log stays silent', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  repo.write('kept.log', 'x\n');
  assert.equal(repo.git('add', '--', 'kept.log').status, 0);
  silent(stop(repo), 'tracked files are not stray');
  assert.equal(repo.git('commit', '-q', '-m', 'track').status, 0);
  silent(stop(repo), 'committed files are not stray');
});

test('several stray files are all listed, those in folders too, and a normal one beside them is not', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  const stray = ['debug.log', 'src/x.tmp', 'deep/er/a.orig', 'b.rej', 'null'];
  stray.forEach((path, i) => repo.write(path, `x${i}\n`));
  repo.write('good.txt', 'x\n');
  const warning = message(stop(repo));
  for (const path of stray) assert.ok(warning.includes(path), `${path} missing from ${warning}`);
  assert.ok(!warning.includes('good.txt'), warning);
});

test('a stray file name cannot reorder the message: bidi controls are shown escaped', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  repo.write('gnp‮.log', 'x\n');
  const text = message(stop(repo));
  assert.ok(!text.includes('‮'), JSON.stringify(text));
  assert.ok(text.includes('gnp\\u202e.log'), text);
});

test('run from a folder below the root it reports the files of the whole repository', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  repo.write('debug.log', 'x\n');
  mkdirSync(join(repo.dir, 'sub'));
  const result = run(process.execPath, [join(repo.dir, '.scripts', SCRIPT)], { cwd: join(repo.dir, 'sub'), input: JSON.stringify(closed()) });
  assert.ok(message(checked(result)).includes('debug.log'));
});

// Input a repository answers with a block and warnings: a live shell task and a message with no closing line.
const reportable = () => closed({ last_assistant_message: 'No closing line.', background_tasks: [task('b1', 'shell', 'running', 'dev server')] });

// Checks, in the repository with a stray file of the turn, that the hook does report reportable() when git works.
function reported(repo) {
  startTurn(repo);
  repo.write('debug.log', 'x\n');
  const output = JSON.parse(stop(repo, reportable()).stdout);
  assert.equal(output.decision, 'block');
  for (const part of ['dev server', 'debug.log']) assert.ok(output.systemMessage.includes(part), output.systemMessage);
}

test('a directory that is not a git repository prints nothing, a live task and a missing closing line included', (t) => {
  const repo = makeRepo(t);
  reported(repo);
  mkdirSync(join(ROOT, '.temp'), { recursive: true });
  const dir = mkdtempSync(join(ROOT, '.temp', 'turn-close-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const result = run(process.execPath, [join(repo.dir, '.scripts', SCRIPT)], { cwd: dir, input: JSON.stringify(reportable()) });
  silent(checked(result), 'outside git');
});

test('without git available it prints nothing and exits 0, a live task, a stray file and a missing closing line included', (t) => {
  const repo = makeRepo(t);
  reported(repo);
  const script = join(repo.dir, '.scripts', SCRIPT);
  const noGit = run(process.execPath, [script], { cwd: repo.dir, input: JSON.stringify(reportable()), env: { ...process.env, PATH: join(repo.dir, 'nothing') } });
  silent(checked(noGit), 'git fails');
});

test('with input that is not JSON, or none, nothing is printed, a stray file beside it included: no session id, no turn marker', (t) => {
  const clean = makeRepo(t);
  silent(stop(clean, null, '{ not json'), 'invalid input');
  silent(stop(clean, null, ''), 'no input');
  const dirty = makeRepo(t);
  startTurn(dirty);
  dirty.write('debug.log', 'x\n');
  for (const raw of ['{ not json', '']) silent(stop(dirty, null, raw), `stray file, input ${JSON.stringify(raw)}`);
});

test('it never emits a decision and exits 0 whether the stop was continued or not, with or without strays', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  for (const active of [false, true]) silent(stop(repo, closed({ stop_hook_active: active })), 'clean');
  repo.write('debug.log', 'x\n');
  for (const input of [closed({ stop_hook_active: true }), closed({ stop_hook_active: false }), { session_id: 's1' }]) {
    const result = stop(repo, input);
    assert.equal(result.stderr, '');
    assert.deepEqual(Object.keys(JSON.parse(result.stdout)), ['systemMessage']);
  }
});
