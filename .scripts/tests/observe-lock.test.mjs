// The run lock of `node .scripts/observe.mjs start`: while a run holds the lock named by the configuration, run-lock.mjs
// shows it busy and a second start exits with 75, and the lock is free again when the run ends. The held command
// waits for a stop file, so no sleep decides the outcome and nothing outlives the test.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { CONFIG, LOG, node, observeRepo } from './observe-fixture.mjs';
import { run } from './support.mjs';

const status = (repo, lock) => run(process.execPath, [join('.scripts', 'run-lock.mjs'), 'status', lock], { cwd: repo.dir, timeout: 30000 });

// Starts a run whose command ends when `stop` exists (or after a minute), and resolves once the lock shows busy.
async function hold(t, repo, config, lock) {
  const stop = join(repo.dir, 'stop');
  const code = `const f = process.argv[1]; setInterval(() => { if (require('fs').existsSync(f)) process.exit(0); }, 50); setTimeout(() => process.exit(0), 60000)`;
  repo.write(CONFIG, JSON.stringify({ command: node(code, stop), timeoutSeconds: 90, ...config }));
  const holder = spawn(process.execPath, [join('.scripts', 'observe.mjs'), 'start'], { cwd: repo.dir, stdio: 'ignore' });
  let exit = null;
  const ended = new Promise((done) => holder.on('close', (code) => { exit = code; done(code); }));
  // The repository folder may already be gone when this runs, so the stop file is written only while it exists.
  t.after(() => {
    if (existsSync(repo.dir)) writeFileSync(stop, 'x');
    holder.kill('SIGKILL');
  });
  const deadline = Date.now() + 15000;
  while (exit === null && Date.now() < deadline && !/busy/.test(status(repo, lock).stdout)) await sleep(100);
  return { stop, ended, exited: () => exit };
}

// Ends the held run and waits for it: Windows cannot remove the repository folder while the command still runs in it.
async function end(held) {
  writeFileSync(held.stop, 'x');
  assert.equal(await Promise.race([held.ended, sleep(15000, 'timeout')]), 0, 'the held run ends with the code of its command');
}

for (const [label, config, lock] of [['the default lock observe', {}, 'observe'], ['the lock the configuration names', { lock: 'observe-custom' }, 'observe-custom']]) {
  test(`${label} is busy while a run holds it, a second start exits with 75, and it is free after the run`, async (t) => {
    const repo = observeRepo(t);
    const held = await hold(t, repo, config, lock);
    assert.equal(held.exited(), null, 'the first run is still running');
    const busy = status(repo, lock);
    assert.equal(busy.status, 1, busy.stdout + busy.stderr);
    assert.match(busy.stdout, new RegExp(`${lock}: busy`));
    const second = repo.observe();
    assert.equal(second.status, 75, second.stderr);
    assert.match(second.stderr, /^observe:/m);
    assert.equal(second.stdout, '', 'a refused start prints no log path');
    writeFileSync(held.stop, 'x');
    assert.equal(await Promise.race([held.ended, sleep(15000, 'timeout')]), 0, 'the first run ends with the code of its command');
    assert.match(status(repo, lock).stdout, new RegExp(`${lock}: free`));
    assert.ok(existsSync(join(repo.dir, '.temp', 'observe', 'server.log')));
  });
}

test('a start refused because the lock is busy leaves the log of the run that holds it as it is', async (t) => {
  const repo = observeRepo(t);
  const held = await hold(t, repo, {}, 'observe');
  assert.equal(held.exited(), null, 'the first run is still running');
  const log = join(repo.dir, LOG);
  appendFileSync(log, 'line of the running command\n');
  const second = repo.observe();
  assert.equal(second.status, 75, second.stderr);
  assert.equal(readFileSync(log, 'utf8'), 'line of the running command\n', 'the refused start did not truncate the log');
  await end(held);
});

test('a symbolic link at .temp or at .temp/run-locks makes start exit with 64 before it runs anything, and creates nothing in the target', (t) => {
  for (const link of ['.temp', '.temp/run-locks']) {
    const repo = observeRepo(t, { command: node("require('fs').writeFileSync('ran', 'x')") });
    const target = join(repo.dir, 'target');
    mkdirSync(target);
    if (link !== '.temp') mkdirSync(join(repo.dir, '.temp'));
    symlinkSync(target, join(repo.dir, link), 'dir');
    const result = repo.observe();
    assert.equal(result.status, 64, `${link}: ${result.stderr}`);
    assert.match(result.stderr, /^observe:.*symbolic link/m);
    assert.equal(result.stdout, '', 'no log path was printed');
    assert.deepEqual(readdirSync(target), [], `${link} led to the target`);
    assert.equal(existsSync(join(repo.dir, 'ran')), false, 'the command was not run');
  }
});

test('a run holding one lock does not stop a start under another lock name', async (t) => {
  const repo = observeRepo(t);
  const held = await hold(t, repo, { lock: 'observe-one' }, 'observe-one');
  assert.equal(held.exited(), null);
  writeFileSync(join(repo.dir, CONFIG), JSON.stringify({ lock: 'observe-two', command: node("console.log('other')") }));
  const other = repo.observe();
  assert.equal(other.status, 0, other.stderr);
  await end(held);
});
