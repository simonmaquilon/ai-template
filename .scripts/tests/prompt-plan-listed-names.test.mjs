// The names a message lists for a command, pasted into a shell, reach the command byte for byte and run nothing they
// hold: composed Latin letters as they are, and in the $'...' form where a character or a byte asks for it.

import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { WINDOWS, patchPlan, run, startRepo } from './support.mjs';
import { linux, ok, raw } from './prompt-plan-written-types-fixture.mjs';

const punctuated = WINDOWS && 'Windows takes no such file name';
// A composed Latin letter is listed as it is where nothing else asks for the $'...' form, and a decomposed one by its bytes.
const LETTERS = { '\u00f1.txt': '\u00f1.txt', 'a\u00f1o 1.txt': "$'a\u00f1o 1.txt'", 'an\u0303o.txt': "$'an\\xcc\\x83o.txt'" };
const NAMES = ['a b.txt', "it's.txt", '$HOME.txt', '*.txt', '-rf.txt', '!x!.txt', 'line\nbreak.txt', ...Object.keys(LETTERS)];
const bash = (repo, command) => run('bash', ['-c', command], { cwd: repo.dir });
const record = (plan) => `'${process.execPath}' '${join(plan, 'patch', 'record.mjs')}' 01 after`;
const recorded = (plan) => Object.keys(JSON.parse(readFileSync(join(plan, 'patch', '01.state'), 'utf8')).files).sort();
const index = (repo) => run('git', ['ls-files', '-z'], { cwd: repo.dir, encoding: 'latin1' }).stdout.split('\0').filter(Boolean);
// The lines a message lists under the heading that matches, without their indent.
const listed = (text, heading) => {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => heading.test(line));
  assert.notEqual(start, -1, `no list under ${heading}:\n${text}`);
  const end = lines.findIndex((line, i) => i > start && !line.startsWith('  '));
  return lines.slice(start + 1, end === -1 ? lines.length : end).map((line) => line.slice(2));
};

function started(t, files) {
  const repo = startRepo(t, files);
  // git would otherwise compose a decomposed name on macOS.
  ok(repo.git('config', 'core.precomposeunicode', 'false'));
  const made = { repo, ...patchPlan(repo, ['01']) };
  ok(made.patch('record', '01', 'before'));
  return made;
}

for (const flag of ['--include', '--leave']) {
  test(`prompt-plan listed names: each new file record after lists reaches ${flag} exactly, pasted into bash`, { skip: punctuated }, (t) => {
    const { repo, plan, patch } = started(t);
    for (const name of NAMES) repo.write(name, 'new\n');
    repo.write('kept.txt', 'after\n');
    const refused = patch('record', '01', 'after');
    assert.equal(refused.status, 1, `${refused.stdout}${refused.stderr}`);
    const lines = listed(refused.stderr, /adopt each one its work needs with --include <file>/);
    for (const shown of Object.values(LETTERS)) assert.ok(lines.includes(shown), `${shown} is not listed:\n${refused.stderr}`);
    assert.deepEqual(bash(repo, `printf '%s\\0' ${lines.join(' ')}`).stdout.split('\0').slice(0, -1).sort(), [...NAMES].sort());
    ok(bash(repo, [record(plan), ...lines.map((line) => `${flag} ${line}`)].join(' ')));
    assert.deepEqual(recorded(plan), ['kept.txt', ...(flag === '--include' ? NAMES : [])].sort());
  });
}

test('prompt-plan listed names: a new name that is no UTF-8 is listed apart, and the git add it proposes stages it', { skip: linux }, (t) => {
  const { repo, patch } = started(t);
  writeFileSync(raw(repo, 'raw\xff.txt'), 'new\n');
  repo.write('plain.txt', 'new\n');
  const refused = patch('record', '01', 'after');
  assert.equal(refused.status, 1, `${refused.stdout}${refused.stderr}`);
  assert.deepEqual(listed(refused.stderr, /adopt each one its work needs with --include <file>/), ['plain.txt']);
  const lines = listed(refused.stderr, /--include and --leave cannot take these/);
  assert.deepEqual(lines, ["$'raw\\xff.txt'"]);
  const [, command] = refused.stderr.match(/(git [^\n<]*add -- )<file>/) ?? [];
  assert.ok(command, refused.stderr);
  ok(bash(repo, `${command}${lines[0]}`));
  assert.ok(index(repo).includes('raw\xff.txt'));
  ok(patch('record', '01', 'after', '--include', 'plain.txt'));
});

// git stops matching a pathspec once a name equals it, so only a name that sorts before *.txt shows it read as a glob.
test('prompt-plan listed names: the rm --cached restore proposes takes only *.txt out of the index', { skip: punctuated }, (t) => {
  const { repo, patch } = started(t, { 'kept.txt': 'before\n', '#notes.txt': 'notes\n' });
  for (const name of ['*.txt', 'other.txt']) repo.write(name, 'new\n');
  ok(repo.git('add', '-A'));
  const held = index(repo);
  const result = patch('record', '01', 'restore');
  ok(result);
  const [, command] = result.stdout.match(/files created since its before record[^\n]*?(git [^\n<]*rm --cached -- )<file>/) ?? [];
  assert.ok(command, result.stdout);
  const line = listed(result.stdout, /files created since its before record/).find((name) => name.includes('*'));
  ok(bash(repo, `${command}${line}`));
  assert.deepEqual(index(repo), held.filter((name) => name !== '*.txt'));
});
