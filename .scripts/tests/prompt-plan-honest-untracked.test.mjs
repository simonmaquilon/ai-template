// The names untracked at a before record are told apart byte for byte: a file whose name only reads like one of them is the
// fragment's, and its patch carries it, while the very file stays out. Neither way is the untracked file touched.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, run, startRepo } from './support.mjs';
import { linux, noStack, ok, raw, tree } from './prompt-plan-written-types-fixture.mjs';

const put = (repo, name, text) => writeFileSync(raw(repo, name), text);
// git add of one name, which reaches git byte for byte, as no argument can.
const stage = (repo, name) => ok(run('git', ['add', '--pathspec-from-file=-', '--pathspec-file-nul'], { cwd: repo.dir, input: Buffer.from(`${name}\0`, 'latin1') }));
// Tells a file that was written again, also with the same bytes.
const stamp = (repo, name) => {
  const { ino, mtimeNs } = statSync(raw(repo, name), { bigint: true });
  return [ino, mtimeNs, readFileSync(raw(repo, name), 'utf8')];
};
// Reverts and applies the fragment, which gives the working tree of each side and never writes name.
function replay({ repo, patch }, number, name, original) {
  const changed = tree(repo.dir);
  const held = stamp(repo, name);
  for (const [script, expected] of [['revert', original], ['apply', changed]]) {
    ok(patch(script, number));
    assert.deepEqual(tree(repo.dir), expected, `after ${script}`);
    assert.deepEqual(stamp(repo, name), held, `${script} wrote the file held at before`);
  }
}

// A record after of a new file that nothing adopts or leaves, beside one untracked at the before record, which it refuses
// and writes no record; returns what it said.
function refusedNew(t, held, added) {
  const repo = startRepo(t);
  const { plan, patch } = patchPlan(repo, ['01']);
  put(repo, held, 'mine\n');
  ok(patch('record', '01', 'before'));
  put(repo, added, 'new\n');
  const result = patch('record', '01', 'after');
  assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
  noStack(result);
  assert.deepEqual(['01.patch', '01.state'].map((file) => existsSync(join(plan, 'patch', file))), [false, false]);
  return result.stderr;
}

// Neither --include nor --leave can take a name that is no UTF-8, so the refusal says what can be done with such a file.
test('prompt-plan honest untracked: record after refuses a new file of no UTF-8 name and names git add as a way out', { skip: linux }, (t) => {
  const said = refusedNew(t, 'n\xe8.txt', 'n\xe9.txt');
  assert.match(said, /\n {2}\$'n\\xe9\.txt'\n/);
  assert.match(said, /\bgit --literal-pathspecs add -- <file>/);
});
test('prompt-plan honest untracked: record after refuses a new file of a UTF-8 name in the words it had', (t) => {
  assert.equal(refusedNew(t, 'n\xc3\xa8.txt', 'n\xc3\xa9.txt'), 'Fragment 01 has untracked files that version control does not ignore and the before record did not hold; '
    + 'adopt each one its work needs with --include <file>, and cover the rest with --leave <path>, a file or a folder:\n  n\u00e9.txt\n');
});

// Untracked at the before record, by itself or as a file an earlier fragment adopted, whose name --include can take only
// where it is UTF-8, so that one holds the character that stands for the bytes of a name that is not.
const HELD = {
  'an untracked file': ['n\xe8.txt', (made) => (put(made.repo, 'n\xe8.txt', 'mine\n'), '01')],
  'a file an earlier fragment adopted': ['n\xef\xbf\xbd.txt', (made) => {
    ok(made.patch('record', '01', 'before'));
    made.repo.write('n\ufffd.txt', 'mine\n');
    ok(made.patch('record', '01', 'after', '--include', 'n\ufffd.txt'));
    return '02';
  }],
};
for (const [what, [held, hold]] of Object.entries(HELD)) {
  test(`prompt-plan honest untracked: a file created and staged whose name reads like ${what} is carried by the patch`, { skip: linux }, (t) => {
    const repo = startRepo(t);
    const made = { repo, ...patchPlan(repo, ['01', '02']) };
    const number = hold(made);
    ok(made.patch('record', number, 'before'));
    const original = tree(repo.dir);
    put(repo, 'n\xe9.txt', 'added\n');
    stage(repo, 'n\xe9.txt');
    repo.write('kept.txt', 'changed\n');
    const result = made.patch('record', number, 'after');
    ok(result);
    const recorded = readFileSync(join(made.plan, 'patch', `${number}.patch`), 'latin1');
    assert.match(recorded, /^diff --git "a\/n\\351\.txt" "b\/n\\351\.txt"\nnew file mode /m, result.stdout);
    assert.doesNotMatch(result.stdout, /held untracked|are gone now/);
    replay(made, number, held, original);
  });
}

for (const [kind, name, skip] of [['UTF-8', 'n\xc3\xa8.txt', false], ['no UTF-8', 'n\xe8.txt', linux]]) {
  test(`prompt-plan honest untracked: a file untracked at the before record and staged by the fragment stays out of its patch, name ${kind}`, { skip }, (t) => {
    const repo = startRepo(t);
    const made = { repo, ...patchPlan(repo, ['01']) };
    put(repo, name, 'mine\n');
    ok(made.patch('record', '01', 'before'));
    put(repo, name, 'edited\n');
    stage(repo, name);
    const original = tree(repo.dir);
    repo.write('kept.txt', 'changed\n');
    const result = made.patch('record', '01', 'after');
    ok(result);
    assert.match(result.stdout, /staged since its before record that the working tree held untracked then/);
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(made.plan, 'patch', '01.state'), 'utf8')).files), ['kept.txt']);
    replay(made, '01', name, original);
  });
}
