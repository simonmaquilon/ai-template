// What git cannot read of a nested repository is never passed off as unchanged: record before refuses a broken one and a
// link in its place, names one that only lacks what a clone in part left out, and reading its state says that an object
// is missing. Nothing here names a program.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { planned } from './prompt-plan-evidence-fixture.mjs';
import { embed, lose, olderGit } from './prompt-plan-nested-fixture.mjs';
import { noStack, ok, skip as unlinkable } from './prompt-plan-written-types-fixture.mjs';
import { WINDOWS, patchPlan, startRepo } from './support.mjs';

// A clone, filtered, of a repository under .temp/source that holds each of the commits, made of its files.
function clone(repo, into, commits, ...options) {
  const source = '.temp/source';
  ok(repo.git('init', '-q', source));
  for (const files of commits) {
    for (const [name, text] of Object.entries(files)) repo.write(`${source}/${name}`, text);
    for (const args of [['add', '-A'], ['commit', '-q', '-m', 'files']]) ok(repo.git('-C', source, ...args));
  }
  ok(repo.git('-C', source, 'config', 'uploadpack.allowFilter', 'true'));
  ok(repo.git('clone', '-q', ...options, pathToFileURL(join(repo.dir, source)).href, into));
}

function recorded(t, setup) {
  const repo = startRepo(t);
  setup(repo);
  const { plan, patch } = patchPlan(repo, ['01']);
  return { result: patch('record', '01', 'before'), written: existsSync(join(plan, 'patch', '01.before')) };
}

const BROKEN = {
  'a .git that points to nothing': (repo, folder) => {
    rmSync(join(repo.dir, folder, '.git'), { recursive: true });
    repo.write(`${folder}/.git`, 'gitdir: nowhere\n');
  },
  'core.bare': (repo, folder) => ok(repo.git('-C', folder, 'config', 'core.bare', 'true')),
  'an index that is garbage': (repo, folder) => repo.write(`${folder}/.git/index`, 'garbage\n'),
  'its commit missing': (repo, folder) => lose(repo, folder),
};
const CASES = [
  ...Object.entries(BROKEN).map(([what, breaks]) => [`a submodule with ${what}`, 'vendor/lib', breaks]),
  ['a broken submodule nested in a sound one', 'vendor/lib/inner', BROKEN['an index that is garbage']],
];

for (const [what, folder, breaks] of CASES) {
  test(`prompt-plan nested unread: record before refuses ${what}`, (t) => {
    const { result, written } = recorded(t, (repo) => {
      embed(repo, 'vendor/lib');
      if (folder !== 'vendor/lib') embed(repo, folder, 'vendor/lib');
      breaks(repo, folder);
    });
    assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, new RegExp(`git cannot read these nested repositories[^\\n]*:\\n {2}${folder}: `));
    noStack(result);
    assert.equal(written, false);
  });
}

// With ignore = all, git passes a link there over in silence, which the record must refuse all the same.
const IGNORED = '[submodule "lib"]\n\tpath = vendor/lib\n\turl = ../lib\n\tignore = all\n';

for (const [what, gitmodules] of [['a submodule'], ['a submodule that .gitmodules marks ignore = all', IGNORED]]) {
  test(`prompt-plan nested unread: record before refuses a link in the place of ${what}`, { skip: unlinkable }, (t) => {
    const { result, written } = recorded(t, (repo) => {
      embed(repo, 'vendor/lib');
      if (gitmodules) {
        repo.write('.gitmodules', gitmodules);
        for (const args of [['add', '.gitmodules'], ['commit', '-q', '-m', 'ignore']]) ok(repo.git(...args));
      }
      rmSync(join(repo.dir, 'vendor', 'lib'), { recursive: true });
      mkdirSync(join(repo.dir, '.temp', 'elsewhere'), { recursive: true });
      symlinkSync('../.temp/elsewhere', join(repo.dir, 'vendor', 'lib'));
    });
    assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /a link stands in the place of these nested repositories[^\n]*:\n {2}vendor\/lib\n/);
    noStack(result);
    assert.equal(written, false);
  });
}

test('prompt-plan nested unread: record before names a clone in part whose commit it cannot compare', (t) => {
  const { result } = recorded(t, (repo) => {
    clone(repo, 'vendor/lib', [{ 'a.txt': 'one\n' }, { 'a.txt': 'two\n' }], '--filter=tree:0');
    for (const args of [['add', 'vendor/lib'], ['commit', '-q', '-m', 'lib'], ['-C', 'vendor/lib', 'reset', '-q', '--soft', 'HEAD~1']]) ok(repo.git(...args));
  });
  ok(result);
  assert.match(result.stdout, /nested repositories git could not read here[^\n]*:\n {2}vendor\/lib: /);
});

test('prompt-plan nested unread: a new file beside an ignore file a sparse clone in part left out lacks an object', { skip: WINDOWS && 'the older git is a POSIX script' }, async (t) => {
  olderGit(t);
  const { repo, plan } = planned(t, (made) => {
    clone(made, 'nested', [{ 'in/a.txt': 'a\n', 'out/b.txt': 'b\n', 'out/.gitignore': '*.log\n' }], '--filter=blob:none', '--sparse');
    ok(made.git('-C', 'nested', 'sparse-checkout', 'set', '--cone', 'in'));
    made.write('nested/out/mine', 'mine\n');
  });
  const { inputProblem } = await import(pathToFileURL(join(plan, 'check', 'state.mjs')).href);
  assert.match(inputProblem(plan, repo.dir), /lacks an object that reading its state needs/);
});
