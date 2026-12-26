// The folder each command of a line runs in, for the guards that judge paths: a cd inside a child process, such as make,
// a shell with -c, or a script run by path, ends with that process, while eval, source, and . run in the same shell.

import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { shellWrites } from '../protected-paths.mjs';
import { releaseCommands } from '../release-command.mjs';
import { BASH, MAKE, missed } from './command-folding-fixture.mjs';
import { PROTECTED, before, project, silent } from './protected-paths-fixture.mjs';

// A child process that changes into web, or runs a script or target that does, and ends.
const CHILDREN = [
  'make all', '/usr/bin/make all', `${MAKE} all`, 'bash -c "cd web"', `${BASH} -c "cd web"`, `/bin/${BASH} -c "cd web && ls"`, './go.sh', 'bash go.sh',
  'sudo bash -c "cd web"', 'bash -c "source go.sh"', 'git -c alias.w="!cd web" w',
];
const SAME_SHELL = ['cd web', 'eval "cd web"', 'source go.sh', '. ./go.sh'];

// A project that protects .scripts and docs, whose makefiles and scripts change folder, and what a command writes in it.
function folders(t) {
  const repo = project(t);
  repo.write('Makefile', 'all:\n\tcd web && echo built\ninside:\n\tcd web && rm -f ../.scripts/x\noutside:\n\tcd web && rm -f .scripts/x\n'
    + 'clean:\n\t$(MAKE) -C client clean\nclean-braces:\n\t${MAKE} -C client clean\n');
  repo.write('client/Makefile', 'clean:\n\trm -rf docs\n');
  repo.write('direct.mk', 'clean:\n\trm -rf docs\n');
  repo.write('go.sh', 'cd web\n');
  repo.write('in.sh', 'cd web\nrm -f ../.scripts/x\n');
  repo.write('go.ps1', 'Set-Location web\n');
  const writes = (powershell) => (command) => shellWrites(command, { readings: [powershell], cwd: repo.dir, root: repo.dir, paths: PROTECTED });
  return { repo, found: writes(false), foundInPowerShell: writes(true) };
}

// What the lines that leave the shell in web miss of a write to .scripts, and what they stop of one to web/.scripts.
const judged = (lines, found) => ({
  missed: missed(lines.map((line) => `${line}; rm -f ../.scripts/x`), (command) => found(command) === '.scripts'),
  stopped: lines.map((line) => `${line}; rm -f .scripts/x`).filter(found),
});

test('a cd inside a child process does not move the command after it', (t) => {
  const { found } = folders(t);
  const commands = CHILDREN.flatMap((child) => [`${child}; rm -f .scripts/x`, `${child} && rm -f .scripts/x`]);
  assert.deepEqual(missed(commands, (command) => found(command) === '.scripts'), []);
  assert.deepEqual(CHILDREN.map((child) => `${child}; rm -f ../.scripts/x`).filter(found), []);
});

test('the command after a child process runs in the folder the line was in, whatever folder the child left', (t) => {
  const { found } = folders(t);
  const stopped = ['cd web; bash -c "cd .."; rm -f ../.scripts/x', 'bash -c "cd -"; rm -f .scripts/x', `bash -c "bash -c 'cd web'; rm -f .scripts/x"`];
  assert.deepEqual(missed(stopped, (command) => found(command) === '.scripts'), []);
  assert.equal(found('cd web; bash -c "cd .."; rm -f .scripts/x'), null);
});

test('inside a child process its own cd counts, from the folder the line was in', (t) => {
  const { found } = folders(t);
  const stopped = ['bash -c "cd web && rm -f ../.scripts/x"', `${BASH} -c "cd web; rm -f ../.scripts/x"`, 'cd web; bash -c "rm -f ../.scripts/x"',
    'cd web; bash -c "cd .. && rm -f .scripts/x"', 'make inside', './in.sh', 'bash in.sh'];
  assert.deepEqual(missed(stopped, (command) => found(command) === '.scripts'), []);
  const free = ['bash -c "cd web && rm -f .scripts/x"', 'cd web; bash -c "rm -f .scripts/x"', 'make outside'];
  assert.deepEqual(free.filter(found), []);
});

