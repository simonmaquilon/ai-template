// What the other readers of a command find in the spellings command-folding-fixture.mjs describes: the push, release, NUL,
// and protected-paths guards, which share staging-reader.mjs, and the two that read a command on their own, mktemp in
// write-scope-shell.mjs and the prefixes of exempt-command.mjs.

import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { destructivePush } from '../destructive-push.mjs';
import { splitCommand } from '../exempt-command.mjs';
import { nulRedirect } from '../nul-redirect.mjs';
import { shellWrites } from '../protected-paths.mjs';
import { releaseCommands } from '../release-command.mjs';
import { shellTempWrite } from '../write-scope-shell.mjs';
import { BASH, HIDING, MKTEMP, NOT_HIDING, PWSH, SUDO, XARGS, missed } from './command-folding-fixture.mjs';
import { ROOT, makeRepo } from './support.mjs';

// Each guard with a command it finds, one of the same program that it lets through, and whether it finds a command.
const reading = { readings: [false], cwd: ROOT };
const GUARDS = {
  'destructive push': ['git push --force origin main', 'git push origin main', (command) => destructivePush(command, reading) !== null],
  'tag push': ['git push --tags', 'git push origin main', (command) => releaseCommands(command, reading).some(({ all }) => all)],
  release: ['gh release create v1', 'gh release view v1', (command) => releaseCommands(command, reading).length > 0],
  'protected path': ['rm -f guarded/a.txt', 'rm -f free/a.txt',
    (command) => shellWrites(command, { ...reading, root: ROOT, paths: ['guarded'] }) !== null],
};
for (const [guard, [stopped, allowed, found]] of Object.entries(GUARDS)) {
  test(`the ${guard} guard finds its command behind each disguised shell and wrapper`, () => {
    assert.deepEqual(missed(HIDING.map((hide) => hide(stopped)), found), []);
  });

  test(`the ${guard} guard keeps its answers for plain, allowed, and unrelated commands`, () => {
    for (const command of [stopped, `sudo -u root ${stopped}`, `bash -c "${stopped}"`]) assert.equal(found(command), true, command);
    const free = [...HIDING.map((hide) => hide(allowed)), ...NOT_HIDING.map((prefix) => prefix(stopped))];
    assert.deepEqual(free.filter(found), []);
  });
}

const nul = (command) => nulRedirect(command, { cwd: ROOT }) !== null;
test('the NUL reader finds a redirection inside a disguised shell and the file of a tee behind a disguised wrapper', () => {
  assert.deepEqual(missed([`${BASH} -c 'x > NUL'`, `/bin/${BASH} -c 'x 2>NUL'`, `x | ${SUDO} tee NUL`, 'x | SUDO -u root tee -a nul', 'x | /usr/bin/env tee NUL'], nul), []);
});

test('the NUL reader reads a disguised PowerShell as PowerShell, where NUL is the null device', () => {
  const free = ['pwsh -c "x 2>NUL"', `${PWSH} -c "x 2>NUL"`, `${PWSH} -Command "x > NUL"`, `/usr/local/bin/${PWSH} -c "x > NUL"`, `x | ${SUDO} tee nul.log`];
  assert.deepEqual(free.filter(nul), []);
});

test('the NUL reader reads an xargs of a .bat file as cmd does, where NUL is the null device, and one of a shell script as a shell', (t) => {
  const repo = makeRepo(t);
  repo.write('list.bat', 'dir | xargs echo >NUL\r\n');
  repo.write('list.sh', 'ls | xargs echo >NUL\n');
  assert.equal(nulRedirect('./list.bat', { cwd: repo.dir }), null);
  assert.equal(nulRedirect('./list.sh', { cwd: repo.dir }), 'NUL');
});

const temporary = (command) => shellTempWrite(command, { ...reading, isTemp: () => false });
test('mktemp is found in a temporary folder in every spelling that runs it', () => {
  const commands = [MKTEMP, `d=$(${MKTEMP} -d)`, `/usr/bin/${MKTEMP}`, `${MKTEMP} -t probe`, `${MKTEMP} -p "$TMPDIR" x.XXXX`, `TMPDIR=$TMP ${MKTEMP}`];
  assert.deepEqual(missed(commands, temporary), []);
});

test('mktemp and tee keep their answers for plain and upper-case names, project folders, and other names', () => {
  for (const command of ['mktemp', 'MKTEMP -d', '/usr/bin/mktemp', 'x | TEE $TMPDIR/a.log', 'x | /usr/bin/tee $TMPDIR/a.log']) assert.ok(temporary(command), command);
  const free = [`${MKTEMP} .temp/x.XXXX`, `TMPDIR=.temp ${MKTEMP}`, `${MKTEMP} -d -p .temp`, `${MKTEMP}x`, `echo ${MKTEMP}`, `x | tee ${join('.temp', MKTEMP)}`];
  assert.deepEqual(free.filter(temporary), []);
});

const split = (command) => {
  const { segments, forms } = splitCommand(command);
  return { segments, forms: [...forms] };
};
for (const prefix of [SUDO, 'SUDO', 'XARGS', XARGS, '/usr/bin/sudo', '/usr/bin/xargs']) {
  test(`${prefix} in front of a command is a prefix of the sandbox exemption`, () => {
    assert.deepEqual(split(`${prefix} node a.mjs --x`), { segments: ['node a.mjs --x'], forms: ['prefix'] });
    assert.deepEqual(split(`${prefix} sudo node a.mjs`), { segments: ['node a.mjs'], forms: ['prefix'] });
  });
}

test('the prefixes of the sandbox exemption stay as they are for plain, unrelated, and quoted names', () => {
  for (const prefix of ['sudo', 'eval', 'xargs']) assert.deepEqual(split(`${prefix} node a.mjs`), { segments: ['node a.mjs'], forms: ['prefix'] }, prefix);
  const whole = ['node a.mjs', 'sudoku node a.mjs', `${SUDO}x node a.mjs`, `${XARGS}x node a.mjs`, 'EVAL node a.mjs', `echo ${SUDO} node a.mjs`, `node ${SUDO}`,
    `echo "${SUDO} node a.mjs"`];
  for (const command of whole) assert.deepEqual(split(command), { segments: [command], forms: [] }, command);
});

test('an assignment after a prefix whose value ends in the name of a prefix is no prefix', () => {
  for (const value of ['/usr/bin/sudo', '/usr/bin/xargs']) {
    assert.deepEqual(split(`sudo TOOL=${value} node a.mjs`), { segments: [`TOOL=${value} node a.mjs`], forms: ['prefix'] }, value);
  }
});
