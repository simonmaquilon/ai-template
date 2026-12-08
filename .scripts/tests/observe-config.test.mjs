// The configuration and arguments of `node .scripts/observe.mjs start`: whatever is wrong exits with 64 and an
// `observe:` message on stderr before anything runs, and the valid shapes, bounds included, run the command.

import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CONFIG, LOG, node, observeRepo } from './observe-fixture.mjs';

// Writes `ran` next to the repository root when it runs, by absolute path, so a run is seen wherever it starts.
const marker = (repo) => node(`require('fs').writeFileSync(${JSON.stringify(join(repo.dir, 'ran'))}, 'x')`);
const nothingRan = (repo) => {
  assert.equal(existsSync(join(repo.dir, 'ran')), false, 'the command ran');
  assert.equal(existsSync(join(repo.dir, LOG)), false, 'a log was written');
};
function refused(result, label) {
  assert.equal(result.status, 64, `${label}: ${result.stdout}${result.stderr}`);
  assert.match(result.stderr, /^observe:/m, label);
  assert.equal(result.stdout, '', label);
}

const BAD = {
  'an unknown key': (command) => ({ command, extra: true }),
  'a missing command': () => ({ lock: 'observe' }),
  'an empty command array': () => ({ command: [] }),
  'a command with an empty string': (command) => ({ command: [...command, ''] }),
  'a command with a non-string': (command) => ({ command: [...command, 1] }),
  'a command that is a string': () => ({ command: 'node -e 0' }),
  'a lock with capital letters': (command) => ({ command, lock: 'Observe' }),
  'a lock with an underscore': (command) => ({ command, lock: 'observe_1' }),
  'an empty lock': (command) => ({ command, lock: '' }),
  'a lock that is not a string': (command) => ({ command, lock: 5 }),
  'a timeout of 0': (command) => ({ command, timeoutSeconds: 0 }),
  'a timeout above a day': (command) => ({ command, timeoutSeconds: 86401 }),
  'a fractional timeout': (command) => ({ command, timeoutSeconds: 1.5 }),
  'a timeout that is a string': (command) => ({ command, timeoutSeconds: '5' }),
  'surfaces that is a string': (command) => ({ command, surfaces: 'src/**' }),
  'a surface that is empty': (command) => ({ command, surfaces: ['src/**', ''] }),
  'a surface that is not a string': (command) => ({ command, surfaces: [3] }),
};

test('start refuses an invalid schema with 64 and runs nothing', (t) => {
  const repo = observeRepo(t);
  for (const [label, make] of Object.entries(BAD)) {
    repo.write(CONFIG, JSON.stringify(make(marker(repo))));
    refused(repo.observe(), label);
    nothingRan(repo);
  }
});

test('start refuses a file that is not a JSON object, an empty one and invalid JSON with 64 and runs nothing', (t) => {
  const repo = observeRepo(t);
  for (const text of ['', '{ nope', '[]', 'null', '"node"', '5']) {
    repo.write(CONFIG, text);
    refused(repo.observe(), JSON.stringify(text));
    nothingRan(repo);
  }
});

test('start refuses a missing configuration file with 64 and creates no log', (t) => {
  const repo = observeRepo(t);
  refused(repo.observe(), 'missing file');
  assert.equal(existsSync(join(repo.dir, LOG)), false);
});

test('start refuses any argument other than the single word start with 64 and runs nothing', (t) => {
  const repo = observeRepo(t);
  repo.write(CONFIG, JSON.stringify({ command: marker(repo) }));
  for (const args of [[], ['stop'], ['status'], ['--help'], ['start', 'extra'], ['start', '--lock=x'], ['Start']]) {
    refused(repo.observe(args), args.join(' ') || 'no arguments');
    nothingRan(repo);
  }
});

test('start accepts the bounds and each optional key, surfaces included although it does not use them', (t) => {
  const repo = observeRepo(t);
  for (const extra of [{}, { lock: 'a-1' }, { lock: '9' }, { timeoutSeconds: 1 }, { timeoutSeconds: 86400 }, { surfaces: ['src/**/*.tsx', 'styles/*.css'] },
    { lock: 'observe-x', timeoutSeconds: 60, surfaces: ['a'] }]) {
    rmSync(join(repo.dir, 'ran'), { force: true });
    repo.write(CONFIG, JSON.stringify({ command: marker(repo), ...extra }));
    const result = repo.observe();
    assert.equal(result.status, 0, `${JSON.stringify(extra)}: ${result.stderr}`);
    assert.ok(existsSync(join(repo.dir, 'ran')), JSON.stringify(extra));
  }
});
