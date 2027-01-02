// record restore leaves a file staged during the fragment as it is and lists it, whatever the bytes of its name. One that
// is no UTF-8 reads back from its text as another name, which must neither delete that file nor mistake it for another
// that reads alike. Each case runs with a UTF-8 name too, which the same assertions hold for.

import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { from, linux, noStack, ok, raw, remove, tree, unwritable } from './prompt-plan-written-types-fixture.mjs';

// The bytes of é and è, one character per byte, as raw() takes a name: in UTF-8, and as they are in Latin-1.
const NAMES = [['UTF-8', '\xc3\xa9', '\xc3\xa8'], ['no UTF-8', '\xe9', '\xe8']];
const write = (repo, name, text) => writeFileSync(raw(repo, name), text);
const read = (repo, name) => readFileSync(raw(repo, name), 'utf8');
const restore = (repo) => from(repo, '.', {}, 'record', '01', 'restore');
const under = (repo) => tree(repo.dir).filter((line) => line.startsWith('ro/'));
const index = (repo) => repo.git('ls-files', '-s', '--', 'ro').stdout;
const add = (repo) => ok(repo.git('add', '-A', '--', 'ro'));
function unchanged(repo, [entries, staged]) {
  assert.deepEqual(under(repo), entries);
  assert.equal(index(repo), staged);
}

// A repository whose fragment 01 has a before record and has changed kept.txt; base writes what is committed before the
// record, and before what stands untracked at it.
function opened(t, { base = () => {}, before = () => {} } = {}) {
  const repo = startRepo(t, { 'kept.txt': 'before\n', 'ro/stay.txt': 'stay\n' });
  base(repo);
  for (const args of [['add', '-A'], ['commit', '-q', '--allow-empty', '-m', 'base']]) ok(repo.git(...args));
  before(repo);
  ok(patchPlan(repo, ['01']).patch('record', '01', 'before'));
  repo.write('kept.txt', 'changed\n');
  return repo;
}
function restored(result, repo) {
  ok(result);
  assert.match(result.stdout, /restored to its initial state/);
  assert.equal(read(repo, 'kept.txt'), 'before\n');
}
// Restores, and expects ro and the index as they were, the one staged file still added and unchanged since, and listed
// under a report of this title.
function kept(repo, title) {
  const was = [under(repo), index(repo)];
  const result = restore(repo);
  restored(result, repo);
  unchanged(repo, was);
  assert.match(repo.git('status', '--porcelain', '--', 'ro').stdout, /^A  "ro\/[^\n]*\n$/);
  assert.match(result.stdout, new RegExp(`${title}[^\\n]*\\n(?:  .*\\n)*?  (?:\\$')?ro/`));
}

const KINDS = {
  file: [(e) => `ro/caf${e}.txt`, (repo, name) => write(repo, name, 'new\n')],
  link: [(e) => `ro/l${e}`, (repo, name) => symlinkSync('stay.txt', raw(repo, name))],
  executable: [(e) => `ro/x${e}.sh`, (repo, name) => {
    write(repo, name, 'run\n');
    chmodSync(raw(repo, name), 0o755);
  }],
};

for (const [label, e, other] of NAMES) {
  const title = (text) => `prompt-plan restore staged names: ${text}, ${label}`;
  const file = `ro/caf${e}.txt`;

  for (const [kind, [named, make]] of Object.entries(KINDS)) {
    test(title(`a new staged ${kind} stays as it is and is listed as left in place`), { skip: linux }, (t) => {
      const repo = opened(t);
      make(repo, named(e));
      add(repo);
      kept(repo, 'left in place');
    });
  }

  test(title('a file untracked at the before record and staged since stays as it is and is listed'), { skip: linux }, (t) => {
    const repo = opened(t, { before: (made) => write(made, file, 'mine\n') });
    add(repo);
    kept(repo, 'held untracked by that name then, left as they are');
  });

  // Whether restore says so before it writes anything is left open here: kept.txt is not looked at.
  test(title('a new staged file in a folder that stands where a file must go back stays, and restore exits 1'), { skip: linux }, (t) => {
    const name = `ro/d${e}`;
    const repo = opened(t, { base: (made) => write(made, name, 'file\n') });
    remove(repo, name);
    mkdirSync(raw(repo, name));
    write(repo, `${name}/a.txt`, 'a\n');
    add(repo);
    const was = [under(repo), index(repo)];
    const result = restore(repo);
    assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
    assert.doesNotMatch(result.stdout, /restored/);
    noStack(result);
    unchanged(repo, was);
  });

  // Without UTF-8 both names read as the same text.
  for (const [what, change] of [['changed', (repo) => write(repo, file, 'edited\n')], ['deleted', (repo) => remove(repo, file)]]) {
    test(title(`the file the fragment ${what} goes back and a new staged one of a name alike stays`), { skip: linux }, (t) => {
      const beside = `ro/caf${other}.txt`;
      const repo = opened(t, { base: (made) => write(made, file, 'plan\n') });
      change(repo);
      write(repo, beside, 'other\n');
      add(repo);
      const was = index(repo);
      restored(restore(repo), repo);
      assert.equal(read(repo, file), 'plan\n');
      assert.equal(existsSync(raw(repo, beside)), true, 'the new staged file beside it is gone');
      assert.equal(read(repo, beside), 'other\n');
      assert.equal(index(repo), was);
    });
  }

  // To write one of a file and a link where the other stands, git must delete it, which this folder lets it not.
  const asFile = (repo) => write(repo, file, 'file\n');
  const asLink = (repo) => symlinkSync('stay.txt', raw(repo, file));
  for (const [what, base, change] of [['link', asFile, asLink], ['file', asLink, asFile]]) {
    test(title(`restore that cannot delete the ${what} it must replace exits 1`), { skip: linux || unwritable }, (t) => {
      const repo = opened(t, { base });
      remove(repo, file);
      change(repo);
      const was = under(repo);
      chmodSync(raw(repo, 'ro'), 0o555);
      let result;
      try {
        result = restore(repo);
      } finally {
        chmodSync(raw(repo, 'ro'), 0o755);
      }
      assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
      assert.doesNotMatch(result.stdout, /restored/);
      noStack(result);
      assert.deepEqual(under(repo), was);
    });
  }
}
