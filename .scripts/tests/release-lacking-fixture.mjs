// A maintained template with a repository nested in n, for the release hook tests of a commit that repository lacks.

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { ok } from './prompt-plan-written-types-fixture.mjs';
import { commit, template } from './template-manifest-fixture.mjs';

const nested = (repo) => ({ git: (...args) => repo.git('-C', 'n', ...args) });
const git = (repo, ...args) => {
  const result = nested(repo).git(...args);
  ok(result);
  return result.stdout.trim();
};

// The maintained template, whose origin is the official one, with a repository nested in n that has a tag v1.
export function project(t) {
  const repo = template(t);
  ok(repo.git('init', '-q', '-b', 'main', 'n'));
  repo.write('n/a.txt', 'a\n');
  commit(nested(repo));
  git(repo, 'tag', 'v1');
  return repo;
}

// Gives n a branch side with a commit of its own, which the tags v2, light, and v3, annotated, name, and then removes
// that commit, so HEAD stands while it is lacking; returns its id.
export function lackingSide(repo) {
  git(repo, 'checkout', '-q', '-b', 'side');
  repo.write('n/side.txt', 'side\n');
  commit(nested(repo));
  git(repo, 'tag', 'v2');
  git(repo, 'tag', '-a', '-m', 'v3', 'v3');
  const id = git(repo, 'rev-parse', 'HEAD');
  git(repo, 'checkout', '-q', 'main');
  rmSync(join(repo.dir, 'n', '.git', 'objects', id.slice(0, 2), id.slice(2)));
  return id;
}

// Each command publishes the lacking commit, given its id.
export const LACKING = {
  'a tag named alone': () => 'git -C n push origin v2',
  'a tag by its ref': () => 'git -C n push origin refs/tags/v2',
  'a tag after the word tag': () => 'git -C n push origin tag v2',
  'an annotated tag': () => 'git -C n push origin refs/tags/v3',
  'a branch pushed to a new tag': () => 'git -C n push origin side:refs/tags/v4',
  'a release that targets a branch': () => 'cd n && gh release create v9 --target side',
  'a release that targets a full id': (id) => `cd n && gh release create v9 --target ${id}`,
};
