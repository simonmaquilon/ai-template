// The empty-directory cleanup leaves the repositories nested in the project alone: it removes nothing inside them, and runs
// no git there, since a git command obeys the configuration of the repository it runs in, which can name a program to run.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import test from 'node:test';
import { toPosix } from '../hook-support.mjs';
import { run, startRepo } from './support.mjs';

const NESTED = 'deps/nest';
const INSIDE = ['hollow', 'deep/inner', '.claude/.cc-writes'].map((path) => `${NESTED}/${path}`);
const AROUND = ['beside', 'deps/empty/inner', 'deps/nest2'];
const TRACE = '.temp/trace.json';

function must(result) {
  assert.equal(result.status, 0, result.stderr);
}

// A repository of its own in the folder, with a commit.
function init(repo, ...options) {
  must(repo.git('init', '-q', ...options, NESTED));
  repo.write(`${NESTED}/kept.txt`, 'kept\n');
  must(repo.git('-C', NESTED, 'add', '--', 'kept.txt'));
  must(repo.git('-C', NESTED, 'commit', '-q', '-m', 'nested'));
}
const KINDS = {
  'a nested repository': (repo) => init(repo),
  'a nested repository whose .git is a file': (repo) => init(repo, '--separate-git-dir', join(repo.dir, '.temp', 'apart')),
  'an initialized submodule': (repo) => must(repo.git('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', toPosix(repo.dir), NESTED)),
};
// Two in which the configuration starts no program of their own: git looks for no changes in a bare repository, which here
// names its folder instead for the trace, and a linked worktree shares the configuration of the project.
const OTHERS = {
  'a bare repository': (repo) => {
    must(repo.git('init', '-q', '--bare', NESTED));
    must(repo.git('-C', NESTED, 'config', 'cleanup.folder', basename(NESTED)));
  },
  'a linked worktree of the project': (repo) => must(repo.git('worktree', 'add', '-q', '--detach', NESTED)),
};

// A project with that kind of repository nested in it, and empty directories inside and around it.
function project(t, kind) {
  const repo = startRepo(t);
  mkdirSync(join(repo.dir, '.temp'));
  (KINDS[kind] ?? OTHERS[kind])(repo);
  for (const path of [...INSIDE, ...AROUND]) mkdirSync(join(repo.dir, path), { recursive: true });
  return repo;
}

const missing = (repo, paths) => paths.filter((path) => !existsSync(join(repo.dir, path)));
const traced = (repo, command, args) => run(command, args,
  { cwd: repo.dir, env: { ...process.env, GIT_TRACE2_EVENT: join(repo.dir, TRACE), GIT_TRACE2_CONFIG_PARAMS: 'cleanup.folder' } });
const cleanup = (repo) => traced(repo, process.execPath, [join('.scripts', 'check-empty-dirs.mjs')]);

// The folders of the repositories in which git ran during the cleanup, from the trace each git process adds to: that of a
// working tree, and the one that the configuration git read names.
function repositories(repo) {
  const events = readFileSync(join(repo.dir, TRACE), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  const folders = events.map(({ event, worktree, param, value }) => (event === 'def_repo' ? basename(worktree) : param === 'cleanup.folder' && value));
  return [...new Set(folders.filter(Boolean))];
}

for (const kind of Object.keys(KINDS)) {
  test(`empty-directory cleanup runs neither git nor a program that the configuration names in ${kind}`, (t) => {
    const repo = project(t, kind);
    const ran = join(repo.dir, '.temp', 'ran');
    // The program only writes that file, and git starts it, as this status does, when it looks for changes.
    must(repo.git('-C', NESTED, 'config', 'core.fsmonitor', `echo ran >"${toPosix(ran)}"`));
    must(repo.git('-C', NESTED, 'status'));
    assert.equal(existsSync(ran), true, 'the program works');
    rmSync(ran);
    const { status, stderr } = cleanup(repo);
    assert.deepEqual({ status, stderr, ran: existsSync(ran), repositories: repositories(repo) },
      { status: 0, stderr: '', ran: false, repositories: [basename(repo.dir)] });
  });

  test(`empty-directory cleanup keeps the empty directories inside ${kind} and removes those around it`, (t) => {
    const repo = project(t, kind);
    must(cleanup(repo));
    assert.deepEqual(missing(repo, INSIDE), [], 'inside');
    assert.deepEqual(missing(repo, [...AROUND, 'deps/empty']), [...AROUND, 'deps/empty'], 'around');
  });
}

for (const kind of Object.keys(OTHERS)) {
  test(`empty-directory cleanup runs no git in ${kind}, keeps the empty directories inside it, and removes those around it`, (t) => {
    const repo = project(t, kind);
    const content = () => readdirSync(join(repo.dir, NESTED), { recursive: true });
    const before = content();
    must(traced(repo, 'git', ['-C', NESTED, 'rev-parse', '--git-dir']));
    assert.equal(repositories(repo).includes(basename(NESTED)), true, 'the trace tells that git ran there');
    rmSync(join(repo.dir, TRACE));
    const { status, stderr } = cleanup(repo);
    const after = content();
    assert.deepEqual({ status, stderr, repositories: repositories(repo), lost: before.filter((path) => !after.includes(path)) },
      { status: 0, stderr: '', repositories: [basename(repo.dir)], lost: [] });
    assert.deepEqual(missing(repo, [...AROUND, 'deps/empty']), [...AROUND, 'deps/empty'], 'around');
  });
}

const git = join(NESTED, '.git');
const moved = (repo) => renameSync(join(repo.dir, git), join(repo.dir, '.temp', 'moved'));
const DAMAGE = {
  'is an empty folder': (repo) => { moved(repo); mkdirSync(join(repo.dir, git)); },
  'holds no HEAD': (repo) => rmSync(join(repo.dir, git, 'HEAD')),
  'holds a configuration git cannot read': (repo) => repo.write(`${NESTED}/.git/config`, '[core'),
  'holds a damaged index': (repo) => repo.write(`${NESTED}/.git/index`, 'damaged'),
  'is a file that leads nowhere': (repo) => { moved(repo); repo.write(`${NESTED}/.git`, 'gitdir: ../gone\n'); },
  'is a file git cannot read': (repo) => { moved(repo); repo.write(`${NESTED}/.git`, 'damaged\n'); },
};
for (const [state, damage] of Object.entries(DAMAGE)) {
  test(`empty-directory cleanup touches nothing in a nested repository whose .git ${state}`, (t) => {
    const repo = project(t, 'a nested repository');
    damage(repo);
    const { status, stderr } = cleanup(repo);
    assert.deepEqual({ status, stderr, missing: missing(repo, [...INSIDE, git]) }, { status: 0, stderr: '', missing: [] });
  });
}
