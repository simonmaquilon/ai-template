// Names that git escapes in a patch must be read back as they are, and a name that is no UTF-8 and that a line of
// cat-file cannot carry, with a leading blank or a line break, must not pass for the name git would read instead.

import assert from 'node:assert/strict';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { from, linux, ok, raw, record, skip, tree } from './prompt-plan-written-types-fixture.mjs';

// One name for each way git writes a byte in a quoted name; \xc3\xa9 is é, which it writes in octal.
const ESCAPED = ['tab\t', 'line\n', 'return\r', 'bell\x07', 'back\b', 'feed\f', 'vertical\v', 'quote"', 'slash\\', 'control\x01', 'caf\xc3\xa9'];

test('prompt-plan patch names: revert and apply keep executables of names git escapes in the patch', { skip }, (t) => {
  const repo = startRepo(t);
  const write = (text) => {
    for (const name of ESCAPED) {
      writeFileSync(raw(repo, `${name}.sh`), text);
      chmodSync(raw(repo, `${name}.sh`), 0o755);
    }
  };
  write('before\n');
  for (const args of [['add', '-A'], ['commit', '-q', '-m', 'names']]) ok(repo.git(...args));
  const made = { repo, ...patchPlan(repo, ['01']) };
  const original = tree(repo.dir);
  record(made, () => write('after\n'));
  const changed = tree(repo.dir);
  for (const [script, message, expected] of [['revert', /01: reverted\./, original], ['apply', /01: applied\./, changed]]) {
    const result = from(repo, '.', {}, script, '01');
    ok(result);
    assert.match(result.stdout, message);
    assert.deepEqual(tree(repo.dir), expected);
  }
});

// The clean filter keeps only the first line, so held is recorded as changed, while a checkout writes changed alone. Read
// up to the blank or the line break, the name is one whose checkout, or whose printed lines, give exactly held.
const CASES = [
  ['a leading space', ' \xe9.dat', 'changed\ntwo\n'],
  ['a leading tab', '\t\xe9.dat', 'changed\ntwo\n'],
  ['a line break', '\xe9\nb.dat', 'changed\n\nb.dat missing'],
];
for (const [what, name, held] of CASES) {
  test(`prompt-plan patch names: revert refuses hidden bytes of a file of a name that is no UTF-8 with ${what}`, { skip: linux }, (t) => {
    const repo = startRepo(t);
    for (const [key, command] of [['first.clean', 'sed -n 1p'], ['first.smudge', 'cat'], ['second.smudge', 'cat; echo two']]) {
      ok(repo.git('config', `filter.${key}`, command));
    }
    writeFileSync(join(repo.dir, '.git', 'info', 'attributes'), Buffer.from('*.dat filter=first\n/\xe9.dat filter=second\n', 'latin1'));
    writeFileSync(raw(repo, name), 'before\n');
    for (const args of [['add', '-A'], ['commit', '-q', '-m', 'filtered']]) ok(repo.git(...args));
    const made = { repo, ...patchPlan(repo, ['01']) };
    record(made, () => writeFileSync(raw(repo, name), 'changed\n'));
    writeFileSync(raw(repo, name), held);
    const result = from(repo, '.', {}, 'revert', '01');
    assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /hides bytes/);
    assert.equal(readFileSync(raw(repo, name), 'utf8'), held);
  });
}
