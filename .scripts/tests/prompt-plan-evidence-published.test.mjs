// An active plan of 25.0.2 keeps its evidence through the upgrade: on a project with UTF-8 names and no submodule the
// bundled check/state.mjs computes what the published one does, and the migrator knows the published copy.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { ROOT, WINDOWS, run } from './support.mjs';
import { commit, planned } from './prompt-plan-evidence-fixture.mjs';
import { ALL, BUNDLE, setup, show } from './prompt-plan-migrate-fixture.mjs';
import { ok } from './prompt-plan-written-types-fixture.mjs';

// 25.0.2, and the SHA-256 of the check/state.mjs it gave a plan.
const V25_0_2 = '78d6406';
const PUBLISHED = '779e846cbabce7485bcc5f1a7e20c4ee623a70ae9d6e58fedf50e64746123f99';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

// UTF-8 names whose order differs between code units and bytes among them, each kind of change git status can tell, a
// link, an executable, an ignored file, and an untracked nested repository.
const NAMES = ['sub/deep/file.txt', 'space name.txt', '\u00e9.txt', 'n\ufffd.txt', '\uff21.txt', '\u{1d518}.txt', 'z.txt', 'gone.txt', 'run.sh'];
function ordinary(repo) {
  for (const name of NAMES) repo.write(name, `${name}\n`);
  if (!WINDOWS) {
    chmodSync(join(repo.dir, 'run.sh'), 0o755);
    symlinkSync('kept.txt', join(repo.dir, 'link'));
  }
  commit(repo);
}
function change(repo) {
  repo.write('kept.txt', 'modified\n');
  repo.write('z.txt', 'staged\n');
  repo.write('added \u00e9.txt', 'added\n');
  ok(repo.git('add', 'z.txt', 'added \u00e9.txt'));
  ok(repo.git('rm', '-q', 'gone.txt'));
  repo.write('new/\u{1d518}.txt', 'untracked\n');
  repo.write('.temp/ignored.txt', 'ignored\n');
  repo.write('inner/a.txt', 'one\n');
  ok(run('git', ['-C', join(repo.dir, 'inner'), 'init', '-q']));
}

test('prompt-plan evidence published: on UTF-8 names and no submodule the state is the one the published helper computes', async (t) => {
  if (run('git', ['cat-file', '-e', `${V25_0_2}^{commit}`], { cwd: ROOT }).status !== 0) {
    t.skip(`NOT CHECKED: commit ${V25_0_2} is not in this clone's history (a shallow clone)`);
    return;
  }
  const published = show(V25_0_2, 'check-state.mjs');
  assert.equal(hash(published), PUBLISHED);
  const { repo, plan } = planned(t, ordinary);
  repo.write('.temp/published/state.mjs', published);
  const old = await import(pathToFileURL(join(repo.dir, '.temp', 'published', 'state.mjs')).href);
  const now = await import(pathToFileURL(join(plan, 'check', 'state.mjs')).href);
  for (const [when, work] of [['a clean tree', () => {}], ['changes of every kind', change]]) {
    work(repo);
    const expected = old.captureProject(repo.dir, plan);
    assert.ok(expected, when);
    for (const options of [undefined, { cache: true }]) {
      assert.deepEqual(now.captureProject(repo.dir, plan, options), old.captureProject(repo.dir, plan, options), when);
    }
    assert.deepEqual(now.captureIdentity(repo.dir, plan), old.captureIdentity(repo.dir, plan), when);
  }
});

test('prompt-plan evidence published: the migrator knows the published check/state.mjs and leaves the bundled one', (t) => {
  const fixture = setup(t, { commit: V25_0_2, helpers: ALL });
  if (!fixture) return;
  const state = join(fixture.plan, 'check', 'state.mjs');
  assert.equal(hash(readFileSync(state)), PUBLISHED);
  const result = fixture.migrate();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readFileSync(state), readFileSync(join(ROOT, BUNDLE, 'check-state.mjs')));
});
