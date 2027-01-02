// What git says of a nested repository is no refusal where git reads it all the same: damage it reads past, saying
// error:, and a branch before its first commit. A lost commit or root tree and a damaged branch ref still are, in a
// plan without the state helper. Nothing here names a program.

import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { embed, lose } from './prompt-plan-nested-fixture.mjs';
import { ok } from './prompt-plan-written-types-fixture.mjs';
import { patchPlan, startRepo } from './support.mjs';

const FOLDER = 'vendor/lib';
const UNREAD = /git cannot read these nested repositories[^\n]*:\n {2}vendor\/lib: /;
const inGit = (repo, path) => join(repo.dir, FOLDER, '.git', path);
const alternate = (repo) => {
  mkdirSync(inGit(repo, 'objects/info'), { recursive: true });
  writeFileSync(inGit(repo, 'objects/info/alternates'), '/gone/objects\n');
};

const PAST = {
  'an alternate that is gone': alternate,
  'an empty commit-graph': (repo) => {
    mkdirSync(inGit(repo, 'objects/info'), { recursive: true });
    writeFileSync(inGit(repo, 'objects/info/commit-graph'), '');
  },
  'a multi-pack-index cut short': (repo) => {
    for (const args of [['repack', '-adq'], ['multi-pack-index', 'write']]) ok(repo.git('-C', FOLDER, ...args));
    const path = inGit(repo, 'objects/pack/multi-pack-index');
    const start = readFileSync(path).subarray(0, 20);
    rmSync(path);
    writeFileSync(path, start);
  },
};

function project(t, damage) {
  const repo = startRepo(t);
  embed(repo, FOLDER);
  damage(repo);
  return { repo, ...patchPlan(repo, ['01']) };
}

const kept = (repo) => readFileSync(join(repo.dir, 'kept.txt'), 'utf8');
function cycle(repo, patch) {
  ok(patch('record', '01', 'before'));
  repo.write('kept.txt', 'after\n');
  ok(patch('record', '01', 'after'));
  ok(patch('revert', '01'));
  assert.equal(kept(repo), 'before\n');
  ok(patch('apply', '01'));
  assert.equal(kept(repo), 'after\n');
}

for (const [what, damage] of Object.entries(PAST)) {
  test(`prompt-plan nested tolerated: a fragment records, reverts and applies beside a submodule with ${what}`, (t) => {
    const { repo, patch } = project(t, damage);
    const said = repo.git('-C', FOLDER, 'diff-index', '--cached', 'HEAD', '--');
    ok(said);
    assert.match(said.stderr, /^error: /m, 'git does not say error: of this damage');
    cycle(repo, patch);
  });
}

for (const [what, path] of [['its commit', undefined], ['its root tree', '']]) {
  test(`prompt-plan nested tolerated: record before refuses a submodule without ${what}, beside an alternate that is gone`, (t) => {
    const { patch } = project(t, (made) => {
      lose(made, FOLDER, path);
      alternate(made);
    });
    const result = patch('record', '01', 'before');
    assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, UNREAD);
  });
}

for (const [what, content] of [['empty', ''], ['garbage', 'garbage\n']]) {
  test(`prompt-plan nested tolerated: record before refuses a submodule whose branch ref is ${what}`, (t) => {
    const { patch } = project(t, (made) => {
      const ref = made.git('-C', FOLDER, 'symbolic-ref', 'HEAD').stdout.trim();
      writeFileSync(inGit(made, ref), content);
    });
    const result = patch('record', '01', 'before');
    assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, UNREAD);
    assert.match(result.stderr, /your current branch appears to be broken/);
  });
}

const UNBORN = {
  'on an orphan branch': (repo) => ok(repo.git('-C', FOLDER, 'checkout', '-q', '--orphan', 'other')),
  'that git init just made': (repo) => {
    rmSync(join(repo.dir, FOLDER, '.git'), { recursive: true });
    ok(repo.git('init', '-q', FOLDER));
  },
};

for (const [what, unborn] of Object.entries(UNBORN)) {
  test(`prompt-plan nested tolerated: a fragment records beside a submodule ${what}`, (t) => {
    const { repo, patch } = project(t, unborn);
    assert.notEqual(repo.git('-C', FOLDER, 'rev-parse', '--verify', '-q', 'HEAD').status, 0);
    cycle(repo, patch);
  });
}
