// Fingerprints the project and plan inputs without running check scripts or git diff drivers.
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readlinkSync, readSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// The hook pins evidence directories below the template repository. The portable copy has no template dependencies.
const bundled = fileURLToPath(import.meta.url).endsWith('check-state.mjs');
const bundleRoot = bundled ? fileURLToPath(new URL('../../../../../', import.meta.url)) : null;
const safeFs = bundled ? await import('../../../../../.scripts/safe-fs.mjs') : null;
const METADATA_LIMIT = 1024 ** 2;
export const BEFORE_LIMIT = 32 * METADATA_LIMIT;
const LOG_LIMIT = 64 * METADATA_LIMIT;
const READ_FLAGS = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0);

export const NUMBER = /^(?:0[1-9]|[1-9]\d)$/;
export const HASH = /^[a-f0-9]{64}$/;
export const STAMP = '\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2}-\\d{3}Z';
export const RUN_ID = new RegExp(`^${STAMP}-[a-f0-9]{32}$`);
export const CHECK_LOG = new RegExp(`^\\d{2}-check-${STAMP}\\.log$`);
export const fingerprint = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const hashBytes = (value) => createHash('sha256').update(value).digest('hex');

export function pathParts(path) {
  const refused = `${path} is a path the evidence does not take: it must be relative, stay in its folder, and hold no colon or backslash`;
  if (typeof path !== 'string' || path.includes('\\') || isAbsolute(path)) throw new Error(refused);
  const parts = path.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || /[:\0]/.test(part))) throw new Error(refused);
  return parts;
}

const inside = (parent, file) => {
  const path = relative(parent, file);
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
};

// Refuse a symlink at any point below the caller's trusted root.
export function localEntry(root, path) {
  let file = root;
  let info;
  const parts = pathParts(path);
  for (const [i, part] of parts.entries()) {
    file = join(file, part);
    info = lstatSync(file, { throwIfNoEntry: false });
    if (!info) return null;
    if (i < parts.length - 1 && !info.isDirectory()) throw new Error('Evidence path leaves its directory.');
  }
  return { file, info };
}

function readFolder(root, parts, work) {
  if (!safeFs) return work(join(root, ...parts));
  if (!inside(bundleRoot, root)) throw new Error('Evidence is outside the repository.');
  const segments = relative(bundleRoot, root).split(sep).filter(Boolean);
  const folder = [...segments, ...parts].join('/') || '.';
  const result = safeFs.inFolder(bundleRoot, folder, false, () => work('.'));
  if (result === undefined) throw new Error('Evidence directory changed during inspection.');
  return result;
}

const unchanged = (before, after) => after && before.ino === after.ino && before.dev === after.dev
  && before.size === after.size && before.mode === after.mode && before.mtimeMs === after.mtimeMs && before.ctimeMs === after.ctimeMs;

function readRegular(root, path, limit, read) {
  const entry = localEntry(root, path);
  if (!entry) return null;
  if (!entry.info.isFile()) throw new Error('Expected a regular file.');
  const parts = pathParts(path);
  const name = parts.pop();
  return readFolder(root, parts, (folder) => {
    const file = join(folder, name);
    const fd = safeFs ? safeFs.openRegular(file, constants.O_RDONLY) : openSync(file, READ_FLAGS);
    try {
      const opened = fstatSync(fd);
      if (!opened.isFile() || !unchanged(entry.info, opened)) throw new Error('Evidence file changed while opening.');
      if (opened.size > limit) throw new Error('Evidence file exceeds its size limit.');
      const result = read(fd, opened.size);
      if (!unchanged(opened, fstatSync(fd)) || !unchanged(opened, lstatSync(file, { throwIfNoEntry: false }))) {
        throw new Error('Evidence file changed while reading.');
      }
      return result;
    } finally {
      closeSync(fd);
    }
  });
}

function readChunk(fd, buffer, offset, length) {
  const read = readSync(fd, buffer, offset, length, null);
  if (!read) throw new Error('Evidence ended while reading.');
  return read;
}

export function readLocal(root, path, limit = METADATA_LIMIT) {
  return readRegular(root, path, limit, (fd, size) => {
    const bytes = Buffer.allocUnsafe(size);
    for (let offset = 0; offset < size;) offset += readChunk(fd, bytes, offset, size - offset);
    return bytes;
  });
}

