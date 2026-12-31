// prompt-plan's requireSnapshot tells a tree that was removed from one git cannot read. git 2.39.5 answers a removed tree
// with "fatal: bad object", and git 2.47.3 lists an empty or unreadable one as missing, as if pruned. Each case runs with
// the git at hand and with one that answers rev-list as the version with the defect does.

import assert from 'node:assert/strict';
import { chmodSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { gitThat } from './prompt-plan-git-fixture.mjs';
import { REASON, badObject, recorded, refused, script, unreadable } from './prompt-plan-pruned-fixture.mjs';
import { from, noStack, ok } from './prompt-plan-written-types-fixture.mjs';

const SPANISH = { LC_ALL: 'es_ES.UTF-8', LANG: 'es_ES.UTF-8', LANGUAGE: 'es' };

// Each kind of damage, and the error git 2.47.3 writes for it, which names the object; it exits 128 for a corrupt tree,
// so only the empty and the unreadable one are answered for it.
const DAMAGE = {
  empty: [(file) => { chmodSync(file, 0o644); writeFileSync(file, ''); }, ({ object }) => `object file ${object} is empty`],
  corrupt: [(file) => { chmodSync(file, 0o644); writeFileSync(file, 'not a git object'); }, null],
  unreadable: [(file) => chmodSync(file, 0o000), ({ tree }) => `unable to open loose object ${tree}: Permission denied`],
};
const listedAsMissing = (tree, error) => `case " $* " in
  *" rev-list "*"--missing=print"*" ${tree} "*) echo '?${tree}'; echo 'error: ${error}' >&2; exit 0 ;;
esac`;

for (const [kind, [damage, error]] of Object.entries(DAMAGE)) {
  for (const answered of error ? [false, true] : [false]) {
    test(`prompt-plan pruned: a ${kind} before tree is refused with git's reason, not as pruned, ${answered ? 'when rev-list lists it as missing' : 'with the git at hand'}`,
      { skip: (kind === 'unreadable' && unreadable) || (answered && script) }, (t) => {
        const made = recorded(t);
        damage(made.object);
        const env = answered ? gitThat(made.repo, listedAsMissing(made.tree, error(made))) : {};
        const said = refused(from(made.repo, '.', env, 'record', '01', 'restore'), made, REASON);
        assert.doesNotMatch(said, /pruned/);
      });
  }
}

// requireSnapshot reads no file's contents, so a damaged one shows only when the patch is made.
test('prompt-plan pruned: record after refuses a corrupt file of the before snapshot by name, with no stack trace', (t) => {
  const repo = startRepo(t);
  const { plan, patch } = patchPlan(repo, ['01']);
  ok(patch('record', '01', 'before'));
  const blob = repo.git('rev-parse', 'HEAD:kept.txt').stdout.trim();
  const object = join(repo.dir, '.git', 'objects', blob.slice(0, 2), blob.slice(2));
  chmodSync(object, 0o644);
  writeFileSync(object, 'not a git object');
  repo.write('kept.txt', 'changed\n');
  const result = patch('record', '01', 'after');
  assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
  noStack(result);
  assert.match(result.stderr, /since fragment 01's before snapshot could not be read/);
  assert.equal(existsSync(join(plan, 'patch', '01.before')), true);
  assert.equal(existsSync(join(plan, 'patch', '01.state')), false);
});

for (const answered of [false, true]) {
  for (const [language, locale] of [['English', {}], ['Spanish', SPANISH]]) {
    for (const phase of ['restore', 'after']) {
      test(`prompt-plan pruned: record ${phase} says a removed before tree was pruned, in ${language}, ${answered ? 'when rev-list calls it a bad object' : 'with the git at hand'}`,
        { skip: answered && script }, (t) => {
          const made = recorded(t);
          rmSync(made.object, { force: true });
          const env = { ...(answered ? gitThat(made.repo, badObject(made.tree)) : {}), ...locale };
          refused(from(made.repo, '.', env, 'record', '01', phase), made, /pruned/);
          assert.equal(existsSync(join(made.plan, 'patch', '01.state')), false);
        });
    }
  }
}
