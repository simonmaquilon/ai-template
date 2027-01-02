// Helpers shared by record.mjs, apply.mjs, and revert.mjs; paths resolve from this file.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  closeSync, constants, copyFileSync, existsSync, fchmodSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync,
  readdirSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync,
} from 'node:fs';
import { delimiter, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

// The plan's folders by their real names on disk, as git names the repository's, so a path typed in another case
// still tells whether the plan lies inside the repository.
export const patchDir = realpathSync.native(dirname(fileURLToPath(import.meta.url)));
export const planDir = dirname(patchDir);
// The scripts need Node 18 or later, which Array.prototype.findLast and fetch need.
if (Number(process.versions.node.split('.')[0]) < 18) refuse(`prompt-plan's scripts need Node 18 or later; this is ${process.version}.`);
// Without git nothing here can run, which is no missing repository.
const probe = spawnSync('git', ['--version'], { encoding: 'utf8' });
if (probe.error || probe.status !== 0) refuse(`git could not run: ${probe.error?.message ?? probe.stderr.trim()}`);
// The snapshots need git 2.25 or later for --pathspec-from-file, so an older git is refused before anything else runs.
const [gitMajor, gitMinor] = (/(\d+)\.(\d+)/.exec(probe.stdout) ?? []).slice(1).map(Number);
const gitAtLeast = (wanted) => gitMajor > 2 || (gitMajor === 2 && gitMinor >= wanted);
if (!gitAtLeast(25)) refuse(`prompt-plan's patch scripts need git 2.25 or later; this is ${probe.stdout.trim()}.`);
const toplevel = (cwd) => spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' }).stdout?.trim() ?? '';
// The repository that holds the plan; for a plan outside any repository, such as one in the operating system's
// temporary folder, the repository of the directory the script runs from.
export const root = toplevel(patchDir) || toplevel(process.cwd());
if (!root) refuse('Neither the plan nor the current directory is in a git repository: run the script from the project.');
export const planPath = relative(root, planDir).split('\\').join('/');
const planInside = !isAbsolute(planPath) && planPath !== '..' && !planPath.startsWith('../');
const MAX_BUFFER = 1024 ** 3;
// Git applies GIT_DIFF_OPTS even to plumbing diffs, where --unified=0 makes hunks git apply rejects, and the pathspec
// variables change what the pathspecs below match, or make git refuse them. Without optional locks, the status git add
// runs in a nested repository never rewrites that repository's index.
const baseEnv = { ...process.env, GIT_OPTIONAL_LOCKS: '0' };
for (const name of ['GIT_DIFF_OPTS', 'GIT_EXTERNAL_DIFF', 'GIT_LITERAL_PATHSPECS', 'GIT_GLOB_PATHSPECS', 'GIT_NOGLOB_PATHSPECS', 'GIT_ICASE_PATHSPECS']) {
  delete baseEnv[name];
}

// Runs git from the project root; returns stdout as text, or as a Buffer with { binary: true }. With { none: true }, for
// a command that exits 1 when it finds nothing, as check-ignore and config --get-regexp do, that exit is no failure.
export function git(args, { binary = false, env = baseEnv, none = false, ...options } = {}) {
  const result = spawnSync('git', args, { cwd: root, encoding: binary ? 'buffer' : 'utf8', maxBuffer: MAX_BUFFER, env, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0 && !(none && result.status === 1)) throw new Error(`git ${args.join(' ')} exited with ${result.status}:\n${result.stderr}`);
  return result.stdout;
}

const nul = (paths) => paths.map((path) => `${path}\0`).join('');
// Appends one by one, since spreading a listing of a large tree into a call overflows the stack.
const append = (target, items) => {
  for (const item of items) target.push(item);
  return target;
};
// Folders given as pathspecs on the command line go in groups that fit on one, Windows' the shortest, since those of a
// large tree would not: the names each group's git command prints. No argument carries a name that is no UTF-8, so a ?
// stands for each byte it holds that is no ASCII, which also takes in files of other folders, as untracked as its own.
function inGroups(args, folders, limit = 16000) {
  const pathspecs = folders.map((name) => (isText(name) ? `:(literal)${asText(name)}` : `:(glob)${name.replace(/[*?[\\]/g, '\\$&').replace(/[\x80-\xff]/g, '?')}/**`));
  const names = [];
  for (let start = 0; start < pathspecs.length;) {
    let end = start;
    for (let size = 0; end < pathspecs.length && (end === start || size + pathspecs[end].length < limit); end += 1) size += pathspecs[end].length + 1;
    append(names, listing([...args, '--', ...pathspecs.slice(start, end)]));
    start = end;
  }
  return names;
}

// A nested repository is asked about itself, never through a variable that points git at the project's repository or
// at a snapshot's temporary index, and without letting its own configuration, which git follows there, start a program to
// watch its files or to fetch an object it lacks, as check/state.mjs, which a plan may lack, does and explains.
const nestedEnv = Object.fromEntries(Object.entries({ ...baseEnv, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: randomUUID(), LC_ALL: 'C' }).filter(([name]) => ![
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_PREFIX',
].includes(name)));
export const nestedGit = (folder, args, options) => spawnSync('git', ['-C', folder, '-c', 'core.fsmonitor=false', '-c', 'fetch.bundleURI=', ...args],
  { encoding: 'utf8', maxBuffer: MAX_BUFFER, env: nestedEnv, ...options });
// Whether a folder of the working tree is a repository of its own, not one inside the project's repository.
export const ownRepository = (folder) => {
  const top = nestedGit(folder, ['rev-parse', '--show-toplevel']).stdout?.trim();
  return Boolean(top) && realpathSync.native(top) === realpathSync.native(folder);
};
// What git cannot read of a nested repository and those nested in it, each as [name, why, sound], with its name byte for
// byte from the root: nothing where git reads them all, also before a first commit, or where the folder holds none, as
// before git submodule update --init. It asks for what the git status that git add runs there needs, which would say so
// too, without running it, since it can start programs. One is sound all the same where its clone is partial, so it may
// only lack an object git would fetch, or where its name is no UTF-8, so git cannot be run in it here.
function unread(name) {
  const entry = look(name);
  if (entry?.isSymbolicLink()) return [[name, 'a link stands in its place', false]];
  if (!entry?.isDirectory() || !look(`${name}/.git`)) return [];
  if (!isText(name)) return [[name, 'its name is no UTF-8', true]];
  const folder = join(root, asText(name));
  const ask = (...args) => nestedGit(folder, args, { encoding: 'latin1' });
  const why = ({ stderr }) => asText(stderr ?? '').trim() || 'git finds no repository there';
  if (!ownRepository(folder)) return [[name, why(ask('rev-parse', '--show-toplevel')), false]];
  const listed = ask('ls-files', '--stage', '-z');
  // Where HEAD gives no commit, git log tells a branch before its first one from a branch whose ref is damaged.
  const born = ask('rev-parse', '--verify', '-q', 'HEAD').status === 0;
  const head = born ? ask('diff-index', '--cached', 'HEAD', '--') : ask('log', '-1');
  const unborn = !born && /^fatal: your current branch '.*' does not have any commits yet$/m.test(head.stderr);
  // git also says error: of what it does without, such as an alternate that is gone, so only an object it lacks counts.
  const failed = [listed, ...(unborn ? [] : [head])].find(({ status, stderr }) => status !== 0 || /^error: Could not read /m.test(stderr));
  if (failed) return [[name, why(failed), (born || failed === listed) && ask('config', '--get-regexp', '^(extensions\\.partialclone|remote\\..*\\.promisor)$').status === 0]];
  return listed.stdout.split('\0').filter((record) => record.startsWith('160000 ')).flatMap((record) => unread(`${name}/${record.slice(record.indexOf('\t') + 1)}`));
}
const configTrue = (key) => spawnSync('git', ['config', '--bool', key], { cwd: root, env: baseEnv, encoding: 'utf8' }).stdout?.trim() === 'true';
const configFalse = (key) => spawnSync('git', ['config', '--bool', key], { cwd: root, env: baseEnv, encoding: 'utf8' }).stdout?.trim() === 'false';
// Whether the file system that holds the working tree ignores case, told without writing anything, and once: the working
// tree's own .git entry, a folder or a file that names the git directory, under the root's real name, with its case
// flipped, is the same entry only on such a file system. The git directory is no stand-in for it, since a linked worktree
// and a repository with a separate git directory keep theirs elsewhere, perhaps on another file system; it is asked, with
// the case flipped in the last of its folders that has a letter, only for a root that has no .git entry. git's
// configuration can say otherwise, as core.ignorecase false or unset does in a repository made on a file system that
// tells names apart by case and then copied to one that does not, which requireCaseConfig refuses.
let blind;
function fileSystemIgnoresCase() {
  if (blind === undefined) {
    blind = false;
    try {
      const flip = (name) => name.replace(/[a-z]/gi, (letter) => (letter === letter.toLowerCase() ? letter.toUpperCase() : letter.toLowerCase()));
      const entry = join(realpathSync.native(root), '.git');
      const path = lstatSync(entry, { throwIfNoEntry: false }) ? entry : realpathSync.native(git(['rev-parse', '--absolute-git-dir']).trim());
      const parts = path.split(sep);
      const at = parts.findLastIndex((part) => flip(part) !== part);
      const real = lstatSync(path, { bigint: true });
      const other = at < 0 ? undefined : lstatSync(parts.map((part, i) => (i === at ? flip(part) : part)).join(sep), { bigint: true, throwIfNoEntry: false });
      // An inode of 0 is no identity, as some file systems report, so it proves nothing.
      blind = Boolean(other) && real.ino !== 0n && other.ino === real.ino && other.dev === real.dev;
    } catch {
      // No answer, which leaves the configuration to decide.
    }
  }
  return blind;
}
export const ignoresCase = () => configTrue('core.ignorecase') || fileSystemIgnoresCase();
// git init and git clone set core.ignorecase to true where the file system ignores case, and git reads it as false when
// it is unset, as in a repository copied there from a file system that tells names apart. Anything but true there makes
// git and the disk disagree about which names exist: git takes notes.md and NOTES.md for two files while the disk holds
// one, git mv -f of one to the other gets past git's own refusal, and Git for Windows takes a file renamed only in case
// for deleted, so a patch could write an old file over the renamed one. The scripts refuse to run until it is set as git
// sets it.
export function requireCaseConfig() {
  const set = spawnSync('git', ['config', '--bool', 'core.ignorecase'], { cwd: root, env: baseEnv, encoding: 'utf8' }).stdout?.trim();
  if (set !== 'true' && fileSystemIgnoresCase()) {
    refuse('Refusing to run: core.ignorecase is not true, and git reads it as false when it is unset, but the file system that holds the working tree ignores case, so git and the disk disagree about which names exist; set it as git sets it on such a file system, with git config core.ignorecase true, and run again.');
  }
}
// A path git reads in an alternates variable, quoted when it holds the separator or starts with a quote.
const alternatePath = (path) => (path.includes(delimiter) || path.startsWith('"') ? `"${path.replace(/[\\"]/g, '\\$&')}"` : path);
// What stands at a path, or nothing, also when a file stands where one of its folders should be.
export const onDisk = (path, full = join(root, path)) => {
  try {
    return lstatSync(full, { throwIfNoEntry: false });
  } catch {
    return undefined;
  }
};
// Git and the disk hold a name as bytes, and one that is no UTF-8 loses them as text, where two such names can read alike.
// So what reads, compares, or writes files takes a name as a string of one character per byte: asText gives it as text,
// asBytes takes it from text, bytePath gives it as fs takes it, look tells what stands there, and nameKey tells it from
// others as pathKey does or, where it is no UTF-8, by its bytes, after a NUL, which no name holds.
export const asText = (name) => Buffer.from(name, 'latin1').toString();
export const asBytes = (path) => Buffer.from(path).toString('latin1');
export const isText = (name) => asBytes(asText(name)) === name;
const bytePath = (name) => (isText(name) ? join(root, asText(name)) : Buffer.concat([Buffer.from(`${root}/`), Buffer.from(name, 'latin1')]));
export const look = (name) => onDisk(name, bytePath(name));
export const nameKey = (name) => (isText(name) ? pathKey(asText(name)) : `\0${name}`);
// A name as a message shows it for a command, which a shell must take as that name and run nothing in it: as it is where
// all its characters are plain, and otherwise in the $'...' form bash and zsh take, with what is not inert there escaped.
// A name of ASCII and composed Latin letters alone, which is then valid UTF-8 in NFC, keeps those letters in both forms, and
// any other shows its bytes, so that it never reads like one that keeps them.
export const shellName = (name) => {
  const latin = /^[\0-\x7f\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f]*$/.test(asText(name));
  if (latin && /^[\w./\x80-\xff][\w./\x80-\xff-]*$/.test(name)) return asText(name);
  return asText(`$'${name.replace(latin ? /[\0-\x1f!'\\\x7f]/g : /[\0-\x1f!'\\\x7f-\xff]/g, (byte) => `\\x${byte.charCodeAt(0).toString(16).padStart(2, '0')}`)}'`);
};
export const shellPath = (path) => shellName(asBytes(path));
// The same for a path as text, among names that hold it byte for byte: where it holds U+FFFD, each of them it can stand for.
export const shellNames = (path, names) => {
  const held = path.includes('\ufffd') ? [...new Set(names())].filter((name) => asText(name) === path) : [];
  return (held.length ? held : [asBytes(path)]).map(shellName);
};
// What git lists with -z, with its names that way.
export const listing = (args, options) => git(args, { binary: true, ...options }).toString('latin1').split('\0');
// Changes, as rawChanges and a fragment's record give them, hold each file by its path as text; changes[BYTES] lists the
// same files as { name, before, after }, with its name that way, which is what decides about them.
export const BYTES = Symbol('bytes');
const withBytes = (changes, list) => {
  let files;
  return Object.defineProperty(changes, BYTES, { get: () => (files = files ?? list()) });
};
// Whether every folder above a path is a real directory now. Otherwise the path is no file of the working tree: through a
// link in one of its folders it reads another file, one of the link's target, which git refuses to add to an index
// ("beyond a symbolic link"), and under a file there is nothing to read.
export const inRealFolders = (path, look = onDisk) => path.split('/').slice(0, -1).every((_, i, folders) => look(folders.slice(0, i + 1).join('/'))?.isDirectory());
// The paths that changes, as rawChanges gives them in the direction they are written, must create while something
// they do not remove stands there: a folder holding anything they do not delete, or a file or link where one of the
// path's folders should be. git apply deletes before it creates, but checks neither, so it would fail halfway.
export function obstructed(changes) {
  // Names on disk compared as the file system compares them, since git may spell them otherwise, composed on macOS.
  const deletedKeys = new Set(changes[BYTES].filter(({ after }) => after === null).map(({ name }) => nameKey(name)));
  const emptied = (dir) => {
    let names;
    try {
      names = readdirSync(bytePath(dir), { encoding: 'latin1' });
    } catch {
      return false;
    }
    return names.length > 0 && names.every((name) => deletedKeys.has(nameKey(`${dir}/${name}`)) || (look(`${dir}/${name}`)?.isDirectory() && emptied(`${dir}/${name}`)));
  };
  return changes[BYTES].filter(({ before }) => before === null).map(({ name }) => name).filter((name) => {
    if (look(name)?.isDirectory() && !emptied(name)) return true;
    return name.split('/').slice(0, -1).some((_, i, parts) => {
      const folder = parts.slice(0, i + 1).join('/');
      const stat = look(folder);
      return stat && !stat.isDirectory() && !deletedKeys.has(nameKey(folder));
    });
  }).map(asText);
}
// The same changes written the other way, as revert writes a fragment's.
const turned = ({ before, after, ...file }) => ({ ...file, before: after, after: before });
export const reversed = (changes) => withBytes(Object.fromEntries(Object.entries(changes).map(([path, change]) => [path, turned(change)])), () => changes[BYTES].map(turned));

// The header git gives a file in the form PATCH asks for: its name twice, quoted where it holds bytes git escapes, and its
// modes and objects.
const HEADER = /^diff --git (?:"a\/(.*)" "b\/\1"|a\/(.*) b\/\2)\n(?:old mode (\d+)\nnew mode (\d+)\n)?(?:(new|deleted) file mode (\d+)\n)?(?:index (\w+)\.\.(\w+)(?: (\d+))?\n)?/;
const ESCAPED = { a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };
// A patch that is no longer the one recorded, or a sound one that gives a binary file contents the repository holds damaged,
// and what is wrong, which refuseBadPatch tells from any other failure.
class BadPatch extends Error {
  constructor(wrong, reason) {
    super(reason);
    this.wrong = wrong;
  }
}
// Refuses the fragment that subject names where its patch, or the contents the repository holds for it, is what failed; any
// other failure is left to the caller.
export function refuseBadPatch(error, subject, outcome) {
  if (error instanceof BadPatch) refuse(`${subject}: its patch ${error.wrong} and nothing of it was written${outcome}:`, [error.message.trim()]);
}
function readPatch(file) {
  try {
    return readFileSync(file);
  } catch (error) {
    throw new BadPatch('is missing or cannot be read', error.message);
  }
}
// The files of a patch, as changes[BYTES] lists them, each with the parts of the patch about it: two where it turns from
// one type into another, such as a file into a link, which git writes as a deletion and an addition. The patch names no
// object for a change of mode alone.
function patched(file) {
  const patch = readPatch(file);
  const files = new Map();
  for (let at = patch.indexOf('diff --git '), next; at >= 0; at = next) {
    next = patch.indexOf('\ndiff --git ', at) + 1 || -1;
    // The lines of the modes and objects, after the one of the names, take fewer than 200 characters.
    const header = HEADER.exec(patch.toString('latin1', at, patch.indexOf('\n', at) + 200));
    if (!header) throw new BadPatch('is incomplete', `${file} is damaged: it names no file at byte ${at}`);
    const [, quoted, plain, oldMode, newMode, only, mode, before = '', after = '', same] = header;
    const name = plain ?? quoted.replace(/\\([0-7]{3}|.)/g, (_, code) => (code.length === 3 ? String.fromCharCode(parseInt(code, 8)) : ESCAPED[code] ?? code));
    const found = files.get(name) ?? { name, before: null, after: null, parts: [] };
    if (only !== 'new') found.before = `${oldMode ?? mode ?? same} ${before}`;
    if (only !== 'deleted') found.after = `${newMode ?? mode ?? same} ${after}`;
    found.parts.push(patch.subarray(at, next < 0 ? patch.length : next));
    files.set(name, found);
  }
  return [...files.values()];
}

// Gives what work returns, called with a function that runs git on a temporary index, with an object store of its own, with
// another that gives what that index holds, as "<mode> <object>" by name, and with the variables both run with.
function onIndex(work) {
  const stored = storeEnv();
  const dir = mkdtempSync(join(patchDir, `.snapshot-${process.pid}-`));
  try {
    const env = { ...stored, GIT_INDEX_FILE: join(dir, 'index'), ...ownStore(join(dir, 'objects'), stored) };
    const run = (args, input = '') => listing(['-c', 'core.splitIndex=false', ...args], { env, input: Buffer.from(input, 'latin1') });
    const entries = () => new Map(run(['ls-files', '-z', '--stage']).map((line) => [line.slice(line.indexOf('\t') + 1), line.slice(0, line.indexOf('\t') - 2)]));
    return work(run, entries, env);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

// The files of a fragment's record, as changes[BYTES] lists them. Its snapshots hold their names byte for byte; where git
// gc pruned one of those trees from the repository, the list of the record stands in, with the names as its patch spells
// them. Of names that read alike the record lists the last alone, so the patch gives the others, but for the object of a
// change of mode alone, which the other tree holds, or else the working tree. The other tree also tells whether the patch
// lost such a name with its end: with this list written to it, it must be the pruned one. Without it, two things do: the
// patch's last such name must change as the record says, and no later one may be a file the fragment adopted, or one that
// the repository's index holds as the record lists the last, though that may be no part of the fragment. Any other such
// name the patch lost goes unseen then. A tree that stands there and cannot be read is no pruned one, and is refused.
function recordedFiles(number, { beforeTree, afterTree, files, included = [] }) {
  try {
    return rawChanges(beforeTree, afterTree)[BYTES];
  } catch {
    const trees = { before: beforeTree, after: afterTree };
    for (const [side, tree] of Object.entries(trees)) requireSnapshot(tree, `Fragment ${number}'s ${side} snapshot`, { pruned: true });
    const patch = patchFile(number);
    const spelled = patched(patch);
    const incomplete = new BadPatch('is incomplete', `${patch} does not hold the files its record lists, as when it lost its end`);
    return onIndex((run, entries) => {
      const kept = Object.keys(trees).find((side) => {
        try {
          run(['read-tree', trees[side]]);
          return true;
        } catch {
          return false;
        }
      });
      if (!kept) run(['update-index', '-z', '--index-info'], listing(['ls-files', '-z', '--stage']).join('\0'));
      const given = entries();
      const objectOf = (name) => (kept ? given.get(name)?.split(' ')[1] : git(['hash-object', '--stdin-paths'], { input: stdinPaths([name]) }).trim());
      const last = new Map();
      const list = Object.entries(files).flatMap(([path, change]) => {
        const alike = spelled.filter(({ name }) => asText(name) === path);
        const own = alike.pop();
        if (!own || ['before', 'after'].some((side) => (change[side] === null ? own[side] !== null : !change[side].startsWith(own[side])))) throw incomplete;
        last.set(path, own.name);
        return [...alike.map(({ name, before, after }) => {
          const object = before?.endsWith(' ') ? objectOf(name) : '';
          return { name, before: before && before + object, after: after && after + object };
        }), { ...change, name: last.get(path) }];
      });
      if (kept) {
        const gone = kept === 'before' ? 'after' : 'before';
        run(['update-index', '-z', '--replace', '--index-info'], list.map((file) => `${file[gone] ?? `0 ${file[kept].split(' ')[1]}`}\t${file.name}\0`).join(''));
        if (run(['write-tree', '--missing-ok'])[0].trim() !== trees[gone]) throw incomplete;
      } else {
        const held = [...given, ...included.map((path) => [asBytes(path), files[path]?.after])];
        const later = held.filter(([name, entry]) => last.get(asText(name)) < name && entry === files[asText(name)].after).map(([name]) => shellName(name));
        if (later.length) throw new BadPatch('is incomplete, or cannot be told whole,', `both snapshots of the fragment are pruned, and ${patch} lacks a file that the index tracks, or the fragment adopted, whose name reads like one it holds and which holds what the fragment left there; where that file is no part of the fragment, take it out of the index with git --literal-pathspecs rm --cached -- <file>, which stages its deletion where HEAD holds it, run this again, and then track it again with git --literal-pathspecs add -- <file>, with -f for an ignored one:\n  ${later.join('\n  ')}`);
      }
      return list;
    });
  }
}

// Throws unless a patch file turns the files of changes into what changes says, both in the direction it is written, as
// apply and revert must know before they write a fragment's: git apply writes what is left of a patch that lost its end,
// and says nothing where the cut falls between two files or two hunks, or leaves a binary file without its second block,
// the one that gives back the old contents, each block ending at a blank line. The patch is written to a temporary index
// that holds the files as recorded, with an object store of its own, so it does not matter which git wrote it, or how.
// Where that fails, the repository may have lost the files' contents, as to git gc, so it is tried again with the working
// tree's, of which only the recorded ones count, since the index asks for them: as git adds them over contents without
// CRLF, as it adds them over contents with it, where it may keep theirs, and as they stand. What fails is then the patch,
// thrown as a BadPatch, unless some file's recorded contents are in neither place.
const BINARY = '\nGIT binary patch\n';
export function requireWhole(file, changes, { reverse = false } = {}) {
  const files = changes[BYTES];
  const held = files.filter(({ before }) => before !== null);
  const patch = readPatch(file);
  for (let at = patch.indexOf(BINARY); at >= 0; at = patch.indexOf(BINARY, at + 1)) {
    const second = patch.indexOf('\n\n', at) + 2;
    if (!/^(?:literal|delta) \d/.test(patch.toString('latin1', second, second + 10))) throw new BadPatch('is incomplete', `${file} lacks the block that gives back the old contents of a binary file, as when it lost its end`);
  }
  const wrong = onIndex((run, entries, env) => {
    const hold = () => run(['update-index', '-z', '--index-info'], held.map(({ name, before }) => `${before}\t${name}\0`).join(''));
    const write = () => run(['apply', '--cached', ...(reverse ? ['-R'] : []), '--whitespace=nowarn', file]);
    hold();
    try {
      write();
    } catch {
      // A git that aborts on the patch, as on a file header with a letter changed, leaves that index locked.
      rmSync(`${env.GIT_INDEX_FILE}.lock`, { force: true });
      delete env.GIT_ALTERNATE_OBJECT_DIRECTORIES;
      const standing = held.map(({ name }) => name).filter((name) => look(name));
      const regular = standing.filter((name) => look(name).isFile());
      const add = () => run(['-c', 'core.safecrlf=false', 'update-index', '-z', '--stdin'], nul(standing));
      add();
      const [crlf] = run(['hash-object', '-w', '--stdin'], '\r\n')[0].split('\n');
      run(['update-index', '-z', '--index-info'], regular.map((name) => `100644 ${crlf}\t${name}\0`).join(''));
      add();
      run(['hash-object', '-w', '--no-filters', '--stdin-paths'], stdinPaths(regular));
      hold();
      try {
        write();
      } catch (error) {
        const found = run(['cat-file', '--batch-check'], held.map(({ before }) => `${before.split(' ')[1]}\n`).join(''))[0];
        throw / missing$/m.test(found) ? error : new BadPatch('is damaged', error.message);
      }
    }
    const given = entries();
    return files.filter(({ name, before, after }) => {
      const found = given.get(name) ?? null;
      // With -R, git 2.47 creates a link or an executable as a plain file, which settle gives back.
      const plain = reverse && after && before?.slice(0, 3) !== after.slice(0, 3) ? `100644${after.slice(6)}` : after;
      return found !== after && found !== plain;
    });
  });
  if (wrong.length) throw new BadPatch('is damaged', `${file} does not give these files as its record holds them, as when it lost its end:\n  ${wrong.map(({ name }) => asText(name)).join('\n  ')}`);
}

// Gives back, and then checks, the links and executables among the files git apply wrote, as changes[BYTES] lists them, on
// the side it wrote, before or after: with -R, git 2.47 recreates each one the patch deletes as a plain 644 file, and exits 0.
// Such a file becomes the link again only where it holds the very target recorded, through a link made beside it and
// renamed over it, so a failure leaves git's file; and an executable gets the bits git gives one it creates, those the
// umask lets through. Everything else stays as it is. A path that is not then the recorded link, or a file with the
// owner's execute bit, the one git reads, is thrown as a PartialWrite. With core.symlinks false a link is a file holding
// its target, and with core.filemode false, or on Windows, the disk tells no execute bit. Nothing is read or written
// through a link. Any other file is left to git apply, as is what an executable holds.
function settle(files, side) {
  const windows = process.platform === 'win32';
  const links = !configFalse('core.symlinks');
  const modes = !windows && !configFalse('core.filemode');
  const blobId = (bytes) => git(['hash-object', '--stdin'], { input: bytes }).trim();
  const wrong = [];
  for (const { name, [side]: entry } of files) {
    const [mode, object] = entry?.split(' ') ?? [];
    if (mode !== '120000' && mode !== '100755') continue;
    const full = bytePath(name);
    const standing = () => (inRealFolders(name, look) ? look(name) : undefined);
    let reason = '';
    try {
      let stat = standing();
      let right;
      if (mode === '120000') {
        const held = stat?.isFile() ? readFileSync(full) : null;
        right = held !== null && blobId(held) === object;
        if (links && right) {
          const beside = bytePath(name.replace(/[^/]*$/, `.prompt-plan-link-${process.pid}`));
          symlinkSync(held, beside);
          try {
            renameSync(beside, full);
          } finally {
            rmSync(beside, { force: true });
          }
          stat = standing();
        }
        if (links) {
          const target = stat?.isSymbolicLink() ? readlinkSync(full, { encoding: 'buffer' }) : null;
          // Git records a target with slashes, where Windows gives it with backslashes.
          right = target !== null && blobId(windows ? target.toString().replaceAll('\\', '/') : target) === object;
        }
      } else {
        if (modes && stat?.isFile() && !(stat.mode & 0o100)) {
          // Opened without following a link, so one put there meanwhile has no target's bits changed.
          const file = openSync(full, constants.O_RDONLY | constants.O_NOFOLLOW);
          try {
            fchmodSync(file, (fstatSync(file).mode & 0o7777) | (0o111 & ~process.umask()));
          } finally {
            closeSync(file);
          }
          stat = standing();
        }
        right = stat?.isFile() && (!modes || Boolean(stat.mode & 0o100));
      }
      if (right) continue;
    } catch (error) {
      reason = `: ${error.message.trim()}`;
    }
    wrong.push(`${asText(name)}${reason}`);
  }
  if (wrong.length) throw new PartialWrite(`git did not leave these as the link or executable the patch writes, and they could not be given back:\n  ${wrong.join('\n  ')}`);
}

// Writes a patch file to the working tree, backwards with reverse; changes are its changes in the direction it is written,
// as rawChanges gives them. git apply checks every file the patch creates against what stands there before it deletes
// any, so where the file system ignores case it refuses the patch of a rename that only changes case, such as git mv
// notes.md NOTES.md, which deletes one spelling and adds the other, in either direction. No record holds such a rename,
// but a restore writes one back when a failed fragment made it. A path the patch deletes and adds files under, such as a
// link replaced by a folder, is a deletion git may fail to perform without saying so, as in a folder no one can write,
// and the files would then be written through the link, into its target, over files of the same names. Such a patch goes
// in two passes: the deletions of the paths that an addition shares a key with and of those that an addition lies under,
// confirmed gone, then the rest, checked before it is written. If the rest does not apply, the deletions are undone, so
// nothing stays half-written, and git's reason is thrown. The same goes for the first pass when git only warns that it
// could not delete one of the paths, as in a folder the owner cannot write, while it deleted the others: those deletions
// are undone, so that pass leaves nothing written either. Any other patch is checked and written at once. A check that
// fails writes nothing, but git apply can fail while writing, such as into a folder the owner cannot write, after its
// check passed, and then the working tree may hold part of the patch: that failure, a failed undoing of the deletions,
// a file git only warned it could not delete, and a link or executable that settle cannot leave as the patch writes it,
// are thrown as a PartialWrite, whose message is git's reason or the files it is about.
export class PartialWrite extends Error {}
// What the callers' refusals say of the working tree after a PartialWrite.
export const PARTIAL = "the working tree may now hold part of that fragment's patch";
export function writePatch(file, changes, { reverse = false } = {}) {
  const files = changes[BYTES];
  const additions = files.filter(({ before }) => before === null);
  const added = new Set(additions.map(({ name }) => nameKey(name)));
  // The folders above each addition, by key.
  const above = new Set(additions.flatMap(({ name }) => name.split('/').slice(0, -1).map((_, i, parts) => nameKey(parts.slice(0, i + 1).join('/')))));
  const first = files.filter(({ name, after }) => after === null && ((ignoresCase() && added.has(nameKey(name))) || above.has(nameKey(name))));
  // A pass over some of the files limits git apply to them, or to the others, by wildmatch patterns, which a path must not
  // be read as; no argument carries a name that is no UTF-8, so for one the pass takes those files' parts of the patch.
  const limited = (option, some) => {
    if (some.every(({ name }) => isText(name))) return { limits: some.map(({ name }) => `--${option}=${asText(name).replace(/[*?[\\]/g, '\\$&')}`) };
    const names = new Set(some.map(({ name }) => name));
    return { input: Buffer.concat(patched(file).filter(({ name }) => names.has(name) === (option === 'include')).flatMap(({ parts }) => parts)) };
  };
  const apply = ({ limits = [], input }, { check = false, backwards = reverse } = {}) => {
    try {
      git(['apply', ...(backwards ? ['-R'] : []), ...(check ? ['--check'] : []), '--whitespace=nowarn', ...limits, input ? '-' : file], { input });
    } catch (error) {
      // Where the repository holds the contents a binary file takes, git apply reads them there, not in the patch, so its
      // reason names them where it cannot, whatever the working tree holds. A text file may be named as its contents' hash.
      const binary = new Set(patched(file).filter(({ parts }) => parts.some((part) => part.includes(BINARY))).map(({ name }) => name));
      if (files.some(({ name, after }) => after && binary.has(name) && error.message.includes(after.split(' ')[1]))) throw new BadPatch("needs a binary file's contents that stand damaged or unreadable in the repository,", error.message);
      throw error;
    }
  };
  // git apply only warns that it is unable to unlink a file it deletes, as in a folder the owner cannot write, and exits 0,
  // so after a write each path that pass deletes must be gone; one that stands where an addition shares its key is the
  // addition's file, not the one left behind, unless the pass writes no addition, as the first of two passes does, where
  // whatever stands is the deleted file. A path whose folder is a link now is read through it, as another file, such
  // as when the patch replaces a folder by a link to one holding the same names, so only a path whose folders are all
  // real directories after the write can be one left behind. The PartialWrite for those paths carries them as standing,
  // once the links and executables written beside them are settled, whose own failure it tells too.
  const write = (pass, some, { additions = true } = {}) => {
    try {
      apply(pass);
    } catch (error) {
      throw new PartialWrite(error.message, { cause: error });
    }
    let unsettled;
    try {
      settle(some, 'after');
    } catch (error) {
      unsettled = error;
    }
    const standing = some.filter(({ name, after }) => after === null && !(additions && added.has(nameKey(name)))
      && inRealFolders(name, look)
      && (look(name)?.isFile() || look(name)?.isSymbolicLink()));
    if (standing.length) throw Object.assign(new PartialWrite(`git could not delete these files, which the patch removes and which still stand:\n  ${standing.map(({ name }) => asText(name)).join('\n  ')}${unsettled ? `\n${unsettled.message}` : ''}`), { standing });
    if (unsettled) throw unsettled;
  };
  if (!first.length) {
    apply({}, { check: true });
    write({}, files);
    return;
  }
  const deletions = limited('include', first);
  const rest = limited('exclude', first);
  const undo = (some) => {
    apply(limited('include', some), { backwards: !reverse });
    settle(some, 'before');
  };
  apply(deletions, { check: true });
  try {
    write(deletions, first, { additions: false });
  } catch (error) {
    // The files the pass deletes that did not stay are gone, and are put back, as when the rest does not apply.
    const gone = first.filter((found) => error.standing && !error.standing.includes(found));
    if (gone.length) {
      try {
        undo(gone);
      } catch (undoing) {
        throw new PartialWrite(`${error.message}\nUndoing the deletions it confirmed failed too:\n${undoing.message}`, { cause: error });
      }
    }
    throw error;
  }
  try {
    apply(rest, { check: true });
  } catch (error) {
    try {
      undo(first);
    } catch (undoing) {
      throw new PartialWrite(`${error.message}\nUndoing the deletions it followed failed too:\n${undoing.message}`, { cause: error });
    }
    throw error;
  }
  write(rest, files.filter((found) => !first.includes(found)));
}

// A path as the file system tells it from others: composed on macOS, as git spells it there, and without case where
// the file system ignores case.
let fold;
export const pathKey = (path) => {
  // No logical assignment, which Node 14 cannot parse, so an older Node still reaches the version check above.
  fold = fold ?? (ignoresCase() ? (text) => text.toLowerCase() : (text) => text);
  return fold(process.platform === 'darwin' ? path.normalize('NFC') : path);
};

export const inPlan = (path) => planInside && (path === planPath || path.startsWith(`${planPath}/`));

// Every record names the repository or worktree it was taken in, and the scripts refuse to go on in another one, since
// a plan outside any repository runs on the repository of the folder its scripts run from.
export function requireRoot(recorded, what) {
  if (recorded && recorded !== root) refuse(`${what} was taken in another repository or worktree, ${recorded}; run the scripts from there, not from ${root}.`);
}

// Snapshots keep their objects in patch/objects, which git gc never prunes, and read the repository's own objects as
// an alternate; the repository's path is read before either variable is set, since they change it.
let store;
export function storeEnv(extra = {}) {
  if (!store) {
    const found = git(['rev-parse', '--git-path', 'objects']).trim();
    const objects = isAbsolute(found) ? found : join(root, found);
    // Git takes a missing object directory for no repository at all.
    mkdirSync(join(patchDir, 'objects', 'pack'), { recursive: true });
    // Alternates the environment already names keep the objects only they hold readable.
    const alternates = [alternatePath(objects), baseEnv.GIT_ALTERNATE_OBJECT_DIRECTORIES].filter(Boolean).join(delimiter);
    store = { GIT_OBJECT_DIRECTORY: join(patchDir, 'objects'), GIT_ALTERNATE_OBJECT_DIRECTORIES: alternates };
  }
  return { ...baseEnv, ...store, ...extra };
}

// The variables of an object store of a run's own, in dir, where git writes objects while it reads those of stored too.
function ownStore(dir, stored) {
  mkdirSync(join(dir, 'pack'), { recursive: true });
  return { GIT_OBJECT_DIRECTORY: dir, GIT_ALTERNATE_OBJECT_DIRECTORIES: [alternatePath(stored.GIT_OBJECT_DIRECTORY), stored.GIT_ALTERNATE_OBJECT_DIRECTORIES].join(delimiter) };
}

// Plumbing diffs between two snapshots, which read none of the configuration that changes a porcelain patch, such as
// prefixes, colors, context, external tools, or text conversion; the options say so as well, renames stay a deletion
// and an addition as NN.state lists them, and nested repositories are never ignored.
const SNAPSHOT_DIFF = ['diff-tree', '-r', '--no-renames', '--ignore-submodules=none'];
export const PATCH = [...SNAPSHOT_DIFF, '-p', '--binary', '--full-index', '--no-color', '--no-ext-diff', '--no-textconv',
  '--src-prefix=a/', '--dst-prefix=b/', '--submodule=short'];
// The patch from one snapshot to another, one of them the before snapshot that label names. requireSnapshot reads no
// file's contents, so a damaged one shows here.
export function patchBetween(from, to, label) {
  try {
    return git([...PATCH, from, to], { binary: true, env: storeEnv() });
  } catch (error) {
    refuse(`The files that changed since ${label} could not be read from patch/objects or the repository:`, [error.message.trim()]);
  }
}
export const NAMES = [...SNAPSHOT_DIFF, '-z', '--name-only'];

// Each path two snapshots differ in, with its mode and object before and after as "<mode> <object>", or null where
// the path is absent.
export const rawChanges = (from, to) => parseRaw(listing([...SNAPSHOT_DIFF, '-z', '--raw', '--no-abbrev', from, to], { env: storeEnv() }));
function parseRaw(fields) {
  const entry = (mode, object) => (/^0+$/.test(object) ? null : `${mode} ${object}`);
  const files = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const [oldMode, newMode, oldObject, newObject] = fields[i].slice(1).split(' ');
    files.push({ name: fields[i + 1], before: entry(oldMode, oldObject), after: entry(newMode, newObject) });
  }
  return withBytes(Object.fromEntries(files.map(({ name, before, after }) => [asText(name), { before, after }])), () => files);
}

// The nested repositories among changed files, as gitlinks to their commits: no patch carries a repository's contents.
export const gitlinks = (files) => Object.entries(files)
  .filter(([, change]) => [change.before, change.after].some((entry) => entry?.startsWith('160000 ')))
  .map(([path, change]) => `${path}: ${change.before ?? 'absent'} -> ${change.after ?? 'absent'}`);

// Of the names, those whose filter attribute names a driver that the configuration defines, with a clean or process
// command, and a filter git cannot run hides nothing. The configuration alone decides: check-attr prints set for a bare
// filter and for filter=set alike, and git runs a driver named set for the second only, so set, unset, and unspecified
// count when a driver bears that name; for a bare attribute git runs no driver, and the caller finds the bytes unchanged.
// Line endings and the $Id$ keyword change only what a checkout writes again, so they lose nothing and are no concern of
// the names this keeps. They come as a map to the driver's name, which hiddenBytes disables to see what it changes.
function filtered(names) {
  if (!names.length) return new Map();
  const fields = listing(['check-attr', '-z', '--stdin', 'filter'], { input: Buffer.from(nul(names), 'latin1') });
  const named = new Map();
  for (let i = 0; i + 2 < fields.length; i += 3) named.set(fields[i], fields[i + 2]);
  // Each record is a key, a newline, and the value; a driver's name may hold dots and any character, so [^] matches it, and
  // git's own pattern matches bytes that are no UTF-8 only in the C locale.
  const defined = new Set(listing(['config', '-z', '--get-regexp', '^filter\\..*\\.(clean|process)$'], { none: true, env: { ...baseEnv, LC_ALL: 'C' } })
    .filter(Boolean).map((record) => /^filter\.([^]*)\.(?:clean|process)$/.exec(record.split('\n')[0])[1]));
  return new Map(names.filter((name) => defined.has(named.get(name))).map((name) => [name, named.get(name)]));
}
// The names hash-object --stdin-paths reads, one per line, quoted where they hold a quote, a backslash, or a line break.
const stdinPaths = (names) => Buffer.from(names.map((name) => `"${name.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"\n`).join(''), 'latin1');
// A word as git quotes it in GIT_CONFIG_PARAMETERS (sq_quote_buf): in single quotes, where a quote or an exclamation
// mark gets a backslash between two closed quotes.
const quoted = (text) => `'${text.replace(/'/g, "'\\''").replace(/!/g, "'\\!'")}'`;
// The environment that disables a filter driver: its clean and process commands are empty, which git takes for none, and
// it is no longer required, so git runs nothing for it and fails on nothing. The settings go through GIT_CONFIG_COUNT
// after any the environment already holds, since a name may hold an equals sign, where -c would split it. Git reads
// GIT_CONFIG_PARAMETERS, the settings of git -c, after those variables, and Claude Code's sandboxed shell always fills
// it, so a driver it defines, a process command above all, would keep running; the same settings therefore join it after
// its own entries, each key and value quoted apart, as git writes an entry since 2.31 and parses it for any name, and
// the later entry wins. Git before 2.31 ignores those variables and that form and would run the driver all the same, so
// there this gives null.
function withoutDriver(name) {
  if (!gitAtLeast(31)) return null;
  const first = Number(baseEnv.GIT_CONFIG_COUNT) || 0;
  const settings = [['clean', ''], ['process', ''], ['required', 'false']];
  const added = settings.map(([key, value]) => `${quoted(`filter.${name}.${key}`)}=${quoted(value)}`).join(' ');
  return {
    ...baseEnv,
    GIT_CONFIG_COUNT: String(first + settings.length),
    ...Object.fromEntries(settings.flatMap(([key, value], i) => [[`GIT_CONFIG_KEY_${first + i}`, `filter.${name}.${key}`], [`GIT_CONFIG_VALUE_${first + i}`, value]])),
    GIT_CONFIG_PARAMETERS: [baseEnv.GIT_CONFIG_PARAMETERS, added].filter(Boolean).join(' '),
  };
}
// Snapshots hash through clean filters, so a file whose bytes a lossy filter changes, such as one that redacts a password,
// matches a recorded state although writing a change would overwrite bytes no object holds. Among the files of changes,
// as rawChanges gives them in the direction they are written, those that are regular files where the change expects a
// blob and that a filter driver changes, and whose bytes differ from git's checkout of that blob; a driver that checkout
// undoes hides nothing, and neither does one that changes nothing: hashed with the driver disabled, the file gives the
// same object, so what sets the two hashes below apart is line endings or an $Id$ keyword, which a checkout writes
// again. A path under a link reads another file, one of the link's target, so it is no file of the working tree and is
// passed over. hash-object reads a path per line, and unquotes one that starts with a quote.
function hiddenBytes(changes) {
  const files = new Map(changes[BYTES].filter(({ name, before }) => before?.startsWith('100') && inRealFolders(name, look) && look(name)?.isFile())
    .map(({ name, before }) => [name, before.split(' ')[1]]));
  const drivers = filtered([...files.keys()]);
  const names = [...drivers.keys()];
  if (!names.length) return [];
  const input = stdinPaths(names);
  const raw = git(['hash-object', '--no-filters', '--stdin-paths'], { input }).split('\n');
  const cleaned = git(['hash-object', '--stdin-paths'], { input }).split('\n');
  // One call per driver, since the settings that disable it are its own.
  const unchanged = new Set();
  for (const driver of new Set(drivers.values())) {
    // The environment carries no name that is no UTF-8, so such a driver is not disabled.
    const env = isText(driver) ? withoutDriver(asText(driver)) : null;
    const asked = names.map((_, i) => i).filter((i) => drivers.get(names[i]) === driver && raw[i] !== cleaned[i]);
    if (!env || !asked.length) continue;
    const bare = git(['hash-object', '--stdin-paths'], { input: stdinPaths(asked.map((i) => names[i])), env }).split('\n');
    asked.forEach((i, j) => {
      if (bare[j] === cleaned[i]) unchanged.add(names[i]);
    });
  }
  return names.filter((name, i) => {
    if (raw[i] === cleaned[i] || unchanged.has(name)) return false;
    // One call per file, since the sizes cat-file --batch --filters prints are those of the blobs, not of the output.
    try {
      return !checkedOut(name, files.get(name)).equals(readFileSync(bytePath(name)));
    } catch {
      return true; // No checkout of the entry to compare with, so nothing shows that these bytes survive it.
    }
  }).map(asText);
}
// What a checkout writes for a blob at a name. No argument carries a name that is no UTF-8, so git reads that one from a
// line of its input, and prints a line before the contents and a line break after them; a line loses a blank the name
// starts with and a carriage return it ends with, and ends at a line break in it, so there the checkout stays unknown.
function checkedOut(name, object) {
  const options = { binary: true, env: storeEnv() };
  if (isText(name)) return git(['cat-file', '--filters', `--path=${asText(name)}`, object], options);
  if (/^[ \t]|\n|\r$/.test(name)) throw new Error('a line cannot name this file');
  const printed = git(['cat-file', '--batch', '--filters'], { ...options, input: Buffer.from(`${object} ${name}\n`, 'latin1') });
  return printed.subarray(printed.indexOf('\n') + 1, -1);
}
// Refuses, before anything is written, the files of changes whose bytes a clean filter hides.
export function requireVisible(changes, subject, action, outcome = '') {
  let hidden;
  try {
    hidden = hiddenBytes(changes);
  } catch (error) {
    refuseBadPatch(error, subject, outcome);
    refuse('The files a filter changes could not be compared with their recorded state:', [error.message.trim()]);
  }
  if (hidden.length) refuse(`${subject}: a filter git runs on these files hides bytes they hold now, which ${action} would overwrite${outcome}; keep a copy and undo those bytes, or move the files aside, first:`, hidden);
}

// Fragment numbers in build/, in order, without the 00 index.
export function fragments() {
  if (!existsSync(join(planDir, 'build'))) refuse(`The plan at ${planDir} has no build/ folder of fragments.`);
  const names = readdirSync(join(planDir, 'build')).filter((name) => /^\d{2}-.+\.md$/.test(name) && !name.startsWith('00-')).sort();
  const numbers = names.map((name) => name.slice(0, 2));
  // Two build files with one number, as a renumbering left halfway would, make every count of fragments wrong.
  const shared = names.filter((_, i) => numbers.indexOf(numbers[i]) !== numbers.lastIndexOf(numbers[i]));
  if (shared.length) refuse('Build files share a fragment number; give each fragment its own:', shared);
  return numbers;
}

export function selectFragments(arg, { allowAll = true } = {}) {
  const all = fragments();
  if (arg === 'all' && allowAll) return all;
  const number = String(arg ?? '').padStart(2, '0');
  if (!all.includes(number)) refuse(`Usage: <fragment number${allowAll ? ' | all' : ''}>. Available fragments: ${all.join(', ')}`);
  return [number];
}

// Each run keeps its temporary index, and git's lock on it, in a folder of its own; one a killed run left behind is
// removed once its process is gone and the folder is old enough that no run of another process namespace, such as a
// sandbox's, can still be using it.
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};
const STALE_MS = 10 * 60 * 1000;
function sweepIndexes() {
  for (const name of readdirSync(patchDir)) {
    const pid = Number(/^\.snapshot-(\d+)-/.exec(name)?.[1]);
    if (!pid || pid === process.pid || alive(pid)) continue;
    if ((lstatSync(join(patchDir, name), { throwIfNoEntry: false })?.mtimeMs ?? Infinity) < Date.now() - STALE_MS) {
      rmSync(join(patchDir, name), { recursive: true, force: true });
    }
  }
}

// git add skips what assume-unchanged and skip-worktree hide, so the temporary index clears those marks for files on
// disk, as git 2.37 and later do themselves for skip-worktree in a sparse checkout; git 2.34 and later also need
// --sparse to take files outside a sparse checkout. A file under a link is none on disk: git add would find its entry
// removed, so the mark stays and the entry with it.
function clearMarks(run, records) {
  const listed = records(['ls-files', '-z', '-v']);
  const marked = (pattern) => listed.filter((record) => pattern.test(record)).map((record) => record.slice(2));
  const assumed = marked(/^[hs] /);
  const skipped = marked(/^[Ss] /).filter((name) => inRealFolders(name, look) && look(name));
  // Each call clears one mark: update-index applies only the first marking option it is given.
  if (assumed.length) run(['update-index', '-z', '--no-assume-unchanged', '--stdin'], Buffer.from(nul(assumed), 'latin1'));
  if (skipped.length) run(['update-index', '-z', '--no-skip-worktree', '--stdin'], Buffer.from(nul(skipped), 'latin1'));
}
const sparseOption = () => (gitAtLeast(34) ? ['--sparse'] : []);

// The mode and object of each file in a tree, as "<mode> <object>" by name, byte for byte.
function treeMap(records, tree) {
  return new Map(records(['ls-tree', '-r', '-z', '--full-tree', tree]).map((record) => {
    const tab = record.indexOf('\t');
    const [mode, , object] = record.slice(0, tab).split(' ');
    return [record.slice(tab + 1), `${mode} ${object}`];
  }));
}

// Which of the given paths version control ignores by a rule of its own. A folder is spelled without its slash, since
// with it a rule such as out/* matches the folder itself. check-ignore reads each name as a pathspec, so each goes with
// a ./ before it, which keeps a name such as :(x from being read as pathspec magic, and echoes it that way. It exits 1
// when it ignores none of them.
function ignoredAmong(paths) {
  let echoed;
  try {
    echoed = listing(['check-ignore', '-z', '--stdin'], { input: Buffer.from(nul(paths.map((path) => `./${path}`)), 'latin1'), none: true });
  } catch (error) {
    refuse('Which untracked folders version control ignores could not be told:', [error.message.trim()]);
  }
  return new Set(echoed.map((name) => name.replace(/^\.\//, '')));
}

// The untracked names now, outside the plan. Each file version control does not ignore comes by name, so a file created
// later in a folder of such files is new; what it ignores comes from status, which names an ignored file one by one
// where its folder also holds a file that is not ignored, as a negation rule or an untracked sibling makes it, and a
// wholly ignored folder as one entry, as node_modules/ is, and an empty folder as none, since it holds no file to tell
// from a new one. ls-files --directory would collapse the mixed folder and lose its ignored files. A folder that holds
// only ignored files is one entry too, although no rule ignores the folder itself, as *.log does for data/ with two
// logs in it; it stays one entry only where a rule ignores it, and otherwise comes as the ignored files inside it, so
// that a file made there later, which no rule ignores, is new. Names come byte for byte. status is kept from running
// another in each nested repository the index tracks, which can start the programs that its own configuration names.
export function untrackedNow() {
  const names = listing(['ls-files', '-z', '--others', '--exclude-standard']);
  const records = listing(['status', '--porcelain=v1', '-z', '--ignored=traditional', '--untracked-files=normal', '--ignore-submodules=dirty']);
  const folders = [];
  for (let i = 0; i < records.length; i += 1) {
    const flags = records[i].slice(0, 2);
    if (flags === '!!') (records[i].endsWith('/') ? folders : names).push(records[i].slice(3));
    // A rename or copy carries its source as a field of its own, which is no entry.
    else if (/[RC]/.test(flags)) i += 1;
  }
  if (folders.length) {
    const ignored = ignoredAmong(folders.map((folder) => folder.slice(0, -1)));
    append(names, folders.filter((folder) => ignored.has(folder.slice(0, -1))));
    const opened = folders.filter((folder) => !ignored.has(folder.slice(0, -1)));
    append(names, inGroups(['ls-files', '-z', '--others', '--ignored', '--exclude-standard'], opened.map((folder) => folder.slice(0, -1))));
  }
  // status leaves out the ignored files of a folder that stands where a tracked file was, so they come one by one.
  const standing = listing(['ls-files', '-z', '--stage']).filter(Boolean)
    .map((record) => [record.slice(0, record.indexOf(' ')), record.slice(record.indexOf('\t') + 1)])
    .filter(([mode, name]) => mode !== '160000' && look(name)?.isDirectory())
    .map(([, name]) => name);
  append(names, inGroups(['ls-files', '-z', '--others', '--exclude-standard', '--ignored'], standing));
  return [...new Set(names)].filter((name) => name && !inPlan(asText(name)));
}

// Whether a name, byte for byte, was untracked at a before record whose list, as untrackedList gives it, is names: named
// there, or under a folder it names, which ends with a slash. A name held as text stands for every one that reads like it.
export function untrackedBefore(names) {
  const keys = new Set(names.filter((name) => !readAs(name)).map(nameKey));
  const texts = new Set(names.filter(readAs).map(pathKey));
  const named = (name) => keys.has(nameKey(name)) || (texts.size > 0 && texts.has(pathKey(asText(name))));
  return (name) => {
    const parts = name.replace(/\/$/, '').split('/');
    return named(name) || parts.some((_, i) => named(`${parts.slice(0, i + 1).join('/')}/`));
  };
}

// The untracked files version control does not ignore, byte for byte, outside the plan, that the working tree did not hold
// at the before record, whose names wasUntracked tells; each file is named, so a folder that was new is never one entry.
export const newUntracked = (wasUntracked) => listing(['ls-files', '-z', '--others', '--exclude-standard'])
  .filter((name) => name && !inPlan(asText(name)) && !wasUntracked(name));

// Captures the working tree as a git tree without touching the repository index: a temporary index, seeded from the
// real one, holds the files the index tracks, as the working tree holds them now, and the files adopted, which this or
// an earlier record took in with --include. No other file is read, so no untracked file, ignored or not, is hashed or
// stored; a tracked or adopted one stays whatever ignore rules say, as it does for git. The plan's own files stay out
// even when the index tracks them, as after a commit of the work.
// A change to the index itself never adds a file of the user's: where untracked lists the names untracked at the before
// record, a file the index tracks since, such as after git add, was no fragment's to write, and stays out unless it is
// adopted; taking a file out of the index while it stays on disk is refused before any snapshot, by requireIndexed.
// With leaveNew, a file the index tracks that base, an earlier snapshot, lacks and no adoption covers, such as one the
// fragment created and staged, is left out too, since a restore writes nothing to it.
// A transient snapshot, which apply and revert take only to compare, writes its objects into its own folder, removed
// with it, so they store nothing, and returns the entries of its files by name, byte for byte, and its changes since
// changesFrom as rawChanges gives them, before that folder goes; read names, that way, other files it takes in like
// adopted ones. It also returns staged, that way too, the files left out for having been untracked at the before record,
// added, those left out as new, and unread, a line for each sound nested repository git cannot read here.
export function snapshotTree({ base, adopted = [], untracked, transient = false, read = [], leaveNew = false, leftTracked = [], changesFrom } = {}) {
  sweepIndexes();
  const realIndex = git(['rev-parse', '--git-path', 'index']).trim();
  const realIndexPath = isAbsolute(realIndex) ? realIndex : join(root, realIndex);
  const stored = storeEnv();
  const dir = mkdtempSync(join(patchDir, `.snapshot-${process.pid}-`));
  const indexFile = join(dir, 'index');
  const transientStore = transient ? ownStore(join(dir, 'objects'), stored) : {};
  // Untranslated messages, so a refusal quotes git's own words whatever the user's language.
  const env = storeEnv({ GIT_INDEX_FILE: indexFile, LC_ALL: 'C', ...transientStore });
  // A split index would make writing the temporary one write a shared index into the repository.
  const run = (args, input) => git(['-c', 'core.splitIndex=false', ...args], { env, input });
  const records = (args) => listing(['-c', 'core.splitIndex=false', ...args], { env }).filter(Boolean);
  let failure;
  let captured;
  try {
    if (existsSync(realIndexPath)) {
      // Keep the index's own timestamps: git compares entries against them to rehash files changed in the
      // same second as the index was written, and a fresh timestamp would hide such a change.
      copyFileSync(realIndexPath, indexFile);
      const { atime, mtime } = statSync(realIndexPath);
      utimesSync(indexFile, atime, mtime);
    }
    // The plan's own files stay out even when the repository's index tracks them, as after a commit of the work.
    if (planInside) run(['rm', '--cached', '-r', '-f', '-q', '--ignore-unmatch', '--', `:(literal)${planPath}`]);
    clearMarks(run, records);
    // A base that cannot be read has no entry, which requireSnapshot reports.
    let baseEntries = new Map();
    if (base) {
      try {
        baseEntries = treeMap(records, base);
      } catch {
        // Reported there.
      }
    }
    const named = [...adopted.map(asBytes), ...read];
    const adoptedKeys = new Set(named.map(nameKey));
    // Each file the index tracks, as its mode, its name as text, and its name byte for byte, by which it is told from base's
    // files and taken out, since git passes over a name it does not hold, and the file would then be deleted.
    const listed = records(['ls-files', '-z', '--stage'])
      .map((record) => [record.slice(0, record.indexOf(' ')), record.slice(record.indexOf('\t') + 1)]).map(([mode, name]) => [mode, asText(name), name]);
    const wasUntracked = untracked && untrackedBefore(untracked);
    // A file tracked since the before record that was untracked then is out of the index before git add reads it, so
    // nothing hashes it, and so is, with leaveNew, a new file other than a nested repository; an adopted one comes back
    // below. One base holds was tracked then, since requireIndexed refused any that stood out of the index, and matches
    // an untracked name only as another spelling of it, such as a decomposed café.md beside a tracked composed one where
    // git keeps decomposed names on macOS.
    const baseKeys = new Set([...baseEntries.keys()].map(nameKey));
    const fresh = listed.filter(([, , name]) => !baseKeys.has(nameKey(name)));
    const staged = new Set(wasUntracked ? fresh.filter(([, , name]) => wasUntracked(name)).map(([, , name]) => name) : []);
    const added = leaveNew
      ? fresh.filter(([mode, , name]) => mode !== '160000' && !staged.has(name) && !adoptedKeys.has(nameKey(name))).map(([, , name]) => name)
      : [];
    const dropped = new Set([...staged, ...added, ...leftTracked.map(asBytes)]);
    if (dropped.size) run(['update-index', '--force-remove', '-z', '--stdin'], Buffer.from(nul([...dropped]), 'latin1'));
    const tracked = listed.filter(([, , name]) => !dropped.has(name));
    // A nested repository the index tracks, whose folder stands, is no git add's: it would run git status there, which can
    // start the programs that repository's own configuration names. That status would also fail where git cannot read the
    // repository, which would otherwise pass for one that stands as the index holds it.
    const links = new Set(tracked.filter(([mode, , name]) => mode === '160000' && inRealFolders(name, look) && look(name)?.isDirectory()).map(([, , name]) => name));
    const nested = [...links].flatMap(unread);
    const told = ([name, why]) => `${shellName(name)}: ${why}`;
    const broken = nested.filter(([, , sound]) => !sound).map(told);
    if (broken.length) throw new Error(['git cannot read these nested repositories, so nothing tells what they hold; repair each one first:', ...broken].join('\n  '));
    // Naming an ignored path in an exclude pathspec would make git add fail, so the plan is named only when it is not.
    const planExcluded = planInside && spawnSync('git', ['check-ignore', '-q', planPath], { cwd: root, env: baseEnv }).status !== 0;
    // With nothing else tracked, git add -u takes its pathspec for one that matches no file.
    if (tracked.some(([, , name]) => !links.has(name))) {
      const excluded = [...(planExcluded ? [asBytes(planPath)] : []), ...links].map((name) => `:(exclude,literal)${name}`);
      run(['add', '-u', ...sparseOption(), '--pathspec-from-file=-', '--pathspec-file-nul'], Buffer.from(nul(['.', ...excluded]), 'latin1'));
    }
    // Each takes the commit it has checked out, also one that .gitmodules marks ignore = all, which git add skips; a folder
    // that holds no repository, or one with no commit, keeps its entry, also where git add refuses it, as one with files
    // staged in it.
    if (links.size) run(['update-index', '-z', '--stdin'], Buffer.from(nul([...links]), 'latin1'));
    // update-index refuses a folder, but a path that is neither on disk nor in the index is no error: it stays absent. So
    // does one under a link, which update-index refuses, or under a file, since no file of the working tree is there.
    const taken = named.filter((name) => inRealFolders(name, look) && !look(name)?.isDirectory());
    if (taken.length) run(['update-index', '--add', '--remove', '-z', '--stdin'], Buffer.from(nul(taken), 'latin1'));
    // Preserve the before entries without adding the foreign files' current bytes to any snapshot object.
    if (leftTracked.length) run(['update-index', '-z', '--index-info'], leftTracked.map((path) => `${baseEntries.get(asBytes(path))}\t${path}\0`).join(''));
    const tree = run(['write-tree']).trim();
    captured = tree;
    // An adopted file comes back below, so it is no file left out.
    const entries = transient ? treeMap(records, tree) : null;
    const changes = changesFrom ? parseRaw(records([...SNAPSHOT_DIFF, '-z', '--raw', '--no-abbrev', changesFrom, tree])) : null;
    return { tree, entries, changes, staged: [...staged].filter((name) => !adoptedKeys.has(nameKey(name))), added, unread: nested.map(told) };
  } catch (error) {
    failure = error;
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
  // Git writes no object that stands in the repository or patch/objects, not even one it cannot read.
  refuse(captured ? `The working tree's snapshot ${captured} could not be read from patch/objects or the repository:` : 'The working tree could not be captured as a snapshot:', [failure.message.trim()]);
}

// Why objects git does not find may stand all the same in patch/objects, in the repository, or in one of its alternates,
// or nothing where none can hold one: its file stands there, or a pack that could hold it is damaged or lacks its index,
// or this user cannot read one of them, which git may not say. Without inPacks, only its own file tells.
function hiding(ids, inPacks) {
  try {
    const alternates = git(['-c', 'core.quotePath=false', 'count-objects', '-v'], { env: storeEnv() }).split('\n').filter((line) => line.startsWith('alternate: '))
      .map((line) => line.slice('alternate: '.length)).map((path) => (path.startsWith('"') ? JSON.parse(path) : path));
    for (const folder of [store.GIT_OBJECT_DIRECTORY, ...alternates]) {
      for (const id of ids) {
        const file = join(folder, id.slice(0, 2), id.slice(2));
        if (lstatSync(file, { throwIfNoEntry: false })) return `${file} stands there, and git does not read it`;
      }
      if (!inPacks) continue;
      const packs = join(folder, 'pack');
      const names = statSync(packs, { throwIfNoEntry: false }) ? readdirSync(packs).filter((name) => /\.(?:idx|pack)$/.test(name)) : [];
      for (const name of new Set(names.map((found) => found.replace(/idx$/, 'pack')))) git(['verify-pack', join(packs, name)]);
    }
  } catch (error) {
    return error.message.trim();
  }
  return null;
}
// Refuses a snapshot missing objects that it shared with the repository, such as a file staged before it, and that
// git gc pruned there once nothing else used them; every object the snapshot wrote itself stays in patch/objects. A
// partial clone's objects that its promisor remote still holds, such as blobs outside a sparse checkout, are no loss.
// A snapshot whose own tree is gone is a bad object to a git such as 2.39 and a missing one to a git such as 2.47, in
// git's untranslated words, and either may answer the same for one it finds and cannot read, which hiding tells. Whatever
// else git says, such as of a broken line of objects/info/alternates or the trace GIT_TRACE asks for, decides nothing. A
// git such as 2.47 only warns of a folder's tree that stands there and cannot be read, so a snapshot that lacks nothing is
// listed too. With pruned, as apply and revert ask where the patch stands in, one that lacks objects is accepted, also
// beside a damaged pack that could hold them, unless one of them stands there.
export function requireSnapshot(tree, label, { pruned = false } = {}) {
  const listed = spawnSync('git', ['rev-list', '--objects', '--missing=print', tree], { cwd: root, encoding: 'utf8', maxBuffer: MAX_BUFFER, env: storeEnv({ LC_ALL: 'C' }) });
  const said = listed.error?.message ?? listed.stderr.trim();
  const gone = listed.status === 128 && said.split(/\r?\n/).includes(`fatal: bad object ${tree}`);
  const missing = gone ? [tree] : (listed.stdout ?? '').split('\n').filter((line) => line.startsWith('?')).map((line) => line.slice(1));
  const unreadable = (reasons) => refuse(`${label} ${tree} could not be read from patch/objects or the repository:`, reasons.filter(Boolean));
  // Any other failure is no pruned object, such as a git too old for --missing=print, or a snapshot name that is no object.
  if (listed.error || (listed.status !== 0 && !gone)) unreadable([said]);
  // The snapshot's own tree is never a promisor's: a clean tree's snapshot is a commit's tree, which gc can prune.
  const promised = () => !missing.includes(tree)
    && spawnSync('git', ['rev-list', '--objects', '--missing=allow-promisor', tree], { cwd: root, env: storeEnv(), stdio: 'ignore' }).status === 0;
  if (!missing.length) {
    try {
      git(['ls-tree', '-r', '--full-tree', tree], { env: storeEnv({ LC_ALL: 'C' }) });
      return;
    } catch (error) {
      unreadable([error.message.trim()]);
    }
  }
  if (promised()) return;
  const hidden = hiding(missing, !pruned);
  if (hidden) unreadable([said, hidden]);
  if (!pruned) refuse(`${label} ${tree} lacks objects that git gc pruned from the repository, which neither it nor patch/objects holds now:`, missing.slice(0, 5));
}

// On a file system that ignores case, git keeps a name's old case when only its case changes, so no patch carries
// such a rename: each path of the snapshot, or its first folder, whose spelling on disk differs only in case.
export function caseOnlyRenames(tree) {
  if (!ignoresCase()) return [];
  const name = process.platform === 'darwin' ? (text) => text.normalize('NFC') : (text) => text;
  const listings = new Map();
  const spelled = (dir, part) => {
    if (!listings.has(dir)) {
      let names = null;
      try {
        names = new Map(readdirSync(join(root, dir)).map((entry) => [name(entry).toLowerCase(), name(entry)]));
      } catch {
        // Not on disk, as a file a sparse checkout leaves out.
      }
      listings.set(dir, names);
    }
    return listings.get(dir)?.get(name(part).toLowerCase());
  };
  const renamed = new Set();
  for (const path of git(['ls-tree', '-r', '-z', '--name-only', '--full-tree', tree], { env: storeEnv() }).split('\0').filter(Boolean)) {
    const parts = path.split('/');
    for (let i = 0; i < parts.length; i += 1) {
      const found = spelled(parts.slice(0, i).join('/'), parts[i]);
      if (found === undefined) break;
      if (found !== name(parts[i])) {
        renamed.add(`${parts.slice(0, i + 1).join('/')} (on disk: ${found})`);
        break;
      }
    }
  }
  return [...renamed];
}

export const patchFile = (number) => join(patchDir, `${number}.patch`);
export const stateFile = (number) => join(patchDir, `${number}.state`);
export const beforeFile = (number) => join(patchDir, `${number}.before`);
// The names untracked at a before record, compressed, since a folder with files in it may hold thousands: kept until the
// after record, which no longer needs it. Each is held as text or, where other names may read like it, as one that is no
// UTF-8 or that holds the character such a name reads with, byte for byte after a NUL, which no name holds. The lists
// earlier versions wrote hold these as text too, so they come as text, which that character, no byte, tells: readAs.
export const untrackedFile = (number) => join(patchDir, `${number}.untracked`);
export const readAs = (name) => name.includes('\ufffd');
export const asListed = (name) => (readAs(asText(name)) ? `\0${name}` : asText(name));
export function untrackedList(number) {
  try {
    const names = JSON.parse(gunzipSync(readFileSync(untrackedFile(number))).toString('utf8'));
    if (!Array.isArray(names)) throw new Error('it holds no list');
    return names.map((name) => (name.startsWith('\0') ? name.slice(1) : readAs(name) ? name : asBytes(name)));
  } catch (error) {
    refuse(`Fragment ${number}'s ${number}.untracked cannot be read (${error.message.split('\n')[0]}), so its before record is unusable: remove ${number}.before and ${number}.untracked, and run "node record.mjs ${number} before" again.`);
  }
}

// A fragment's record, or null before its after record. A record that cannot be read is refused by name, since
// nothing can tell what it recorded.
export function loadState(number) {
  const file = stateFile(number);
  if (!existsSync(file)) return null;
  let state;
  try {
    state = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    refuse(`Fragment ${number}'s record ${file} is not valid JSON: ${error.message.split('\n')[0]}`);
  }
  // Such as null, which would pass for a fragment with no record.
  if (typeof state?.files !== 'object' || state.files === null) refuse(`Fragment ${number}'s record ${file} is no fragment record: it lists no files.`);
  withBytes(state.files, () => recordedFiles(number, state));
  return state;
}

// The files that fragments before the given one, or all of them, adopted with --include: every snapshot captures them
// whatever version control ignores, and the fragments after theirs, which hold them already, keep doing so.
export const adoptedFiles = (before) => fragments().filter((number) => !before || number < before).flatMap((number) => loadState(number)?.included ?? []);

export const changesFiles = (number) => Object.keys(loadState(number)?.files ?? {}).length > 0;

// Every fragment with a record, also one that changes no file, which no position check reads, must have been recorded in
// this repository or worktree.
export function requireRoots() {
  for (const number of fragments()) {
    const state = loadState(number);
    if (state) requireRoot(state.root, `Fragment ${number}'s record`);
  }
}

// Fragments with a recorded patch that changes files, in order; fragments that change no file are passed over.
export const recorded = () => fragments().filter((number) => loadState(number) && changesFiles(number));

// The nested repositories the given fragments change, each with its fragment: apply and revert refuse them.
export const nestedRepos = (numbers) => numbers.flatMap((number) => gitlinks(loadState(number).files).map((line) => `${number} ${line}`));

// An open fragment, with a before record and no after record, would have its patch absorb what apply and revert write.
export function requireClosed(action) {
  const open = fragments().filter((number) => existsSync(beforeFile(number)) && !loadState(number));
  if (open.length) refuse(`Refusing to ${action}: fragment ${open.join(', ')} has a before record and no after record, and its patch would absorb what ${action} writes; record its after first, or remove its before record if the user drops it.`);
}

// The current mode and object of each name, or null where it is absent, from a transient snapshot of the working tree,
// which stores nothing: the tracked files, every fragment's adopted ones, and the other files read.
function currentEntries(names, read = []) {
  const { entries } = snapshotTree({ adopted: adoptedFiles(), read, transient: true });
  return new Map(names.map((name) => [name, entries.get(name) ?? null]));
}

// The files of a fragment's record by name, byte for byte. A record's text tells a name unless it holds the character that
// stands for bytes that are no UTF-8, so a snapshot or a patch is read only for such a one. Where neither gives them all,
// every fragment is refused: told by the rest, this one or a later one could pass for applied, or reverted, when it is not.
function filesByName(number) {
  const { files } = loadState(number);
  if (!Object.keys(files).some((path) => path.includes('\ufffd'))) return new Map(Object.entries(files).map(([path, change]) => [asBytes(path), change]));
  let list;
  try {
    list = files[BYTES];
  } catch (error) {
    refuseBadPatch(error, `Fragment ${number}`, ', and which fragments are applied cannot be told');
    refuse(`Fragment ${number}: which files its record lists cannot be told:`, [error.message.trim()]);
  }
  return new Map(list.map((file) => [file.name, file]));
}

// How many of the given fragments are applied in order, or null with the files that fit no point of the sequence.
export function position(numbers) {
  for (const number of numbers) requireRoot(loadState(number).root, `Fragment ${number}'s record`);
  const states = numbers.map(filesByName);
  const names = [...new Set(states.flatMap((files) => [...files.keys()]))];
  // A recorded path with no entry where a file or link stands holds a file that nothing tracks or adopts, such as one
  // revert wrote back after git rm, git mv, or a commit took it out of the index; read like an adopted one, it counts
  // for what it holds instead of passing for a deleted file. One the index tracks in another spelling is that file,
  // which is no such file, and so is a path read through a link in one of its folders, one of the link's target.
  let current = currentEntries(names);
  const read = outsideIndex(names.filter((name) => current.get(name) === null));
  if (read.length) current = currentEntries(names, read);
  const recordedState = (name) => states.some((files) => files.has(name) && [files.get(name).before, files.get(name).after].includes(current.get(name)));
  const unseen = names.filter((name) => current.get(name) === null && standsAsFile(name));
  if (unseen.length) return { applied: null, mismatched: unseen.map(asText) };
  const fitting = (entries) => {
    for (let applied = numbers.length; applied >= 0; applied -= 1) {
      const matches = names.every((name) => {
        const last = states.slice(0, applied).findLast((files) => files.has(name));
        const next = states.slice(applied).find((files) => files.has(name));
        return entries.get(name) === (last ? last.get(name).after : next.get(name).before);
      });
      if (matches) return applied;
    }
    return null;
  };
  // Where nothing fits what such a file holds, it is one the plan no longer has, such as a file a fragment removed with
  // git rm that a build or install wrote again, and it counts as absent: what apply or revert would write there, git
  // apply --check and obstructed refuse before anything is written.
  const applied = fitting(current) ?? (read.length ? fitting(new Map([...current, ...read.map((name) => [name, null])])) : null);
  if (applied !== null) return { applied, mismatched: [] };
  return { applied: null, mismatched: names.filter((name) => !recordedState(name)).map(asText) };
}

const standsAsFile = (name) => inRealFolders(name, look) && (look(name)?.isFile() || look(name)?.isSymbolicLink());
// Of the names, byte for byte, those standing as files or links in real folders that the index tracks under no spelling
// and no fragment adopted, as after git rm, git mv, or a commit took them out of the index: no script writes the index, so
// they stay untracked.
export function outsideIndex(names) {
  if (!names.length) return [];
  const known = new Set([...listing(['ls-files', '-z', '--cached']), ...adoptedFiles().map(asBytes)].map(nameKey));
  return names.filter((name) => !known.has(nameKey(name)) && standsAsFile(name));
}

// Refuses, before any snapshot, the files of a snapshot that stay on disk while the index no longer tracks them, as
// after git rm --cached, git reset, or a commit that stops tracking them: no patch can carry taking a file out of the
// index, so that change waits until after closing, and the advice says what to do instead. A snapshot that cannot be
// read is refused where it is read.
export function requireIndexed(tree, subject, what, advice) {
  let names;
  try {
    names = listing(['ls-tree', '-r', '-z', '--name-only', '--full-tree', tree], { env: storeEnv() }).filter(Boolean);
  } catch {
    return;
  }
  const outside = outsideIndex(names).map(shellName);
  if (outside.length) refuse(`${subject}: the index no longer tracks these files of ${what}, which stay on disk, and no patch can carry taking a file out of the index; ${advice}:`, outside);
}
// Refuses, before any snapshot, an index entry in a second spelling of a name, one the file system takes for the same
// file, where neither the snapshot the phase builds on, tree, nor the last commit holds it, as git update-index --add of
// NOTES.md beside a tracked notes.md makes on a file system that ignores case: no snapshot can tell which entry stands
// for the file on disk, and a patch that deletes either deletes the file. Spellings they hold already, as
// a history that tracks both A.h and a.h does, stay, and the keys of names the index or that snapshot holds in two
// spellings come back, since no patch can replay a change to such a file, a deletion of one spelling included. So do
// those of names that snapshot holds which read alike as text, each key with whether its names are two spellings.
export function requireOneSpelling(subject, tree, what) {
  const grouped = (paths) => {
    const spellings = new Map();
    for (const path of paths) spellings.set(pathKey(path), [...(spellings.get(pathKey(path)) ?? []), path]);
    return [...spellings.values()].filter((group) => group.length > 1);
  };
  const names = (snapshot) => {
    try {
      return snapshot ? git(['ls-tree', '-r', '-z', '--name-only', '--full-tree', snapshot], { env: storeEnv() }).split('\0').filter(Boolean) : [];
    } catch {
      return []; // A snapshot that cannot be read is refused where it is read; until then, it holds no spelling.
    }
  };
  // A path in conflict comes once per stage, which is no second spelling.
  const twice = grouped(new Set(git(['ls-files', '-z', '--cached']).split('\0').filter((name) => name && !inPlan(name))));
  const base = names(tree);
  const keys = new Map([...grouped(base), ...twice].map((group) => [pathKey(group[0]), new Set(group).size > 1]));
  if (!twice.length) return keys;
  const held = new Set([...base, ...names(git(['rev-parse', '--verify', '-q', 'HEAD^{tree}'], { none: true }).trim())]);
  const shown = (path) => shellNames(path, () => listing(['ls-files', '-z', '--cached']));
  // Where the snapshot holds no spelling of a name, one of them stays.
  const added = twice.flatMap((paths) => {
    const missing = paths.filter((path) => !held.has(path));
    return (missing.length === paths.length ? missing.slice(1) : missing)
      .flatMap((path) => shown(path).map((name) => `${name} (beside ${paths.filter((other) => other !== path).flatMap(shown).join(', ')})`));
  });
  const holders = tree ? `${what} and the last commit` : 'the last commit';
  if (added.length) refuse(`${subject}: the index holds these names in a second spelling that this file system takes for the same file, which ${holders} lack, so no snapshot can tell which one the file on disk is; take each out of the index with git --literal-pathspecs rm --cached -- <file>, which leaves the file on disk:`, added);
  return keys;
}
// What to do about a change to a file the index or a snapshot holds in two spellings, which no patch can replay.
export const TWO_SPELLINGS = 'files the index or its before snapshot holds in two spellings that this file system takes for one file, which apply, revert, and restore cannot replay; undo the fragment\'s change to each, take out of the index with git --literal-pathspecs rm --cached -- <file> a spelling the before snapshot lacks, and leave the change until after closing, once no fragment remains to run, by the user or through a commit the prompt authorizes then';
// The same for one of two files whose names read alike, which readAlike lists, by their bytes, among the changes.
export const READ_ALIKE = 'files its before snapshot holds beside another whose name reads the same as text, as names that are no UTF-8 can, while the record lists files by that text and could not say which one changed; undo the fragment\'s change to each, and leave the change until after closing, once no fragment remains to run, by the user or through a commit the prompt authorizes then';
export const readAlike = (changes, keys) => changes[BYTES].filter(({ name }) => keys.get(pathKey(asText(name))) === false).map(({ name }) => shellName(name));
export const TRACK_AGAIN = 'track each again with git --literal-pathspecs add -- <file>, with -f for an ignored one, and leave taking it out of the index until after closing, once no fragment remains to run, by the user or through a commit the prompt authorizes then';

export function refuse(message, mismatched = []) {
  console.error([message, ...mismatched].join('\n  '));
  process.exit(1);
}
