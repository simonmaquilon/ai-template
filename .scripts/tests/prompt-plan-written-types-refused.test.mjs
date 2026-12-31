// What prompt-plan's patch scripts do when a link or an executable bit cannot be given back: a partial write with no
// message of success, nothing written over or followed, and no temporary left; with core.symlinks or core.filemode false,
// what git writes there is enough; and a foreign file in the way stops revert before it writes anything.

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { damaging, faulty, log, lost } from './prompt-plan-git-fixture.mjs';
import { LINKS, folders, from, linkRepo, noStack, ok, partial, record, remove, skip, swapped, tree } from './prompt-plan-written-types-fixture.mjs';

// What stands where a write should have left the link or executable; nothing of it may be written over or followed.
const IRREPARABLE = [
  ['docs', 'holds other text', 'rm docs; echo site/docs > docs', ['docs 0 "site/docs\\n"']],
  ['docs', 'is another link', 'rm docs; ln -s site/lib.txt docs', ['docs -> site/lib.txt']],
  ['docs', 'is gone', 'rm docs', []],
  ['docs', 'is a folder', 'rm docs; mkdir docs; echo mine > docs/mine', ['docs/', 'docs/mine 0 "mine\\n"']],
  ['deep', 'lies under a linked folder', 'rm deep/er/up; printf %s ../../site/docs > deep/er/up; mv deep moved; ln -s moved deep',
    ['deep -> moved', 'moved/', 'moved/er/', 'moved/er/up 0 "../../site/docs"']],
  ['tool.sh', 'is a link', 'rm tool.sh; ln -s kept.txt tool.sh', ['tool.sh -> kept.txt']],
  ['tool.sh', 'is gone', 'rm tool.sh', []],
];
for (const [name, state, after, left] of IRREPARABLE) {
  for (const [script, args] of [['revert', []], ['record', ['restore']]]) {
    test(`prompt-plan written types: ${script} reports a partial write when ${name} ${state} after its write`, { skip }, (t) => {
      const made = linkRepo(t);
      const original = tree(made.repo.dir);
      const change = () => remove(made.repo, name === 'deep' ? 'deep/er/up' : name);
      if (script === 'revert') record(made, change);
      else {
        ok(made.patch('record', '01', 'before'));
        change();
      }
      partial(from(made.repo, '.', damaging(made.repo, after), script, '01', ...args));
      assert.ok(log(made.repo).includes('after 0'), 'the simulated damage did not run');
      assert.deepEqual(tree(made.repo.dir), swapped(original, name, ...left));
    });
  }
}

// The link is made beside the file and renamed over it, so a refusal of either call keeps the file and leaves no temporary.
for (const call of ['symlinkSync', 'renameSync']) {
  test(`prompt-plan written types: a link whose ${call} fails keeps git's file, with no temporary and a partial write`, { skip }, (t) => {
    const made = linkRepo(t);
    const original = tree(made.repo.dir);
    record(made, () => remove(made.repo, 'docs'));
    partial(from(made.repo, '.', { ...damaging(made.repo), ...faulty(made.repo, { fail: [call] }) }, 'revert', '01'));
    assert.deepEqual(tree(made.repo.dir), swapped(original, 'docs', 'docs 0 "site/docs"'));
  });
}

const NO_CHMOD = { ignore: ['fchmodSync'] };
for (const [filemode, chmod] of [['true', false], ['false', true], ['false', false]]) {
  test(`prompt-plan written types: with core.filemode ${filemode} and ${chmod ? 'a chmod that works' : 'a chmod that does nothing'}, a lost bit ${filemode === 'true' ? 'is a partial write' : 'is not asked for'}`, { skip }, (t) => {
    const made = linkRepo(t);
    ok(made.repo.git('config', 'core.filemode', filemode));
    record(made, () => remove(made.repo, 'tool.sh'));
    const reverted = from(made.repo, '.', { ...damaging(made.repo), ...(chmod ? {} : faulty(made.repo, NO_CHMOD)) }, 'revert', '01');
    lost(made.repo, 'tool.sh');
    if (filemode === 'true') return partial(reverted);
    ok(reverted);
    assert.match(reverted.stdout, /01: reverted\./);
    assert.ok(tree(made.repo.dir).some((line) => /^tool\.sh \d+ "tool\\n"$/.test(line)));
  });
}

// As a checkout with core.symlinks false makes a link: a file holding the target's text, which is what revert must give.
for (const [after, how] of [['', 'exact text succeeds'], ['echo site/docs > docs', 'other text is a partial write']]) {
  test(`prompt-plan written types: with core.symlinks false a link reverts to a file, and ${how}`, { skip }, (t) => {
    const made = linkRepo(t);
    ok(made.repo.git('config', 'core.symlinks', 'false'));
    remove(made.repo, 'docs');
    writeFileSync(join(made.repo.dir, 'docs'), LINKS.docs);
    const original = tree(made.repo.dir);
    record(made, () => remove(made.repo, 'docs'));
    const reverted = from(made.repo, '.', damaging(made.repo, after), 'revert', '01');
    if (after) return partial(reverted);
    ok(reverted);
    assert.match(reverted.stdout, /01: reverted\./);
    assert.deepEqual(tree(made.repo.dir), original);
    assert.match(from(made.repo, '.', {}, 'revert', '01').stdout, /already reverted/);
  });
}

test('prompt-plan written types: a foreign file in the folder that replaced a link stops revert with nothing changed', { skip }, (t) => {
  const made = linkRepo(t);
  record(made, folders('docs', 'lib'));
  made.repo.write('.git/info/exclude', '*.log\n');
  const env = damaging(made.repo);
  for (const name of ['docs/mine.txt', 'docs/mine.log']) {
    made.repo.write(name, 'mine\n');
    const before = tree(made.repo.dir);
    const reverted = from(made.repo, '.', env, 'revert', '01');
    assert.equal(reverted.status, 1, `${reverted.stdout}${reverted.stderr}`);
    assert.match(reverted.stderr, /stands where[\s\S]*\n {2}docs\n/);
    assert.doesNotMatch(reverted.stdout, /reverted/);
    noStack(reverted);
    assert.deepEqual(tree(made.repo.dir), before);
    remove(made.repo, name);
  }
  assert.deepEqual(log(made.repo), []);
});
