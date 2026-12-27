// .git belongs to git, a file in a linked worktree and a directory elsewhere, so the link check never checks a path
// cited below it; the entries whose name only starts like it, such as .github/, are checked as any other.

import assert from 'node:assert/strict';
import { lstatSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { run, startRepo } from './support.mjs';

const inGit = ['.git/', '.git/config', '.git/hooks/', '.git/hooks/pre-commit'];
const besideGit = ['.github/missing.yml', '.githooks/missing'];
const files = {
  'README.md': [...inGit, ...besideGit].map((path) => `\`${path}\`\n`).join(''),
  '.github/kept.yml': 'kept\n',
  '.githooks/kept': 'kept\n',
};

function assertReportsOnlyBesideGit(dir) {
  const result = run(process.execPath, [join('.scripts', 'check-doc-links.mjs')], { cwd: dir });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const items = besideGit.map((path) => `README.md -> ${path}`).join('; ');
  assert.equal(result.stdout, `Broken documentation paths (04-validation-and-testing.md): ${items}\n`);
}

test('never checks a cited path under .git/ in a linked worktree, where .git is a file', (t) => {
  const repo = startRepo(t, files);
  const linked = join(repo.dir, '.temp', 'linked');
  const added = repo.git('worktree', 'add', '-q', linked);
  assert.equal(added.status, 0, added.stderr);
  assert.ok(lstatSync(join(linked, '.git')).isFile());
  assertReportsOnlyBesideGit(linked);
});

test('never checks a cited path under .git/ in a checkout without .git/hooks/', (t) => {
  const repo = startRepo(t, files);
  rmSync(join(repo.dir, '.git', 'hooks'), { recursive: true, force: true });
  assertReportsOnlyBesideGit(repo.dir);
});
