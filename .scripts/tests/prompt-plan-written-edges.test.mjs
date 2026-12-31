// What writing a change back must keep beyond the common case: names that are no UTF-8, the links and executables written
// beside a file git cannot delete, the umask of the run, and a filter that alters the text of a link.

import assert from 'node:assert/strict';
import { chmodSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { patchPlan, run, startRepo } from './support.mjs';
import { damaging, lost } from './prompt-plan-git-fixture.mjs';
import { from, linkRepo, linux, locked, ok, partial, raw, record, remove, skip, swapped, tree, unwritable } from './prompt-plan-written-types-fixture.mjs';

const program = (repo, name, text) => {
  writeFileSync(raw(repo, name), text);
  chmodSync(raw(repo, name), 0o755);
};
function named(t) {
  const repo = startRepo(t, { 'kept.txt': 'before\n', 'site/lib.txt': 'lib\n' });
  writeFileSync(raw(repo, 'caf\xe9.txt'), 'one\n');
  symlinkSync('site/lib.txt', raw(repo, 'l\xe9'));
  program(repo, 'x\xe9.sh', 'run\n');
  for (const args of [['add', '-A'], ['commit', '-q', '-m', 'names']]) ok(repo.git(...args));
  return { repo, ...patchPlan(repo, ['01']) };
}
const edit = (repo) => writeFileSync(raw(repo, 'caf\xe9.txt'), 'two\n');
// The new link and executable are staged, since --include cannot pass a name that is no UTF-8.
const move = (repo) => {
  remove(repo, 'l\xe9', 'x\xe9.sh');
  symlinkSync('kept.txt', raw(repo, 'n\xe9'));
  program(repo, 'e\xe9.sh', 'new\n');
  ok(repo.git('add', '--', 'n*', 'e*'));
};

for (const [what, change, simulated] of [['a file', edit, false], ['a link and an executable', move, false], ['a link and an executable', move, true]]) {
  test(`prompt-plan written edges: revert and apply take ${what} of a name that is no UTF-8, ${simulated ? 'with a git that loses them' : 'with the git at hand'}`, { skip: linux }, (t) => {
    const made = named(t);
    const original = tree(made.repo.dir);
    record(made, change);
    const changed = tree(made.repo.dir);
    const env = simulated ? damaging(made.repo) : {};
    for (const [script, message, expected] of [['revert', /01: reverted\./, original], ['apply', /01: applied\./, changed]]) {
      const result = from(made.repo, '.', env, script, '01');
      ok(result);
      assert.match(result.stdout, message);
      assert.deepEqual(tree(made.repo.dir), expected);
    }
    if (simulated) lost(made.repo, 'l\xe9', 'x\xe9.sh');
  });
}

const PLAIN = 'l=$(printf \'l\\351\'); rm "$l"; printf %s site/lib.txt > "$l"; chmod 644 "$(printf \'x\\351.sh\')"';
for (const [what, gone, after] of [['a file', false, ''], ['a link and an executable', true, ''], ['a link and an executable its write lost', true, PLAIN]]) {
  test(`prompt-plan written edges: record restore takes ${what} of a name that is no UTF-8`, { skip: linux }, (t) => {
    const made = named(t);
    const original = tree(made.repo.dir);
    ok(made.patch('record', '01', 'before'));
    edit(made.repo);
    if (gone) remove(made.repo, 'l\xe9', 'x\xe9.sh');
    const restored = from(made.repo, '.', after ? damaging(made.repo, after) : {}, 'record', '01', 'restore');
    ok(restored);
    assert.match(restored.stdout, /restored to its initial state/);
    assert.deepEqual(tree(made.repo.dir), original);
  });
}

test('prompt-plan written edges: revert repairs the links and executables it wrote when git cannot delete another file', { skip: skip || unwritable }, (t) => {
  const made = linkRepo(t);
  const original = tree(made.repo.dir);
  record(made, (repo) => {
    remove(repo, 'docs', 'tool.sh');
    repo.write('ro/new.txt', 'new\n');
    return ['ro/new.txt'];
  });
  const reverted = locked(made.repo, damaging(made.repo), 'revert');
  partial(reverted);
  assert.match(reverted.stderr, /still stand:\n {2}ro\/new\.txt\n/);
  lost(made.repo, 'docs', 'tool.sh');
  assert.deepEqual(tree(made.repo.dir), [...original, 'ro/', 'ro/new.txt 0 "new\\n"'].sort());
});

for (const simulated of [false, true]) {
  test(`prompt-plan written edges: under umask 027 an executable comes back 750, ${simulated ? 'with a git that loses its bit' : 'with the git at hand'}`, { skip }, (t) => {
    const made = linkRepo(t);
    record(made, (repo) => remove(repo, 'tool.sh'));
    const env = { ...process.env, ...(simulated ? damaging(made.repo) : {}) };
    ok(run('/bin/sh', ['-c', 'umask 027; exec "$0" "$@"', process.execPath, join(made.plan, 'patch', 'revert.mjs'), '01'], { cwd: made.repo.dir, env }));
    if (simulated) lost(made.repo, 'tool.sh');
    assert.equal(statSync(join(made.repo.dir, 'tool.sh')).mode & 0o777, 0o750);
  });
}

// A link that takes the executable's place while revert gives back its bit must not pass the bits on to its target.
test('prompt-plan written edges: a link put in an executable\'s place as its bit comes back leaves its target as it was', { skip }, (t) => {
  const made = linkRepo(t);
  record(made, (repo) => remove(repo, 'tool.sh'));
  const [target, hook] = ['outside', 'swap.mjs'].map((name) => join(made.repo.dir, '.temp', name));
  writeFileSync(target, 'target\n', { mode: 0o600 });
  writeFileSync(hook, `import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const open = fs.openSync;
fs.openSync = (path, flags, ...rest) => {
  if (String(path).endsWith('/tool.sh') && typeof flags === 'number') {
    fs.unlinkSync(path);
    fs.symlinkSync(${JSON.stringify(target)}, path);
  }
  return open(path, flags, ...rest);
};
syncBuiltinESMExports();
`);
  const env = { ...damaging(made.repo), NODE_OPTIONS: `--import=${pathToFileURL(hook).href}` };
  const reverted = from(made.repo, '.', env, 'revert', '01');
  assert.equal(statSync(target).mode & 0o111, 0, 'the target of the link got execute bits');
  partial(reverted);
});

// Where git writes a link as a plain file, the filters of its path write its text, which is then not the recorded target.
test('prompt-plan written edges: a filter that alters the text of a link leaves what git wrote and is a partial write', { skip }, (t) => {
  const made = linkRepo(t);
  for (const [key, command] of [['clean', 'sed s/SITE/site/'], ['smudge', 'sed s/site/SITE/']]) ok(made.repo.git('config', `filter.shout.${key}`, command));
  made.repo.write('.git/info/attributes', 'docs filter=shout\n');
  const original = tree(made.repo.dir);
  record(made, (repo) => remove(repo, 'docs'));
  partial(from(made.repo, '.', damaging(made.repo), 'revert', '01'));
  lost(made.repo, 'docs');
  assert.deepEqual(tree(made.repo.dir), swapped(original, 'docs', 'docs 0 "SITE/docs"'));
});