export function readLog(root, path) {
  return readRegular(root, path, LOG_LIMIT, (fd, size) => {
    const hash = createHash('sha256');
    const bytes = Buffer.allocUnsafe(Math.min(size, 64 * 1024));
    const tail = Buffer.allocUnsafe(Math.min(size, 64));
    const tailStart = size - tail.length;
    for (let offset = 0; offset < size;) {
      const length = readChunk(fd, bytes, 0, Math.min(bytes.length, size - offset));
      hash.update(bytes.subarray(0, length));
      const start = Math.max(offset, tailStart);
      if (start < offset + length) bytes.copy(tail, start - tailStart, start - offset, length);
      offset += length;
    }
    return { sha256: hash.digest('hex'), tail };
  });
}

export function localNames(root, path) {
  const entry = localEntry(root, path);
  if (!entry) return [];
  if (!entry.info.isDirectory()) throw new Error('Expected a regular directory.');
  return readFolder(root, pathParts(path), (folder) => readdirSync(folder).sort());
}

// What git prints, as a string of one character per byte, since two names that are no UTF-8 can read alike as text. asText
// gives it as text, and asKey as the evidence holds it: that text or, where it is no UTF-8, its bytes after a NUL, which
// starts nothing git prints here. In a nested repository git follows that repository's own configuration, which can name
// programs, and the stop hook runs this unasked, so nothing there may start one: git fetches no object the repository lacks,
// by GIT_NO_LAZY_FETCH, and a git that does not know it has neither a bundle nor a transport to fetch with, since the one
// protocol it may use is a name made up for this process. No fixed one would do, not even an empty one, since that
// configuration can name a remote's protocol and the alias that serves it. -C, unlike cwd, keeps Windows from looking for
// git in that folder. What such an object would have told is then missing, which is an error.
const PROTOCOL = randomUUID();
const git = (folder, args, { optional = false, nested = false, input } = {}) => {
  const result = spawnSync('git', ['-C', folder, '--no-optional-locks', '-c', 'core.fsmonitor=false', ...(nested ? ['-c', 'fetch.bundleURI='] : []), ...args], {
    env: nested ? { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: PROTOCOL, LC_ALL: 'C' } : process.env,
    input, maxBuffer: 1024 ** 3, timeout: 30000,
  });
  if (optional && result.status === 1) return '';
  if (nested && /^(?:error: Could not read |fatal: (?:could not fetch \w+ from promisor remote|transport '.*' not allowed$))/m.test(result.stderr)) throw new Error(LACKING);
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${(result.error?.message ?? result.stderr.toString()).trim()}`);
  return result.stdout.toString('latin1');
};
const LACKING = 'this nested repository lacks an object that reading its state needs, and git is not let fetch it, since the repository\'s own configuration can name programs that a fetch starts; where you trust it, run git ls-files --stage --others --exclude-standard in it, which fetches them';
const asText = (bytes) => Buffer.from(bytes, 'latin1').toString();
const isText = (bytes) => Buffer.from(asText(bytes)).toString('latin1') === bytes;
const asKey = (bytes) => (isText(bytes) ? asText(bytes) : `\0${bytes}`);

// What stands at a path git lists, or null where nothing does, or a link or a file stands in the place of one of its
// folders. Git takes names that pathParts refuses for the evidence's own paths, and only one that leaves the root is
// refused here. Windows holds no file by a name with a colon or a backslash or that is no UTF-8, nor macOS by the last.
function projectEntry(root, name) {
  const parts = name.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) throw new Error('git lists a path that leaves its folder');
  if (sep === '\\' && (/[\\:]/.test(name) || !isText(name))) return null;
  let file;
  let info;
  for (let i = 1; i <= parts.length; i += 1) {
    const path = parts.slice(0, i).join('/');
    file = isText(path) ? join(root, asText(path)) : Buffer.concat([Buffer.from(`${root}/`), Buffer.from(path, 'latin1')]);
    try {
      info = lstatSync(file, { throwIfNoEntry: false });
    } catch (error) {
      if (error.code !== 'EILSEQ') throw error;
      return null;
    }
    if (!info || (i < parts.length && !info.isDirectory())) return null;
  }
  return { file, info };
}

function fileState(file, info) {
  if (info.isSymbolicLink()) return ['link', hashBytes(readlinkSync(file, { encoding: 'buffer' }))];
  if (!info.isFile()) throw new Error('Unsupported working-tree entry.');
  const fd = openSync(file, READ_FLAGS);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.ino !== info.ino || stat.dev !== info.dev) throw new Error('File changed while opening.');
    const hash = createHash('sha256');
    const bytes = Buffer.allocUnsafe(64 * 1024);
    let length;
    while ((length = readSync(fd, bytes, 0, bytes.length, null))) hash.update(bytes.subarray(0, length));
    const after = fstatSync(fd);
    if (stat.size !== after.size || stat.mode !== after.mode || stat.mtimeMs !== after.mtimeMs || stat.ctimeMs !== after.ctimeMs) throw new Error('File changed while reading.');
    return [info.mode & 0o777, hash.digest('hex')];
  } finally {
    closeSync(fd);
  }
}

function indexedPaths(root, nested) {
  const entries = new Map();
  for (const line of git(root, ['ls-files', '--stage', '-z'], { nested }).split('\0').filter(Boolean)) {
    const tab = line.indexOf('\t');
    const name = line.slice(tab + 1);
    const values = entries.get(name) ?? [];
    values.push(line.slice(0, tab));
    entries.set(name, values);
  }
  for (const line of git(root, ['ls-files', '-v', '-z'], { nested }).split('\0').filter(Boolean)) entries.get(line.slice(2)).push(line.slice(0, 1));
  // Where a sparse checkout leaves off the disk the .gitignore of a folder that stands there, git reads the index's, and
  // says nothing when it lacks it.
  const ignores = !nested ? [] : [...entries].filter(([name, [, flag]]) => /^S$/i.test(flag) && /(?:^|\/)\.gitignore$/.test(name)
    && !projectEntry(root, name) && (name === '.gitignore' || projectEntry(root, dirname(name)))).map(([, [entry]]) => entry.split(' ')[1]);
  if (ignores.length && / missing$/m.test(git(root, ['cat-file', '--batch-check'], { nested, input: ignores.join('\n') }))) throw new Error(LACKING);
  for (const name of git(root, ['ls-files', '--others', '--exclude-standard', '-z'], { nested }).split('\0').filter(Boolean)) {
    if (!entries.has(name)) entries.set(name, []);
  }
  return entries;
}

// Whether a nested repository has changes of its own. git status would run the program that a filter attribute names on the
// files it compares, so where a file has one the answer is yes, without asking it.
const changed = (root) => git(root, ['check-attr', '--stdin', '-z', '-a'], { nested: true, input: Buffer.from(git(root, ['ls-files', '-z'], { nested: true }), 'latin1') })
  .split('\0').some((field, i) => i % 3 === 1 && field === 'filter')
  || git(root, ['status', '--porcelain', '--untracked-files=all', '--ignore-submodules=dirty'], { nested: true }) !== '';

// The project's state, or null where the interim cache must not reuse it; throws what keeps it from being read.
function readProject(root, planDir, cache, nested = false) {
  const top = asText(git(root, ['rev-parse', '--show-toplevel'], { nested })).trimEnd();
  if (resolve(top) !== resolve(root)) throw new Error(`${root} is no repository of its own, and git takes it for part of ${top}`);
  const revision = git(root, ['rev-parse', '--verify', '-q', 'HEAD'], { optional: true, nested }).trim() || null;
  // Remote-tracking refs and the stash move with a fetch or a stash that leaves the working tree as it was, so they are
  // no part of the identity; HEAD, its symbolic ref, local branches, tags and any other ref are.
  const refs = git(root, ['for-each-ref', '--format=%(refname)%00%(objectname)%00%(symref)'], { nested }).split('\n')
    .filter((line) => !line.startsWith('refs/remotes/') && !line.startsWith('refs/stash\0')).join('\n');
  const basis = fingerprint([revision, asKey(git(root, ['symbolic-ref', '-q', 'HEAD'], { optional: true, nested })), asKey(refs)]);
  const names = indexedPaths(root, nested);
  const files = [];
  for (const [key, name] of [...names.keys()].map((name) => [asKey(name), name]).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (planDir && inside(planDir, join(root, asText(name)))) continue;
    const index = names.get(name);
    const gitlink = index.some((value) => value.startsWith('160000 '));
    let working = null;
    try {
      const entry = projectEntry(root, name.replace(/\/$/, ''));
      // A folder with no index entry reaches here from ls-files --others only as an untracked nested repository, which
      // counts by its own project fingerprint, like a tracked one, so its commits and its edits move the identity. A
      // submodule that is not initialized has a folder and no repository in it, and git lists nothing of what it holds.
      if (entry?.info.isDirectory() && gitlink && !projectEntry(root, `${name}/.git`)) {
        working = ['submodule', null];
      } else if (entry?.info.isDirectory() && (index.length === 0 || gitlink)) {
        if (typeof entry.file !== 'string') throw new Error('git cannot be run in a nested repository under a name that is no UTF-8');
        const inner = readProject(entry.file, planDir, cache, true);
        // Interim caching keeps its existing restriction against reusing a dirty nested repository.
        if (!inner || (cache && changed(entry.file))) return null;
        working = [index.length ? 'submodule' : 'repository', projectFingerprint(inner)];
      } else if (entry && (!entry.info.isDirectory() || index.length === 0)) {
        working = fileState(entry.file, entry.info);
      }
    } catch (error) {
      throw new Error(`${asText(name)}: ${error.message}`);
    }
    files.push([key, fingerprint([index, working])]);
  }
  return { basis, files, revision };
}

export function captureProject(root, planDir, { cache = false } = {}) {
  try {
    return readProject(root, planDir, cache);
  } catch {
    return null;
  }
}

export function projectFingerprint(snapshot, exclude = []) {
  if (!snapshot || !HASH.test(snapshot.basis) || !Array.isArray(snapshot.files)
    || snapshot.files.some((entry) => !Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string' || !HASH.test(entry[1]))) return null;
  return fingerprint([snapshot.basis, snapshot.files.filter(([name]) => !exclude.includes(name))]);
}

export function buildChecks(planDir) {
  const fragments = new Map();
  for (const name of localNames(planDir, 'build').filter((part) => /^\d{2}-.+\.md$/.test(part) && NUMBER.test(part.slice(0, 2)))) {
    const number = name.slice(0, 2);
    const body = readLocal(planDir, `build/${name}`).toString('utf8');
    if (fragments.has(number)) throw new Error('Repeated fragment number.');
    fragments.set(number, { name, required: /^<!-- check: required -->\s*$/m.test(body), final: /^<!-- check: final -->\s*$/m.test(body) });
  }
  return fragments;
}

export function declaredTestPaths(planDir, number) {
  const fragment = buildChecks(planDir).get(number);
  if (!fragment) throw new Error('No build fragment matches this tests-before record.');
  const body = readLocal(planDir, `build/${fragment.name}`).toString('utf8');
  const paths = [...body.matchAll(/^<!-- test-path: (.+) -->\s*$/gm)].map(([, name]) => {
    pathParts(name);
    return name;
  });
  if (new Set(paths).size !== paths.length) throw new Error('Repeated test path declaration.');
  return paths.sort();
}

// The checks the final run needs: each NN-check script present, each fragment marked required, and each fragment that
// keeps its build file and has a saved run of its check, so a check deleted without a mark still counts as missing.
export function requiredChecks(planDir) {
  const scripts = localNames(planDir, 'check').filter((name) => /^\d{2}-check\.mjs$/.test(name) && NUMBER.test(name.slice(0, 2)));
  const fragments = buildChecks(planDir);
  const marked = [...fragments].filter(([, fragment]) => fragment.required).map(([number]) => `${number}-check.mjs`);
  const ran = new Set(localNames(planDir, 'review').filter((name) => CHECK_LOG.test(name)).map((name) => name.slice(0, 2)));
  const deleted = [...fragments.keys()].filter((number) => ran.has(number)).map((number) => `${number}-check.mjs`);
  return [...new Set([...scripts, ...marked, ...deleted])].sort();
}

export function checkFiles(planDir, path = 'check') {
  return localNames(planDir, path).flatMap((name) => {
    const child = `${path}/${name}`;
    if (child === 'build/00-index.md') return [];
    const info = localEntry(planDir, child)?.info;
    if (info?.isDirectory()) return checkFiles(planDir, child);
    if (!info?.isFile()) throw new Error(`${child} is no regular file or folder by that name`);
    if (info.size > METADATA_LIMIT) {
      throw new Error(`${child} is over the 1 MiB limit (${METADATA_LIMIT} bytes) for the files of check/ and build/ that the evidence fingerprints; shrink it or keep it outside them.`);
    }
    return [[child, readLocal(planDir, child), info.mode & 0o777]];
  });
}

// Why the check inputs, or the project at root where given, cannot be fingerprinted, or null: the identity itself stays
// null for any failure, so a caller that reports stale evidence asks here for the reason.
export function inputProblem(planDir, root = null) {
  try {
    if (root) readProject(root, planDir, false);
    checkFingerprint(planDir);
  } catch (error) {
    return error.message;
  }
  return null;
}

export function checkFingerprint(planDir, files = checkFiles(planDir)) {
  const inputs = [...files, ...checkFiles(planDir, 'build')];
  return fingerprint([inputs.map(([name, bytes, mode]) => [name, hashBytes(bytes), mode]), requiredChecks(planDir)]);
}

export function captureIdentity(root, planDir) {
  try {
    const snapshot = captureProject(root, planDir);
    const project = projectFingerprint(snapshot);
    if (!project) return null;
    const checks = checkFingerprint(planDir);
    return { revision: snapshot.revision, project, checks, combined: fingerprint([project, checks]) };
  } catch {
    return null;
  }
}

export const captureState = (root, planDir) => captureIdentity(root, planDir)?.combined ?? null;
