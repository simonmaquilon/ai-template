#!/usr/bin/env node
// Removes directories that are empty and not ignored, against the directory
// lifecycle of 03-code-authoring.md. Runs from any directory of the repository and
// prints plain text, which the agent clients add to the model's context; prints
// nothing when there is none, outside git, or in another repository, such as an
// independent project nested in this one. Directories an ignore rule matches,
// symlinks, unreadable directories, and .git directories at any depth are not
// walked; one git lists as ignored only because everything in it is ignored is.
// Nor is a repository below the root, such as an initialized submodule or a linked worktree: it is not this one, and git
// never runs in it, because its own configuration can name programs that git starts.
// An empty .claude/.cc-writes folder Claude Code leaves below the root is removed
// even when an ignore rule hides it, and so is the .claude it leaves empty; the one
// at the root stays, because sessions opened there use it. A non-recursive removal
// preserves any file added during the scan, including placeholders such as .gitkeep.
// The ignored directories are listed once, at start, so a directory another hook creates later, such as .temp/ in a
// fresh clone, is not in that list: before an empty directory is removed, git is asked whether a rule reaches it or
// an ancestor, and when it cannot answer the directory stays. A submodule not initialized is an empty directory too, and
// git takes its removal for the deletion of the submodule, so it stays, and so do the directories above it.

import { spawnSync } from 'node:child_process';
import { readdirSync, rmdirSync } from 'node:fs';
import { enterRepositoryRoot, foldName, git } from './hook-support.mjs';

if (!enterRepositoryRoot()) process.exit(0);

const listed = git(['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z']);
if (listed === null) process.exit(0);
const ignored = new Set(listed.split('\0').filter((path) => path.endsWith('/')).map((path) => path.slice(0, -1)));

// The directories among paths that an ignore rule matches themselves; when git fails, all of them, so none is walked.
function ruled(paths) {
  if (paths.length === 0) return new Set();
  const run = spawnSync('git', ['check-ignore', '--stdin', '-z'], { input: paths.join('\0'), encoding: 'utf8' });
  if (run.status === 0) return new Set(run.stdout.split('\0'));
  return new Set(run.status === 1 ? [] : paths);
}

const removed = [];
const skipped = ['EACCES', 'EPERM', 'ENOENT', 'ENOTDIR'];

function list(dir) {
  try {
    return readdirSync(dir || '.', { withFileTypes: true });
  } catch (error) {
    if (!skipped.includes(error.code)) throw error;
    return null;
  }
}

function remove(dir) {
  try {
    rmdirSync(dir);
    removed.push(dir);
    return true;
  } catch (error) {
    if (!['ENOTEMPTY', 'EEXIST', 'EBUSY', ...skipped].includes(error.code)) throw error;
    return false;
  }
}

// An ignored directory stays, except an empty .claude/.cc-writes below the root and the .claude holding only it.
function clean(path) {
  if (path.endsWith('/.claude/.cc-writes')) remove(path);
  else if (path.endsWith('/.claude')) {
    const entries = list(path);
    if (entries?.length === 1 && entries[0].name === '.cc-writes' && entries[0].isDirectory() && remove(`${path}/.cc-writes`)) remove(path);
  }
}

const listedRuled = ruled([...ignored]);

// Whether an empty directory the walk reached as not ignored may go: no rule reaches it, or it is a .cc-writes below
// the root or the .claude that held only that one.
const removable = (dir) => dir.endsWith('/.claude/.cc-writes') || (dir.endsWith('/.claude') && removed.includes(`${dir}/.cc-writes`))
  || !ruled([dir]).has(dir);

const fold = process.platform === 'linux' ? (path) => path : foldName;
let submodules;

// Whether an empty directory is a submodule in the index, or leads to one. The index is read once, when a directory
// first needs it; when git cannot read it, every directory counts, so none is removed.
function holdsSubmodule(dir) {
  if (submodules === undefined) {
    const entries = git(['-c', 'core.fsmonitor=false', 'ls-files', '--stage', '-z'])?.split('\0').filter((entry) => entry.startsWith('160000 '));
    submodules = entries?.map((entry) => fold(`${entry.slice(entry.indexOf('\t') + 1)}/`)) ?? null;
  }
  return submodules === null || submodules.some((path) => path.startsWith(fold(`${dir}/`)));
}

// Whether the entries of a directory make it a repository: a .git of any kind, a file, a link, or a damaged one too, or
// the three that git requires of a bare one.
const isRepository = (names) => names.includes('.git') || ['head', 'objects', 'refs'].every((name) => names.includes(name));

// hidden: git lists dir as ignored only because everything in it is, so every directory inside is ignored too.
function walk(dir, hidden) {
  const entries = list(dir);
  if (!entries || (dir && isRepository(entries.map((entry) => entry.name.toLowerCase())))) return;
  const dirs = entries.filter((entry) => entry.isDirectory() && entry.name !== '.git').map((entry) => (dir ? `${dir}/${entry.name}` : entry.name));
  const matched = hidden ? ruled(dirs) : listedRuled;
  for (const path of dirs) {
    if (path === '.claude/.cc-writes') continue;
    if (!hidden && !ignored.has(path)) walk(path, false);
    else if (!matched.has(path)) walk(path, true);
    else clean(path);
  }
  if (dir && list(dir)?.length === 0 && !holdsSubmodule(dir) && (hidden || removable(dir))) remove(dir);
}
walk('', false);

if (removed.length > 0) console.log(`Removed empty directories (03-code-authoring.md): ${removed.map((dir) => `./${dir}`).join('\n')}`);
