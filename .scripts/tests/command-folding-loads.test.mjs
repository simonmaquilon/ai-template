// How staging-reader.mjs walks the files that source, ., and PowerShell load into a shell: a load that starts like an
// earlier one, in the same folder and after the same loads, is not walked again but leaves the shell as that one did, and
// a command with more than LIMIT different loads is unreadable, as one nested too deep is.

import assert from 'node:assert/strict';
import test from 'node:test';
import { isBulk } from '../bulk-staging.mjs';
import { nulRedirect } from '../nul-redirect.mjs';
import { shellWrites } from '../protected-paths.mjs';
import { missed } from './command-folding-fixture.mjs';
import { PROTECTED, before, project, reason, silent } from './protected-paths-fixture.mjs';
import { hookFor, runClientHook } from './support.mjs';

const LIMIT = 1000;
const repeat = (count, line) => Array.from({ length: count }, (_, i) => line(i)).join('; ');
// Child shells that each load another file, which need not exist, so the count depends on no disk.
const different = (count) => repeat(count, (i) => `bash -c ". ./load-${i}.sh"`);

// A project with scripts to load, and what the protected-paths and staging guards read in it.
function loads(t) {
  const repo = project(t);
  repo.write('env.sh', 'export A=1\n');
  repo.write('go.sh', 'cd web\n');
  repo.write('back.sh', 'cd ..\n');
  repo.write('via.sh', 'source go.sh\n');
  return {
    repo,
    written: (command) => shellWrites(command, { readings: [false], cwd: repo.dir, root: repo.dir, paths: PROTECTED }),
    bulk: (command) => isBulk(command, { readings: [false], cwd: repo.dir }),
  };
}

test('a command with more different loads than the limit is unreadable, and one that reaches it is read to the end', (t) => {
  const { written, bulk } = loads(t);
  assert.equal(written(`${different(LIMIT)}; rm -f .scripts/x`), '.scripts');
  assert.equal(bulk(`${different(LIMIT)}; git add -A`), true);
  assert.throws(() => written(different(LIMIT + 1)), /too many loads/);
  assert.throws(() => bulk(different(LIMIT + 1)), /too many loads/);
});

for (const client of ['claude', 'codex']) {
  test(`${client}: the hooks ask about or reject a command with too many loads, as one nested too deep`, (t) => {
    const { repo } = loads(t);
    const command = different(LIMIT + 1);
    assert.match(reason(client, before(client, repo, command), 'protected paths'), /^AGENTS\.md: the protected-paths guard could not read this command/);
    const staging = runClientHook(client, hookFor(client, 'PreToolUse', 'check-bulk-staging.mjs'), repo, { input: { cwd: repo.dir, tool_name: 'Bash', tool_input: { command } } });
    assert.equal(staging.status, 2, staging.stderr);
    assert.match(staging.stderr, /^12-version-control\.md: the staging guard could not read this command/);
  });

  test(`${client}: the protected-paths hook stays silent for hundreds of child shells that load the same script`, (t) => {
    const { repo } = loads(t);
    silent(before(client, repo, repeat(500, () => 'bash -c "source env.sh"')), 'same script');
  });
}

test('child shells that load the same scripts from the same folder count their loads once, and each is left where they lead', (t) => {
  const { written, bulk } = loads(t);
  const children = repeat(LIMIT + 1, () => 'bash -c "source go.sh; source env.sh"');
  assert.equal(written(`${children}; bash -c "source go.sh; source env.sh; rm -f ../.scripts/x"`), '.scripts');
  assert.equal(written(`${children}; bash -c "source go.sh; source env.sh; rm -f .scripts/x"`), null);
  assert.equal(written(`${children}; rm -f .scripts/x`), '.scripts');
  assert.equal(bulk(`${children}; git add src/a.ts`), false);
  assert.equal(bulk(`${children}; git add -A`), true);
  assert.equal(written(`${repeat(LIMIT + 1, () => 'source env.sh')}; rm -f .scripts/x`), '.scripts');
});

