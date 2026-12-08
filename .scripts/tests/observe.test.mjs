// The run of `node .scripts/observe.mjs start`: what it logs and prints, the exit code it returns, and the timeout.
// Each test runs a copy of the scripts in its own throwaway repository, whose root is also the working directory.

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { CONFIG, LOG, node, observeRepo } from './observe-fixture.mjs';

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test('start runs the command, writes its output to .temp/observe/server.log, names that path on one stdout line and exits 0', (t) => {
  const repo = observeRepo(t, { command: node("console.log('hello-observe'); console.error('err-observe')"), surfaces: ['src/**'] });
  const result = repo.observe();
  assert.equal(result.status, 0, result.stderr);
  const lines = result.stdout.trim().split('\n');
  assert.equal(lines.length, 1, result.stdout);
  assert.ok(lines[0].replaceAll('\\', '/').endsWith('.temp/observe/server.log'), lines[0]);
  assert.ok(existsSync(resolve(repo.dir, lines[0])), 'the printed path names a file that exists');
  assert.ok(existsSync(join(repo.dir, LOG)));
  assert.match(readFileSync(join(repo.dir, LOG), 'utf8'), /hello-observe/);
  assert.doesNotMatch(result.stdout, /hello-observe/, 'the output of the command goes to the log, not to stdout');
});

test('start runs the command without a shell, so its arguments reach it as they are', (t) => {
  const repo = observeRepo(t, { command: node('console.log("ARG[" + process.argv[1] + "]")', 'a;b $HOME `x` > no-file') });
  const result = repo.observe();
  assert.equal(result.status, 0, result.stderr);
  assert.ok(readFileSync(join(repo.dir, LOG), 'utf8').includes('ARG[a;b $HOME `x` > no-file]'));
  assert.equal(existsSync(join(repo.dir, 'no-file')), false);
});

test('start returns the exit code of the command', (t) => {
  for (const code of [3, 42]) {
    const repo = observeRepo(t, { command: node(`console.log('before-exit'); process.exit(${code})`) });
    const result = repo.observe();
    assert.equal(result.status, code, result.stderr);
    assert.match(readFileSync(join(repo.dir, LOG), 'utf8'), /before-exit/);
  }
});

test('start stops the command and the process it started when timeoutSeconds passes, and exits with 124 within a few seconds', async (t) => {
  const repo = observeRepo(t);
  const [childFile, grandchildFile] = ['child.pid', 'grandchild.pid'].map((name) => join(repo.dir, name));
  const writePid = (file) => `require('fs').writeFileSync(${JSON.stringify(file)}, String(process.pid)); setTimeout(() => {}, 30000)`;
  const code = `require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(writePid(grandchildFile))}], { stdio: 'ignore' }); ${writePid(childFile)}`;
  repo.write(CONFIG, JSON.stringify({ timeoutSeconds: 2, command: node(code) }));
  const started = Date.now();
  const result = repo.observe();
  const elapsed = Date.now() - started;
  const pids = [childFile, grandchildFile].map((file) => (existsSync(file) ? Number(readFileSync(file, 'utf8')) : null));
  t.after(() => {
    for (const pid of pids) if (pid && alive(pid)) process.kill(pid, 'SIGKILL');
  });
  assert.equal(result.error, undefined, 'it did not end by itself before the test killed it');
  assert.equal(result.status, 124, result.stderr);
  assert.match(result.stderr, /^observe:/m);
  assert.ok(elapsed < 15000, `took ${elapsed} ms`);
  assert.ok(pids[0] && pids[1], `the command and the process it started both ran: ${pids}`);
  for (let i = 0; i < 30 && pids.some(alive); i++) await sleep(100);
  assert.deepEqual(pids.map(alive), [false, false], 'neither the command nor the process it started is still running');
});

test('a timeout of the longest allowed value does not keep a command that already ended waiting', (t) => {
  const repo = observeRepo(t, { timeoutSeconds: 86400, command: node("console.log('quick')") });
  const started = Date.now();
  const result = repo.observe();
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(Date.now() - started < 15000);
});
