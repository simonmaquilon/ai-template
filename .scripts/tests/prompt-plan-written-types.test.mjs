// What git apply alone does not give back: a symbolic link and the executable bit. git 2.47.3 recreates with apply -R, as
// a 644 file, what the patch deleted, so prompt-plan's writePatch repairs and checks each one after every write and every
// undoing. Here they come back; prompt-plan-written-types-refused covers what cannot.

import assert from 'node:assert/strict';
import { chmodSync, readlinkSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, run, startRepo } from './support.mjs';
import { damaging, log, lost } from './prompt-plan-git-fixture.mjs';
import { LINKS, RUNS, folders, from, linkRepo, ok, partial, record, remove, skip, swapped, tree, unwritable } from './prompt-plan-written-types-fixture.mjs';

const CHANGES = {
  'left absent': (repo) => remove(repo, ...Object.keys(LINKS), ...RUNS, 'note.txt'),
  'replaced by folders': folders(...Object.keys(LINKS), ...RUNS),
  'replaced by files, and an executable by a link': (repo) => {
    remove(repo, ...Object.keys(LINKS), ...RUNS);
    for (const path of [...Object.keys(LINKS), 'run.sh']) repo.write(path, 'mine\n');
    symlinkSync('kept.txt', join(repo.dir, 'tool.sh'));
  },
};

for (const [how, change] of Object.entries(CHANGES)) {
  for (const simulated of [false, true]) {
    test(`prompt-plan written types: revert recreates links and executables ${how}, ${simulated ? 'with a git that loses them' : 'with the git at hand'}`, { skip }, (t) => {
      const made = linkRepo(t);
      const original = tree(made.repo.dir);
      record(made, change);
      const env = simulated ? damaging(made.repo) : {};
      for (const message of [/01: reverted\./, /already reverted/]) {
        const reverted = from(made.repo, 'site', env, 'revert', '01');
        ok(reverted);
        assert.match(reverted.stdout, message);
        assert.deepEqual(tree(made.repo.dir), original);
      }
      if (simulated) lost(made.repo, ...Object.keys(LINKS), 'tool.sh');
    });
  }
}

test('prompt-plan written types: revert recreates the very bytes of a link target that is no UTF-8', { skip: process.platform !== 'linux' && 'only Linux takes a link target that is no UTF-8' }, (t) => {
  const repo = startRepo(t);
  const target = Buffer.from('site/\xff', 'latin1');
  symlinkSync(target, join(repo.dir, 'odd'));
  for (const args of [['add', '-A'], ['commit', '-q', '-m', 'odd']]) ok(repo.git(...args));
  const made = { repo, ...patchPlan(repo, ['01']) };
  record(made, () => remove(repo, 'odd'));
  ok(from(repo, '.', damaging(repo), 'revert', '01'));
  assert.deepEqual(readlinkSync(join(repo.dir, 'odd'), { encoding: 'buffer' }), target);
});

test('prompt-plan written types: record restore gives back a link and an executable bit that its write lost', { skip }, (t) => {
  const { repo, patch } = linkRepo(t);
  const original = tree(repo.dir);
  ok(patch('record', '01', 'before'));
  remove(repo, 'docs', 'tool.sh');
  const env = damaging(repo, 'rm docs; printf %s site/docs > docs; chmod 644 tool.sh');
  for (const message of [/restored to its initial state/, /already matches/]) {
    const restored = from(repo, 'site', env, 'record', '01', 'restore');
    ok(restored);
    assert.match(restored.stdout, message);
    assert.deepEqual(tree(repo.dir), original);
  }
  assert.ok(log(repo).includes('after 0'), 'the simulated damage did not run');
});

// The first of two passes deletes the link and the executable that folders replaced; checkout puts them back, so that no
// revert, which these tests do not rest on, is needed before writing the fragment again.
function replaced(t, ...names) {
  const made = linkRepo(t);
  const original = tree(made.repo.dir);
  record(made, folders(...names));
  for (const name of names) ok(run('rm', ['-r', join(made.repo.dir, name)]));
  ok(made.repo.git('checkout', 'HEAD', '--', ...names, 'kept.txt'));
  return { ...made, original };
}
// apply refuses a corrupted kept.txt at its position check, so writePatch itself is called, whose rest then does not apply.
function writeOverCorrupted({ repo, plan }, env) {
  writeFileSync(join(repo.dir, 'kept.txt'), 'corrupted\n');
  const script = `import { pathToFileURL } from 'node:url';
const common = await import(pathToFileURL(${JSON.stringify(join(plan, 'patch', 'common.mjs'))}).href);
try {
  common.writePatch(common.patchFile('01'), common.loadState('01').files);
} catch (error) {
  console.log(\`\${error.constructor.name}: \${error.message}\`);
}`;
  const written = run(process.execPath, ['--input-type=module', '-e', script], { cwd: repo.dir, env: { ...process.env, ...env } });
  ok(written);
  return written.stdout;
}

test('prompt-plan written types: an undone first pass gives back the link and the executable bit when the rest does not apply', { skip }, (t) => {
  const made = replaced(t, 'docs', 'tool.sh');
  const said = writeOverCorrupted(made, damaging(made.repo));
  assert.match(said, /^Error: git apply --check[^\n]*--exclude=docs[^\n]*\n[\s\S]*kept\.txt: patch does not apply/);
  assert.deepEqual(tree(made.repo.dir), swapped(made.original, 'kept.txt', 'kept.txt 0 "corrupted\\n"'));
  lost(made.repo, 'docs', 'tool.sh');
});

test('prompt-plan written types: an undoing that leaves a link irreparable is a partial write', { skip }, (t) => {
  const made = replaced(t, 'docs');
  const said = writeOverCorrupted(made, damaging(made.repo, 'if [ -e docs ]; then rm -r docs; echo site/docs > docs; fi'));
  assert.match(said, /^PartialWrite: [\s\S]*kept\.txt: patch does not apply/);
});

test('prompt-plan written types: apply gives back the executable bit of its first pass when git cannot delete another path', { skip: skip || unwritable }, (t) => {
  const made = replaced(t, 'docs', 'tool.sh', 'deep/er/up');
  const env = damaging(made.repo);
  chmodSync(join(made.repo.dir, 'deep', 'er'), 0o555);
  let applied;
  try {
    applied = from(made.repo, '.', env, 'apply', '01');
  } finally {
    chmodSync(join(made.repo.dir, 'deep', 'er'), 0o755);
  }
  partial(applied);
  assert.match(applied.stderr, /still stand:\n {2}deep\/er\/up\n/);
  assert.doesNotMatch(applied.stderr, /Undoing the deletions/);
  assert.deepEqual(tree(made.repo.dir), made.original);
  lost(made.repo, 'docs', 'tool.sh');
});