test('hundreds of loads, of one script or from as many folders, are read and hide nothing', (t) => {
  const { written, bulk } = loads(t);
  for (const lines of [repeat(500, () => 'bash -c "source env.sh"'), repeat(500, (i) => `bash -c "cd packages/p${i} && source env.sh"`), repeat(500, (i) => `. ./part-${i}.sh`)]) {
    assert.equal(written(`${lines}; rm -f src/a.ts`), null);
    assert.equal(written(`${lines}; rm -f .scripts/x`), '.scripts');
    assert.equal(bulk(`${lines}; git add src/a.ts`), false);
    assert.equal(bulk(`${lines}; git add -A`), true);
  }
});

// Each line loads a script that an earlier shell loaded in another folder, after other loads, or before others.
test('a reused load leaves the shell in the folder that its own start leads to', (t) => {
  const { written } = loads(t);
  const lines = [
    'bash -c "source go.sh"; bash -c "source go.sh; rm -f ../.scripts/x"',
    'bash -c "source go.sh"; source go.sh; rm -f ../.scripts/x',
    'bash -c "source go.sh; cd .."; bash -c "source go.sh; rm -f ../.scripts/x"',
    'bash -c "source go.sh"; source go.sh; source go.sh; rm -f ../.scripts/x',
    'bash -c "source go.sh"; bash -c "cd sub; source go.sh; rm -f ../../.scripts/x"',
    'bash -c "cd sub; source go.sh"; bash -c "source go.sh; rm -f ../.scripts/x"',
    'bash -c "source go.sh; cd ..; source via.sh"; bash -c "source via.sh; rm -f ../.scripts/x"',
    'bash -c "source go.sh"; bash -c "source go.sh; source back.sh"; bash -c "source go.sh; source back.sh; rm -f .scripts/x"',
  ];
  assert.deepEqual(missed(lines, (line) => written(line) === '.scripts'), []);
});

test('a script already read is not nested too deep when the last of eight nested scripts loads it again', (t) => {
  const { repo, written } = loads(t);
  for (let i = 1; i <= 8; i++) repo.write(`deep-${i}.sh`, `source ${i < 8 ? `deep-${i + 1}.sh` : 'go.sh'}\n`);
  assert.equal(written('bash go.sh; source deep-1.sh; rm -f ../.scripts/x'), '.scripts');
  assert.equal(written('bash -c "source go.sh"; source deep-1.sh; rm -f ../.scripts/x'), '.scripts');
  assert.throws(() => written('source deep-1.sh; rm -f ../.scripts/x'), /nested too deep/);
});

test('in PowerShell the path of a script given to a variable is only a value, which neither moves the folder nor runs the script', (t) => {
  const { repo } = loads(t);
  repo.write('go.ps1', 'Set-Location web\n');
  repo.write('tools/env', 'git add -A\n');
  const written = (command) => shellWrites(command, { readings: [true], cwd: repo.dir, root: repo.dir, paths: PROTECTED });
  const bulk = (command) => isBulk(command, { readings: [true], cwd: repo.dir });
  assert.equal(written("$script = './go.ps1'; rm .scripts/x"), '.scripts');
  assert.equal(written('./go.ps1; rm .scripts/x'), null);
  assert.equal(bulk("$tool = './tools/env'; git add src/a.ts"), false);
  assert.equal(bulk('./tools/env; git add src/a.ts'), true);
});

test('a script that a .bat file loaded, where NUL is the null device, is read again as a shell reads it', (t) => {
  const { repo } = loads(t);
  repo.write('quiet.sh', 'ls >NUL\n');
  repo.write('build.bat', 'bash -c "source quiet.sh"\r\n');
  assert.equal(nulRedirect('./build.bat', { cwd: repo.dir }), null);
  assert.equal(nulRedirect('./build.bat; bash -c "source quiet.sh"', { cwd: repo.dir }), 'NUL');
});
