// Nested repositories whose own configuration names programs, for the tests of what runs git there. Each program is a
// harmless witness, which only creates a marker in the test's temporary folder, so a test tells whether git started it.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { delimiter, join, posix } from 'node:path';
import { ROOT } from './support.mjs';

const ok = (result) => assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
const slashed = (path) => path.replaceAll('\\', '/');
const git = (repo, folder, ...args) => {
  const result = repo.git('-C', folder, ...args);
  ok(result);
  return result.stdout.trim();
};

// A shell script that creates a marker and then does last; ran() tells whether anything started it.
export function witness(repo, name, last = 'exit 1') {
  const folder = join(repo.dir, '.temp', 'witness');
  mkdirSync(folder, { recursive: true });
  const marker = join(folder, `${name}.ran`);
  const path = slashed(join(folder, `${name}.sh`));
  writeFileSync(path, `#!/bin/sh\n: > '${slashed(marker)}'\n${last}\n`);
  return { name, path, command: `sh '${path}'`, ran: () => existsSync(marker), reset: () => rmSync(marker, { force: true }) };
}

// Makes the repository in folder a clone in part of the remote these settings name.
export function partialClone(repo, folder, settings) {
  const set = { 'core.repositoryformatversion': '1', 'extensions.partialClone': 'origin', 'remote.origin.promisor': 'true', ...settings };
  for (const [key, value] of Object.entries(set)) git(repo, folder, 'config', key, value);
}

// Removes from folder the loose object of its HEAD commit, or of a path of it.
export function lose(repo, folder, path) {
  const id = git(repo, folder, 'rev-parse', path === undefined ? 'HEAD' : `HEAD:${path}`);
  rmSync(join(repo.dir, folder, '.git', 'objects', id.slice(0, 2), id.slice(2)));
}

// A repository in folder that parent tracks as a submodule without .gitmodules, committed in both.
export function embed(repo, folder, parent = '.') {
  ok(repo.git('init', '-q', folder));
  repo.write(`${folder}/a.txt`, 'a\n');
  git(repo, folder, 'add', '-A');
  git(repo, folder, 'commit', '-q', '-m', 'files');
  git(repo, parent, 'add', posix.relative(parent, folder));
  git(repo, parent, 'commit', '-q', '-m', folder);
}

// Remote settings that name a transport helper no program provides, so git takes the repository's alias of that name. A
// fixed list of allowed protocols can hold the name of the first two.
export const TRANSPORTS = {
  'the URL none::x': ['none', { 'remote.origin.url': 'none::x' }],
  'remote.origin.vcs': ['none', { 'remote.origin.url': 'x', 'remote.origin.vcs': 'none' }],
  'the URL ::x': ['', { 'remote.origin.url': '::x' }],
};

// The settings of one of TRANSPORTS, with its alias a witness.
export function transport(repo, [name, settings]) {
  const alias = witness(repo, 'helper');
  return { alias, settings: { ...settings, [`alias.remote-${name}`]: `!${alias.command}` } };
}

// Puts first on the test's PATH a git that ignores GIT_NO_LAZY_FETCH, as one before 2.44 does.
export function olderGit(t) {
  mkdirSync(join(ROOT, '.temp'), { recursive: true });
  const bin = mkdtempSync(join(ROOT, '.temp', 'git-bin-'));
  const path = process.env.PATH;
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nunset GIT_NO_LAZY_FETCH\nexport PATH='${path}'\nexec git "$@"\n`, { mode: 0o755 });
  process.env.PATH = `${bin}${delimiter}${path}`;
  t.after(() => {
    process.env.PATH = path;
    rmSync(bin, { recursive: true, force: true, maxRetries: 5 });
  });
}

// A submodule at path, holding files, committed in the project.
export function addSubmodule(repo, path, files) {
  const source = `.temp/source/${path}`;
  ok(repo.git('init', '-q', source));
  for (const [name, text] of Object.entries(files)) repo.write(`${source}/${name}`, text);
  git(repo, source, 'add', '-A');
  git(repo, source, 'commit', '-q', '-m', 'files');
  ok(repo.git('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', join(repo.dir, source), path));
  ok(repo.git('commit', '-q', '-m', path));
}

// A submodule that names a file system monitor, and one whose files a clean filter takes. touch() gives a filtered file
// another time, so that git status reads it through the filter again; started() names the witnesses git started.
export function programs(repo) {
  const all = [witness(repo, 'monitor'), witness(repo, 'filter', 'exec cat')];
  addSubmodule(repo, 'vendor/monitor', { 'a.txt': 'a\n' });
  addSubmodule(repo, 'vendor/filter', { '.gitattributes': '*.txt filter=w\n', 'a.txt': 'a\n' });
  git(repo, 'vendor/monitor', 'config', 'core.fsmonitor', all[0].command);
  git(repo, 'vendor/filter', 'config', 'filter.w.clean', all[1].command);
  let age = 3600;
  const touch = () => {
    age += 60;
    const past = new Date(Date.now() - age * 1000);
    utimesSync(join(repo.dir, 'vendor', 'filter', 'a.txt'), past, past);
  };
  const started = () => all.filter((one) => one.ran()).map((one) => one.name);
  // What shows that the programs would start: a plain git status of the project starts both.
  const control = () => {
    all.forEach((one) => one.reset());
    touch();
    ok(repo.git('status', '--porcelain'));
    assert.deepEqual(started(), ['monitor', 'filter'], 'a plain git status starts neither, so the test proves nothing');
  };
  touch();
  return { touch, started, control };
}

// An untracked nested repository whose sparse index leaves deep/ off the disk, cloned in part: it may fetch any object it
// lacks from its promisor remote, an ext:: transport that starts a witness and that its configuration allows. lose()
// removes the object of a path of its HEAD.
export function partialNested(repo) {
  const run = (...args) => git(repo, 'nested', ...args);
  ok(repo.git('init', '-q', 'nested'));
  const files = { '.gitignore': '*.tmp\n', 'keep/a.txt': 'a\n', 'deep/b.txt': 'b\n', 'deep/.gitignore': '*.log\n' };
  for (const [name, text] of Object.entries(files)) repo.write(`nested/${name}`, text);
  run('add', '-A');
  run('commit', '-q', '-m', 'nested');
  run('sparse-checkout', 'set', '--cone', '--sparse-index', 'keep');
  const fetch = witness(repo, 'fetch');
  partialClone(repo, 'nested', { 'remote.origin.url': `ext::sh ${fetch.path.replaceAll(' ', '% ')}`, 'protocol.ext.allow': 'always' });
  return { run, fetch, lose: (path) => lose(repo, 'nested', path) };
}