test('a cd that eval, source, or . runs moves the command after it, as a plain cd does', (t) => {
  const { found } = folders(t);
  assert.deepEqual(missed(SAME_SHELL.map((same) => `${same}; rm -f ../.scripts/x`), (command) => found(command) === '.scripts'), []);
  assert.deepEqual(SAME_SHELL.map((same) => `${same}; rm -f .scripts/x`).filter(found), []);
  assert.equal(found(`bash -c "eval 'cd web'; rm -f ../.scripts/x"`), '.scripts');
});

test('a script that a child process already read still moves the folder when the shell itself loads it', (t) => {
  const { found } = folders(t);
  const lines = ['bash -n go.sh && source go.sh', './go.sh; . ./go.sh', 'bash go.sh; . ./go.sh', 'bash -c "source go.sh"; source go.sh'];
  assert.deepEqual(judged(lines, found), { missed: [], stopped: [] });
});

test('a script that a child PowerShell already read still moves the folder when it runs by path or is loaded', (t) => {
  const { foundInPowerShell } = folders(t);
  assert.deepEqual(judged(['pwsh -File go.ps1; ./go.ps1', 'pwsh -File go.ps1; . ./go.ps1'], foundInPowerShell), { missed: [], stopped: [] });
});

test('in PowerShell a script that runs by path moves the folder, whatever the letter case of its extension', (t) => {
  const { repo, foundInPowerShell } = folders(t);
  repo.write('upper.PS1', 'Set-Location web\n');
  assert.deepEqual(judged(['./go.ps1', './upper.PS1'], foundInPowerShell), { missed: [], stopped: [] });
});

test('scripts that load themselves or each other are read to the end, and so is the command after them', (t) => {
  const { repo, found, foundInPowerShell } = folders(t);
  for (const [name, loaded] of [['self', 'self'], ['one', 'two'], ['two', 'one']]) {
    for (const extension of ['sh', 'ps1']) repo.write(`${name}.${extension}`, `. ./${loaded}.${extension}\necho ${name}\n`);
  }
  const reads = (load, answer) => {
    assert.equal(answer(load), null, load);
    assert.equal(answer(`${load}; rm -f $CLAUDE_PROJECT_DIR/.scripts/x`), '.scripts', load);
  };
  for (const load of ['source self.sh', './self.sh', 'bash self.sh; . ./self.sh', '. ./one.sh', 'bash one.sh; . ./two.sh']) reads(load, found);
  for (const load of ['./self.ps1', 'pwsh -File one.ps1; ./two.ps1']) reads(load, foundInPowerShell);
});

test('a recipe that runs $(MAKE) in another folder is not judged from the root, while MAKE typed in the command is read', (t) => {
  const { found } = folders(t);
  assert.deepEqual(['make clean', 'make clean-braces', 'MAKE clean', '/usr/bin/make clean'].filter(found), []);
  assert.deepEqual(missed(['make -f direct.mk clean', 'MAKE -f direct.mk clean', `${MAKE} -f direct.mk clean`], (command) => found(command) === 'docs'), []);
});

test('the release guard reads a push or a release in the folder the line is in, which a child process before it does not move', (t) => {
  const { repo } = folders(t);
  for (const publish of ['git push --tags', 'gh release create v1']) {
    const folder = (line) => releaseCommands(`${line}; ${publish}`, { readings: [false], cwd: repo.dir }).map(({ dir }) => dir).join();
    assert.deepEqual(missed(SAME_SHELL, (line) => folder(line) === join(repo.dir, 'web')), [], publish);
    assert.deepEqual(missed(CHILDREN, (line) => folder(line) === repo.dir), [], publish);
  }
});

for (const client of ['claude', 'codex']) {
  test(`${client}: the protected-paths hook stops a write after a child process that changed folder`, (t) => {
    const { repo } = folders(t);
    const stopped = (command) => {
      const { status, stdout, stderr } = before(client, repo, command);
      return client === 'claude' ? status === 0 && stdout.includes('"permissionDecision":"ask"') : status === 2 && stderr.includes('".scripts"');
    };
    assert.deepEqual(missed(['make all', 'bash -c "cd web"', './go.sh'].map((child) => `${child}; rm -f .scripts/x`), stopped), []);
  });

  test(`${client}: the protected-paths hook stays silent for a recipe that cleans another folder through $(MAKE)`, (t) => {
    const { repo } = folders(t);
    silent(before(client, repo, 'make clean'), 'make clean');
  });
}
